package logdetect

import (
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestWeb(t *testing.T) {
	w := WebFields{URI: "/%zz/%2e%2e%2f?q=UNION+SELECT+1&x=%3Cscript%3E&cmd=sample%0A", JWTAlg: "NoNe", RequestedHost: "169.254.169.254:80", AuthAccount: "sample\nline"}
	r := web(event("a", w))
	for _, id := range []string{"web_sqli", "web_xss", "web_traversal", "web_cmd_webshell", "web_jwt_none", "web_ssrf_metadata", "web_uri_crlf", "web_log_forgery"} {
		if s := hits(r, id); len(s) != 1 || s[0].Target != "asset" {
			t.Errorf("%s missing/incorrect %v", id, s)
		}
	}
	status(t, r, "web_jwt_invalid", StatusNotObserved)
	for _, q := range []string{"%27", "'"} {
		r := web(event("b", WebFields{URI: "/?q=" + q}))
		status(t, r, "web_sqli_quote_probe", StatusManualReview)
		status(t, r, "web_sqli", StatusNotObserved)
	}
	for _, v := range []string{"cmd=x", "?cmd=x", ";cmd=x", "&cmd=x"} {
		status(t, web(event("c", WebFields{URI: v})), "web_cmd_webshell", StatusSuspicious)
	}
	for _, v := range []string{"../", "..\\", "%2e%2e%2f"} {
		status(t, web(event("d", WebFields{URI: v})), "web_traversal", StatusSuspicious)
	}
	r = web(event("e", WebFields{URI: "/%0d", JWTAlg: "INVALID", JWTAccount: "x\\r\\ny", RequestedHost: "100.100.100.200:443"}))
	for _, id := range []string{"web_jwt_invalid", "web_log_forgery", "web_ssrf_metadata", "web_uri_crlf"} {
		if len(hits(r, id)) != 1 {
			t.Error(id)
		}
	}
	status(t, r, "web_jwt_none", StatusNotObserved)
	for _, host := range []string{"oast.example", "x.OAST.example.:443"} {
		status(t, web(event("a", WebFields{RequestedHost: host})), "web_oast_host", StatusSuspicious)
	}
}
func TestWebBoundaries(t *testing.T) {
	for _, host := range []string{"coast.example", "169.254.169.254.example", "169.254.169.254:bad", "1100.100.100.200"} {
		r := web(event("a", WebFields{RequestedHost: host, URI: "/index?subcmd=help&x=%zz%252e%252e%252f", ReqBody: "{\"x\":\"sample\\nline\"}", AuthAccount: "sample"}))
		if len(r.Signals) != 0 {
			t.Errorf("false positive %s %v", host, r.Signals)
		}
	}
	r := web(event("b", WebFields{URI: strings.Repeat("x", 1<<20) + "%3cscript%3e"}))
	status(t, r, "web_xss", StatusInsufficientData)
}
func bucketEvents(counts ...int) []Observation {
	var obs []Observation
	for idx, n := range counts {
		for range n {
			o := event(strconv.Itoa(len(obs)), WebFields{StatusCode: ptr(500)})
			o.Timestamp = start.Add(time.Duration(idx) * 10 * time.Minute)
			obs = append(obs, o)
		}
	}
	return obs
}
func TestCommandRequiresParameter(t *testing.T) {
	for _, uri := range []string{"/shell.php", "/index;id", "/index?subcmd=help", "/cmd=help"} {
		status(t, web(event("ref", WebFields{URI: uri})), "web_cmd_webshell", StatusNotObserved)
	}
}

func TestForgeryControlOnly(t *testing.T) {
	for _, account := range []string{"\r", "\n", `x\x0Aadmin`, `x\x0dadmin`, `x\u000aadmin`, `x\u000Dadmin`} {
		status(t, web(event("ref", WebFields{JWTAccount: account})), "web_log_forgery", StatusSuspicious)
	}
	for _, domainUser := range []string{`CORP\nakamura`, `CORP\ralph`, `CORP\\nakamura`} {
		status(t, web(event("ref", WebFields{AuthAccount: domainUser})), "web_log_forgery", StatusNotObserved)
	}
}

func TestWebBlockedCoverageSurvivesCleanSibling(t *testing.T) {
	clean := event("clean", WebFields{URI: "/ok", ReqBody: "x=1", RequestedHost: "example.com"})
	bigURI := event("big-uri", WebFields{URI: strings.Repeat("a", maxFieldBytes+1)})
	r := web(bigURI, clean)
	for _, id := range []string{"web_sqli", "web_sqli_quote_probe", "web_xss", "web_traversal", "web_cmd_webshell", "web_uri_crlf"} {
		status(t, r, id, StatusInsufficientData)
	}

	bigBody := event("big-body", WebFields{URI: "/ok", ReqBody: strings.Repeat("b", maxFieldBytes+1)})
	r = web(bigBody, clean)
	for _, id := range []string{"web_sqli", "web_sqli_quote_probe", "web_xss", "web_traversal", "web_cmd_webshell"} {
		status(t, r, id, StatusInsufficientData)
	}

	for _, badHost := range []string{"[::ffff:169.254.169.254]", "169.254.169.254:99999"} {
		bad := event("bad-host", WebFields{URI: "/ok", RequestedHost: badHost})
		r = web(bad, clean)
		status(t, r, "web_ssrf_metadata", StatusInsufficientData)
		status(t, r, "web_oast_host", StatusInsufficientData)
	}
}

func TestSpike(t *testing.T) {
	const id = "web_http500_spike"
	obs := bucketEvents(1, 1, 2, 2, 8, 8, 6)
	s := hits(web(obs...), id)
	if len(s) != 1 || s[0].Count != 6 || len(s[0].EvidenceRefs) != 6 {
		t.Errorf("three times median %v", s)
	}
	for _, flags := range [][2]bool{{false, false}, {true, true}} {
		status(t, Analyze(PresetArtexWebV1, flags[0], flags[1], obs), id, StatusInsufficientData)
	}
	for _, counts := range [][]int{{1, 1, 1, 1, 1, 6}, {1, 1, 0, 1, 1, 1, 6}, {1, 1, 1, 1, 1, 1, 4}, {1, 1, 1, 3, 3, 3, 5}, {1, 1, 2, 3, 3, 3, 7}} {
		status(t, web(bucketEvents(counts...)...), id, StatusInsufficientData)
	}
	obs[len(obs)-1].Web.StatusCode = ptr(503)
	status(t, web(obs...), id, StatusInsufficientData)
	obs[len(obs)-1].Web.StatusCode = ptr(500)
	obs[len(obs)-1].Target = "other"
	status(t, web(obs...), id, StatusInsufficientData)
}
