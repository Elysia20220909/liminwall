package logdetect

import (
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

var (
	sqlPattern       = regexp.MustCompile(`(?i)\b(?:union\s+(?:all\s+)?select\b|sleep\s*\(|information_schema\b|benchmark\s*\()`)
	xssPattern       = regexp.MustCompile(`(?i)<script\b|\bon(?:error|load)\s*=|\balert\s*\(|javascript:`)
	traversalPattern = regexp.MustCompile(`(?i)\.\.[/\\]|etc/passwd\b`)
	commandPattern   = regexp.MustCompile(`(?i)(?:^|[?&;])cmd=`)
	forgeryPattern   = regexp.MustCompile(`(?i)[\r\n]|\\[rn]|%0[ad]|\\(?:x|u00)0[ad]`)
	domainAccount    = regexp.MustCompile(`^[A-Za-z0-9._-]+\\{1,2}[A-Za-z0-9._-]+$`)
	escapedBreak     = regexp.MustCompile(`(?i)\\(?:x|u00)0[ad]`)
)

// Bound work per field. Skip oversized fields rather than silently treating
// a partial scan as coverage. Decode each input byte at most once, preserving
// malformed escapes without losing valid escapes later in the same field.
const maxFieldBytes = 64 << 10

func decodeOnce(raw string) string {
	if !strings.ContainsAny(raw, "%+") {
		return raw
	}
	var b strings.Builder
	b.Grow(len(raw))
	for i := 0; i < len(raw); i++ {
		if raw[i] == '%' && i+2 < len(raw) {
			if x, err := strconv.ParseUint(raw[i+1:i+3], 16, 8); err == nil {
				b.WriteByte(byte(x))
				i += 2
				continue
			}
		}
		if raw[i] == '+' {
			b.WriteByte(' ')
		} else {
			b.WriteByte(raw[i])
		}
	}
	return b.String()
}

func (a *analysis) inspectWeb(o Observation) {
	w := o.Web
	check := func(id string, match bool) {
		a.covered(id)
		if !match {
			return
		}
		s := indicator(o, id, StatusSuspicious)
		switch id {
		case "web_sqli_quote_probe":
			s.Status = StatusManualReview
		case "web_cmd_webshell":
			s.Summary = "A text match alone does not establish command execution."
		}
		a.emit(s)
	}
	var sql, quote, xss, traversal, command, crlf, scanned, scannedURI bool
	scanField := func(raw string, isURI bool) {
		if len(raw) > maxFieldBytes {
			a.blocked("web_sqli", "web_sqli_quote_probe", "web_xss", "web_traversal", "web_cmd_webshell")
			if isURI {
				a.blocked("web_uri_crlf")
			}
			return
		}
		if !present(raw) {
			return
		}
		scanned = true
		decoded := decodeOnce(raw)
		if isURI {
			scannedURI = true
			crlf = crlf || strings.ContainsAny(decoded, "\r\n")
		}
		variants := []string{raw, decoded}
		if raw == decoded {
			variants = variants[:1]
		}
		for _, v := range variants {
			sql = sql || sqlPattern.MatchString(v)
			quote = quote || strings.Contains(v, "'")
			xss = xss || xssPattern.MatchString(v)
			traversal = traversal || traversalPattern.MatchString(v)
			command = command || commandPattern.MatchString(v)
		}
	}
	scanField(w.URI, true)
	for _, u := range w.ExtraURIs {
		scanField(u, true)
	}
	for _, q := range w.Queries {
		if present(q) {
			scanField("?"+strings.TrimPrefix(q, "?"), true)
		}
	}
	scanField(w.ReqBody, false)
	for _, body := range w.ExtraBodies {
		scanField(body, false)
	}
	if scannedURI {
		check("web_uri_crlf", crlf)
	}
	if scanned {
		check("web_sqli", sql)
		check("web_sqli_quote_probe", quote && !sql)
		check("web_xss", xss)
		check("web_traversal", traversal)
		check("web_cmd_webshell", command)
	}
	var jwtNone, jwtInvalid, jwtSeen bool
	for _, rawAlg := range append([]string{w.JWTAlg}, w.ExtraJWTAlgs...) {
		if alg := strings.TrimSpace(rawAlg); present(alg) {
			jwtSeen = true
			jwtNone = jwtNone || strings.EqualFold(alg, "none")
			jwtInvalid = jwtInvalid || strings.EqualFold(alg, "invalid")
		}
	}
	if jwtSeen {
		check("web_jwt_none", jwtNone)
		check("web_jwt_invalid", jwtInvalid)
	}
	var ssrfHost, oastHost, hostSeen bool
	for _, rawHost := range append([]string{w.RequestedHost}, w.ExtraHosts...) {
		if !present(rawHost) {
			continue
		}
		if host := requestedHost(rawHost); present(host) {
			hostSeen = true
			ssrfHost = ssrfHost || host == "169.254.169.254" || host == "100.100.100.200"
			oastHost = oastHost || strings.Contains("."+host, ".oast.")
		} else {
			a.blocked("web_ssrf_metadata", "web_oast_host")
		}
	}
	if hostSeen {
		check("web_ssrf_metadata", ssrfHost)
		check("web_oast_host", oastHost)
	}
	// Never interpret ordinary JSON escapes in a request body as log forgery.
	var forgery, authSeen bool
	for _, candidate := range append([]string{w.AuthAccount, w.JWTAccount}, w.ForgeryInputs...) {
		if present(candidate) {
			authSeen = true
		}
		if forgedAccount(candidate) {
			forgery = true
		}
	}
	if forgery || authSeen {
		check("web_log_forgery", forgery)
	}
}

func forgedAccount(s string) bool {
	if !forgeryPattern.MatchString(s) {
		return false
	}
	if escapedBreak.MatchString(s) {
		return true
	}
	trimmed := strings.TrimSpace(s)
	if domainAccount.MatchString(trimmed) {
		return false
	}
	if _, rest, ok := strings.Cut(trimmed, " "); ok && domainAccount.MatchString(strings.TrimSpace(rest)) {
		return false
	}
	return true
}

func requestedHost(raw string) string {
	host, port, hasPort := strings.Cut(strings.ToLower(strings.TrimSpace(raw)), ":")
	if hasPort {
		if _, err := strconv.ParseUint(port, 10, 16); err != nil {
			return ""
		}
	}
	host = strings.TrimSuffix(host, ".")
	if strings.ContainsAny(host, "/\\@?# \r\n\t") || strings.Contains(host, "..") || strings.HasPrefix(host, ".") {
		return ""
	}
	return host
}

type httpKey struct{ source, target string }
type httpBuckets map[httpKey]map[time.Time][]string

func (b httpBuckets) add(o Observation) {
	code := o.Web.StatusCode
	if o.SourceAmbiguous || !present(o.Source) || !present(o.Target) || o.Timestamp.IsZero() || code == nil || *code < 100 || *code > 599 {
		return
	}
	key := httpKey{o.Source, o.Target}
	if b[key] == nil {
		b[key] = make(map[time.Time][]string)
	}
	t := o.Timestamp.UTC().Truncate(window)
	// A bucket with observed non-500 responses has a known zero. Missing
	// intervals do not supply a baseline even for a complete collection.
	refs := b[key][t]
	if *code == 500 {
		refs = append(refs, o.Ref)
	}
	b[key][t] = refs
}

func (b httpBuckets) evaluate(a *analysis) {
	if !a.complete {
		return
	}
	for key, series := range b {
		for at, refs := range series {
			if len(refs) < 5 {
				continue
			}
			var prev [6]int
			full := true
			for i := range prev {
				values, ok := series[at.Add(-time.Duration(i+1)*window)]
				if !ok {
					full = false
					break
				}
				prev[i] = len(values)
			}
			if !full {
				continue
			}
			slices.Sort(prev[:])
			// Compare twice the median to preserve half-integer thresholds.
			if 2*len(refs) >= 3*(prev[2]+prev[3]) {
				a.emit(Signal{RuleID: "web_http500_spike", Source: key.source, Target: key.target, Status: StatusSuspicious, Count: len(refs), EvidenceRefs: refs})
			}
		}
	}
}
