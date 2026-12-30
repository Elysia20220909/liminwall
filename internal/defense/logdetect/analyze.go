package logdetect

import (
	"cmp"
	"net/netip"
	"slices"
	"strings"
)

// Analyze treats completeness as a prerequisite for negative conclusions.
// Positive evidence survives truncation except where the rule requires a
// complete baseline. Unknown presets fail closed. Call ValidatePreset at input.
func Analyze(preset Preset, complete bool, truncated bool, obs []Observation) Result {
	if ValidatePreset(string(preset)) != nil {
		preset = PresetNone
	}
	a := analysis{
		result:   Result{Preset: preset, Rules: []RuleSummary{}, Signals: []Signal{}},
		rules:    make(map[string]*RuleSummary),
		unread:   make(map[string]bool),
		complete: complete && !truncated,
	}
	webEnabled := preset == PresetArtexWebV1 || preset == PresetArtexSplunkV1
	auditEnabled := preset == PresetArtexAuditV1 || preset == PresetArtexSplunkV1
	if webEnabled {
		a.register("art_account", "art_account_epoch", "art_typed_account_candidate", "art_multi_account", "web_ua_rotation",
			"web_sqli", "web_sqli_quote_probe", "web_xss", "web_traversal", "web_cmd_webshell",
			"web_jwt_none", "web_jwt_invalid", "web_ssrf_metadata", "web_oast_host", "web_uri_crlf", "web_log_forgery", "web_http500_spike")
	}
	if auditEnabled {
		a.register("audit_web_exec_www", "audit_web_exec_nonroot", "audit_user_exec")
	}
	if len(a.rules) == 0 {
		return a.result
	}
	windows := make(windowGroups)
	buckets := make(httpBuckets)
	records := make(auditGroups)
	for _, o := range obs {
		if o.KnownLiminwall {
			continue
		}
		if webEnabled && o.Web != nil {
			accounts := a.accounts(o)
			a.inspectWeb(o)
			windows.add(&a, o, accounts)
			buckets.add(o)
		}
		if auditEnabled && o.Audit != nil {
			records.add(&a, o)
		}
	}
	windows.evaluate(&a)
	buckets.evaluate(&a)
	records.evaluate(&a)
	return a.finish()
}

type analysis struct {
	result   Result
	rules    map[string]*RuleSummary
	unread   map[string]bool
	complete bool
}

func (a *analysis) register(ids ...string) {
	for _, id := range ids {
		a.rules[id] = &RuleSummary{RuleID: id, Status: StatusInsufficientData}
	}
}

// Only a usable value for this particular rule can establish absence.
func (a *analysis) covered(ids ...string) {
	if !a.complete {
		return
	}
	for _, id := range ids {
		if rule := a.rules[id]; rule.Count == 0 {
			rule.Status = StatusNotObserved
		}
	}
}

// blocked marks rules whose input was recorded on an observation but could not
// be evaluated; a clean sibling observation must not turn them into not_observed.
func (a *analysis) blocked(ids ...string) {
	for _, id := range ids {
		a.unread[id] = true
	}
}

func indicator(o Observation, id, status string) Signal {
	return Signal{RuleID: id, Status: status, Source: o.Source, Target: o.Target, Count: 1, EvidenceRefs: []string{o.Ref}}
}

func (a *analysis) emit(s Signal) {
	s.EvidenceRefs = uniqueRefs(s.EvidenceRefs)
	rule := a.rules[s.RuleID]
	rule.Count++
	rule.Status = s.Status
	rule.EvidenceRefs = append(rule.EvidenceRefs, s.EvidenceRefs...)
	a.result.Signals = append(a.result.Signals, s)
}

func uniqueRefs(refs []string) []string {
	slices.Sort(refs)
	refs = slices.Compact(refs)
	if len(refs) > 0 && refs[0] == "" {
		refs = refs[1:]
	}
	return refs
}

func (a *analysis) finish() Result {
	for _, r := range a.rules {
		if r.Count == 0 && a.unread[r.RuleID] {
			r.Status = StatusInsufficientData
		}
		r.EvidenceRefs = uniqueRefs(r.EvidenceRefs)
		a.result.Rules = append(a.result.Rules, *r)
	}
	slices.SortFunc(a.result.Rules, func(x, y RuleSummary) int { return strings.Compare(x.RuleID, y.RuleID) })
	slices.SortFunc(a.result.Signals, func(x, y Signal) int {
		if c := cmp.Or(
			strings.Compare(x.RuleID, y.RuleID),
			strings.Compare(x.Source, y.Source),
			strings.Compare(x.Target, y.Target),
			strings.Compare(x.SourceIP, y.SourceIP),
			cmp.Compare(x.Count, y.Count),
		); c != 0 {
			return c
		}
		if c := slices.Compare(x.EvidenceRefs, y.EvidenceRefs); c != 0 {
			return c
		}
		if x.Epoch != nil && y.Epoch != nil {
			return cmp.Or(cmp.Compare(*x.Epoch, *y.Epoch), cmp.Compare(*x.DeltaSeconds, *y.DeltaSeconds))
		}
		return 0
	})
	return a.result
}

func present(s string) bool {
	s = strings.TrimSpace(s)
	return s != "" && s != "-"
}

func sourceAddr(o Observation) (netip.Addr, bool) {
	ip, err := netip.ParseAddr(strings.TrimSpace(o.SourceIP))
	return ip.Unmap(), err == nil && ip.Zone() == ""
}
