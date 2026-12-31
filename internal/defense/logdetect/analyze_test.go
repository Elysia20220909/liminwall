package logdetect

import (
	"encoding/json"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

var start = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

func ptr[T any](v T) *T { return &v }

func event(ref string, w WebFields) Observation {
	return Observation{Ref: ref, Timestamp: start, Source: "source", Target: "asset", SourceIP: "192.0.2.1", Web: &w}
}
func web(obs ...Observation) Result { return Analyze(PresetAOFWebV1, true, false, obs) }
func hits(r Result, id string) []Signal {
	var out []Signal
	for _, s := range r.Signals {
		if s.RuleID == id {
			out = append(out, s)
		}
	}
	return out
}
func status(t *testing.T, r Result, id, want string) {
	t.Helper()
	for _, s := range r.Rules {
		if s.RuleID == id {
			if s.Status != want {
				t.Errorf("%s status=%s want %s", id, s.Status, want)
			}
			return
		}
	}
	t.Errorf("missing rule %s", id)
}
func TestPresets(t *testing.T) {
	for _, p := range []string{"", "aof_splunk_v1", "aof_web_v1", "aof_audit_v1"} {
		if ValidatePreset(p) != nil {
			t.Errorf("rejected %q", p)
		}
	}
	for _, bad := range []string{"unknown", "artex_splunk_v1", "artex_web_v1", "artex_audit_v1"} {
		if ValidatePreset(bad) == nil {
			t.Errorf("accepted disallowed preset %q", bad)
		}
	}
	for _, p := range []Preset{PresetNone, "unknown", "artex_splunk_v1"} {
		r := Analyze(p, true, false, []Observation{event("a", WebFields{JWTAlg: "none"})})
		if len(r.Signals)+len(r.Rules) != 0 {
			t.Errorf("unexpected fallback for %q", p)
		}
	}
	for p, n := range map[Preset]int{PresetAOFSplunkV1: 20, PresetAOFWebV1: 17, PresetAOFAuditV1: 3} {
		if got := len(Analyze(p, true, false, nil).Rules); got != n {
			t.Errorf("%s: %d rules, want %d", p, got, n)
		}
	}
}
func TestUnknownPresetNotEchoed(t *testing.T) {
	if got := Analyze("untrusted", true, false, nil); got.Preset != PresetNone {
		t.Error("unexpected reflection of unknown input")
	}
}

func TestCoverage(t *testing.T) {
	one := event("a", WebFields{URI: "/index"})
	r := web(one)
	for _, id := range []string{"web_ua_rotation", "art_multi_account", "web_log_forgery", "web_ssrf_metadata", "web_jwt_none", "web_http500_spike"} {
		status(t, r, id, StatusInsufficientData)
	}
	status(t, r, "web_xss", StatusNotObserved)
	for _, flags := range [][2]bool{{false, false}, {true, true}, {false, true}} {
		one.Web.JWTAlg = "none"
		r := Analyze(PresetAOFWebV1, flags[0], flags[1], []Observation{one})
		status(t, r, "web_xss", StatusInsufficientData)
		status(t, r, "web_jwt_none", StatusSuspicious)
	}
	one.KnownLiminwall = true
	r = web(one)
	if len(r.Signals) > 0 {
		t.Error("known event included")
	}
	status(t, r, "web_xss", StatusInsufficientData)
}
func TestOutput(t *testing.T) {
	a := event("z", WebFields{UserAgent: "synthetic-agent", AuthAccount: "artex-synthetic", JWTAccount: "redteam-synthetic", ReqBody: "synthetic-body", URI: "/?cmd=synthetic-uri", JWTAlg: "invalid"})
	b := event("a", WebFields{AuthAccount: "acct", JWTAlg: "none"})
	r := web(a, b)
	if len(r.Signals) == 0 || !reflect.DeepEqual(r, web(b, a)) {
		t.Fatal("missing or unstable signals")
	}
	if !slices.IsSortedFunc(r.Rules, func(a, b RuleSummary) int { return strings.Compare(a.RuleID, b.RuleID) }) ||
		!slices.IsSortedFunc(r.Signals, func(a, b Signal) int { return strings.Compare(a.RuleID, b.RuleID) }) {
		t.Error("unsorted output")
	}
	data, err := json.Marshal(r)
	if err != nil || strings.Contains(string(data), "synthetic") {
		t.Error("invalid or sensitive output")
	}
	if a.Web.UserAgent != "synthetic-agent" || a.Target != "asset" {
		t.Error("mutated input")
	}
}
