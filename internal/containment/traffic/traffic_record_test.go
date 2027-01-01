package traffic

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	mproxy "github.com/lqqyt2423/go-mitmproxy/proxy"
)

// waitFor polls until ready holds. Its deadline only matters when a test fails.
func waitFor(t *testing.T, what string, ready func() bool) {
	t.Helper()
	for deadline := time.Now().Add(10 * time.Second); !ready(); time.Sleep(time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("gave up waiting for %s", what)
		}
	}
}

// waitInside waits until n goroutines are inside a method of Traffic. Nothing else shows
// that they wait there for a lock the test holds.
func waitInside(t *testing.T, method string, n int) {
	t.Helper()
	buf := make([]byte, 1<<20)
	waitFor(t, fmt.Sprintf("%d goroutines in %s", n, method), func() bool {
		stacks := buf[:runtime.Stack(buf, true)]
		return bytes.Count(stacks, []byte("(*Traffic)."+method+"(")) >= n
	})
}

// queuedExchanges returns how many exchanges record() has handed to the writer so far.
func queuedExchanges(tr *Traffic) uint64 {
	tr.recQ.mu.Lock()
	defer tr.recQ.mu.Unlock()
	return tr.recQ.enqSeq
}

// recordTogether records the flows as one batch: the writer is kept busy with an
// exchange of its own until all of them are queued.
func recordTogether(t *testing.T, tr *Traffic, flows ...*mproxy.Flow) {
	t.Helper()
	var wg sync.WaitGroup
	tr.wmu.Lock()
	unlock := sync.OnceFunc(tr.wmu.Unlock)
	defer unlock()
	enqueue := func(f *mproxy.Flow) {
		next := queuedExchanges(tr) + 1
		wg.Go(func() { tr.record(f) })
		waitFor(t, "an exchange to be queued", func() bool { return queuedExchanges(tr) == next })
	}
	enqueue(newFlow("opener.example.test", "GET", "/", nil, nil))
	waitFor(t, "the writer to take the first exchange", func() bool {
		tr.recQ.mu.Lock()
		defer tr.recQ.mu.Unlock()
		return len(tr.recQ.items) == 0
	})
	for _, f := range flows {
		enqueue(f)
	}
	unlock()
	wg.Wait()
}

// rejectURLs makes the index refuse every exchange whose URL ends in suffix.
func rejectURLs(t *testing.T, tr *Traffic, suffix string) {
	t.Helper()
	if _, err := tr.DB().Exec(`CREATE TRIGGER reject_exchange BEFORE INSERT ON exchanges
WHEN NEW.url LIKE '%` + suffix + `' BEGIN SELECT RAISE(ABORT, 'rejected by the test'); END`); err != nil {
		t.Fatal(err)
	}
}

func captureLog(t *testing.T) *lockedLog {
	t.Helper()
	captured := new(lockedLog)
	previous := log.Writer()
	log.SetOutput(captured)
	t.Cleanup(func() { log.SetOutput(previous) })
	return captured
}

// spilledBody returns a body too large for the index, and the hash it is stored under.
func spilledBody(marker string) (body []byte, hash string) {
	body = append([]byte(marker), bytes.Repeat([]byte("0123456789abcdef"), maxInlineBody/16+1)...)
	sum := sha256.Sum256(body)
	return body, hex.EncodeToString(sum[:])
}

func assertBlob(t *testing.T, tr *Traffic, hash string, want []byte) {
	t.Helper()
	got, _, err := tr.BlobRange(hash, 0, 0)
	if err != nil {
		t.Fatalf("read the stored body: %v", err)
	}
	if !bytes.Equal(got, want) {
		t.Fatalf("stored body has %d of %d bytes, or differs", len(got), len(want))
	}
}

// TestRecordReturnsOnlyOnceCommitted: go-mitmproxy answers the client when
// record() returns. An exchange the client has seen must survive a crash, so it
// has to be committed by then.
func TestRecordReturnsOnlyOnceCommitted(t *testing.T) {
	tr, _ := openTraffic(t)
	tr.wmu.Lock() // nothing can be committed for now
	unlock := sync.OnceFunc(tr.wmu.Unlock)
	defer unlock()
	returned := make(chan struct{})
	go func() {
		defer close(returned)
		tr.record(newFlow("commit.example.test", "GET", "/", nil, []byte("body")))
	}()
	waitFor(t, "the exchange to be queued", func() bool { return queuedExchanges(tr) == 1 })
	select {
	case <-returned:
		t.Fatal("record() returned before its exchange was committed")
	case <-time.After(50 * time.Millisecond):
	}
	unlock()
	<-returned
	var n int
	if err := tr.db.QueryRow(`SELECT COUNT(*) FROM exchanges`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("%d exchanges stored when record() returned (err=%v), want 1", n, err)
	}
}

// TestFailedBatchLosesOnlyTheRejectedExchange: exchanges recorded at the same time
// share a transaction, but one that cannot be stored must not take the others with it.
func TestFailedBatchLosesOnlyTheRejectedExchange(t *testing.T) {
	tr, _ := openTraffic(t)
	const host = "batch.example.test"
	rejectURLs(t, tr, "/rejected")
	recordTogether(t, tr,
		newFlow(host, "GET", "/before", nil, []byte("before")),
		newFlow(host, "GET", "/rejected", nil, []byte("rejected")),
		newFlow(host, "GET", "/after", nil, []byte("after")))

	rows, err := tr.Search(host, 0, 10)
	if err != nil {
		t.Fatal(err)
	}
	stored := map[string]bool{}
	for _, r := range rows {
		stored[strings.TrimPrefix(r.URL, "http://"+host)] = true
	}
	if len(rows) != 2 || !stored["/before"] || !stored["/after"] {
		t.Fatalf("stored %v, want /before and /after", stored)
	}
}

// TestLostExchangesAreLoggedOnceWithTheirURL: the log is the only trace of an
// exchange that could not be stored, and it must not name one that was.
func TestLostExchangesAreLoggedOnceWithTheirURL(t *testing.T) {
	const host = "lost.example.test"
	flows := func() []*mproxy.Flow {
		return []*mproxy.Flow{
			newFlow(host, "GET", "/one", nil, []byte("one")),
			newFlow(host, "GET", "/two", nil, []byte("two")),
			newFlow(host, "GET", "/three", nil, []byte("three")),
		}
	}
	for _, tc := range []struct {
		name   string
		record func(t *testing.T, tr *Traffic)
		lost   []string
	}{
		{"one of a batch is rejected", func(t *testing.T, tr *Traffic) {
			rejectURLs(t, tr, "/two")
			recordTogether(t, tr, flows()...)
		}, []string{"/two"}},
		{"the index cannot be opened", func(t *testing.T, tr *Traffic) {
			tr.wmu.Lock()
			tr.closeWriterConnLocked()
			tr.db.Close()
			tr.wmu.Unlock()
			recordTogether(t, tr, flows()...)
		}, []string{"/one", "/two", "/three"}},
		{"the store is closed", func(t *testing.T, tr *Traffic) {
			if err := tr.Close(); err != nil {
				t.Fatal(err)
			}
			for _, f := range flows() {
				tr.record(f)
			}
		}, []string{"/one", "/two", "/three"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			tr, _ := openTraffic(t)
			captured := captureLog(t)
			tc.record(t, tr)
			lost := map[string]bool{}
			for _, path := range tc.lost {
				lost[path] = true
			}
			for _, path := range []string{"/one", "/two", "/three"} {
				want := 0
				if lost[path] {
					want = 1
				}
				if got := strings.Count(captured.String(), "http://"+host+path+" "); got != want {
					t.Errorf("%s is logged %d times, want %d:\n%s", path, got, want, captured.String())
				}
			}
		})
	}
}

// TestReadersDoNotWaitForAQueuedExchange: deleting a task holds the write lock until
// PostgreSQL is done. Traffic recorded meanwhile has to wait; reading must not.
func TestReadersDoNotWaitForAQueuedExchange(t *testing.T) {
	tr, _ := openTraffic(t)
	const host = "readers.example.test"
	tr.record(newFlow(host, "GET", "/1", nil, []byte("one")))
	id := onlyExchangeID(t, tr)
	stage, err := tr.StageDeleteHostsExact([]string{"deleted.example.test"})
	if err != nil {
		t.Fatal(err)
	}
	var recorder sync.WaitGroup
	defer recorder.Wait()
	defer stage.Rollback() //nolint:errcheck // only lets the recorder go on
	recorder.Go(func() { tr.record(newFlow(host, "GET", "/2", nil, []byte("two"))) })
	waitFor(t, "the exchange to be queued", func() bool { return queuedExchanges(tr) == 2 })

	for _, reader := range []struct {
		name string
		read func() error
	}{
		{"Count", func() error { _, err := tr.Count(); return err }},
		{"Hosts", func() error { _, err := tr.Hosts(); return err }},
		{"Search", func() error { _, err := tr.Search(host, 0, 10); return err }},
		{"Get", func() error { _, _, err := tr.Get(id); return err }},
		{"Page", func() error { _, _, err := tr.Page(PageQuery{RespMin: -1, RespMax: -1}, 0, 10); return err }},
		{"query", func() error { _, err := tr.query(host, "", "", 0, 10); return err }},
		{"DB", func() error { return tr.DB().Ping() }},
	} {
		done := make(chan error, 1)
		go func() { done <- reader.read() }()
		select {
		case err := <-done:
			if err != nil {
				t.Errorf("%s: %v", reader.name, err)
			}
		case <-time.After(5 * time.Second):
			t.Fatalf("%s waits for an exchange that cannot be stored yet", reader.name)
		}
	}
}

// TestSameBodyRecordedTwiceAtOnceIsStoredWhole: identical bodies share one file. An
// exchange must not be committed while that file is only half there, because a crash
// at that moment would leave it so for good.
func TestSameBodyRecordedTwiceAtOnceIsStoredWhole(t *testing.T) {
	tr, _ := openTraffic(t)
	const host = "same.example.test"
	body, hash := spilledBody("same body")

	halfWritten, goOn := make(chan struct{}), make(chan struct{})
	write := writeBlobData
	t.Cleanup(func() { writeBlobData = write })
	var writes atomic.Int32
	writeBlobData = func(f *os.File, b []byte) (int, error) {
		if writes.Add(1) > 1 {
			return write(f, b)
		}
		n, err := write(f, b[:len(b)/2])
		if err != nil {
			return n, err
		}
		close(halfWritten)
		<-goOn
		m, err := write(f, b[n:])
		return n + m, err
	}

	var first sync.WaitGroup
	first.Go(func() { tr.record(newFlow(host, "GET", "/first", nil, body, withRespType("text/plain"))) })
	finishFirst := sync.OnceFunc(func() { close(goOn); first.Wait() })
	defer finishFirst()
	<-halfWritten
	tr.record(newFlow(host, "GET", "/second", nil, body, withRespType("text/plain")))

	rows, err := tr.Search(host, 0, 10)
	if err != nil || len(rows) != 1 || !strings.HasSuffix(rows[0].URL, "/second") {
		t.Fatalf("stored so far: %+v (err=%v), want only /second", rows, err)
	}
	assertBlob(t, tr, hash, body)

	finishFirst()
	if n, err := tr.Count(); err != nil || n != 2 {
		t.Fatalf("%d exchanges stored (err=%v), want 2", n, err)
	}
	assertBlob(t, tr, hash, body)
}

// TestRecordReplacesBlobCutShort: a crash may have left only a part of a body under
// its hash. Recording that body again must not settle for the part.
func TestRecordReplacesBlobCutShort(t *testing.T) {
	tr, dir := openTraffic(t)
	body, hash := spilledBody("cut short")
	bucket := filepath.Join(dir, "_blobs", "sha256", hash[:2])
	if err := os.MkdirAll(bucket, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(bucket, hash+".bin"), body[:1000], 0o644); err != nil {
		t.Fatal(err)
	}
	tr.record(newFlow("cut.example.test", "GET", "/", nil, body, withRespType("text/plain")))
	if n, err := tr.Count(); err != nil || n != 1 {
		t.Fatalf("%d exchanges stored (err=%v), want 1", n, err)
	}
	assertBlob(t, tr, hash, body)
}

// TestFinishedBlobWaitsForTheCollector: gcBlobs removes the buckets it finds empty. A
// body that moved into one at that moment would be lost, so the move has to wait.
func TestFinishedBlobWaitsForTheCollector(t *testing.T) {
	tr, dir := openTraffic(t)
	body, hash := spilledBody("waits")
	blob := filepath.Join(dir, "_blobs", "sha256", hash[:2], hash+".bin")

	tr.blobReadMu.Lock() // what gcBlobs holds while it sweeps
	unlock := sync.OnceFunc(tr.blobReadMu.Unlock)
	var recorder sync.WaitGroup
	defer recorder.Wait()
	defer unlock()
	recorder.Go(func() {
		tr.record(newFlow("waits.example.test", "GET", "/", nil, body, withRespType("text/plain")))
	})
	waitFor(t, "the body to be written", func() bool {
		unfinished, _ := filepath.Glob(filepath.Join(dir, "_blobs", "tmp", hash+".*"))
		if len(unfinished) != 1 {
			return false
		}
		st, err := os.Stat(unfinished[0])
		return err == nil && st.Size() == int64(len(body))
	})
	time.Sleep(20 * time.Millisecond)
	if _, err := os.Stat(blob); !os.IsNotExist(err) {
		t.Fatalf("the body moved into its bucket during a sweep (stat: %v)", err)
	}
	os.Remove(filepath.Dir(blob)) // what gcBlobs does with an empty bucket
	unlock()
	recorder.Wait()
	assertBlob(t, tr, hash, body)
}
