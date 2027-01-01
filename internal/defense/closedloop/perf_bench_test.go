package closedloop

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

func makeBenchDataset(prefix string, n int) string {
	var b strings.Builder
	b.Grow(n * 240)
	base := time.Date(2026, 10, 10, 1, 0, 0, 0, time.UTC)
	for i := 0; i < n; i++ {
		label := "benign"
		path := fmt.Sprintf("/docs/page-%s-%d", prefix, i)
		auth := "authenticated"
		if i%3 == 0 {
			label = "attack"
			path = fmt.Sprintf("/private/export-%s-%d.csv", prefix, i)
			auth = "anonymous"
		}
		occ := base.Add(time.Duration(i) * time.Second)
		baseAt := occ.Add(12 * time.Second).Format(time.RFC3339Nano)
		candAt := occ.Add(5 * time.Second).Format(time.RFC3339Nano)
		fmt.Fprintf(&b, `{"event_id":"%s-%d","label":%q,"fields":{"path":%q,"auth_state":%q,"method":"GET","status":200,"seq":%d,"rule_id":"r-%d"},"occurred_at":%q,"baseline_alert_at":%q,"candidate_alert_at":%q}`+"\n",
			prefix, i, label, path, auth, 9007199254740993+int64(i), i%10, occ.Format(time.RFC3339Nano), baseAt, candAt)
	}
	return b.String()
}

func benchRules() (Rule, Rule) {
	baseline := Rule{
		Name: "baseline-multi",
		Any: []Branch{
			{All: []Condition{{Field: "path", Op: "equals", Value: "/private/export-e-0.csv", CaseSensitive: true}}},
			{All: []Condition{{Field: "path", Op: "contains", Value: "/PRIVATE/LEGACY", CaseSensitive: false}, {Field: "auth_state", Op: "equals", Value: "ANONYMOUS", CaseSensitive: false}}},
			{All: []Condition{{Field: "rule_id", Op: "equals", Value: "r-99", CaseSensitive: true}}},
		},
	}
	candidate := Rule{
		Name: "candidate-multi",
		Any: []Branch{
			{All: []Condition{
				{Field: "path", Op: "contains", Value: "/PRIVATE/EXPORT-", CaseSensitive: false},
				{Field: "auth_state", Op: "equals", Value: "ANONYMOUS", CaseSensitive: false},
				{Field: "method", Op: "equals", Value: "GET", CaseSensitive: true},
				{Field: "status", Op: "equals", Value: "200", CaseSensitive: true},
			}},
			{All: []Condition{
				{Field: "path", Op: "contains", Value: "/admin/secret", CaseSensitive: false},
				{Field: "auth_state", Op: "equals", Value: "anonymous", CaseSensitive: false},
			}},
		},
	}
	return baseline, candidate
}

func BenchmarkEvaluate1000x1000(b *testing.B) {
	baseRule, candRule := benchRules()
	in := Input{
		Scenario:                     "Large closed-loop offline benchmark",
		BaselineRule:                 baseRule,
		CandidateRule:                candRule,
		TuningLogs:                   makeBenchDataset("t", 1000),
		EvaluationLogs:               makeBenchDataset("e", 1000),
		TimestampProvenanceConfirmed: true,
	}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		res, err := Evaluate(in)
		if err != nil || len(res.Evidence) != 1000 {
			b.Fatalf("evaluate failed: err=%v", err)
		}
	}
}

func BenchmarkSuggest1000(b *testing.B) {
	baseRule, _ := benchRules()
	tuning := makeBenchDataset("s", 1000)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		s, err := Suggest(tuning, baseRule)
		if err != nil || s.Tuning.Events != 1000 {
			b.Fatalf("suggest failed: err=%v", err)
		}
	}
}
