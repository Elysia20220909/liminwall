package intercept

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Elysia20220909/liminwall/internal/core/db"
)

type fakeJudgeStore struct {
	mu             sync.Mutex
	settings       map[string]string
	settingsReads  atomic.Int64
	settingsWrites atomic.Int64
	failWriteKey   string
	// onRead and onWritten, when set, run without mu held, once the value has been looked up or
	// stored and before the statement returns. An error from onRead fails that read.
	onRead    func(key string) error
	onWritten func(key string)
}

func (s *fakeJudgeStore) hookReads(f func(key string) error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.onRead = f
}

// failReads makes the reads of these keys fail, and only those.
func (s *fakeJudgeStore) failReads(keys ...string) {
	s.hookReads(func(key string) error {
		if slices.Contains(keys, key) {
			return errors.New("injected read failure for " + key)
		}
		return nil
	})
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
		if s.store.failWriteKey != "" && s.store.failWriteKey == key {
			s.store.mu.Unlock()
			return nil, fmt.Errorf("injected write failure for %s", key)
		}
		if s.store.settings == nil {
			s.store.settings = map[string]string{}
		}
		s.store.settings[key] = val
		onWritten := s.store.onWritten
		s.store.mu.Unlock()
		if onWritten != nil {
			onWritten(key)
		}
	}
	return driver.RowsAffected(1), nil
}

func (s *fakeJudgeStmt) Query(args []driver.Value) (driver.Rows, error) {
	if strings.Contains(s.query, "FROM settings") && len(args) >= 1 {
		key, _ := args[0].(string)
		s.store.settingsReads.Add(1)
		s.store.mu.Lock()
		val, ok := s.store.settings[key]
		onRead := s.store.onRead
		s.store.mu.Unlock()
		if onRead != nil {
			if err := onRead(key); err != nil {
				return nil, err
			}
		}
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
	for range 50 {
		var wg sync.WaitGroup
		for g := range 6 {
			wg.Add(1)
			go func(id int) {
				defer wg.Done()
				for n := range 5 {
					switch (id + n) % 4 {
					case 0:
						_, _ = ic.Judge(context.Background(), "Bash", []byte(`{"command":"echo hi"}`))
					case 1:
						_ = ic.SetJudgeConfig(JudgeConfig{Enabled: n%2 == 0, ProfileID: int64(id + 1)})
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
		// Whatever the order was, the configuration in use must be the one a new process would load.
		wantJudgeConfig(t, "after concurrent saves and loads", ic.GetJudgeConfig(), New(ic.db).GetJudgeConfig())
	}
}

// customJudgeSettings are stored settings none of which is the default, and customJudgeConfig is
// the configuration they stand for.
func customJudgeSettings() map[string]string {
	return map[string]string{
		settingJudgeEnabled:          "true",
		settingJudgeProfileID:        "7",
		settingJudgePrompt:           "custom prompt",
		settingJudgeTimeoutSecs:      "45",
		settingJudgeFailAction:       "deny",
		settingJudgeAskTimeoutSecs:   "90",
		settingJudgeAskTimeoutAction: "allow",
	}
}

var customJudgeConfig = JudgeConfig{
	Enabled:           true,
	ProfileID:         7,
	Prompt:            "custom prompt",
	TimeoutSeconds:    45,
	FailAction:        "deny",
	AskTimeoutSeconds: 90,
	AskTimeoutAction:  "allow",
}

func wantJudgeConfig(t *testing.T, when string, got, want JudgeConfig) {
	t.Helper()
	if got == want {
		return
	}
	for _, c := range []*JudgeConfig{&got, &want} {
		if c.Prompt == DefaultJudgePrompt {
			c.Prompt = "(default)"
		}
	}
	t.Fatalf("config %s:\n got %+v\nwant %+v", when, got, want)
}

func TestJudgeFailedReadIsNotCached(t *testing.T) {
	for key := range customJudgeSettings() {
		t.Run(key, func(t *testing.T) {
			store := &fakeJudgeStore{settings: customJudgeSettings()}
			ic := New(newFakeJudgeDB(t, store))
			store.failReads(key)
			ic.GetJudgeConfig()
			store.failReads()
			wantJudgeConfig(t, "once the setting can be read again", ic.GetJudgeConfig(), customJudgeConfig)
		})
	}
}

// A setting that cannot be read gets its default, and the others keep their stored values: a fault
// in reading the prompt must not switch the judge off.
func TestJudgeFailedReadDefaultsOnlyThatSetting(t *testing.T) {
	for key, setDefault := range map[string]func(*JudgeConfig){
		settingJudgeEnabled:          func(c *JudgeConfig) { c.Enabled = false },
		settingJudgeProfileID:        func(c *JudgeConfig) { c.ProfileID = 0 },
		settingJudgePrompt:           func(c *JudgeConfig) { c.Prompt = DefaultJudgePrompt },
		settingJudgeTimeoutSecs:      func(c *JudgeConfig) { c.TimeoutSeconds = defaultJudgeTimeoutSecs },
		settingJudgeFailAction:       func(c *JudgeConfig) { c.FailAction = defaultJudgeFailAction },
		settingJudgeAskTimeoutSecs:   func(c *JudgeConfig) { c.AskTimeoutSeconds = defaultJudgeAskTimeoutSecs },
		settingJudgeAskTimeoutAction: func(c *JudgeConfig) { c.AskTimeoutAction = defaultJudgeAskTimeoutAction },
	} {
		t.Run(key, func(t *testing.T) {
			store := &fakeJudgeStore{settings: customJudgeSettings()}
			ic := New(newFakeJudgeDB(t, store))
			store.failReads(key)
			want := customJudgeConfig
			setDefault(&want)
			wantJudgeConfig(t, "while the setting cannot be read", ic.GetJudgeConfig(), want)
		})
	}
}

func TestJudgeInvalidStoredValuesGetDefaults(t *testing.T) {
	const tooLarge = "99999999999999999999"
	for _, tc := range []struct {
		key, stored string
		want        func(*JudgeConfig)
	}{
		{settingJudgeEnabled, "1", func(c *JudgeConfig) { c.Enabled = true }},
		{settingJudgeEnabled, "yes", func(*JudgeConfig) {}},
		{settingJudgeProfileID, " 12 ", func(c *JudgeConfig) { c.ProfileID = 12 }},
		{settingJudgeProfileID, tooLarge, func(*JudgeConfig) {}},
		{settingJudgePrompt, " \n", func(*JudgeConfig) {}},
		{settingJudgePrompt, " kept as stored ", func(c *JudgeConfig) { c.Prompt = " kept as stored " }},
		{settingJudgeTimeoutSecs, "-3", func(*JudgeConfig) {}},
		{settingJudgeTimeoutSecs, tooLarge, func(*JudgeConfig) {}},
		{settingJudgeFailAction, " deny ", func(c *JudgeConfig) { c.FailAction = "deny" }},
		{settingJudgeFailAction, "DENY", func(*JudgeConfig) {}},
		{settingJudgeAskTimeoutSecs, "soon", func(*JudgeConfig) {}},
		{settingJudgeAskTimeoutAction, "ask", func(*JudgeConfig) {}},
	} {
		t.Run(tc.key+"="+tc.stored, func(t *testing.T) {
			store := &fakeJudgeStore{settings: map[string]string{tc.key: tc.stored}}
			want := JudgeConfig{
				Prompt:            DefaultJudgePrompt,
				TimeoutSeconds:    defaultJudgeTimeoutSecs,
				FailAction:        defaultJudgeFailAction,
				AskTimeoutSeconds: defaultJudgeAskTimeoutSecs,
				AskTimeoutAction:  defaultJudgeAskTimeoutAction,
			}
			tc.want(&want)
			wantJudgeConfig(t, "loaded", New(newFakeJudgeDB(t, store)).GetJudgeConfig(), want)
		})
	}
}

// A save that fails because the database is down stores nothing, so the judge has to work as
// before once the database is back, even if a call came in during the outage.
func TestJudgeFailedSaveDuringOutageLeavesStoredConfigInUse(t *testing.T) {
	store := &fakeJudgeStore{settings: customJudgeSettings()}
	ic := New(newFakeJudgeDB(t, store))
	wantJudgeConfig(t, "before the outage", ic.GetJudgeConfig(), customJudgeConfig)

	store.hookReads(func(string) error { return errors.New("connection refused") })
	store.mu.Lock()
	store.failWriteKey = settingJudgeEnabled // the first key a save writes
	store.mu.Unlock()
	if err := ic.SetJudgeConfig(JudgeConfig{Enabled: false}); err == nil {
		t.Fatal("the save must report the outage")
	}
	ic.GetJudgeConfig()
	store.hookReads(nil)

	wantJudgeConfig(t, "after the outage", ic.GetJudgeConfig(), customJudgeConfig)
}

// inBackground runs f in a goroutine and delivers its result on the channel.
func inBackground(f func() error) <-chan error {
	done := make(chan error, 1)
	go func() { done <- f() }()
	return done
}

func waitFor(t *testing.T, done <-chan error, what string) {
	t.Helper()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("%s: %v", what, err)
		}
	case <-time.After(10 * time.Second):
		t.Fatalf("timed out waiting for %s", what)
	}
}

// pauseOnce returns a function that blocks the first time it is called with key. reached is closed
// when that happens, and release lets the caller go on.
func pauseOnce(t *testing.T, key string) (pause func(string), reached chan error, release func()) {
	t.Helper()
	reached = make(chan error)
	gate := make(chan struct{})
	release = sync.OnceFunc(func() { close(gate) })
	t.Cleanup(release)
	var paused atomic.Bool
	pause = func(k string) {
		if k == key && paused.CompareAndSwap(false, true) {
			close(reached)
			<-gate
		}
	}
	return pause, reached, release
}

func TestJudgeLoadInFlightDoesNotReplaceNewerSave(t *testing.T) {
	store := &fakeJudgeStore{settings: map[string]string{settingJudgeEnabled: "false"}}
	ic := New(newFakeJudgeDB(t, store))
	pause, reached, release := pauseOnce(t, settingJudgeEnabled)
	store.hookReads(func(key string) error { pause(key); return nil })

	load := inBackground(func() error { ic.GetJudgeConfig(); return nil })
	waitFor(t, reached, "the load to read the old value")
	save := inBackground(func() error { return ic.SetJudgeConfig(customJudgeConfig) })
	waitFor(t, save, "the save to finish while the load is still reading")
	release()
	waitFor(t, load, "the load to finish")

	wantJudgeConfig(t, "after the save", ic.GetJudgeConfig(), customJudgeConfig)
}

// A call between two writes of a save sees a mix of old and new settings, which must not stay.
func TestJudgeLoadDuringSaveDoesNotOutliveIt(t *testing.T) {
	store := &fakeJudgeStore{settings: map[string]string{}}
	ic := New(newFakeJudgeDB(t, store))
	store.onWritten = func(string) { ic.GetJudgeConfig() }
	if err := ic.SetJudgeConfig(customJudgeConfig); err != nil {
		t.Fatalf("SetJudgeConfig: %v", err)
	}
	wantJudgeConfig(t, "after the save", ic.GetJudgeConfig(), customJudgeConfig)
}

// The first save has written everything and is about to return when a second save runs. The
// database now holds the second one, so that is the one to use.
func TestJudgeOverlappingSavesUseStoredConfig(t *testing.T) {
	store := &fakeJudgeStore{settings: map[string]string{}}
	ic := New(newFakeJudgeDB(t, store))
	pause, reached, release := pauseOnce(t, settingJudgeAskTimeoutAction) // the last key a save writes
	store.onWritten = pause

	first := inBackground(func() error { return ic.SetJudgeConfig(JudgeConfig{Enabled: false}) })
	waitFor(t, reached, "the first save to write its last setting")
	second := inBackground(func() error { return ic.SetJudgeConfig(customJudgeConfig) })
	waitFor(t, second, "the second save")
	release()
	waitFor(t, first, "the first save")

	wantJudgeConfig(t, "after both saves", ic.GetJudgeConfig(), customJudgeConfig)
}

func TestJudgeSlowReadDoesNotHoldUpOtherCalls(t *testing.T) {
	store := &fakeJudgeStore{settings: customJudgeSettings()}
	ic := New(newFakeJudgeDB(t, store))
	pause, reached, release := pauseOnce(t, settingJudgePrompt)
	store.hookReads(func(key string) error { pause(key); return nil })
	load := func() error { ic.GetJudgeConfig(); return nil }

	slow := inBackground(load)
	waitFor(t, reached, "the first call to start reading")
	waitFor(t, inBackground(load), "a second call while the first one's read hangs")
	release()
	waitFor(t, slow, "the first call")
}

// Invalidate promises a reload from the database, also for a load that has already begun.
func TestJudgeInvalidateDropsLoadInFlight(t *testing.T) {
	store := &fakeJudgeStore{settings: map[string]string{settingJudgeEnabled: "false"}}
	ic := New(newFakeJudgeDB(t, store))
	pause, reached, release := pauseOnce(t, settingJudgeEnabled)
	store.hookReads(func(key string) error { pause(key); return nil })

	ic.Invalidate() // the load starts from a cache that was emptied before, as the next one will be
	load := inBackground(func() error { ic.GetJudgeConfig(); return nil })
	waitFor(t, reached, "the load to read the old value")
	store.mu.Lock()
	store.settings[settingJudgeEnabled] = "true"
	store.mu.Unlock()
	ic.Invalidate()
	release()
	waitFor(t, load, "the load to finish")

	if !ic.GetJudgeConfig().Enabled {
		t.Fatal("the value read before Invalidate is still in use")
	}
}
