package agent

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/Autumn-27/norma/llm"
	"github.com/Elysia20220909/liminwall/internal/defense/investigation"
)

func TestJsonEncodedLenMatchesMarshalExact(t *testing.T) {
	now := time.Date(2026, 12, 27, 3, 45, 0, 123456789, time.UTC)
	cases := []struct {
		name string
		val  any
	}{
		{"nil", nil},
		{"empty_struct", struct{}{}},
		{"html_and_unicode", map[string]string{"html": `<script>alert("x&y")</script>`, "jp": "日本語のログ\n改行付き"}},
		{"completion_request", &llm.CompletionRequest{
			System:    []string{investigatorRules},
			MaxTokens: 2048,
			Messages: []llm.Message{
				llm.UserText("調査対象: <https://example.test/?a=1&b=2> 日本語"),
				{Role: llm.RoleAssistant, Content: []llm.ContentBlock{
					llm.TextBlock("checking"),
					{Type: llm.BlockToolUse, ID: "call-1", Name: "search_evidence", Input: json.RawMessage(`{"path_contains":"/ftp/a&b"}`)},
				}},
			},
		}},
		{"collection", investigation.Collection{
			SourceKind: "splunk",
			Complete:   true,
			Scope:      investigation.Scope{Target: "app.local:8443", PathPrefix: "/api", Start: now.Add(-time.Hour), End: now},
			Warnings:   []string{"warning <1> & 2"},
			Events: []investigation.Event{
				{Ref: "ref-1", ID: "id-1", Timestamp: now.Add(-10 * time.Minute), Target: "app.local:8443", Path: "/api/v1?x=1&y=2", EventKind: "alert", Action: "blocked", Raw: `{"msg":"<tag> & 日本語"}`},
				{Ref: "ref-2", ID: "id-2", Timestamp: now.Add(-5 * time.Minute), Target: "app.local:8443", Path: "/api/v2", EventKind: "audit", Action: "allowed", Raw: strings.Repeat("A", 4096)},
			},
		}},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			raw, err := json.Marshal(tc.val)
			if err != nil {
				t.Fatalf("json.Marshal: %v", err)
			}
			got, err := jsonEncodedLen(tc.val)
			if err != nil {
				t.Fatalf("jsonEncodedLen: %v", err)
			}
			if got != len(raw) {
				t.Fatalf("jsonEncodedLen=%d want len(json.Marshal)=%d", got, len(raw))
			}
		})
	}
}

func TestInvestigatorDerivedIndexPaginationAndRemoteRebuild(t *testing.T) {
	r := certTestRun(t)
	r.events = map[string]investigation.Event{}
	r.eventIndexBuilt = false
	r.provider.budget.MaxQueries = 10
	base := r.report.Scope

	// Insert 65 events out of chronological order.
	for i := 64; i >= 0; i-- {
		ts := base.Start.Add(time.Duration(i+1) * time.Second)
		kind := "audit"
		if i%10 == 0 {
			kind = "alert"
		}
		e := investigation.Event{
			Ref:       fmt.Sprintf("ref-%03d", i),
			ID:        fmt.Sprintf("id-%03d", i),
			Timestamp: ts,
			Target:    base.Target,
			Path:      fmt.Sprintf("/ftp/file-%03d.txt", i),
			SourceIP:  "192.0.2.10",
			EventKind: kind,
			Action:    "allowed",
			Raw:       fmt.Sprintf(`{"idx":%d}`, i),
		}
		r.events[e.Ref] = e
	}

	// workerInput computes samples once and builds index.
	body := r.workerInput(t.Context(), InvestigatorIntent{ID: "intent-1"})
	if !r.eventIndexBuilt || len(r.sortedEvents) != 65 {
		t.Fatalf("event index not populated: built=%v len=%d", r.eventIndexBuilt, len(r.sortedEvents))
	}
	var wi struct {
		Previews []struct {
			Ref string `json:"ref"`
		} `json:"raw_previews"`
		Inventory struct {
			Samples []investigation.Event `json:"samples"`
		} `json:"evidence_inventory"`
	}
	if err := json.Unmarshal([]byte(body), &wi); err != nil {
		t.Fatal(err)
	}
	if len(wi.Previews) != 3 || len(wi.Inventory.Samples) == 0 || wi.Previews[0].Ref != wi.Inventory.Samples[0].Ref {
		t.Fatalf("worker previews and inventory samples diverged: previews=%+v samples=%d", wi.Previews, len(wi.Inventory.Samples))
	}

	// Paginated local search preserves exact sorted order without re-sorting.
	var seenRefs []string
	for offset := 0; offset < 65; offset += 20 {
		out := certCall(t, r.searchTool(), fmt.Sprintf(`{"offset":%d}`, offset))
		if out.IsError {
			t.Fatalf("offset %d failed: %s", offset, out.Flatten())
		}
		var res struct {
			Events       []investigation.Event `json:"events"`
			TotalMatches int                   `json:"total_matches"`
			HasMore      bool                  `json:"has_more"`
			NextOffset   int                   `json:"next_offset"`
		}
		if err := json.Unmarshal([]byte(out.Flatten()), &res); err != nil {
			t.Fatal(err)
		}
		if res.TotalMatches != 65 {
			t.Fatalf("total_matches=%d want 65", res.TotalMatches)
		}
		for _, ev := range res.Events {
			seenRefs = append(seenRefs, ev.Ref)
		}
	}
	if len(seenRefs) != 65 {
		t.Fatalf("paginated refs=%d want 65", len(seenRefs))
	}
	for i, ref := range seenRefs {
		want := fmt.Sprintf("ref-%03d", i)
		if ref != want {
			t.Fatalf("page order[%d]=%s want %s", i, ref, want)
		}
	}

	// Remote search appending a new event kind refreshes derived index and tracks exact evidenceBytes.
	remoteCol := investigation.Collection{
		Scope:    base,
		Complete: true,
		Events: []investigation.Event{{
			Ref:       "ref-remote-1",
			ID:        "id-remote-1",
			Timestamp: base.Start.Add(500 * time.Millisecond), // sorts before ref-000
			Target:    base.Target,
			Path:      "/ftp/remote.txt",
			EventKind: "firewall",
			Action:    "blocked",
			Raw:       `{"remote":true}`,
		}},
	}
	wantBytes, _ := json.Marshal(remoteCol)
	r.opts.Search = func(context.Context, InvestigationSearch) (investigation.Collection, error) {
		return remoteCol, nil
	}
	if out := certCall(t, r.searchTool(), `{"remote":true,"event_kind":"firewall"}`); out.IsError {
		t.Fatalf("remote search failed: %s", out.Flatten())
	}
	if r.evidenceBytes != len(wantBytes) {
		t.Fatalf("evidenceBytes=%d want exact marshal len=%d", r.evidenceBytes, len(wantBytes))
	}
	if len(r.sortedEvents) != 66 || r.sortedEvents[0].Ref != "ref-remote-1" || r.eventKinds["firewall"] != 1 {
		t.Fatalf("derived index not rebuilt after remote append: len=%d first=%s kinds=%v", len(r.sortedEvents), r.sortedEvents[0].Ref, r.eventKinds)
	}
}

func BenchmarkInvestigatorJsonEncodedLen(b *testing.B) {
	now := time.Now().UTC()
	col := investigation.Collection{
		SourceKind: "splunk",
		Scope:      investigation.Scope{Target: "app.local", PathPrefix: "/api", Start: now.Add(-time.Hour), End: now},
		Events:     make([]investigation.Event, 200),
	}
	for i := range col.Events {
		col.Events[i] = investigation.Event{
			Ref: fmt.Sprintf("ref-%d", i), Timestamp: now, Target: "app.local", Path: "/api/item",
			EventKind: "audit", Action: "allowed", Raw: strings.Repeat("x", 512),
		}
	}
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := jsonEncodedLen(col); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkInvestigatorSearchEvidencePagination(b *testing.B) {
	o := certFixture()
	budget := investigatorBudget(InvestigatorBudget{})
	budget.MaxQueries = b.N + 100
	r := &investigatorRun{
		opts: o, events: map[string]investigation.Event{}, seen: map[string]bool{}, rawSeen: map[string]bool{},
		queryKeys: map[string]bool{}, queryTotals: map[string]int{},
		provider: &investigatorProvider{budget: budget, maxOutput: 2048},
		report:   InvestigatorReport{Scope: o.Collection.Scope, Budget: budget},
	}
	base := o.Collection.Scope
	for i := 0; i < 2000; i++ {
		e := investigation.Event{
			Ref: fmt.Sprintf("ref-%04d", i), Timestamp: base.Start.Add(time.Duration(i) * time.Millisecond),
			Target: base.Target, Path: "/ftp/item", EventKind: "audit", Action: "allowed",
		}
		r.events[e.Ref] = e
	}
	r.rebuildEventIndexLocked()
	tool := r.searchTool()
	ctx := context.Background()
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		r.mu.Lock()
		clear(r.queryKeys)
		r.provider.usage.Queries = 0
		r.mu.Unlock()
		if _, err := tool.Call(ctx, json.RawMessage(`{"event_kind":"audit","offset":400}`), nil); err != nil {
			b.Fatal(err)
		}
	}
}
