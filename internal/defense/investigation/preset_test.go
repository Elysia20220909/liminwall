package investigation

import (
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/Elysia20220909/liminwall/internal/defense/logdetect"
)

// Every record below is invented. No captured traffic is used.

func presetScope() Scope {
	s := testScope()
	s.PathPrefix = ""
	return s
}

func presetParse(t *testing.T, preset string, known []string, files ...InputFile) Collection {
	t.Helper()
	c, err := ParseFilesWithPreset(files, presetScope(), DefaultMapping(), true, false, known, preset)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func presetAnalyze(c Collection) Analysis { return Analyze(BuildDefensivePlan(), presetScope(), c) }

func jsonl(rows ...string) InputFile {
	return InputFile{Name: "access.jsonl", Content: strings.Join(rows, "\n")}
}

func presetRow(t *testing.T, id string, extras map[string]any) string {
	t.Helper()
	return row(id, "/index", extras)
}

func signalsOf(a Analysis, kind string) []Signal {
	out := []Signal{}
	for _, s := range a.Signals {
		if s.Kind == kind {
			out = append(out, s)
		}
	}
	return out
}

// undecided returns the rules the analysis refuses to call "not observed".
func undecided(a Analysis) []string {
	for _, l := range a.Limitations {
		if strings.HasPrefix(l, presetUndecidedPrefix) {
			return strings.Split(l[strings.LastIndex(l, ": ")+2:], ", ")
		}
	}
	return nil
}

func auditRows(stamp, serial string) []string {
	common := func(id, kind, tail string) string {
		return row(id, "", map[string]any{"_raw": fmt.Sprintf("type=%s msg=audit(%s:%s): %s", kind, stamp, serial, tail)})
	}
	return []string{
		common("call-"+stamp+serial, "SYSCALL", `arch=c000003e syscall=59 success=yes exit=0 auid=1000 uid=33 euid=0 comm="id" uid=65532`),
		common("exec-"+stamp+serial, "EXECVE", `argc=2 a0="id" a1="uid=65532"`),
	}
}

func TestPresetDisabledPreservesLegacyAnalysis(t *testing.T) {
	file := jsonl(
		row("a", "/a?q=union+select+1", map[string]any{"jwt_alg": "none", "auth": "artex_demo"}),
		row("b", "/b?q=%3Cscript%3E", map[string]any{"vhost": "169.254.169.254"}),
	)
	c := presetParse(t, "", nil, file)
	off := presetAnalyze(c)
	if off.EngineVersion != "cert-investigation-v1" || len(off.Signals) != 1 || off.Signals[0].Kind != "multi_path_requests" {
		t.Fatalf("legacy signals changed: %+v", off.Signals)
	}
	raw, _ := json.Marshal(c)
	if strings.Contains(string(raw), "detection_preset") {
		t.Fatal("legacy collection serialization changed")
	}

	// An enabled preset only adds: everything the legacy analysis said remains.
	c.DetectionPreset = logdetect.PresetAOFSplunkV1
	on := presetAnalyze(c)
	if len(on.Signals) <= len(off.Signals) || len(on.Limitations) <= len(off.Limitations) {
		t.Fatal("preset added no result")
	}
	if !reflect.DeepEqual(on.Signals[:len(off.Signals)], off.Signals) || !reflect.DeepEqual(on.Limitations[:len(off.Limitations)], off.Limitations) || !reflect.DeepEqual(on.NextSteps[:len(off.NextSteps)], off.NextSteps) {
		t.Fatal("preset rewrote legacy output")
	}
	on.Signals, on.Limitations, on.NextSteps = off.Signals, off.Limitations, off.NextSteps
	if !reflect.DeepEqual(on, off) {
		t.Fatal("preset changed other analysis fields")
	}
}

func TestUnknownPresetRejectedAndHarmless(t *testing.T) {
	for _, unknown := range []string{"synthetic-unknown-preset", "artex_splunk_v1", "artex_web_v1", "artex_audit_v1"} {
		_, err := ParseFilesWithPreset([]InputFile{jsonl(presetRow(t, "a", nil))}, presetScope(), DefaultMapping(), true, false, nil, unknown)
		if !errors.Is(err, ErrInvalid) || strings.Contains(err.Error(), unknown) {
			t.Fatalf("disallowed preset %q accepted or echoed: %v", unknown, err)
		}
	}
	const unknown = "synthetic-unknown-preset"
	c := presetParse(t, "", nil, jsonl(presetRow(t, "a", map[string]any{"jwt_alg": "none"})))
	off := presetAnalyze(c)
	c.DetectionPreset = unknown
	on := presetAnalyze(c)
	raw, _ := json.Marshal(on)
	if len(on.Limitations) != len(off.Limitations)+1 || !reflect.DeepEqual(on.Signals, off.Signals) || strings.Contains(string(raw), unknown) {
		t.Fatal("unknown preset was silent, active, or echoed")
	}
}

func TestKnownVerificationExcludedOnlyWithinRun(t *testing.T) {
	file := jsonl(presetRow(t, "a", map[string]any{"jwt_alg": "none", "liminwall_verification_id": "run-1"}))
	c := presetParse(t, logdetect.PresetAOFWebV1, []string{"run-1"}, file)
	if len(signalsOf(presetAnalyze(c), "web_jwt_none")) != 0 {
		t.Fatal("registered verification reported as a finding")
	}
	// The caller clears the flag when the event is outside the actual run window.
	c.Events[0].KnownLiminwall = false
	if len(signalsOf(presetAnalyze(c), "web_jwt_none")) != 1 {
		t.Fatal("marker alone hid an event outside its run")
	}
	c = presetParse(t, logdetect.PresetAOFWebV1, []string{"run-2"}, file)
	if len(signalsOf(presetAnalyze(c), "web_jwt_none")) != 1 {
		t.Fatal("unregistered marker hid an event")
	}
}

func TestPresetExcludesAlertRows(t *testing.T) {
	for _, kind := range []string{"alert", "ALERT", "警報", "경보"} {
		request := presetRow(t, "request", map[string]any{"jwt_alg": "none"})
		alert := presetRow(t, "alert", map[string]any{"jwt_alg": "none", "event_kind": kind})
		s := signalsOf(presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(request, alert))), "web_jwt_none")
		if len(s) != 1 || len(s[0].EvidenceRefs) != 1 {
			t.Errorf("%s: alert counted as a second request: %+v", kind, s)
		}
		only := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(alert)))
		if len(signalsOf(only, "web_jwt_none")) != 0 || !slices.Contains(undecided(only), "web_jwt_none") {
			t.Errorf("%s: alert row used as detection or as negative evidence", kind)
		}
	}
}

func TestMissingFieldCannotProduceFalseClean(t *testing.T) {
	a := presetAnalyze(presetParse(t, logdetect.PresetAOFSplunkV1, nil, jsonl(presetRow(t, "a", nil))))
	for _, id := range []string{"web_jwt_none", "web_ssrf_metadata", "web_ua_rotation", "art_account", "audit_user_exec"} {
		if !slices.Contains(undecided(a), id) {
			t.Errorf("%s: absent field reported as clean", id)
		}
	}
	if slices.Contains(undecided(a), "web_xss") {
		t.Error("usable URI treated as missing")
	}

	clean := map[string]any{"jwt_alg": "HS256"}
	if slices.Contains(undecided(presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(presetRow(t, "a", clean))))), "web_jwt_none") {
		t.Fatal("usable algorithm treated as missing")
	}
	// A value we could not read or inspect must not be covered up by a clean row.
	for name, extra := range map[string]map[string]any{
		"conflicting values": {"jwt_alg": []string{"HS256", "none"}},
		"nested value":       {"jwt_alg": map[string]any{"name": "none"}},
		"oversized body":     {"req_body": strings.Repeat("x", 64<<10) + "<script>"},
	} {
		b := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(presetRow(t, "a", clean), presetRow(t, "b", extra))))
		for _, id := range []string{"web_jwt_none", "web_xss"} {
			if !slices.Contains(undecided(b), id) {
				t.Errorf("%s: %s reported as clean", name, id)
			}
		}
	}
	// Without its header a CSV row has no field names.
	c := presetParse(t, logdetect.PresetAOFWebV1, nil, InputFile{Name: "a.csv", Content: "timestamp,target,path,jwt_alg\n2026-01-01T00:05:00Z,juice-shop:3000,/a,HS256\n"})
	c.Files = nil
	if !slices.Contains(undecided(presetAnalyze(c)), "web_xss") {
		t.Error("unreadable record reported as clean")
	}
}

func TestTruncationCannotProduceFalseClean(t *testing.T) {
	c := presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(presetRow(t, "a", map[string]any{"jwt_alg": "none"})))
	if slices.Contains(undecided(presetAnalyze(c)), "web_xss") {
		t.Fatal("complete collection cannot be judged")
	}
	truncated, incomplete := c, c
	truncated.Stats.Truncated = 1
	incomplete.Complete = false
	for name, partial := range map[string]Collection{"truncated": truncated, "incomplete": incomplete} {
		a := presetAnalyze(partial)
		if !slices.Contains(undecided(a), "web_xss") {
			t.Errorf("%s collection reported as clean", name)
		}
		if len(signalsOf(a, "web_jwt_none")) != 1 {
			t.Errorf("%s collection lost positive evidence", name)
		}
	}
}

func presetMixedFiles() []InputFile {
	rows := []string{}
	for i := range 52 {
		rows = append(rows, row(fmt.Sprint("web-", i), "/index?cmd=canary-uri", map[string]any{
			"useragent": fmt.Sprint("canary-agent-", i), "auth": fmt.Sprint("artex-canary-auth-", i%4), "jwt_user": "redteam_canary-jwt_1767225600",
			"jwt_alg": "none", "vhost": "169.254.169.254", "req_body": "password=canary-body' <script>", "authorization": "Bearer canary-token",
			"target": "http://juice-shop:3000/?key=canary-target",
		}))
	}
	return []InputFile{
		jsonl(rows...),
		{Name: "export.csv", Content: "timestamp,target,path,source_ip,useragent,jwt_alg,vhost,auth,req_body\n" +
			"2026-01-01T00:06:00Z,juice-shop:3000,/csv,192.0.2.9,canary-agent-csv,invalid,x.oast.example,adm42,\"q=canary-body\nunion select 1\"\n"},
		{Name: "audit.jsonl", Content: strings.Join(auditRows("1767225900.123", "456"), "\n")},
	}
}

func TestEveryPresetEvidenceRefExists(t *testing.T) {
	for _, preset := range []string{logdetect.PresetAOFSplunkV1, logdetect.PresetAOFWebV1, logdetect.PresetAOFAuditV1} {
		c := presetParse(t, preset, nil, presetMixedFiles()...)
		refs := map[string]bool{}
		for _, e := range c.Events {
			refs[e.Ref] = true
		}
		found := 0
		for _, s := range presetAnalyze(c).Signals {
			if s.Kind == "multi_path_requests" {
				continue
			}
			found++
			if len(s.EvidenceRefs) == 0 {
				t.Errorf("%s: %s has no evidence", preset, s.Kind)
			}
			for _, ref := range s.EvidenceRefs {
				if !refs[ref] {
					t.Errorf("%s: ungrounded ref %s", preset, ref)
				}
			}
		}
		if found == 0 {
			t.Errorf("%s produced no signals", preset)
		}
	}
}

func TestPresetOutputContainsNoSensitiveValues(t *testing.T) {
	c := presetParse(t, logdetect.PresetAOFSplunkV1, nil, presetMixedFiles()...)
	a := presetAnalyze(c)
	if len(signalsOf(a, "web_ua_rotation")) == 0 || len(signalsOf(a, "art_multi_account")) == 0 {
		t.Fatal("fixture does not exercise the sensitive rules")
	}
	a.Timeline = nil // Legacy output: shows the recorded path by design.
	a.Signals = slices.DeleteFunc(a.Signals, func(s Signal) bool { return s.Kind == "multi_path_requests" })
	raw, _ := json.Marshal(a)
	for _, value := range []string{"canary", "adm42", "<script", "union select"} {
		if strings.Contains(strings.ToLower(string(raw)), value) {
			t.Errorf("analysis exposes %q", value)
		}
	}
	// Outside the original record, the event gains no copy of these values.
	for _, e := range c.Events {
		e.Raw, e.Path, e.Target = "", "", ""
		raw, _ = json.Marshal(e)
		if strings.Contains(string(raw), "canary") {
			t.Fatal("event stores a second copy of a sensitive value")
		}
	}
}

func TestPresetResultDeterministic(t *testing.T) {
	c := presetParse(t, logdetect.PresetAOFSplunkV1, nil, presetMixedFiles()...)
	want := presetAnalyze(c)
	keys := map[string]bool{}
	for _, s := range want.Signals {
		key := s.Kind + ":" + s.Key
		if keys[key] {
			t.Error("duplicate display key", key)
		}
		keys[key] = true
	}
	reversed := c
	reversed.Events = slices.Clone(c.Events)
	slices.Reverse(reversed.Events)
	for range 5 {
		if !reflect.DeepEqual(want, presetAnalyze(c)) || !reflect.DeepEqual(want, presetAnalyze(reversed)) {
			t.Fatal("result depends on order")
		}
	}
}

func TestPresetSignalLimitIsReported(t *testing.T) {
	rows := []string{}
	for i := range maxPresetSignalsPerRule + 1 {
		rows = append(rows, presetRow(t, fmt.Sprint(i), map[string]any{"jwt_alg": "none", "source": fmt.Sprint("sensor-", i), "vhost": "169.254.169.254"}))
	}
	a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(rows...)))
	if n := len(signalsOf(a, "web_jwt_none")); n != maxPresetSignalsPerRule {
		t.Fatal("unbounded signals", n)
	}
	if len(signalsOf(a, "web_ssrf_metadata")) == 0 || !strings.Contains(strings.Join(a.Limitations, "\n"), "web_jwt_none") {
		t.Fatal("one rule hid another, or the limit was silent")
	}
}

func TestPresetCSVJSONLAndAuditTogether(t *testing.T) {
	c := presetParse(t, logdetect.PresetAOFSplunkV1, nil, presetMixedFiles()...)
	a := presetAnalyze(c)
	csvRef, auditRefs := "", []string{}
	for _, e := range c.Events {
		switch e.FileName {
		case "export.csv":
			csvRef = e.Ref
		case "audit.jsonl":
			auditRefs = append(auditRefs, e.Ref)
		}
	}
	slices.Sort(auditRefs)
	// The CSV record supplies the algorithm, host, account and quoted body.
	for _, kind := range []string{"web_jwt_invalid", "web_oast_host", "art_typed_account_candidate", "web_sqli"} {
		if s := signalsOf(a, kind); len(s) != 1 || !slices.Equal(s[0].EvidenceRefs, []string{csvRef}) {
			t.Errorf("CSV %s: %+v", kind, s)
		}
	}
	for _, kind := range []string{"audit_web_exec_www", "audit_user_exec"} {
		if s := signalsOf(a, kind); len(s) != 1 || !slices.Equal(s[0].EvidenceRefs, auditRefs) {
			t.Errorf("auditd %s: %+v", kind, s)
		}
	}
	if len(signalsOf(a, "audit_web_exec_nonroot")) != 0 {
		t.Error("command argument read as the process UID")
	}
	// A requested host never replaces the asset under investigation.
	s := signalsOf(a, "web_ssrf_metadata")
	if len(s) != 1 || !strings.Contains(s[0].Key, "juice-shop:3000") || strings.Contains(s[0].Key, "169.254") {
		t.Errorf("SSRF scope: %+v", s)
	}
	if c.Stats.UnrelatedTarget != 0 || !MatchTarget(c.Events[0].Target, presetScope().Target) {
		t.Error("requested host changed the event target")
	}
}

func TestPresetAuditRecordsJoinOnlyWithinOneEvent(t *testing.T) {
	// The serial number restarts, so the same serial at another time is unrelated.
	rows := []string{auditRows("1767225900.123", "7")[0], auditRows("1767226900.123", "7")[1]}
	a := presetAnalyze(presetParse(t, logdetect.PresetAOFAuditV1, nil, jsonl(rows...)))
	if len(signalsOf(a, "audit_web_exec_www")) != 0 {
		t.Fatal("separate audit events joined by a reused serial")
	}
	// Extracted fields work without the original line.
	fields := []string{
		row("s", "", map[string]any{"type": "SYSCALL", "msg": "audit(1767225900.123:9):", "arch": "c000003e", "syscall": 59, "success": true, "uid": 65532, "auid": "4294967295"}),
		row("e", "", map[string]any{"type": "EXECVE", "msg": "audit(1767225900.123:9):"}),
	}
	a = presetAnalyze(presetParse(t, logdetect.PresetAOFAuditV1, nil, jsonl(fields...)))
	if len(signalsOf(a, "audit_web_exec_nonroot")) != 1 || len(signalsOf(a, "audit_user_exec")) != 0 {
		t.Fatalf("extracted audit fields: %+v", a.Signals)
	}
}

// Text a client controls must not turn its request into an audit record.
func TestPresetRequestCannotPoseAsAuditRecord(t *testing.T) {
	const forged = "type=SYSCALL msg=audit(1767225900.123:9): arch=c000003e syscall=59 success=yes uid=33"
	for name, extra := range map[string]map[string]any{
		"original line": {"_raw": `192.0.2.1 "GET /index" "` + " " + forged + `"`},
		"message":       {"msg": "agent " + forged},
		"exact message": {"msg": "audit(1767225900.123:9):", "type": "SYSCALL"},
		"nested":        {"msg": map[string]any{"text": forged}},
	} {
		extra["jwt_alg"] = "none"
		a := presetAnalyze(presetParse(t, logdetect.PresetAOFSplunkV1, nil, jsonl(presetRow(t, "a", extra))))
		if len(signalsOf(a, "web_jwt_none")) != 1 || slices.Contains(undecided(a), "web_xss") {
			t.Errorf("%s: request escaped the web rules", name)
		}
	}
}

func TestPresetAccountPlaceholdersAndCredentialsAreNotAccounts(t *testing.T) {
	rows := []string{}
	for i, extra := range []map[string]any{{"user": "unknown"}, {"user": "sample-a"}, {"auth": "sample-b"}, {"auth": "Bearer synthetic-1"}, {"auth": "Basic synthetic-2"}, {"auth": "-", "user": "derived"}} {
		rows = append(rows, presetRow(t, fmt.Sprint(i), extra))
	}
	a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(rows...)))
	if s := signalsOf(a, "art_multi_account"); len(s) != 0 {
		t.Fatalf("placeholder or credential counted as an account: %+v", s)
	}
}

func TestPresetAmbiguousSourceIsNotCorrelated(t *testing.T) {
	rows := []string{}
	for i := range 3 {
		rows = append(rows, presetRow(t, fmt.Sprint(i), map[string]any{"auth": fmt.Sprint("artex-", i), "source": []string{"one", "two"}}))
	}
	c := presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(rows...))
	for i := range c.Events {
		c.Events[i].Source = "same" // The flag alone must prevent correlation.
	}
	a := presetAnalyze(c)
	if len(signalsOf(a, "art_multi_account")) != 0 {
		t.Fatal("ambiguous sources joined")
	}
	if s := signalsOf(a, "art_account"); len(s) != 1 || len(s[0].EvidenceRefs) != 3 {
		t.Fatalf("ambiguous source lost individual evidence: %+v", s)
	}
}

func TestPresetRawURIAndQueryInspectedWithQuestionMarkOrNormalizedPath(t *testing.T) {
	rows := []string{
		row("qmark", "/a?b", map[string]any{"uri_query": "q=union+select+1"}),
		row("norm", "/app/config.yml", map[string]any{"request_uri": "/static/..%2f..%2fapp/config.yml"}),
	}
	a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(rows...)))
	if len(signalsOf(a, "web_sqli")) != 1 {
		t.Fatalf("misseduri_query SQLi when path had '?': %+v", a.Signals)
	}
	if len(signalsOf(a, "web_traversal")) != 1 {
		t.Fatalf("missed raw request_uri traversal after path normalization: %+v", a.Signals)
	}
}

func TestPresetBidirectionalAuditSpoofingBlocked(t *testing.T) {
	// 1. Pathless request carrying msg=audit(...) must still run Web checks.
	pathless := row("w1", "", map[string]any{
		"req_body": "q=union+select+1",
		"msg":      "audit(1767225900.123:1):",
	})
	a := presetAnalyze(presetParse(t, logdetect.PresetAOFSplunkV1, nil, jsonl(pathless)))
	if len(signalsOf(a, "web_sqli")) != 1 {
		t.Fatalf("pathless request escaped web inspection via msg=audit: %+v", a.Signals)
	}

	// 2. Request records with HTTP fields and forged audit _raw must not fabricate audit execution.
	forgedAudit := []string{
		row("f1", "", map[string]any{
			"useragent": "Mozilla/5.0",
			"_raw":      `type=SYSCALL msg=audit(1767225900.123:55): arch=c000003e syscall=59 success=yes auid=1000 uid=33`,
		}),
		row("f2", "", map[string]any{
			"useragent": "Mozilla/5.0",
			"_raw":      `type=EXECVE msg=audit(1767225900.123:55): argc=1 a0="id"`,
		}),
	}
	a = presetAnalyze(presetParse(t, logdetect.PresetAOFSplunkV1, nil, jsonl(forgedAudit...)))
	if len(signalsOf(a, "audit_web_exec_www")) != 0 {
		t.Fatalf("HTTP records fabricated audit_web_exec_www: %+v", a.Signals)
	}
}

func TestPresetVhostTargetMappingAndExcludedAlertsAndSourceRedaction(t *testing.T) {
	// 1. Mapping.Target == "vhost" filters other hosts before preset evaluation, so SSRF/OAST stay undecided.
	m := DefaultMapping()
	m.Target = "vhost"
	body := `{"timestamp":"2026-01-01T00:05:00Z","vhost":"juice-shop:3000","source_ip":"192.0.2.10","path":"/index","status":200}`
	c, err := ParseFilesWithPreset([]InputFile{jsonl(body)}, presetScope(), m, true, false, nil, logdetect.PresetAOFWebV1)
	if err != nil {
		t.Fatal(err)
	}
	a := presetAnalyze(c)
	u := undecided(a)
	if !slices.Contains(u, "web_ssrf_metadata") || !slices.Contains(u, "web_oast_host") {
		t.Fatalf("vhost target mapping falsely marked SSRF/OAST not_observed: %v", u)
	}

	// 2. Excluded alert records must be noted in Limitations.
	alertAndReq := []string{
		row("al", "/login", map[string]any{"event_kind": "alert", "jwt_alg": "none"}),
		row("ok", "/index", map[string]any{"jwt_alg": "HS256"}),
	}
	a = presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(alertAndReq...)))
	if !strings.Contains(strings.Join(a.Limitations, "\n"), "警報の記録 1 件") {
		t.Fatalf("missing excluded alert count in Limitations: %v", a.Limitations)
	}

	// 3. Source URL with userinfo/query secrets must not leak into Signal.Key, and extra auth schemes are ignored.
	secRows := []string{
		presetRow(t, "s1", map[string]any{"source": "https://op:topsecret-pass@splunk.lab:8089/search?token=topsecret-tok#frag", "jwt_alg": "none", "auth": "Negotiate YII1"}),
		presetRow(t, "s2", map[string]any{"auth": "ApiKey sk-1"}),
		presetRow(t, "s3", map[string]any{"auth": "NTLM TlR1"}),
		presetRow(t, "s4", map[string]any{"auth": "Token tok-1"}),
	}
	a = presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(secRows...)))
	rawOut, _ := json.Marshal(a)
	if strings.Contains(string(rawOut), "topsecret") {
		t.Fatalf("source URL secret leaked into analysis output: %s", string(rawOut))
	}
	if len(signalsOf(a, "art_multi_account")) != 0 {
		t.Fatalf("credential headers counted as distinct accounts: %+v", signalsOf(a, "art_multi_account"))
	}
}
