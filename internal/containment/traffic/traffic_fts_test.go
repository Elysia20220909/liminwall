package traffic

import (
	"fmt"
	"strings"
	"sync"
	"testing"
)

const backlogSize = 60

// openWithBacklog returns a store with backlogSize exchanges that no search has indexed
// yet, and makes a search take them one at a time.
func openWithBacklog(t *testing.T, dir, host string) *Traffic {
	t.Helper()
	chunkTime := ftsChunkTime
	t.Cleanup(func() { ftsChunkTime = chunkTime })
	ftsChunkTime = 0
	tr, err := Open(dir, "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { tr.Close() })
	if !tr.fts {
		t.Skip("FTS5 unavailable")
	}
	for i := range backlogSize {
		tr.record(newFlow(host, "GET", fmt.Sprintf("/%d", i), nil, []byte("backlog-needle")))
	}
	if left := unindexed(t, tr); left != backlogSize {
		t.Fatalf("%d exchanges wait to be indexed, want %d", left, backlogSize)
	}
	return tr
}

func unindexed(t *testing.T, tr *Traffic) (n int) {
	t.Helper()
	if err := tr.DB().QueryRow(`SELECT COUNT(*) FROM fts_pending`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// bodyMatches returns how many exchanges a full-text search finds.
func bodyMatches(t *testing.T, tr *Traffic, term string) int {
	t.Helper()
	_, total, err := tr.Page(PageQuery{Body: term, RespMin: -1, RespMax: -1}, 0, 1)
	if err != nil {
		t.Fatalf("search for %q: %v", term, err)
	}
	return total
}

// TestRecorderGetsItsTurnWhileBacklogIsIndexed: record() runs before go-mitmproxy
// answers the client, so a search with a backlog to index must not keep it waiting
// until all of it is done.
func TestRecorderGetsItsTurnWhileBacklogIsIndexed(t *testing.T) {
	const host = "backlog.example.test"
	tr := openWithBacklog(t, t.TempDir(), host)
	// steps notes the order in which exchanges are indexed and recorded.
	if _, err := tr.DB().Exec(`CREATE TABLE steps(n INTEGER PRIMARY KEY, what TEXT);
CREATE TRIGGER note_indexed AFTER DELETE ON fts_pending BEGIN INSERT INTO steps(what) VALUES('indexed'); END;
CREATE TRIGGER note_recorded AFTER INSERT ON fts_pending BEGIN INSERT INTO steps(what) VALUES('recorded'); END;`); err != nil {
		t.Fatal(err)
	}

	tr.wmu.Lock()
	unlock := sync.OnceFunc(tr.wmu.Unlock)
	defer unlock()
	var wg sync.WaitGroup
	wg.Go(func() { tr.syncFTS() })
	waitInside(t, "indexPendingChunk", 1)
	wg.Go(func() { tr.record(newFlow(host, "GET", "/meanwhile", nil, []byte("recorded meanwhile"))) })
	waitFor(t, "the exchange to be queued", func() bool { return queuedExchanges(tr) == backlogSize+1 })
	unlock()
	wg.Wait()

	var indexedLater int
	if err := tr.DB().QueryRow(`SELECT COUNT(*) FROM steps
WHERE what='indexed' AND n>(SELECT n FROM steps WHERE what='recorded')`).Scan(&indexedLater); err != nil {
		t.Fatal(err)
	}
	if indexedLater == 0 {
		t.Fatal("the recorder had to wait until the whole backlog was indexed")
	}
	if got := bodyMatches(t, tr, "recorded meanwhile"); got != 1 {
		t.Fatalf("the exchange recorded meanwhile is found %d times by the next search, want 1", got)
	}
}

// TestCloseDoesNotWaitForTheBacklog: indexing can take minutes, and the next search
// goes on where this one stopped.
func TestCloseDoesNotWaitForTheBacklog(t *testing.T) {
	const host = "closing.example.test"
	dir := t.TempDir()
	tr := openWithBacklog(t, dir, host)

	tr.wmu.Lock()
	unlock := sync.OnceFunc(tr.wmu.Unlock)
	defer unlock()
	// Close waits for this before it takes the lock, so only its signal can stop the search.
	tr.reaping.Add(1)
	reaped := sync.OnceFunc(tr.reaping.Done)
	defer reaped()
	var search, closing sync.WaitGroup
	search.Go(func() { tr.syncFTS() })
	waitInside(t, "indexPendingChunk", 1)
	closing.Go(func() {
		if err := tr.Close(); err != nil {
			t.Errorf("Close: %v", err)
		}
	})
	waitFor(t, "Close to begin", tr.stopping)
	unlock()
	search.Wait()
	reaped()
	closing.Wait()

	reopened, err := Open(dir, "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	if left := unindexed(t, reopened); left < backlogSize-1 {
		t.Fatalf("%d exchanges were indexed after Close had begun, want no more than the one in hand", backlogSize-left)
	}
	if got := bodyMatches(t, reopened, "backlog-needle"); got != backlogSize {
		t.Fatalf("the next search finds %d of %d exchanges", got, backlogSize)
	}
}

// TestTwoSearchesIndexEachExchangeOnce: searches take turns on the same backlog. An
// exchange that both of them indexed would take up its space twice for good.
func TestTwoSearchesIndexEachExchangeOnce(t *testing.T) {
	const host = "twice.example.test"
	tr := openWithBacklog(t, t.TempDir(), host)

	tr.wmu.Lock()
	unlock := sync.OnceFunc(tr.wmu.Unlock)
	defer unlock()
	var wg sync.WaitGroup
	for range 2 {
		wg.Go(func() { tr.syncFTS() })
	}
	waitInside(t, "indexPendingChunk", 2)
	unlock()
	wg.Wait()

	if got := bodyMatches(t, tr, "backlog-needle"); got != backlogSize {
		t.Fatalf("the searches found %d of %d exchanges", got, backlogSize)
	}
	// A match hides the copy. FTS5 counts every row it was given at the start of its
	// "averages" record; the count is a varint, so one byte up to 127.
	var averages []byte
	if err := tr.DB().QueryRow(`SELECT block FROM ex_fts_data WHERE id=1`).Scan(&averages); err != nil {
		t.Fatal(err)
	}
	if len(averages) == 0 || averages[0] != backlogSize {
		t.Fatalf("the index was given %v exchanges, want %d", averages[:min(1, len(averages))], backlogSize)
	}
}

// TestSearchGoesOnWhenIndexingFails: a full disk, for instance, must not keep people
// from finding what is there. The metadata and the existing index can still be searched.
func TestSearchGoesOnWhenIndexingFails(t *testing.T) {
	tr, _ := openTraffic(t)
	if !tr.fts {
		t.Skip("FTS5 unavailable")
	}
	const host = "partial.example.test"
	tr.record(newFlow(host, "GET", "/indexed", nil, []byte("needle in the body")))
	if got := bodyMatches(t, tr, "needle"); got != 1 {
		t.Fatalf("found %d exchanges before the failure, want 1", got)
	}
	if _, err := tr.DB().Exec(`CREATE TRIGGER fail_indexing BEFORE DELETE ON fts_pending
BEGIN SELECT RAISE(ABORT, 'indexing fails in this test'); END`); err != nil {
		t.Fatal(err)
	}
	tr.record(newFlow(host, "GET", "/needle", nil, []byte("only the URL matches")))
	captured := captureLog(t)

	// The search box matches the metadata of the new exchange and the indexed body.
	rows, total, err := tr.Page(PageQuery{Query: "needle", RespMin: -1, RespMax: -1}, 0, 10)
	if err != nil || len(rows) != 2 || total != 2 {
		t.Errorf("Page = %d rows, total %d, err %v, want both exchanges", len(rows), total, err)
	}
	// The agent's body_contains only reads the index.
	found, err := tr.query(host, "", "needle", 0, 10)
	if err != nil || len(found) != 1 || !strings.HasSuffix(found[0].URL, "/indexed") {
		t.Errorf("query = %+v, err %v, want /indexed", found, err)
	}
	if got := strings.Count(captured.String(), "indexing fails in this test"); got != 2 {
		t.Errorf("the failure is logged %d times for 2 searches:\n%s", got, captured.String())
	}
}
