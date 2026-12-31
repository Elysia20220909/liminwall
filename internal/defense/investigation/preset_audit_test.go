package investigation

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"github.com/Elysia20220909/liminwall/internal/defense/logdetect"
)

func TestPresetPathSubstringDoesNotSkipQuery(t *testing.T) {
	rows := []string{
		row("cmd", "/shell.php/cmd=id", map[string]any{"uri_query": "cmd=id"}),
		row("sql", "/xunion+select+1", map[string]any{"uri_query": "union+select+1"}),
	}
	a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(rows...)))
	if len(signalsOf(a, "web_cmd_webshell")) != 1 {
		t.Fatalf("path substring skipped uri_query cmd check: %+v", a.Signals)
	}
	if len(signalsOf(a, "web_sqli")) != 1 {
		t.Fatalf("path substring skipped uri_query SQLi check: %+v", a.Signals)
	}
}

func TestPresetAliasesAndRawJSONAreNotHiddenByPlaceholders(t *testing.T) {
	t.Run("query_string after dash uri_query", func(t *testing.T) {
		a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(
			presetRow(t, "q1", map[string]any{"uri_query": "-", "query_string": "q=union+select+1"}),
		)))
		if len(signalsOf(a, "web_sqli")) != 1 {
			t.Fatalf("uri_query '-' hid query_string SQLi: %+v", a.Signals)
		}
	})

	t.Run("request_body after dash req_body", func(t *testing.T) {
		a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(
			presetRow(t, "b1", map[string]any{"req_body": "-", "request_body": "<script>alert(1)</script>"}),
		)))
		if len(signalsOf(a, "web_xss")) != 1 {
			t.Fatalf("req_body '-' hid request_body XSS: %+v", a.Signals)
		}
	})

	t.Run("conflicting vhost and requested_host", func(t *testing.T) {
		a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(
			presetRow(t, "clean", map[string]any{"vhost": "app.example"}),
			presetRow(t, "ssrf", map[string]any{"vhost": "app.example", "requested_host": "169.254.169.254"}),
		)))
		if len(signalsOf(a, "web_ssrf_metadata")) != 1 {
			t.Fatalf("vhost hid requested_host SSRF: %+v", a.Signals)
		}
		if !slices.Contains(undecided(a), "web_oast_host") {
			t.Fatalf("conflicting host fields marked web_oast_host clean: %v", undecided(a))
		}
	})

	t.Run("inner _raw JSON not hidden by outer benign fields", func(t *testing.T) {
		a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(
			presetRow(t, "clean", map[string]any{"jwt_alg": "HS256"}),
			presetRow(t, "inner", map[string]any{
				"jwt_alg": "HS256",
				"_raw":    `{"jwt_alg":"none","uri_query":"q=union+select+1"}`,
			}),
		)))
		if len(signalsOf(a, "web_jwt_none")) != 1 || len(signalsOf(a, "web_sqli")) != 1 {
			t.Fatalf("outer fields hid inner _raw JSON findings: %+v", a.Signals)
		}
		if !slices.Contains(undecided(a), "web_jwt_invalid") {
			t.Fatalf("conflicting outer/inner jwt_alg marked web_jwt_invalid clean: %v", undecided(a))
		}
	})
}

func TestPresetMappedUserAndOpaqueCredentials(t *testing.T) {
	for name, authVal := range map[string]string{
		"bearer credential": "Bearer synthetic-tok",
		"scheme only":       "bearer",
		"dash placeholder":  "-",
	} {
		t.Run(name, func(t *testing.T) {
			a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(
				presetRow(t, "u1", map[string]any{"auth": authVal, "user": "artex-bot"}),
			)))
			if len(signalsOf(a, "art_account")) != 1 {
				t.Fatalf("auth=%q hid mapped user artex-bot: %+v", authVal, a.Signals)
			}
		})
	}

	// An opaque token without a decoded username cannot prove absence of attacker accounts.
	a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(
		presetRow(t, "c1", map[string]any{"auth": "alice"}),
		presetRow(t, "c2", map[string]any{"auth": "Bearer opaque-undecoded-token"}),
	)))
	if !slices.Contains(undecided(a), "art_account") {
		t.Fatalf("undecoded Bearer token allowed art_account to become not_observed: %v", undecided(a))
	}

	// Additional auth schemes (JWT, DPoP, AWS4-HMAC-SHA256) are credentials, not distinct accounts.
	credRows := []string{
		presetRow(t, "k1", map[string]any{"auth": "JWT eyJhbGciOiJIUzI1NiJ9"}),
		presetRow(t, "k2", map[string]any{"auth": "DPoP eyJ0eXAiOiJkcG9wK2p3dCJ9"}),
		presetRow(t, "k3", map[string]any{"auth": "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20260101"}),
	}
	a = presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(credRows...)))
	if len(signalsOf(a, "art_multi_account")) != 0 {
		t.Fatalf("JWT/DPoP/AWS4 headers counted as accounts: %+v", a.Signals)
	}
}

func TestPresetSchemePrefixedLogForgeryDetectedWithoutLeak(t *testing.T) {
	for name, forged := range map[string]string{
		"token percent0a": "token %0alogin ok admin-canary",
		"unknown newline": "unknown \nlogin ok admin-canary",
		"basic escaped":   `basic \nlogin ok admin-canary`,
	} {
		t.Run(name, func(t *testing.T) {
			a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(
				presetRow(t, "f1", map[string]any{"auth": forged}),
			)))
			if len(signalsOf(a, "web_log_forgery")) != 1 {
				t.Fatalf("%s missed web_log_forgery: %+v", name, a.Signals)
			}
			raw, _ := json.Marshal(a)
			if strings.Contains(string(raw), "admin-canary") {
				t.Fatalf("forged auth leaked into output: %s", string(raw))
			}
		})
	}
}

func TestPresetSyslogAuditAndHybridAuditBlocking(t *testing.T) {
	// 1. Syslog-prefixed auditd lines without HTTP fields are evaluated as auditd records.
	syslogAudit := []string{
		row("s1", "", map[string]any{"_raw": `Jan  1 00:05:00 web01 audispd: node=web01 type=SYSCALL msg=audit(1767225900.123:77): arch=c000003e syscall=59 success=yes auid=1000 uid=33`}),
		row("e1", "", map[string]any{"_raw": `Jan  1 00:05:00 web01 audispd: node=web01 type=EXECVE msg=audit(1767225900.123:77): argc=1 a0="id"`}),
	}
	a := presetAnalyze(presetParse(t, logdetect.PresetAOFSplunkV1, nil, jsonl(syslogAudit...)))
	if len(signalsOf(a, "audit_web_exec_www")) != 1 || len(signalsOf(a, "audit_user_exec")) != 1 {
		t.Fatalf("syslog-prefixed auditd missed execution: %+v", a.Signals)
	}

	// 2. Hybrid records mixing HTTP fields with msg=audit(...) must not fabricate audit execution
	// AND must keep audit rules undecided even when a clean non-matching audit event exists.
	hybrid := []string{
		row("clean-s", "", map[string]any{"_raw": `type=SYSCALL msg=audit(1767225900.123:10): arch=c000003e syscall=59 success=yes auid=unset uid=0`}),
		row("clean-e", "", map[string]any{"_raw": `type=EXECVE msg=audit(1767225900.123:10): argc=1 a0="true"`}),
		row("hyb-s", "/index", map[string]any{"_raw": `type=SYSCALL msg=audit(1767225900.123:88): arch=c000003e syscall=59 success=yes auid=1000 uid=33`}),
		row("hyb-e", "/index", map[string]any{"_raw": `type=EXECVE msg=audit(1767225900.123:88): argc=1 a0="id"`}),
	}
	a = presetAnalyze(presetParse(t, logdetect.PresetAOFSplunkV1, nil, jsonl(hybrid...)))
	if len(signalsOf(a, "audit_web_exec_www")) != 0 {
		t.Fatalf("hybrid HTTP record fabricated audit signal: %+v", a.Signals)
	}
	if !slices.Contains(undecided(a), "audit_web_exec_www") {
		t.Fatalf("hybrid audit record allowed clean sibling to mark audit_web_exec_www not_observed: %v", undecided(a))
	}
}

func TestPresetPathOnlyNoticeSpikeSeparationSourceHygieneAndSummaryIP(t *testing.T) {
	// Path-only logs emit a Limitation note, and web_http500_spike is not listed as a missing-field rule.
	a := presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(
		presetRow(t, "p1", map[string]any{"jwt_alg": "HS256"}),
	)))
	if slices.Contains(undecided(a), "web_http500_spike") {
		t.Fatalf("positive-only web_http500_spike listed in missing-field undecided: %v", undecided(a))
	}
	joined := strings.Join(a.Limitations, "\n")
	if !strings.Contains(joined, "web_http500_spike") || !strings.Contains(joined, "パス") {
		t.Fatalf("missing positive-only spike note or path-only note in Limitations: %v", a.Limitations)
	}

	// Distinct IPs produce distinct human-visible Signal.Summary text, and personal paths / complex URL passwords never leak.
	ipRows := []string{
		row("ip1", "/index", map[string]any{"source_ip": "192.0.2.10", "jwt_alg": "none", "source": `C:\Users\alice-secret\logs\access.jsonl`}),
		row("ip2", "/index", map[string]any{"source_ip": "192.0.2.99", "jwt_alg": "none", "source": "https://op:p@ss/w0rd-secret@splunk.lab:8089/search?token=tok-secret"}),
		row("ip3", "/index", map[string]any{"source_ip": "192.0.2.77", "jwt_alg": "none", "source": "/home/bob-secret/logs/x.log?token=tok-secret"}),
	}
	a = presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(ipRows...)))
	sigs := signalsOf(a, "web_jwt_none")
	if len(sigs) != 3 {
		t.Fatalf("expected 3 distinct source/IP signals, got %d: %+v", len(sigs), sigs)
	}
	if sigs[0].Summary == sigs[1].Summary {
		t.Fatalf("distinct sources/IPs produced identical Signal.Summary: %q", sigs[0].Summary)
	}
	raw, _ := json.Marshal(a)
	for _, secret := range []string{"alice-secret", "bob-secret", "p@ss", "w0rd-secret", "tok-secret"} {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("source leaked %q into analysis output: %s", secret, string(raw))
		}
	}

	// Splunk sources differing by ?host= query parameter must not collapse into one correlation bucket.
	splunkHosts := []string{
		presetRow(t, "h1", map[string]any{"source": "splunk://1?host=web1&token=tok-secret", "auth": "acct-1"}),
		presetRow(t, "h2", map[string]any{"source": "splunk://1?host=web2&token=tok-secret", "auth": "acct-2"}),
		presetRow(t, "h3", map[string]any{"source": "splunk://1?host=web3&token=tok-secret", "auth": "acct-3"}),
	}
	a = presetAnalyze(presetParse(t, logdetect.PresetAOFWebV1, nil, jsonl(splunkHosts...)))
	if len(signalsOf(a, "art_multi_account")) != 0 {
		t.Fatalf("distinct Splunk ?host= sources collapsed into false art_multi_account: %+v", a.Signals)
	}
}
