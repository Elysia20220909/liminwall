package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"iter"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Autumn-27/norma/llm"
	"github.com/Elysia20220909/liminwall/internal/ai/llmpool"
	"github.com/Elysia20220909/liminwall/internal/core/db"
)

type fakeCompactionStore struct {
	mu              sync.Mutex
	expID           int64
	round           int64
	nodes           []*db.Node
	edges           []db.Edge
	stamps          map[int64]*int64
	cvers           map[int64]int
	covered         map[int64]int64
	activeDigests   []*db.Node
	supersededIDs   []int64
	addedDigests    [][]int64
	events          []string
	reviveBeforeAdd map[int64]bool
	revived         bool
}

func (s *fakeCompactionStore) ID() int64 { return s.expID }
func (s *fakeCompactionStore) RoundNo() (int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.round, nil
}
func (s *fakeCompactionStore) Nodes(int) ([]*db.Node, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]*db.Node, len(s.nodes))
	copy(out, s.nodes)
	return out, nil
}
func (s *fakeCompactionStore) Edges(int) ([]db.Edge, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]db.Edge, len(s.edges))
	copy(out, s.edges)
	return out, nil
}
func (s *fakeCompactionStore) ColdStamps() (map[int64]*int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make(map[int64]*int64, len(s.stamps))
	for k, v := range s.stamps {
		out[k] = v
	}
	return out, nil
}
func (s *fakeCompactionStore) ContentVersions() (map[int64]int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make(map[int64]int, len(s.cvers))
	for k, v := range s.cvers {
		out[k] = v
	}
	return out, nil
}
func (s *fakeCompactionStore) CoveredMembers() (map[int64]int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make(map[int64]int64, len(s.covered))
	for k, v := range s.covered {
		out[k] = v
	}
	return out, nil
}
func (s *fakeCompactionStore) ActiveDigests() ([]*db.Node, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]*db.Node, len(s.activeDigests))
	copy(out, s.activeDigests)
	return out, nil
}
func (s *fakeCompactionStore) SupersedeDigests(ids []int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.supersededIDs = append(s.supersededIDs, ids...)
	s.events = append(s.events, "supersede")
	return nil
}
func (s *fakeCompactionStore) AddDigest(_ map[string]any, members []int64) (int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	cp := append([]int64(nil), members...)
	s.addedDigests = append(s.addedDigests, cp)
	s.events = append(s.events, "add")
	return int64(1000 + len(s.addedDigests)), nil
}

type fakeCompactorProvider struct {
	delay     time.Duration
	inflight  atomic.Int32
	peak      atomic.Int32
	onCall    func()
	bodyReply string
}

func (p *fakeCompactorProvider) Complete(ctx context.Context, _ llm.CompletionRequest) (llm.Message, string, llm.Usage, error) {
	cur := p.inflight.Add(1)
	for {
		prev := p.peak.Load()
		if cur <= prev || p.peak.CompareAndSwap(prev, cur) {
			break
		}
	}
	defer p.inflight.Add(-1)
	if p.onCall != nil {
		p.onCall()
	}
	select {
	case <-time.After(p.delay):
	case <-ctx.Done():
		return llm.Message{}, "", llm.Usage{}, ctx.Err()
	}
	body := p.bodyReply
	if body == "" {
		body = "compressed summary"
	}
	return llm.Message{
		Role:    llm.RoleAssistant,
		Content: []llm.ContentBlock{llm.TextBlock(body)},
	}, "end_turn", llm.Usage{}, nil
}

func (p *fakeCompactorProvider) Stream(context.Context, llm.CompletionRequest) iter.Seq2[llm.StreamEvent, error] {
	return func(func(llm.StreamEvent, error) bool) {}
}

func makeColdTestStore(blocks int) *fakeCompactionStore {
	zero := int64(0)
	st := &fakeCompactionStore{
		expID:  1,
		round:  10,
		stamps: map[int64]*int64{},
		cvers:  map[int64]int{},
	}
	for b := 0; b < blocks; b++ {
		intentID := int64(b*10 + 1)
		factID := int64(b*10 + 2)
		st.nodes = append(st.nodes,
			&db.Node{ID: intentID, Kind: db.KindIntent, State: "done", Payload: json.RawMessage(fmt.Sprintf(`{"summary":"intent %d"}`, b))},
			&db.Node{ID: factID, Kind: db.KindFact, State: "active", Payload: json.RawMessage(fmt.Sprintf(`{"summary":"fact %d"}`, b))},
		)
		st.edges = append(st.edges, db.Edge{From: intentID, Rel: db.RelYields, To: factID})
		st.stamps[intentID] = &zero
		st.stamps[factID] = &zero
	}
	return st
}

func TestCompactorFoldBlocksBoundedParallelAndSupersedeOrder(t *testing.T) {
	st := makeColdTestStore(6)
	st.activeDigests = []*db.Node{
		{ID: 900, Kind: db.KindDigest, State: "active", Payload: json.RawMessage(`{"signature":"stale-sig","generation":1}`)},
	}
	prov := &fakeCompactorProvider{delay: 35 * time.Millisecond}
	c := NewCompactor(prov, "test-model")
	c.major(context.Background(), st)

	peak := prov.peak.Load()
	if peak < 2 || peak > defaultCompactorMaxParallel {
		t.Fatalf("peak concurrency = %d, want in [2, %d]", peak, defaultCompactorMaxParallel)
	}
	if len(st.addedDigests) != 6 {
		t.Fatalf("added %d digests, want 6", len(st.addedDigests))
	}
	if len(st.supersededIDs) != 1 || st.supersededIDs[0] != 900 {
		t.Fatalf("supersededIDs = %v, want [900]", st.supersededIDs)
	}
	if len(st.events) == 0 || st.events[0] != "supersede" {
		t.Fatalf("§5.1 violation: stale digests must be superseded before AddDigest; events=%v", st.events)
	}
}

// Every task shares one breaker per LLM profile. If a single round of parallel
// folds reaches its threshold, one short provider hiccup during background
// compaction takes the profile away from all tasks.
func TestCompactorParallelFoldsStayBelowBreakerThreshold(t *testing.T) {
	health := llmpool.NewRegistry(nil, nil)
	threshold := 1
	for !health.Trip(1, "status 429", false) {
		threshold++
		if threshold > 100 {
			t.Fatal("the breaker never opened on transient failures")
		}
	}
	if got := NewCompactor(nil, "test-model").foldConcurrency(); got >= threshold {
		t.Fatalf("compactor folds %d blocks at once, want fewer than the %d failures that open the breaker", got, threshold)
	}
}

func TestCompactorFoldBlockDropsRevivedMembersAtCommitTime(t *testing.T) {
	st := makeColdTestStore(1)
	// Add a 3rd node so reviving one member drops it while leaving >=2 cold, OR
	// reviving one of 2 dissolves the block (< K=2) and writes 0 digests.
	prov := &fakeCompactorProvider{
		delay: 10 * time.Millisecond,
		onCall: func() {
			st.mu.Lock()
			defer st.mu.Unlock()
			if !st.revived {
				st.revived = true
				// New live intent derived from fact #2 revives the whole chain (#1, #2).
				st.nodes = append(st.nodes, &db.Node{ID: 99, Kind: db.KindIntent, State: "open", Payload: json.RawMessage(`{"summary":"revived"}`)})
				st.edges = append(st.edges, db.Edge{From: 2, Rel: db.RelDerivedFrom, To: 99})
			}
		},
	}
	c := NewCompactor(prov, "test-model")
	c.minor(context.Background(), st)
	if len(st.addedDigests) != 0 {
		t.Fatalf("§6 violation: revived block was still folded into %v", st.addedDigests)
	}
}
