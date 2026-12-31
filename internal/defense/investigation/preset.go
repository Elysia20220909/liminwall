package investigation

import (
	"cmp"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/Elysia20220909/liminwall/internal/core/locale"
	"github.com/Elysia20220909/liminwall/internal/defense/logdetect"
)

const (
	maxPresetSignalsPerRule = 20
	// logdetect skips a longer field without reporting it, so its absence of a
	// match is not evidence.
	maxPresetFieldBytes = 64 << 10
)

var (
	presetUndecidedPrefix = locale.T("収集範囲または必要なフィールドが足りないため、次の検知ルールは「観測なし」と判定できません")

	// Optional syslog prefix must not contain HTTP quotes or query characters, so
	// client-controlled text later on an access-log line cannot pose as auditd.
	auditHeader = regexp.MustCompile(`^(?:(?:<[0-9]+>)?(?:[A-Z][a-z]{2}\s+[0-9]+\s+[0-9:]+|[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.+-]+Z?)\s+\S+\s+[^":?]+:\s+)?(?:node=\S+\s+)?type=([A-Z][A-Z0-9_]*)\s+msg=(audit\([0-9.]+:[0-9]+\)):`)
	auditID     = regexp.MustCompile(`^audit\([0-9.]+:[0-9]+\)`)
	auditMarker = regexp.MustCompile(`\bmsg=audit\([0-9.]+:[0-9]+\):`)
	auditToken  = regexp.MustCompile(`(?:^|\s)([a-z]+)=("[^"]*"|\S+)`)
)

// ParseFilesWithPreset rejects an unknown preset before reading any record.
func ParseFilesWithPreset(files []InputFile, s Scope, m Mapping, coverageConfirmed, targetScopeConfirmed bool, knownVerificationIDs []string, preset string) (Collection, error) {
	if logdetect.ValidatePreset(preset) != nil {
		return Collection{}, invalid(locale.T("ログ検知プリセットを確認してください"))
	}
	c, err := ParseFiles(files, s, m, coverageConfirmed, targetScopeConfirmed, knownVerificationIDs)
	c.DetectionPreset = preset
	return c, err
}

// applyLogDetectPreset only appends to the analysis. User agents, accounts,
// tokens and request bodies are read from the retained original record while
// the rules run. They are not copied to events, signals or limitations.
func applyLogDetectPreset(a Analysis, scope Scope, c Collection) Analysis {
	if c.DetectionPreset == logdetect.PresetNone {
		return a
	}
	if logdetect.ValidatePreset(c.DetectionPreset) != nil {
		a.Limitations = append(a.Limitations, locale.T("未対応のログ検知プリセットが指定されたため、追加の検知は実行していません。"))
		return a
	}
	obs, sources, labels, partial, pathOnlyWeb := presetObservations(scope, c)
	result := logdetect.Analyze(logdetect.Preset(c.DetectionPreset), c.Complete && partial == 0, c.Stats.Truncated > 0, obs)
	signals, limited := presetSignals(result.Signals, sources, labels)
	a.Signals = append(a.Signals, signals...)
	if len(signals) > 0 {
		a.NextSteps = append(a.NextSteps, locale.T("検知プリセットの指標を、元のログ・通常の利用・承認済みの点検と照合してください。"))
	}
	undecided := []string{}
	spikeUnfired := false
	for _, rule := range result.Rules {
		if rule.Status == logdetect.StatusInsufficientData {
			if rule.RuleID == "web_http500_spike" {
				spikeUnfired = true
				continue
			}
			undecided = append(undecided, rule.RuleID)
		}
	}
	if len(undecided) > 0 {
		a.Limitations = append(a.Limitations, presetUndecidedPrefix+": "+strings.Join(undecided, ", "))
	}
	if spikeUnfired {
		a.Limitations = append(a.Limitations, locale.T("HTTP 500 の急増検知（web_http500_spike）は、直前 1 時間の基準区間が揃い急増が観測された場合のみ報告します。"))
	}
	if pathOnlyWeb && (c.DetectionPreset == logdetect.PresetAOFWebV1 || c.DetectionPreset == logdetect.PresetAOFSplunkV1) {
		a.Limitations = append(a.Limitations, locale.T("クエリ文字列とリクエスト本文の欄がないため、Web 系ルールは記録されたパスだけを検査しました。"))
	}
	if alerts := countAlerts(c.Events); alerts > 0 {
		a.Limitations = append(a.Limitations, fmt.Sprintf(locale.T("警報の記録 %d 件は、検知プリセットの評価に含めていません。"), alerts))
	}
	if partial > 0 {
		a.Limitations = append(a.Limitations, fmt.Sprintf(locale.T("検知プリセットに必要な値を一意に読み取れない、または検査上限を超えるイベントが %d 件あります。"), partial))
	}
	if len(limited) > 0 {
		a.Limitations = append(a.Limitations, fmt.Sprintf(locale.T("検知プリセットの表示上限（1 ルール %d 件）を超えたため、一部を省略しました。期間や対象を絞ってください: %s"), maxPresetSignalsPerRule, strings.Join(limited, ", ")))
	}
	return a
}

func countAlerts(events []Event) int {
	n := 0
	for _, e := range events {
		if isAlertKind(e.EventKind) && !e.KnownLiminwall {
			n++
		}
	}
	return n
}

func sanitizeSingleSource(s string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return ""
	}
	if idx := strings.Index(s, "://"); idx > 0 {
		scheme, rest := s[:idx], s[idx+3:]
		rest, _, _ = strings.Cut(rest, "#")
		hier, rawQuery, hasQuery := strings.Cut(rest, "?")
		authority := hier
		if slash := strings.IndexByte(hier, '/'); slash >= 0 {
			authority = hier[:slash]
		}
		hasUser := strings.Contains(authority, "@")
		if !hasUser {
			if host, port, hasColon := strings.Cut(authority, ":"); hasColon {
				if _, err := strconv.ParseUint(port, 10, 16); host == "" || err != nil {
					hasUser = strings.Contains(hier, "@")
				}
			}
		}
		if hasUser {
			if at := strings.LastIndexByte(hier, '@'); at >= 0 {
				hier = hier[at+1:]
			}
		}
		out := scheme + "://" + hier
		if hasQuery {
			if q, err := url.ParseQuery(rawQuery); err == nil {
				kept := url.Values{}
				for _, k := range []string{"host", "index", "sourcetype", "source"} {
					for _, v := range q[k] {
						if v != "" && !strings.ContainsAny(v, ":/\\@?#") {
							kept.Add(k, v)
						}
					}
				}
				if enc := kept.Encode(); enc != "" {
					out += "?" + enc
				}
			}
		}
		return out
	}
	s, _, _ = strings.Cut(s, "?")
	s, _, _ = strings.Cut(s, "#")
	if strings.ContainsAny(s, `/\`) {
		norm := strings.TrimRight(strings.ReplaceAll(s, `\`, "/"), "/")
		if idx := strings.LastIndexByte(norm, '/'); idx >= 0 && idx+1 < len(norm) {
			return norm[idx+1:]
		}
	}
	return s
}

func sanitizePresetSource(s string) (string, string) {
	var parts []string
	if json.Unmarshal([]byte(s), &parts) == nil && len(parts) > 0 {
		display := []string{}
		for i := range parts {
			parts[i] = sanitizeSingleSource(parts[i])
			if i < 5 && parts[i] != "" && !slices.Contains(display, parts[i]) {
				display = append(display, parts[i])
			}
		}
		clean, _ := json.Marshal(parts)
		return string(clean), strings.Join(display, " / ")
	}
	clean := sanitizeSingleSource(s)
	return clean, clean
}

// presetObservations also returns a display key and readable label for each
// source, the count of partially unreadable events, and whether Web events
// lacked both query and request-body fields.
func presetObservations(scope Scope, c Collection) ([]logdetect.Observation, map[string]string, map[string]string, int, bool) {
	headers := csvHeaders(c.Files)
	sources := map[string]string{}
	labels := map[string]string{}
	obs := make([]logdetect.Observation, 0, len(c.Events))
	partial := 0
	webCount, richWebCount := 0, 0
	for _, e := range c.Events {
		// An alert describes a request that its own log already records.
		if isAlertKind(e.EventKind) {
			continue
		}
		rawSource := e.Source
		if rawSource == "" {
			rawSource = e.FileName
		}
		source, label := sanitizePresetSource(rawSource)
		sources[source] = source
		labels[source] = label
		if e.SourceAmbiguous {
			amb := locale.T("出所が競合する記録")
			sources[source] = amb
			labels[source] = amb
		}
		o := logdetect.Observation{Ref: e.Ref, Timestamp: e.Timestamp, Source: source, Target: presetTarget(e.Target, scope.Target), SourceIP: e.SourceIP, SourceAmbiguous: e.SourceAmbiguous, KnownLiminwall: e.KnownLiminwall}
		r := readPresetRecord(e, headers)
		// A record with a path or any other request field is a request, whatever
		// else it claims to be, and never evidence of a program start.
		if e.Path == "" && !r.isRequest() {
			o.Audit = r.audit(e, o.Target)
		}
		if o.Audit == nil {
			o.Web = r.web(e)
			if r.hasAuditMarker() {
				// Prevent a clean sibling audit row from claiming not_observed when an
				// audit-like record was routed to Web due to mixed fields.
				o.Audit = &logdetect.AuditFields{}
			}
			// When target scope filtering uses vhost/requested_host, non-target hosts
			// were already removed upstream, so absence cannot be proved here.
			if strings.EqualFold(c.Mapping.Target, "vhost") || strings.EqualFold(c.Mapping.Target, "requested_host") {
				o.Web.RequestedHost = ""
				o.Web.ExtraHosts = nil
			}
			if !e.KnownLiminwall {
				webCount++
				if len(o.Web.Queries) > 0 || o.Web.ReqBody != "" || len(o.Web.ExtraBodies) > 0 || strings.Contains(o.Web.URI, "?") || slices.ContainsFunc(o.Web.ExtraURIs, func(u string) bool { return strings.Contains(u, "?") }) {
					richWebCount++
				}
			}
		}
		if r.partial && !e.KnownLiminwall {
			partial++
		}
		obs = append(obs, o)
	}
	return obs, sources, labels, partial, webCount > 0 && richWebCount == 0
}

// presetTarget keeps only the host and port. An event may record its target as
// a full URL whose query must not reach a signal.
func presetTarget(target, fallback string) string {
	if target == "" {
		target = fallback
	}
	host, port, ok := eventTargetParts(target)
	if !ok {
		return ""
	}
	if port == "" {
		return host
	}
	return net.JoinHostPort(host, port)
}

// csvHeaders restores field names, which a CSV event's Raw does not contain.
func csvHeaders(files []FileEvidence) map[string][]string {
	out := map[string][]string{}
	for _, f := range files {
		if !isCSV(f.Name) {
			continue
		}
		if header, err := csv.NewReader(strings.NewReader(strings.TrimPrefix(f.Content, "\ufeff"))).Read(); err == nil {
			out[f.Name] = header
		}
	}
	return out
}

func isCSV(name string) bool { return strings.HasSuffix(strings.ToLower(name), ".csv") }

type presetRecord struct {
	fields, inner map[string]any
	line          string
	partial       bool
}

func readPresetRecord(e Event, headers map[string][]string) *presetRecord {
	r := &presetRecord{}
	if isCSV(e.FileName) {
		header := headers[e.FileName]
		reader := csv.NewReader(strings.NewReader(e.Raw))
		row, err := reader.Read()
		if err != nil || len(row) != len(header) {
			r.partial = true
			return r
		}
		r.fields = map[string]any{}
		for i, name := range header {
			r.fields[name] = row[i]
		}
	} else {
		var err error
		if r.fields, err = decodeObject(e.Raw); err != nil {
			r.partial = true
			return r
		}
	}
	r.line, _ = r.fields["_raw"].(string)
	if strings.HasPrefix(strings.TrimSpace(r.line), "{") {
		r.inner, _ = decodeObject(r.line)
	}
	return r
}

// values collects all distinct non-empty, non-"-" scalar strings across outer
// fields and inner _raw JSON. Non-scalar or conflicting array values mark the
// record partial.
func (r *presetRecord) values(names ...string) []string {
	var out []string
	for _, name := range names {
		for _, m := range []map[string]any{r.fields, r.inner} {
			v, ok := lookup(m, name)
			if !ok {
				continue
			}
			s, ok := singleValue(v)
			if !ok {
				r.partial = true
				continue
			}
			trimmed := strings.TrimSpace(s)
			if trimmed == "" || trimmed == "-" {
				continue
			}
			if !slices.Contains(out, s) {
				out = append(out, s)
			}
		}
	}
	return out
}

func (r *presetRecord) rawStrings(names ...string) []string {
	var out []string
	for _, name := range names {
		for _, m := range []map[string]any{r.fields, r.inner} {
			if v, ok := lookup(m, name); ok {
				if s, ok := singleValue(v); ok && s != "" {
					if !slices.Contains(out, s) {
						out = append(out, s)
					}
				}
			}
		}
	}
	return out
}

func (r *presetRecord) singleMetadata(names ...string) (string, []string) {
	vals := r.values(names...)
	if len(vals) == 0 {
		return "", nil
	}
	if len(vals) > 1 {
		r.partial = true
	}
	return vals[0], vals[1:]
}

func (r *presetRecord) text(names ...string) string {
	vals := r.values(names...)
	if len(vals) == 0 {
		return ""
	}
	return vals[0]
}

func singleValue(v any) (string, bool) {
	if b, ok := v.(bool); ok {
		return strconv.FormatBool(b), true
	}
	values, ok := v.([]any)
	if !ok {
		return scalar(v)
	}
	first := ""
	for i, value := range values {
		s, ok := scalar(value)
		if !ok || (i > 0 && s != first) {
			return "", false
		}
		first = s
	}
	return first, true
}

func (r *presetRecord) web(e Event) *logdetect.WebFields {
	bodies := r.values("req_body", "request_body")
	firstBody := ""
	var extraBodies []string
	if len(bodies) > 0 {
		firstBody, extraBodies = bodies[0], bodies[1:]
	}
	jwtAlg, extraAlgs := r.singleMetadata("jwt_alg")
	reqHost, extraHosts := r.singleMetadata("vhost", "requested_host")

	rawAuths := r.rawStrings("auth")
	rawJWTUsers := r.rawStrings("jwt_user")
	authAcct, authOpaque, authDash := "", false, false
	for _, raw := range rawAuths {
		if strings.TrimSpace(raw) == "-" {
			authDash = true
			continue
		}
		clean, opaque := parseAccountField(raw)
		authOpaque = authOpaque || opaque
		if authAcct == "" && clean != "" {
			authAcct = clean
		}
	}
	jwtAcct, jwtOpaque := "", false
	for _, raw := range rawJWTUsers {
		if strings.TrimSpace(raw) == "-" {
			continue
		}
		clean, opaque := parseAccountField(raw)
		jwtOpaque = jwtOpaque || opaque
		if jwtAcct == "" && clean != "" {
			jwtAcct = clean
		}
	}

	w := &logdetect.WebFields{
		URI:           e.Path,
		Queries:       r.values("uri_query", "query_string"),
		ReqBody:       firstBody,
		ExtraBodies:   extraBodies,
		UserAgent:     r.text("useragent", "user_agent", "http_user_agent"),
		AuthAccount:   authAcct,
		JWTAccount:    jwtAcct,
		ForgeryInputs: append(append([]string{}, rawAuths...), rawJWTUsers...),
		JWTAlg:        jwtAlg,
		ExtraJWTAlgs:  extraAlgs,
		RequestedHost: reqHost,
		ExtraHosts:    extraHosts,
	}
	for _, rawURI := range r.values("request_uri", "uri") {
		if rawURI != w.URI && !slices.Contains(w.ExtraURIs, rawURI) {
			w.ExtraURIs = append(w.ExtraURIs, rawURI)
		}
	}
	mappedUser, userOpaque := parseAccountField(e.User)
	if e.User != "" && !slices.Contains(w.ForgeryInputs, e.User) {
		w.ForgeryInputs = append(w.ForgeryInputs, e.User)
	}
	if w.AuthAccount == "" && w.JWTAccount == "" {
		if authDash && len(rawJWTUsers) == 0 && !authOpaque {
			// When auth is explicitly "-", CIM user may be derived; inspect it for
			// attacker naming rules without inflating multi-account correlation.
			if mappedUser != "" {
				w.ExtraAccounts = []string{mappedUser}
			}
		} else if mappedUser != "" {
			w.AuthAccount = mappedUser
		} else if authOpaque || jwtOpaque || userOpaque {
			w.UnreadAccount = true
		}
	}
	if code, err := strconv.Atoi(e.Status); err == nil {
		w.StatusCode = &code
	}
	if len(w.URI) > maxPresetFieldBytes || len(w.ReqBody) > maxPresetFieldBytes ||
		slices.ContainsFunc(w.ExtraURIs, func(u string) bool { return len(u) > maxPresetFieldBytes }) ||
		slices.ContainsFunc(w.Queries, func(q string) bool { return len(q)+1 > maxPresetFieldBytes }) ||
		slices.ContainsFunc(w.ExtraBodies, func(b string) bool { return len(b) > maxPresetFieldBytes }) {
		r.partial = true
	}
	return w
}

func (r *presetRecord) isRequest() bool {
	for _, name := range []string{"uri", "request_uri", "uri_query", "query_string", "req_body", "request_body", "jwt_alg", "jwt_user", "vhost", "requested_host", "useragent", "user_agent", "http_user_agent"} {
		if len(r.values(name)) > 0 {
			return true
		}
	}
	return false
}

func (r *presetRecord) hasAuditMarker() bool {
	if auditHeader.MatchString(r.line) || auditMarker.MatchString(r.line) {
		return true
	}
	for _, m := range []map[string]any{r.fields, r.inner} {
		if v, ok := lookup(m, "msg"); ok {
			if s, ok := singleValue(v); ok && (auditID.MatchString(s) || auditMarker.MatchString(s)) {
				return true
			}
		}
	}
	return false
}

// parseAccountField drops credentials and placeholders for unknown users,
// reporting whether an opaque credential hid the underlying identity.
func parseAccountField(s string) (string, bool) {
	trimmed := strings.TrimSpace(s)
	scheme, _, credential := strings.Cut(strings.ToLower(trimmed), " ")
	switch scheme {
	case "", "-", "unknown", "none", "invalid", "other":
		return "", false
	case "bearer", "basic", "digest", "negotiate", "ntlm", "apikey", "api-key", "token", "jwt", "dpop", "aws4-hmac-sha256":
		if credential {
			return "", true
		}
		return "", false
	}
	return trimmed, false
}

// audit returns nil unless the record carries an auditd event ID. The ID
// includes the event time because serial numbers restart.
func (r *presetRecord) audit(e Event, host string) *logdetect.AuditFields {
	field := r.text
	var kind, id string
	if m := auditHeader.FindStringSubmatch(r.line); m != nil {
		kind, id = m[1], m[2]
		// The first token wins: later text can come from the executed command.
		tokens := map[string]string{}
		for _, t := range auditToken.FindAllStringSubmatch(r.line, -1) {
			if _, seen := tokens[t[1]]; !seen {
				tokens[t[1]] = strings.Trim(t[2], `"`)
			}
		}
		field = func(names ...string) string { return tokens[names[0]] }
	} else {
		// Other logs use msg for arbitrary content, so it may be unreadable.
		msg, _ := lookup(r.fields, "msg")
		if msg == nil {
			msg, _ = lookup(r.inner, "msg")
		}
		text, _ := singleValue(msg)
		if id = auditID.FindString(text); id == "" {
			serial := r.text("audit_serial")
			if serial == "" {
				return nil
			}
			id = strconv.FormatInt(e.Timestamp.UnixNano(), 10) + ":" + serial
		}
		kind = r.text("type", "record_type")
	}
	f := &logdetect.AuditFields{RecordType: kind, Host: host, AuditSerial: id, Arch: field("arch"), Syscall: field("syscall"), AUID: field("auid")}
	if uid, err := strconv.Atoi(field("uid")); err == nil {
		f.UID = &uid
	}
	switch strings.ToLower(field("success")) {
	case "yes", "true", "1":
		f.Success = new(bool)
		*f.Success = true
	case "no", "false", "0":
		f.Success = new(bool)
	}
	return f
}

type presetGroup struct{ rule, source, target, ip string }

type presetTotal struct {
	presetGroup
	label       string
	status      string
	count, near int
	refs        []string
}

// presetSignals merges per-event matches so that one rule yields one entry for
// each source, target and address. It also names the rules that were cut off.
func presetSignals(in []logdetect.Signal, sources, labels map[string]string) ([]Signal, []string) {
	totals := map[presetGroup]*presetTotal{}
	for _, s := range in {
		g := presetGroup{s.RuleID, sources[s.Source], s.Target, s.SourceIP}
		t := totals[g]
		if t == nil {
			t = &presetTotal{presetGroup: g, label: labels[s.Source], status: s.Status}
			totals[g] = t
		}
		t.count += s.Count
		if s.NearEvent != nil && *s.NearEvent {
			t.near++
		}
		t.refs = append(t.refs, s.EvidenceRefs...)
	}
	ordered := make([]*presetTotal, 0, len(totals))
	for _, t := range totals {
		slices.Sort(t.refs)
		t.refs = slices.Compact(t.refs)
		ordered = append(ordered, t)
	}
	slices.SortFunc(ordered, func(x, y *presetTotal) int {
		return cmp.Or(strings.Compare(x.rule, y.rule), cmp.Compare(y.count, x.count),
			strings.Compare(x.source, y.source), strings.Compare(x.target, y.target), strings.Compare(x.ip, y.ip))
	})
	out, limited := []Signal{}, []string{}
	shown := map[string]int{}
	for _, t := range ordered {
		shown[t.rule]++
		if n := shown[t.rule]; n > maxPresetSignalsPerRule {
			if n == maxPresetSignalsPerRule+1 {
				limited = append(limited, t.rule)
			}
			continue
		}
		// JSON keeps the parts apart, so two groups cannot share one display key.
		key, _ := json.Marshal([]string{t.source, t.target, t.ip})
		out = append(out, Signal{Kind: t.rule, Key: string(key), Summary: t.summary(), EvidenceRefs: t.refs})
	}
	return out, limited
}

var presetRuleText = map[string]string{
	"art_account":                 locale.T("検証ツールの命名規則に一致するアカウント名: %d 件。"),
	"art_account_epoch":           locale.T("作成時刻とみられる数値を含むアカウント名: %d 件。"),
	"art_typed_account_candidate": locale.T("種別名と数字からなるアカウント名: %d 件。"),
	"art_multi_account":           locale.T("同じ送信元から 10 分以内に使われた異なるアカウント: %d 種類。NAT や共有プロキシでは複数の利用者がまとまります。"),
	"web_ua_rotation":             locale.T("同じ送信元から 10 分以内に使われた異なる User-Agent: %d 種類。NAT や共有プロキシでは複数の利用者がまとまります。"),
	"web_sqli":                    locale.T("SQL の構文に似た入力: %d 件。"),
	"web_sqli_quote_probe":        locale.T("引用符を含む入力: %d 件。"),
	"web_xss":                     locale.T("スクリプトの挿入に似た入力: %d 件。"),
	"web_traversal":               locale.T("上位ディレクトリの参照に似た入力: %d 件。"),
	"web_cmd_webshell":            locale.T("cmd パラメーターを含む入力: %d 件。文字列の一致だけでは、コマンドの実行を確定しません。"),
	"web_jwt_none":                locale.T("署名なし（alg=none）の JWT: %d 件。"),
	"web_jwt_invalid":             locale.T("署名方式を解釈できない JWT: %d 件。"),
	"web_ssrf_metadata":           locale.T("クラウドのメタデータ用アドレスを宛先とするリクエスト: %d 件。"),
	"web_oast_host":               locale.T("外部への通信確認に使われる形式のホスト名を宛先とするリクエスト: %d 件。"),
	"web_uri_crlf":                locale.T("URI に埋め込まれた改行: %d 件。"),
	"web_log_forgery":             locale.T("アカウント欄に埋め込まれた改行: %d 件。"),
	"web_http500_spike":           locale.T("直前の 1 時間より急増した HTTP 500: %d 件。"),
	"audit_web_exec_www":          locale.T("Web サーバーの実行ユーザー（UID 33）によるプログラムの起動: %d 件。"),
	"audit_web_exec_nonroot":      locale.T("コンテナの一般ユーザー（UID 65532）によるプログラムの起動: %d 件。"),
	"audit_user_exec":             locale.T("ログインしたユーザーによるプログラムの起動: %d 件。"),
}

func (t *presetTotal) summary() string {
	format, ok := presetRuleText[t.rule]
	if !ok {
		format = locale.T("検知ルールに一致した記録: %d 件。")
	}
	s := fmt.Sprintf(format, t.count)
	if t.rule == "art_account_epoch" {
		s += fmt.Sprintf(locale.T("うち %d 件は、記録時刻の前 5 分以内の数値です。"), t.near)
	}
	scopeParts := []string{}
	if t.target != "" {
		scopeParts = append(scopeParts, locale.T("対象: ")+t.target)
	}
	if t.ip != "" {
		scopeParts = append(scopeParts, locale.T("送信元: ")+t.ip)
	}
	if t.label != "" {
		scopeParts = append(scopeParts, locale.T("出所: ")+t.label)
	}
	if len(scopeParts) > 0 {
		s += "（" + strings.Join(scopeParts, "、") + "）"
	}
	switch t.status {
	case logdetect.StatusSuspicious:
		return s + locale.T("確認が必要な兆候であり、侵害の確定ではありません。")
	case logdetect.StatusManualReview:
		return s + locale.T("通常の利用でも起こりやすいため、手動で確認してください。")
	}
	return s + locale.T("観測した事実であり、侵害の確定ではありません。")
}
