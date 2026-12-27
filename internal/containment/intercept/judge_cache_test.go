package intercept

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"fmt"
	"io"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/Elysia20220909/liminwall/internal/core/db"
)

type fakeJudgeStore struct {
	mu             sync.Mutex
	settings       map[string]string
	settingsReads  atomic.Int64
	settingsWrites atomic.Int64
	failWriteKey   string
}

func newFakeJudgeDB(t *testing.T, store *fakeJudgeStore) *db.DB {
	t.Helper()
	sqlDB := sql.OpenDB(&fakeJudgeConnector{store: store})
	t.Cleanup(func() { _ = sqlDB.Close() })
	return &db.DB{DB: sqlDB}
}

type fakeJudgeConnector struct{ store *fakeJudgeStore }

func (c *fakeJudgeConnector) Connect(context.Context) (driver.Conn, error) {
	return &fakeJudgeConn{store: c.store}, nil
}
func (c *fakeJudgeConnector) Driver() driver.Driver { return fakeJudgeDriver{} }

type fakeJudgeDriver struct{}

func (fakeJudgeDriver) Open(string) (driver.Conn, error) { return nil, fmt.Errorf("use connector") }

type fakeJudgeConn struct{ store *fakeJudgeStore }

func (c *fakeJudgeConn) Prepare(query string) (driver.Stmt, error) {
	return &fakeJudgeStmt{store: c.store, query: query}, nil
}
func (c *fakeJudgeConn) Close() error              { return nil }
func (c *fakeJudgeConn) Begin() (driver.Tx, error) { return fakeJudgeTx{}, nil }

type fakeJudgeTx struct{}

func (fakeJudgeTx) Commit() error   { return nil }
func (fakeJudgeTx) Rollback() error { return nil }

type fakeJudgeStmt struct {
	store *fakeJudgeStore
	query string
}

func (s *fakeJudgeStmt) Close() error  { return nil }
func (s *fakeJudgeStmt) NumInput() int { return -1 }

func (s *fakeJudgeStmt) Exec(args []driver.Value) (driver.Result, error) {
	if strings.Contains(s.query, "INTO settings") && len(args) >= 2 {
		key, _ := args[0].(string)
		val, _ := args[1].(string)
		s.store.settingsWrites.Add(1)
		s.store.mu.Lock()
		defer s.store.mu.Unlock()
		if s.store.failWriteKey != "" && s.store.failWriteKey == key {
			return nil, fmt.Errorf("injected write failure for %s", key)
		}
		if s.store.settings == nil {
			s.store.settings = map[string]string{}
		}
		s.store.settings[key] = val
	}
	return driver.RowsAffected(1), nil
}

func (s *fakeJudgeStmt) Query(args []driver.Value) (driver.Rows, error) {
	if strings.Contains(s.query, "FROM settings") && len(args) >= 1 {
		key, _ := args[0].(string)
		s.store.settingsReads.Add(1)
		s.store.mu.Lock()
		val, ok := s.store.settings[key]
		s.store.mu.Unlock()
		if !ok {
			return &fakeJudgeRows{cols: []string{"value"}}, nil
		}
		return &fakeJudgeRows{cols: []string{"value"}, rows: [][]driver.Value{{val}}}, nil
	}
	return nil, fmt.Errorf("unexpected query: %s", s.query)
}

type fakeJudgeRows struct {
	cols []string
	rows [][]driver.Value
	idx  int
}

func (r *fakeJudgeRows) Columns() []string { return r.cols }
func (r *fakeJudgeRows) Close() error      { return nil }
func (r *fakeJudgeRows) Next(dest []driver.Value) error {
	if r.idx >= len(r.rows) {
		return io.EOF
	}
	copy(dest, r.rows[r.idx])
	r.idx++
	return nil
}

func TestJudgeNilReviewerZeroDBQueries(t *testing.T) {
	store := &fakeJudgeStore{settings: map[string]string{settingJudgeEnabled: "true"}}
	ic := New(newFakeJudgeDB(t, store))
	for range 50 {
		if _, judged := ic.Judge(context.Background(), "Bash", []byte(`{"command":"ls"}`)); judged {
			t.Fatal("expected Judge to return false when reviewer is nil")
		}
	}
	if reads := store.settingsReads.Load(); reads != 0 {
		t.Fatalf("Judge with nil reviewer performed %d DB reads, want 0", reads)
	}
}

func TestJudgeDisabledConfigCachedZeroDBQueries(t *testing.T) {
	store := &fakeJudgeStore{settings: map[string]string{settingJudgeEnabled: "false"}}
	ic := New(newFakeJudgeDB(t, store))
	ic.SetReviewer(func(context.Context, int64, string, ReviewInput) (Decision, error) {
		t.Fatal("reviewer must not run when judge is disabled")
		return Decision{}, nil
	})
	// Prime via SetJudgeConfig (or first load).
	if err := ic.SetJudgeConfig(JudgeConfig{Enabled: false}); err != nil {
		t.Fatalf("SetJudgeConfig: %v", err)
	}
	before := store.settingsReads.Load()
	for range 50 {
		if _, judged := ic.Judge(context.Background(), "Bash", []byte(`{"command":"ls"}`)); judged {
			t.Fatal("expected Judge to return false when disabled")
		}
	}
	if reads := store.settingsReads.Load() - before; reads != 0 {
		t.Fatalf("Judge with disabled cached config performed %d DB reads, want 0", reads)
	}

	// Cold cache load: at most one initial batch of reads, then 0 for subsequent calls.
	ic.Invalidate()
	if _, judged := ic.Judge(context.Background(), "Bash", []byte(`{"command":"ls"}`)); judged {
		t.Fatal("expected Judge to return false after Invalidate when DB says false")
	}
	afterCold := store.settingsReads.Load()
	for range 50 {
		if _, judged := ic.Judge(context.Background(), "Bash", []byte(`{"command":"ls"}`)); judged {
			t.Fatal("expected Judge to remain false")
		}
	}
	if reads := store.settingsReads.Load() - afterCold; reads != 0 {
		t.Fatalf("Judge after cold cache population performed %d DB reads, want 0", reads)
	}
}

func TestJudgeSetConfigAndInvalidateImmediateAndNormalized(t *testing.T) {
	store := &fakeJudgeStore{settings: map[string]string{}}
	ic := New(newFakeJudgeDB(t, store))
	var calls atomic.Int64
	ic.SetReviewer(func(ctx context.Context, profileID int64, prompt string, input ReviewInput) (Decision, error) {
		calls.Add(1)
		return Decision{Action: "allow", Message: "ok"}, nil
	})

	// Enable via SetJudgeConfig with zero/invalid fields -> normalized immediately in cache.
	if err := ic.SetJudgeConfig(JudgeConfig{
		Enabled:           true,
		ProfileID:         7,
		Prompt:            "   ",
		TimeoutSeconds:    0,
		FailAction:        "bogus",
		AskTimeoutSeconds: -5,
		AskTimeoutAction:  "invalid",
	}); err != nil {
		t.Fatalf("SetJudgeConfig: %v", err)
	}
	gotCached := ic.GetJudgeConfig()
	if !gotCached.Enabled || gotCached.ProfileID != 7 || gotCached.Prompt != DefaultJudgePrompt ||
		gotCached.TimeoutSeconds != defaultJudgeTimeoutSecs || gotCached.FailAction != defaultJudgeFailAction ||
		gotCached.AskTimeoutSeconds != defaultJudgeAskTimeoutSecs || gotCached.AskTimeoutAction != defaultJudgeAskTimeoutAction {
		t.Fatalf("cached normalized config mismatch: %+v", gotCached)
	}
	// Reload from DB after Invalidate must match normalized cached value identically.
	ic.Invalidate()
	gotDB := ic.GetJudgeConfig()
	if gotCached != gotDB {
		t.Fatalf("cached config != DB config:\ncached=%+v\ndb    =%+v", gotCached, gotDB)
	}

	// Judge must run when enabled.
	if dec, ok := ic.Judge(context.Background(), "Bash", []byte(`{"command":"ls"}`)); !ok || dec.Action != "allow" {
		t.Fatalf("Judge when enabled = (%+v, %v), want allow/true", dec, ok)
	}
	if calls.Load() != 1 {
		t.Fatalf("reviewer calls = %d, want 1", calls.Load())
	}

	// Disable via SetJudgeConfig -> immediate reflection with 0 DB reads.
	if err := ic.SetJudgeConfig(JudgeConfig{Enabled: false}); err != nil {
		t.Fatalf("SetJudgeConfig(false): %v", err)
	}
	before := store.settingsReads.Load()
	if _, ok := ic.Judge(context.Background(), "Bash", []byte(`{"command":"ls"}`)); ok {
		t.Fatal("Judge ran after SetJudgeConfig(Enabled: false)")
	}
	if store.settingsReads.Load() != before {
		t.Fatal("expected 0 DB reads after SetJudgeConfig(false)")
	}

	// Partial write failure invalidates cache instead of leaving stale state.
	store.mu.Lock()
	store.failWriteKey = settingJudgeFailAction
	store.mu.Unlock()
	if err := ic.SetJudgeConfig(JudgeConfig{Enabled: true}); err == nil {
		t.Fatal("expected injected write error")
	}
	store.mu.Lock()
	store.failWriteKey = ""
	store.mu.Unlock()
	// Because settingJudgeEnabled was written before failure, cache must have been invalidated and reload from DB.
	if !ic.GetJudgeConfig().Enabled {
		t.Fatal("cache was not invalidated after partial SetJudgeConfig failure")
	}
}

func TestJudgeConcurrentSetAndReadRace(t *testing.T) {
	store := &fakeJudgeStore{settings: map[string]string{settingJudgeEnabled: "false"}}
	ic := New(newFakeJudgeDB(t, store))
	rv := func(context.Context, int64, string, ReviewInput) (Decision, error) {
		return Decision{Action: "allow"}, nil
	}
	var wg sync.WaitGroup
	for g := range 6 {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for n := range 40 {
				switch (id + n) % 4 {
				case 0:
					_, _ = ic.Judge(context.Background(), "Bash", []byte(`{"command":"echo hi"}`))
				case 1:
					_ = ic.SetJudgeConfig(JudgeConfig{Enabled: n%2 == 0})
				case 2:
					if n%2 == 0 {
						ic.SetReviewer(rv)
					} else {
						ic.SetReviewer(nil)
					}
				case 3:
					ic.Invalidate()
					_ = ic.GetJudgeConfig()
				}
			}
		}(g)
	}
	wg.Wait()
}
