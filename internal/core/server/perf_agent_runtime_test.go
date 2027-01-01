package server

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	actool "github.com/Autumn-27/norma/tool"
	"github.com/Elysia20220909/liminwall/internal/ai/agent"
	"github.com/Elysia20220909/liminwall/internal/core/db"
)

func TestWorkerLoopZeroSpinAndEventWakeups(t *testing.T) {
	t.Run("paused_does_not_call_resolver_and_wakes_on_resume", func(t *testing.T) {
		task := &Task{ID: "101", Status: "running", notify: make(chan struct{}, 1)}
		m := &Manager{tasks: map[string]*Task{task.ID: task}}
		e := NewEngine(m)
		e.Pause(task.ID, agent.AbortPausedByUser)

		var resolverCalls atomic.Int64
		resumed := make(chan struct{}, 1)
		e.SetAuthoritativeAgentResolver(func(*Task) (*agent.Planner, *agent.Worker) {
			if resolverCalls.Add(1) == 1 {
				select {
				case resumed <- struct{}{}:
				default:
				}
			}
			return nil, nil
		})

		ctx, cancel := context.WithCancel(context.Background())
		done := make(chan struct{})
		go func() {
			defer close(done)
			e.workerLoop(ctx, task, "work#1")
		}()

		time.Sleep(80 * time.Millisecond)
		if got := resolverCalls.Load(); got != 0 {
			cancel()
			<-done
			t.Fatalf("paused workerLoop called snapshotFor %d times, want 0", got)
		}

		e.Resume(task)
		select {
		case <-resumed:
		case <-time.After(500 * time.Millisecond):
			cancel()
			<-done
			t.Fatal("workerLoop did not wake promptly after Resume")
		}

		cancel()
		select {
		case <-done:
		case <-time.After(500 * time.Millisecond):
			t.Fatal("workerLoop did not exit promptly on ctx cancel")
		}
	})

	t.Run("terminal_does_not_spin_and_wakes_on_revive", func(t *testing.T) {
		task := &Task{ID: "102", Status: "done", notify: make(chan struct{}, 1)}
		m := &Manager{tasks: map[string]*Task{task.ID: task}}
		e := NewEngine(m)

		var resolverCalls atomic.Int64
		woke := make(chan struct{}, 1)
		e.SetAuthoritativeAgentResolver(func(*Task) (*agent.Planner, *agent.Worker) {
			if resolverCalls.Add(1) == 1 {
				select {
				case woke <- struct{}{}:
				default:
				}
			}
			return nil, nil
		})

		ctx, cancel := context.WithCancel(context.Background())
		done := make(chan struct{})
		go func() {
			defer close(done)
			e.workerLoop(ctx, task, "work#1")
		}()

		time.Sleep(80 * time.Millisecond)
		if got := resolverCalls.Load(); got != 0 {
			cancel()
			<-done
			t.Fatalf("terminal workerLoop called snapshotFor %d times, want 0", got)
		}

		// Simulate revive: flip status back to running and wake workers.
		task.updateLifecycle(func(s *taskLifecycleState) { s.Status = "running" })
		task.wakeWorkers()
		select {
		case <-woke:
		case <-time.After(500 * time.Millisecond):
			cancel()
			<-done
			t.Fatal("workerLoop did not wake promptly after terminal revival")
		}

		// While worker==nil, it must not spin: without a wake it asks again only after 1.5s.
		time.Sleep(80 * time.Millisecond)
		if got := resolverCalls.Load(); got != 1 {
			cancel()
			<-done
			t.Fatalf("worker==nil spun %d times, want 1", got)
		}

		// Simulate ApplyLLM waking all workers.
		task.wakeWorkers()
		time.Sleep(30 * time.Millisecond)
		if got := resolverCalls.Load(); got != 2 {
			cancel()
			<-done
			t.Fatalf("expected wakeWorkers to trigger re-check, calls=%d want 2", got)
		}

		cancel()
		<-done
	})

	t.Run("quarantined_task_refuses_resume_and_never_starts", func(t *testing.T) {
		task := &Task{ID: "103", Status: "running", notify: make(chan struct{}, 1)}
		task.quarantined.Store(&taskQuarantine{cause: "test", reason: "isolated"})
		m := &Manager{tasks: map[string]*Task{task.ID: task}}
		e := NewEngine(m)
		e.Pause(task.ID, agent.AbortPausedByUser)

		var resolverCalls atomic.Int64
		e.SetAuthoritativeAgentResolver(func(*Task) (*agent.Planner, *agent.Worker) {
			resolverCalls.Add(1)
			return nil, nil
		})

		ctx, cancel := context.WithCancel(context.Background())
		done := make(chan struct{})
		go func() {
			defer close(done)
			e.workerLoop(ctx, task, "work#1")
		}()

		e.Resume(task) // must remain paused while quarantined
		time.Sleep(80 * time.Millisecond)
		cancel()
		<-done
		if got := resolverCalls.Load(); got != 0 {
			t.Fatalf("quarantined task called snapshotFor %d times, want 0", got)
		}
	})
}

func TestAgentCacheHitInvalidateGenerationGuardAndTTL(t *testing.T) {
	now := time.Date(2026, 12, 27, 4, 0, 0, 0, time.UTC)
	var nowMu sync.Mutex
	var cache agentCache
	cache.ttl = 5 * time.Second
	cache.nowFn = func() time.Time {
		nowMu.Lock()
		defer nowMu.Unlock()
		return now
	}

	var fetches atomic.Int64
	pid1 := int64(11)
	pid2 := int64(22)
	current := &db.Agent{ID: 1, Key: "worker", MaxTurns: 10, LLMProfileID: &pid1}
	var currentMu sync.Mutex
	fetch := func(key string) (*db.Agent, error) {
		fetches.Add(1)
		currentMu.Lock()
		defer currentMu.Unlock()
		return cloneAgent(current), nil
	}

	// First read misses and populates; next 10 hit cache.
	got, err := cache.get("worker", fetch)
	if err != nil || got == nil || got.MaxTurns != 10 || *got.LLMProfileID != 11 {
		t.Fatalf("initial get = %+v err=%v", got, err)
	}
	// Mutating returned copy must not pollute cached entry.
	got.MaxTurns = 999
	*got.LLMProfileID = 999
	for i := 0; i < 10; i++ {
		again, err := cache.get("worker", fetch)
		if err != nil || again.MaxTurns != 10 || *again.LLMProfileID != 11 {
			t.Fatalf("cached entry mutated or stale: %+v err=%v", again, err)
		}
	}
	if fetches.Load() != 1 {
		t.Fatalf("fetches=%d want 1", fetches.Load())
	}

	// Immediate invalidation surfaces updated value without waiting for TTL.
	currentMu.Lock()
	current = &db.Agent{ID: 1, Key: "worker", MaxTurns: 30, LLMProfileID: &pid2}
	currentMu.Unlock()
	cache.invalidate("worker")
	got, err = cache.get("worker", fetch)
	if err != nil || got.MaxTurns != 30 || *got.LLMProfileID != 22 || fetches.Load() != 2 {
		t.Fatalf("post-invalidate get=%+v fetches=%d err=%v", got, fetches.Load(), err)
	}

	// Generation guard: an in-flight read started before invalidate must not poison cache.
	cache.invalidateAll()
	inFetch := make(chan struct{})
	releaseFetch := make(chan struct{})
	staleDone := make(chan struct{})
	go func() {
		defer close(staleDone)
		_, _ = cache.get("worker", func(string) (*db.Agent, error) {
			close(inFetch)
			<-releaseFetch
			return &db.Agent{ID: 1, Key: "worker", MaxTurns: 1}, nil
		})
	}()
	<-inFetch
	cache.invalidate("worker")
	close(releaseFetch)
	<-staleDone
	fresh, err := cache.get("worker", fetch)
	if err != nil || fresh.MaxTurns != 30 {
		t.Fatalf("stale in-flight fetch poisoned cache: %+v err=%v", fresh, err)
	}

	// TTL expiry re-fetches.
	nowMu.Lock()
	now = now.Add(6 * time.Second)
	nowMu.Unlock()
	before := fetches.Load()
	if _, err := cache.get("worker", fetch); err != nil || fetches.Load() != before+1 {
		t.Fatalf("TTL expiry did not re-fetch: before=%d after=%d err=%v", before, fetches.Load(), err)
	}

	// Errors are never cached.
	cache.invalidateAll()
	errFetches := 0
	if _, err := cache.get("worker", func(string) (*db.Agent, error) {
		errFetches++
		return nil, errors.New("db down")
	}); err == nil {
		t.Fatal("expected error")
	}
	if _, err := cache.get("worker", fetch); err != nil || errFetches != 1 {
		t.Fatalf("error should not be cached: err=%v errFetches=%d", err, errFetches)
	}
}

func TestReportAssetCountsFiltersAndDropsZeros(t *testing.T) {
	got := reportAssetCounts(map[string]int{
		"root_domain": 2,
		"ip":          0,
		"subdomain":   15,
		"endpoint":    42,
		"credential":  9, // excluded from report summary
	})
	if len(got) != 3 || got["root_domain"] != 2 || got["subdomain"] != 15 || got["endpoint"] != 42 {
		t.Fatalf("reportAssetCounts=%v", got)
	}
	if _, ok := got["ip"]; ok {
		t.Fatal("zero count should be omitted")
	}
	if _, ok := got["credential"]; ok {
		t.Fatal("non-report asset type should be omitted")
	}
}

type fakeMCPClient struct {
	tools    []actool.CoreTool
	toolsErr error
	onClose  func()
	closed   atomic.Int64
}

func (f *fakeMCPClient) Tools(context.Context) ([]actool.CoreTool, error) {
	if f.toolsErr != nil {
		return nil, f.toolsErr
	}
	return f.tools, nil
}

func (f *fakeMCPClient) Close() error {
	f.closed.Add(1)
	if f.onClose != nil {
		f.onClose()
	}
	return nil
}

func TestConnectMCPServersParallelDeterministicAndCleanup(t *testing.T) {
	candidates := []mcpCandidate{
		{srv: &db.MCPServer{ID: 1, Name: "srv-a", Enabled: true}, directVisible: true},
		{srv: &db.MCPServer{ID: 2, Name: "srv-b", Enabled: true}, directVisible: true},
		{srv: &db.MCPServer{ID: 3, Name: "srv-c", Enabled: true}, skillGated: true},
		{srv: &db.MCPServer{ID: 4, Name: "srv-fail-tools", Enabled: true}, directVisible: true},
	}

	var inFlight, peak atomic.Int64
	reached3 := make(chan struct{})
	var once sync.Once
	release := make(chan struct{})

	clients := map[string]*fakeMCPClient{}
	var mu sync.Mutex

	dial := func(ctx context.Context, m *db.MCPServer) (mcpClient, error) {
		cur := inFlight.Add(1)
		for {
			prev := peak.Load()
			if cur <= prev || peak.CompareAndSwap(prev, cur) {
				break
			}
		}
		if cur >= 3 {
			once.Do(func() { close(reached3) })
		}
		select {
		case <-release:
		case <-time.After(2 * time.Second):
			inFlight.Add(-1)
			return nil, errors.New("parallel barrier timed out")
		}
		inFlight.Add(-1)

		cl := &fakeMCPClient{}
		if m.Name == "srv-fail-tools" {
			cl.toolsErr = errors.New("tools/list failed")
		} else {
			cl.tools = []actool.CoreTool{actool.Build(actool.Spec{Name: "mcp__" + m.Name + "__ping"})}
		}
		mu.Lock()
		clients[m.Name] = cl
		mu.Unlock()
		return cl, nil
	}

	var results []mcpConnectResult
	done := make(chan struct{})
	go func() {
		defer close(done)
		results = connectMCPServers(context.Background(), candidates, nil, dial)
	}()

	select {
	case <-reached3:
	case <-time.After(2 * time.Second):
		close(release)
		t.Fatalf("expected parallel MCP connect (>=3 concurrent), peak=%d", peak.Load())
	}
	close(release)
	<-done

	if peak.Load() < 3 {
		t.Fatalf("peak concurrency = %d, want >= 3", peak.Load())
	}
	// Failed tools/list client must be closed immediately.
	if clients["srv-fail-tools"].closed.Load() != 1 {
		t.Fatalf("failed tools/list client closed=%d, want 1", clients["srv-fail-tools"].closed.Load())
	}
	// Deterministic order matches candidate order.
	var names []string
	for _, r := range results {
		if r.client != nil {
			names = append(names, r.name)
			_ = r.client.Close()
			r.removeRun()
		}
	}
	if strings.Join(names, ",") != "srv-a,srv-b,srv-c" {
		t.Fatalf("deterministic order broken: got %v", names)
	}
	for _, name := range []string{"srv-a", "srv-b", "srv-c"} {
		if clients[name].closed.Load() != 1 {
			t.Fatalf("client %s closed=%d, want 1", name, clients[name].closed.Load())
		}
	}
}

func TestLogSinkCircularBufferO1StampAndRecent(t *testing.T) {
	sink := &logSinkT{cap: 5, subs: map[chan LogLine]struct{}{}, out: io.Discard}
	type entry struct {
		seq  int64
		slot int
	}
	var added []entry
	for i := 1; i <= 8; i++ {
		seq, slot := sink.add(LogLine{Text: fmt.Sprintf("msg-%d", i)})
		added = append(added, entry{seq: seq, slot: slot})
	}
	// Entries 1..3 evicted; 4..8 remain in ring.
	sink.stampDBID(added[0].seq, added[0].slot, 999) // evicted -> must not clobber slot!
	sink.stampDBID(added[5].seq, added[5].slot, 600) // seq 6 -> stamped in O(1)

	lines, cursor := sink.recent(0, 10)
	if cursor != 8 || len(lines) != 5 {
		t.Fatalf("recent(0,10): len=%d cursor=%d", len(lines), cursor)
	}
	for i, l := range lines {
		wantSeq := int64(4 + i)
		if l.Seq != wantSeq {
			t.Fatalf("lines[%d].Seq=%d want %d", i, l.Seq, wantSeq)
		}
		if wantSeq == 6 && l.DBID != 600 {
			t.Fatalf("seq 6 DBID=%d want 600", l.DBID)
		}
		if wantSeq != 6 && l.DBID != 0 {
			t.Fatalf("seq %d DBID=%d want 0 (evicted stamp leaked)", wantSeq, l.DBID)
		}
	}

	tail, cursor := sink.recent(6, 10)
	if cursor != 8 || len(tail) != 2 || tail[0].Seq != 7 || tail[1].Seq != 8 {
		t.Fatalf("recent(6,10)=%+v cursor=%d", tail, cursor)
	}
	empty, _ := sink.recent(8, 10)
	if len(empty) != 0 {
		t.Fatalf("recent(8,10) should be empty, got %d", len(empty))
	}

	// Verify non-monotonic prepend transitions cleanly back to monotonic after cap writes.
	sink2 := &logSinkT{cap: 4, subs: map[chan LogLine]struct{}{}, out: io.Discard}
	sink2.add(LogLine{Text: "startup-1"})
	sink2.mu.Lock()
	sink2.seq += 2
	sink2.prependLocked([]LogLine{{Seq: 2, DBID: 10, Text: "db-1"}, {Seq: 3, DBID: 11, Text: "db-2"}})
	sink2.mu.Unlock()
	got, _ := sink2.recent(1, 10)
	if len(got) != 2 || got[0].Seq != 2 || got[1].Seq != 3 {
		t.Fatalf("post-prepend recent(1,10)=%+v", got)
	}
	for i := 0; i < 4; i++ {
		sink2.add(LogLine{Text: fmt.Sprintf("after-%d", i)})
	}
	if !sink2.isMonotonicLocked() {
		t.Fatal("sink should return to monotonic fast path after cap writes")
	}
}

func TestBroadcasterConcurrentPublishSubscribe(t *testing.T) {
	bc := NewBroadcaster()
	var wg sync.WaitGroup
	stop := make(chan struct{})

	for p := 0; p < 4; p++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for i := 0; i < 200; i++ {
				bc.Publish("task-1", db.Activity{ID: int64(id*1000 + i)})
			}
		}(p)
	}
	for s := 0; s < 4; s++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 50; i++ {
				ch, unsub := bc.Subscribe("task-1")
				select {
				case <-ch:
				default:
				}
				unsub()
			}
		}()
	}
	close(stop)
	wg.Wait()
}

type flushCountingRecorder struct {
	*httptest.ResponseRecorder
	flushes atomic.Int64
	onFlush func(n int64)
}

func (f *flushCountingRecorder) Flush() {
	n := f.flushes.Add(1)
	f.ResponseRecorder.Flush()
	if f.onFlush != nil {
		f.onFlush(n)
	}
}

func TestStreamLogsBatchesReplayFlushAndFlushesLive(t *testing.T) {
	orig := logSink
	testSink := &logSinkT{cap: 200, subs: map[chan LogLine]struct{}{}, out: io.Discard}
	logSink = testSink
	defer func() { logSink = orig }()

	for i := 0; i < 40; i++ {
		testSink.add(LogLine{Text: fmt.Sprintf("replay-%d", i)})
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	replayFlushed := make(chan struct{})
	liveFlushed := make(chan struct{})
	var replayOnce, liveOnce sync.Once
	rec := &flushCountingRecorder{
		ResponseRecorder: httptest.NewRecorder(),
		onFlush: func(n int64) {
			if n == 1 {
				replayOnce.Do(func() { close(replayFlushed) })
			}
			if n >= 3 {
				liveOnce.Do(func() { close(liveFlushed) })
			}
		},
	}

	req := httptest.NewRequest(http.MethodGet, "/api/logs/stream?since=0", nil).WithContext(ctx)
	s := &Server{}
	done := make(chan struct{})
	go func() {
		defer close(done)
		s.streamLogs(rec, req)
	}()

	select {
	case <-replayFlushed:
	case <-time.After(time.Second):
		cancel()
		t.Fatal("replay did not flush")
	}
	if got := rec.flushes.Load(); got != 1 {
		cancel()
		<-done
		t.Fatalf("expected exactly 1 flush for 40 replayed log lines, got %d", got)
	}

	// Emit 2 live events; each must trigger an immediate Flush().
	testSink.add(LogLine{Text: "live-1"})
	testSink.add(LogLine{Text: "live-2"})
	select {
	case <-liveFlushed:
	case <-time.After(time.Second):
		cancel()
		t.Fatal("live events did not flush immediately")
	}
	cancel()
	<-done
	if got := rec.flushes.Load(); got != 3 {
		t.Fatalf("expected 1 replay flush + 2 live flushes = 3, got %d", got)
	}
	body := rec.Body.String()
	if !strings.Contains(body, "replay-39") || !strings.Contains(body, "live-1") || !strings.Contains(body, "live-2") {
		t.Fatalf("stream output missing expected lines")
	}
}

func TestAcquireBatchHTTPClientReuseAndSecurityInvariants(t *testing.T) {
	t.Setenv("HTTP_PROXY", "http://127.0.0.1:1")
	t.Setenv("HTTPS_PROXY", "http://127.0.0.1:1")

	c1, clean1, err := acquireBatchHTTPClient("", "")
	if err != nil {
		t.Fatalf("acquire direct 1: %v", err)
	}
	defer clean1()
	c2, clean2, err := acquireBatchHTTPClient("", "")
	if err != nil {
		t.Fatalf("acquire direct 2: %v", err)
	}
	defer clean2()
	if c1 != c2 {
		t.Fatal("expected direct batch HTTP client to be reused")
	}

	// Verify redirect rejection and direct (Proxy: nil) transport ignoring *_PROXY env vars.
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "https://evil.example/steal", http.StatusFound)
	}))
	defer srv.Close()

	resp, err := c1.Get(srv.URL)
	if err != nil {
		t.Fatalf("direct client should bypass HTTP_PROXY env var, got err: %v", err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusFound {
		t.Fatalf("expected redirect to be rejected with 302 (ErrUseLastResponse), got %d", resp.StatusCode)
	}

	// Proxied client is isolated (not shared with direct) and cleans up idle conns.
	c3, clean3, err := acquireBatchHTTPClient("http://127.0.0.1:18080", "")
	if err != nil {
		t.Fatalf("acquire proxied: %v", err)
	}
	if c3 == c1 {
		t.Fatal("proxied client must not alias direct client")
	}
	clean3()
}

func BenchmarkManagerTaskStatus(b *testing.B) {
	task := &Task{
		ID:            "42",
		Status:        "running",
		SourceTaskIDs: []int64{1, 2, 3, 4},
		CompanyIDs:    []int64{10, 20, 30},
	}
	m := &Manager{tasks: map[string]*Task{"42": task}}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if m.TaskStatus("42") != "running" {
			b.Fatal("unexpected status")
		}
	}
}

func BenchmarkAgentCacheGet(b *testing.B) {
	var cache agentCache
	pid := int64(7)
	fetch := func(string) (*db.Agent, error) {
		return &db.Agent{ID: 1, Key: "worker", MaxTurns: 25, LLMProfileID: &pid}, nil
	}
	if _, err := cache.get("worker", fetch); err != nil {
		b.Fatal(err)
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		a, err := cache.get("worker", fetch)
		if err != nil || a == nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkLogSinkStampDBID(b *testing.B) {
	sink := &logSinkT{cap: 3000, subs: map[chan LogLine]struct{}{}, out: io.Discard}
	var lastSeq int64
	var lastSlot int
	for i := 0; i < 3000; i++ {
		lastSeq, lastSlot = sink.add(LogLine{Text: "bench-line"})
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		sink.stampDBID(lastSeq, lastSlot, int64(i))
	}
}

func BenchmarkLogSinkRecentTail(b *testing.B) {
	sink := &logSinkT{cap: 3000, subs: map[chan LogLine]struct{}{}, out: io.Discard}
	for i := 0; i < 3000; i++ {
		sink.add(LogLine{Text: "bench-line"})
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		lines, _ := sink.recent(2990, 500)
		if len(lines) != 10 {
			b.Fatalf("len=%d", len(lines))
		}
	}
}

func BenchmarkBroadcasterPublishParallel(b *testing.B) {
	bc := NewBroadcaster()
	ch, unsub := bc.Subscribe("task-1")
	defer unsub()
	done := make(chan struct{})
	go func() {
		defer close(done)
		for range ch {
		}
	}()
	act := db.Activity{ID: 1, Worker: "work#1", Kind: "text", Summary: "step"}
	b.ReportAllocs()
	b.ResetTimer()
	b.RunParallel(func(pb *testing.PB) {
		for pb.Next() {
			bc.Publish("task-1", act)
		}
	})
	b.StopTimer()
	unsub()
	<-done
}
