package investigation

import (
	"cmp"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net"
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

	// Both are anchored: a request can carry the same text further along.
	auditHeader = regexp.MustCompile(`^(?:node=\S+ )?type=([A-Z][A-Z0-9_]*) msg=(audit\([0-9.]+:[0-9]+\)):`)
	auditID     = regexp.MustCompile(`^audit\([0-9.]+:[0-9]+\)`)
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
	obs, sources, partial := presetObservations(scope, c)
	result := logdetect.Analyze(logdetect.Preset(c.DetectionPreset), c.Complete && partial == 0, c.Stats.Truncated > 0, obs)
	signals, limited := presetSignals(result.Signals, sources)
	a.Signals = append(a.Signals, signals...)
	if len(signals) > 0 {
		a.NextSteps = append(a.NextSteps, locale.T("検知プリセットの指標を、元のログ・通常の利用・承認済みの点検と照合してください。"))
	}
	undecided := []string{}
	for _, rule := range result.Rules {
		if rule.Status == logdetect.StatusInsufficientData {
			undecided = append(undecided, rule.RuleID)
		}
	}
	if len(undecided) > 0 {
		a.Limitations = append(a.Limitations, presetUndecidedPrefix+": "+strings.Join(undecided, ", "))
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

func sanitizePresetSource(s string) string {
	scheme, rest, isURL := strings.Cut(s, "://")
	if !isURL {
		return s
	}
	if i := strings.IndexAny(rest, "?#"); i >= 0 {
		rest = rest[:i]
	}
	authority, path, hasPath := strings.Cut(rest, "/")
	if _, hostPort, hasUser := strings.Cut(authority, "@"); hasUser {
		authority = hostPort
	}
	if hasPath {
		return scheme + "://" + authority + "/" + path
	}
	return scheme + "://" + authority
}

// presetObservations also returns a display name for each source, and the
// number of events whose values could not all be used.
func presetObservations(scope Scope, c Collection) ([]logdetect.Observation, map[string]string, int) {
	headers := csvHeaders(c.Files)
	sources := map[string]string{}
	obs := make([]logdetect.Observation, 0, len(c.Events))
	partial := 0
	for _, e := range c.Events {
		// An alert describes a request that its own log already records.
		if isAlertKind(e.EventKind) {
			continue
		}
		source := sanitizePresetSource(e.Source)
		if source == "" {
			source = e.FileName
		}
		sources[source] = source
		if e.SourceAmbiguous {
			sources[source] = locale.T("出所が競合する記録")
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
			// When target scope filtering uses vhost/requested_host, non-target hosts
			// were already removed upstream, so absence cannot be proved here.
			if strings.EqualFold(c.Mapping.Target, "vhost") || strings.EqualFold(c.Mapping.Target, "requested_host") {
				o.Web.RequestedHost = ""
			}
		}
		if r.partial && !e.KnownLiminwall {
			partial++
		}
		obs = append(obs, o)
	}
	return obs, sources, partial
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

// text returns the first non-empty value. Repeated equal values are one value.
// Conflicting or nested values are unusable, and the record becomes partial.
func (r *presetRecord) text(names ...string) string {
	for _, name := range names {
		v, ok := lookup(r.fields, name)
		if !ok {
			v, _ = lookup(r.inner, name)
		}
		s, ok := singleValue(v)
		if !ok {
			r.partial = true
			return ""
		}
		if s != "" {
			return s
		}
	}
	return ""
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
	w := &logdetect.WebFields{
		URI:           e.Path,
		ReqBody:       r.text("req_body", "request_body"),
		UserAgent:     r.text("useragent", "user_agent", "http_user_agent"),
		AuthAccount:   accountName(r.text("auth")),
		JWTAccount:    accountName(r.text("jwt_user")),
		JWTAlg:        r.text("jwt_alg"),
		RequestedHost: r.text("vhost", "requested_host"),
	}
	// The mapped path can be decoded or normalized, and its own "?" does not
	// prove that the query is present, so raw request target fields are inspected too.
	for _, raw := range []string{r.text("request_uri"), r.text("uri"), r.text("uri_query", "query_string")} {
		if raw != "" && raw != "-" && !strings.Contains(w.URI, raw) {
			sep := "?"
			if strings.Contains(w.URI, "?") {
				sep = "&"
			}
			w.URI += sep + strings.TrimPrefix(raw, "?")
		}
	}
	// The mapped user is often derived from the two fields above.
	if r.text("auth") == "" && r.text("jwt_user") == "" {
		w.AuthAccount = accountName(e.User)
	}
	if code, err := strconv.Atoi(e.Status); err == nil {
		w.StatusCode = &code
	}
	if len(w.URI) > maxPresetFieldBytes || len(w.ReqBody) > maxPresetFieldBytes {
		r.partial = true
	}
	return w
}

func (r *presetRecord) isRequest() bool {
	for _, name := range []string{"uri", "request_uri", "uri_query", "query_string", "req_body", "request_body", "jwt_alg", "jwt_user", "vhost", "requested_host", "useragent", "user_agent", "http_user_agent"} {
		if r.text(name) != "" {
			return true
		}
	}
	return false
}

// accountName drops credentials and the placeholder for an unknown user, which
// would otherwise be counted as distinct accounts.
func accountName(s string) string {
	scheme, _, credential := strings.Cut(strings.ToLower(strings.TrimSpace(s)), " ")
	switch scheme {
	case "unknown":
		return ""
	case "bearer", "basic", "digest", "negotiate", "ntlm", "apikey", "api-key", "token":
		if credential {
			return ""
		}
	}
	return s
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
	status      string
	count, near int
	refs        []string
}

// presetSignals merges per-event matches so that one rule yields one entry for
// each source, target and address. It also names the rules that were cut off.
func presetSignals(in []logdetect.Signal, sources map[string]string) ([]Signal, []string) {
	totals := map[presetGroup]*presetTotal{}
	for _, s := range in {
		g := presetGroup{s.RuleID, sources[s.Source], s.Target, s.SourceIP}
		t := totals[g]
		if t == nil {
			t = &presetTotal{presetGroup: g, status: s.Status}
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
	switch t.status {
	case logdetect.StatusSuspicious:
		return s + locale.T("確認が必要な兆候であり、侵害の確定ではありません。")
	case logdetect.StatusManualReview:
		return s + locale.T("通常の利用でも起こりやすいため、手動で確認してください。")
	}
	return s + locale.T("観測した事実であり、侵害の確定ではありません。")
}
