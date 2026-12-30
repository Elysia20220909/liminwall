package db

import (
	"cmp"
	"database/sql"
	"database/sql/driver"
	"fmt"
	"regexp"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

const crossingIPA, crossingIPB = "198.51.100.71", "198.51.100.72"

// lockName is an asset row, by type and domain or address, or an advisory lock.
type lockName struct{ kind, value string }

// crossingUpserts are two upserts that lock the same rows in opposite orders: an upsert also writes
// the root domain, subdomain and IP assets of its host. first is the shared row each one reaches first.
type crossingUpserts struct {
	name    string
	upserts [2]func(*AssetStore) (int64, error)
	first   [2]lockName
}

func crossingUpsertCases(label string) []crossingUpserts {
	root := label + ".example"
	return []crossingUpserts{
		{
			name: "HTTP and SSH service on one host",
			upserts: [2]func(*AssetStore) (int64, error){
				func(s *AssetStore) (int64, error) {
					return s.UpsertHTTPService(UpsertHTTPServiceReq{URL: "https://www." + root, IP: crossingIPA})
				},
				func(s *AssetStore) (int64, error) {
					return s.UpsertOtherService(UpsertOtherServiceReq{Domain: "www." + root, IP: crossingIPA, Port: 22, ServiceName: "ssh"})
				},
			},
			first: [2]lockName{{"root_domain", root}, {"ip", crossingIPA}},
		},
		{
			name: "subdomains with reversed A records",
			upserts: [2]func(*AssetStore) (int64, error){
				func(s *AssetStore) (int64, error) {
					return s.UpsertSubdomain(UpsertSubdomainReq{Domain: "a." + root, RecordType: "A", RecordValue: []string{crossingIPA, crossingIPB}})
				},
				func(s *AssetStore) (int64, error) {
					return s.UpsertSubdomain(UpsertSubdomainReq{Domain: "b.other-" + root, RecordType: "A", RecordValue: []string{crossingIPB, crossingIPA}})
				},
			},
			first: [2]lockName{{"ip", crossingIPA}, {"ip", crossingIPB}},
		},
	}
}

// txLocks grants locks to two transactions the way PostgreSQL does: shared or exclusive, held until
// the transaction ends, and refused with 40P01 when the other transaction already waits for this one.
type txLocks struct {
	mu      sync.Mutex
	freed   *sync.Cond
	held    [2]map[lockName]bool // true: exclusive
	waiting [2]bool
	failed  [2]error
	crossed [2]bool // reached the shared row it was meant to stop at
}

func newTxLocks() *txLocks {
	l := &txLocks{held: [2]map[lockName]bool{{}, {}}}
	l.freed = sync.NewCond(&l.mu)
	return l
}

func (l *txLocks) acquire(tx int, name lockName, exclusive bool) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	other := 1 - tx
	for l.failed[tx] == nil {
		otherExclusive, taken := l.held[other][name]
		if !taken || !exclusive && !otherExclusive {
			l.held[tx][name] = exclusive || l.held[tx][name]
			break
		}
		if l.waiting[other] {
			l.failed[tx] = &pgconn.PgError{Severity: "ERROR", Code: "40P01", Message: "deadlock detected"}
			break
		}
		l.waiting[tx] = true
		l.freed.Wait()
		l.waiting[tx] = false
	}
	return l.failed[tx]
}

// end releases the locks of tx. PostgreSQL answers the COMMIT of a failed transaction with a
// rollback, so a failure counts even when the upsert ignored it.
func (l *txLocks) end(tx int) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	clear(l.held[tx])
	l.freed.Broadcast()
	return l.failed[tx]
}

var insertedAssetType = regexp.MustCompile(`INSERT INTO assets\([^)]*\)\s*VALUES \(\s*'(\w+)'`)

// respond answers the statements of one upsert and stops it at a shared row until resume is closed.
func (l *txLocks) respond(tx int, stopAt lockName, resume <-chan struct{}) perfSQLResponder {
	return func(_, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "pg_advisory_xact_lock") {
			return nil, nil, l.acquire(tx, lockName{"advisory", fmt.Sprint(args[0])}, !strings.Contains(query, "_shared"))
		}
		inserted := insertedAssetType.FindStringSubmatch(query)
		if inserted == nil {
			return []string{"company_id"}, nil, nil // no company scope matches
		}
		row := lockName{inserted[1], fmt.Sprint(args[0])}
		err := l.acquire(tx, row, true)
		if row == stopAt {
			l.crossed[tx] = true
			<-resume
		}
		return []string{"id"}, [][]driver.Value{{int64(1)}}, err
	}
}

func TestConcurrentAssetUpsertsDoNotDeadlock(t *testing.T) {
	for _, tc := range crossingUpsertCases("crossing") {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				locks := newTxLocks()
				resume := make(chan struct{})
				var errs [2]error
				var wg sync.WaitGroup
				for tx, upsert := range tc.upserts {
					d, _ := openPerfFakeDB(t, locks.respond(tx, tc.first[tx], resume))
					wg.Go(func() {
						_, err := upsert(d.Assets())
						errs[tx] = cmp.Or(err, locks.end(tx))
					})
				}
				// From here on each upsert holds its first shared row or waits for the other upsert.
				synctest.Wait()
				close(resume)
				wg.Wait()
				for tx, err := range errs {
					if err != nil {
						t.Errorf("upsert %d was rolled back: %v", tx+1, err)
					}
					if !locks.crossed[tx] {
						t.Errorf("upsert %d no longer locks %v, so the two do not cross", tx+1, tc.first[tx])
					}
				}
			})
		})
	}
}

func TestConcurrentAssetUpsertsDoNotDeadlockOnPostgres(t *testing.T) {
	dsn := testDSN(t)
	d, err := Open(dsn)
	if err != nil {
		t.Skipf("postgres unavailable (%v) - skipping", err)
	}
	defer d.Close()

	label := fmt.Sprintf("crossing-%d", time.Now().UnixNano())
	for _, tc := range crossingUpsertCases(label) {
		t.Run(tc.name, func(t *testing.T) {
			defer func() {
				_, _ = d.Exec(`DELETE FROM assets WHERE root_domain LIKE '%'||$1||'.example' OR ip=ANY($2::text[])`,
					label, []string{crossingIPA, crossingIPB})
			}()
			for _, upsert := range tc.upserts {
				if _, err := upsert(d.Assets()); err != nil {
					t.Fatal(err)
				}
			}

			// Hold both shared rows until both upserts are under way, so that they always overlap.
			var holders [2]*sql.Tx
			for i, row := range tc.first {
				holder, err := d.Begin()
				if err != nil {
					t.Fatal(err)
				}
				defer holder.Rollback() //nolint:errcheck
				var id int64
				if err := holder.QueryRow(`SELECT id FROM assets WHERE type=$1 AND $2 IN (domain, ip) FOR UPDATE`, row.kind, row.value).Scan(&id); err != nil {
					t.Fatalf("lock %v: %v", row, err)
				}
				holders[i] = holder
			}
			var pids [2]int
			var done [2]chan error
			for i, upsert := range tc.upserts {
				conn, pid := openSingleConnectionTestDB(t, dsn)
				pids[i], done[i] = pid, make(chan error, 1)
				go func() {
					_, err := upsert(conn.Assets())
					done[i] <- err
				}()
				if err := waitForBackendBlock(d, pid, done[i]); err != nil {
					t.Fatal(err)
				}
			}

			// The first upsert takes its row and goes on to the row the second one starts with.
			if err := holders[0].Commit(); err != nil {
				t.Fatal(err)
			}
			if err := waitForBackendBlock(d, pids[0], done[0]); err != nil {
				t.Fatal(err)
			}
			if err := holders[1].Commit(); err != nil {
				t.Fatal(err)
			}
			for i := range done {
				if err := waitForMutationResult(done[i]); err != nil {
					t.Errorf("upsert %d was rolled back: %v", i+1, err)
				}
			}
		})
	}
}
