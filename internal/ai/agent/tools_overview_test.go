package agent

import (
	"encoding/json"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/Elysia20220909/liminwall/internal/core/db"
)

func TestOverviewTextBudgetIsFairAndUTF8Safe(t *testing.T) {
	if got := relatedOverviewBudgetForSources(1); got != relatedOverviewMaxTextPerSource {
		t.Fatalf("single source budget=%d want=%d", got, relatedOverviewMaxTextPerSource)
	}
	perSource := relatedOverviewBudgetForSources(db.MaxTaskSourceCount)
	if perSource*db.MaxTaskSourceCount > relatedOverviewTotalTextRunes {
		t.Fatalf("aggregate budget exceeded: per_source=%d", perSource)
	}

	budget := overviewTextBudget{remaining: 5}
	got := budget.take(strings.Repeat("中", 10), 20)
	if !utf8.ValidString(got) {
		t.Fatalf("budget truncation produced invalid UTF-8: %q", got)
	}
	if utf8.RuneCountInString(got) != 5 || !budget.truncated || budget.remaining != 0 {
		t.Fatalf("unexpected truncation: got=%q budget=%+v", got, budget)
	}
	if tail := budget.take("more", 20); tail != "" {
		t.Fatalf("exhausted budget returned more text: %q", tail)
	}
}

func TestCompactNodeWithConfidenceSinglePass(t *testing.T) {
	n := &db.Node{
		ID:           42,
		Kind:         db.KindFact,
		State:        "active",
		Payload:      json.RawMessage(`{"summary":"admin panel discovered","confidence":"observed","detail":"huge blob"}`),
		Inherited:    true,
		SourceTaskID: 9,
	}
	got := compactNodeWithConfidence(n)
	if got["id"] != int64(42) || got["state"] != "active" || got["summary"] != "admin panel discovered" {
		t.Fatalf("unexpected compactNodeWithConfidence fields: %#v", got)
	}
	if got["confidence"] != "observed" {
		t.Fatalf("confidence = %v, want observed", got["confidence"])
	}
	if got["inherited"] != true || got["source_task_id"] != int64(9) {
		t.Fatalf("missing inherited metadata: %#v", got)
	}
	if _, hasDetail := got["detail"]; hasDetail {
		t.Fatalf("compactNodeWithConfidence must omit detail: %#v", got)
	}

	plain := &db.Node{
		ID:      7,
		Kind:    db.KindFact,
		State:   "active",
		Payload: json.RawMessage(`{"summary":"no confidence"}`),
	}
	gotPlain := compactNodeWithConfidence(plain)
	if _, hasConf := gotPlain["confidence"]; hasConf {
		t.Fatalf("unexpected confidence key when absent: %#v", gotPlain)
	}
}
