package closedloop

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Elysia20220909/liminwall/internal/core/locale"
)

func hashString(raw string) string {
	h := sha256.New()
	var buf [4096]byte
	for len(raw) > 0 {
		n := copy(buf[:], raw)
		_, _ = h.Write(buf[:n])
		raw = raw[n:]
	}
	return hex.EncodeToString(h.Sum(nil))
}

func scalar(raw json.RawMessage) (string, bool) {
	b := bytes.TrimSpace(raw)
	if len(b) == 0 {
		return "", false
	}
	switch b[0] {
	case '"':
		if len(b) >= 2 && b[len(b)-1] == '"' {
			inner := b[1 : len(b)-1]
			simple := true
			for i := 0; i < len(inner); i++ {
				if inner[i] < 0x20 || inner[i] == '"' || inner[i] == '\\' {
					simple = false
					break
				}
			}
			if simple && utf8.Valid(inner) {
				return string(inner), true
			}
		}
	case 't':
		if len(b) == 4 && string(b) == "true" {
			return "true", true
		}
	case 'f':
		if len(b) == 5 && string(b) == "false" {
			return "false", true
		}
	case 'n', '[', '{':
		return "", false
	case '-', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9':
		if isValidJSONNumber(b) {
			return string(b), true
		}
	}
	var value any
	d := json.NewDecoder(bytes.NewReader(raw))
	d.UseNumber()
	if d.Decode(&value) != nil {
		return "", false
	}
	switch v := value.(type) {
	case string:
		return v, true
	case json.Number:
		return v.String(), true
	case bool:
		return strconv.FormatBool(v), true
	}
	return "", false
}

// isValidJSONNumber verifies RFC 8259 number grammar without float64 rounding,
// preserving integers beyond 2^53 verbatim.
func isValidJSONNumber(b []byte) bool {
	i, n := 0, len(b)
	if i < n && b[i] == '-' {
		i++
	}
	if i >= n {
		return false
	}
	if b[i] == '0' {
		i++
	} else if b[i] >= '1' && b[i] <= '9' {
		for i < n && b[i] >= '0' && b[i] <= '9' {
			i++
		}
	} else {
		return false
	}
	if i < n && b[i] == '.' {
		i++
		start := i
		for i < n && b[i] >= '0' && b[i] <= '9' {
			i++
		}
		if i == start {
			return false
		}
	}
	if i < n && (b[i] == 'e' || b[i] == 'E') {
		i++
		if i < n && (b[i] == '+' || b[i] == '-') {
			i++
		}
		start := i
		for i < n && b[i] >= '0' && b[i] <= '9' {
			i++
		}
		if i == start {
			return false
		}
	}
	return i == n
}

// checkUniqueKey rejects exact and case-folded duplicate keys (both ASCII and
// Unicode EqualFold variants) so conflicting labels/IDs cannot override earlier keys.
func checkUniqueKey(key string, keys map[string]bool, nonASCIIKeys *[]string) error {
	lower := toLowerFast(key)
	if keys[lower] {
		return errors.New("duplicate JSON key")
	}
	nonASCII := !isASCIIString(key)
	if nonASCII || len(*nonASCIIKeys) > 0 {
		for prev := range keys {
			if strings.EqualFold(prev, key) {
				return errors.New("duplicate JSON key")
			}
		}
		for _, prev := range *nonASCIIKeys {
			if strings.EqualFold(prev, key) {
				return errors.New("duplicate JSON key")
			}
		}
		if nonASCII {
			*nonASCIIKeys = append(*nonASCIIKeys, key)
		}
	}
	keys[lower] = true
	return nil
}

// decodeEvent parses one JSONL event in a single pass while rejecting duplicate
// keys (including case-folded variants), unknown fields, and trailing JSON.
func decodeEvent(raw []byte, e *Event) error {
	d := json.NewDecoder(bytes.NewReader(raw))
	start, err := d.Token()
	if err != nil {
		return err
	}
	if start != json.Delim('{') {
		return errors.New("expected JSON object")
	}
	topKeys := make(map[string]bool, 6)
	var topNonASCII []string
	for d.More() {
		keyToken, err := d.Token()
		if err != nil {
			return err
		}
		key, ok := keyToken.(string)
		if !ok {
			return errors.New("duplicate JSON key")
		}
		if err := checkUniqueKey(key, topKeys, &topNonASCII); err != nil {
			return err
		}
		switch {
		case key == "event_id" || strings.EqualFold(key, "event_id"):
			if err := d.Decode(&e.EventID); err != nil {
				return err
			}
		case key == "label" || strings.EqualFold(key, "label"):
			if err := d.Decode(&e.Label); err != nil {
				return err
			}
		case key == "occurred_at" || strings.EqualFold(key, "occurred_at"):
			if err := d.Decode(&e.OccurredAt); err != nil {
				return err
			}
		case key == "baseline_alert_at" || strings.EqualFold(key, "baseline_alert_at"):
			if err := d.Decode(&e.BaselineAlertAt); err != nil {
				return err
			}
		case key == "candidate_alert_at" || strings.EqualFold(key, "candidate_alert_at"):
			if err := d.Decode(&e.CandidateAlertAt); err != nil {
				return err
			}
		case key == "fields" || strings.EqualFold(key, "fields"):
			if err := decodeEventFields(d, e); err != nil {
				return err
			}
		default:
			return errors.New("unknown JSON field")
		}
	}
	if _, err := d.Token(); err != nil {
		return err
	}
	if _, err := d.Token(); err != io.EOF {
		return errors.New("trailing JSON value")
	}
	return nil
}

func decodeEventFields(d *json.Decoder, e *Event) error {
	tok, err := d.Token()
	if err != nil {
		return err
	}
	if tok == nil {
		return nil
	}
	if tok != json.Delim('{') {
		return errors.New("fields must be a JSON object")
	}
	e.Fields = make(map[string]json.RawMessage, 8)
	keys := make(map[string]bool, 8)
	var nonASCII []string
	for d.More() {
		keyToken, err := d.Token()
		if err != nil {
			return err
		}
		key, ok := keyToken.(string)
		if !ok {
			return errors.New("duplicate JSON key")
		}
		if err := checkUniqueKey(key, keys, &nonASCII); err != nil {
			return err
		}
		var rawVal json.RawMessage
		if err := d.Decode(&rawVal); err != nil {
			return err
		}
		e.Fields[key] = rawVal
	}
	_, err = d.Token()
	return err
}

func isASCIIString(s string) bool {
	for i := 0; i < len(s); i++ {
		if s[i] >= utf8.RuneSelf {
			return false
		}
	}
	return true
}

func reservedField(field string) bool {
	switch strings.ToLower(field) {
	case "label", "event_id", "ground_truth", "occurred_at", "baseline_alert_at", "candidate_alert_at":
		return true
	}
	return false
}

func toLowerFast(s string) string {
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c >= 'A' && c <= 'Z') || c >= utf8.RuneSelf {
			return strings.ToLower(s)
		}
	}
	return s
}

func parseTimestamp(value string) (time.Time, bool) {
	if value == "" {
		return time.Time{}, true
	}
	t, err := time.Parse(time.RFC3339Nano, value)
	if err != nil || t.IsZero() {
		return time.Time{}, false
	}
	return t, true
}

func ParseDataset(raw string) (*Dataset, error) {
	if !utf8.ValidString(raw) || len(raw) == 0 || len(raw) > MaxCombinedBytes {
		return nil, invalidMsg(locale.T("ログは空でない UTF-8 の JSONL で、2 MiB 以下にしてください"))
	}
	out := &Dataset{Events: []Event{}, Provenance: Provenance{SHA256: hashString(raw)}}
	ids, contents := map[string]bool{}, map[string]bool{}
	scanner := bufio.NewScanner(strings.NewReader(raw))
	scanner.Buffer(make([]byte, 4096), 64<<10)
	line := 0
	for scanner.Scan() {
		line++
		b := bytes.TrimSpace(scanner.Bytes())
		if line == 1 {
			b = bytes.TrimSpace(bytes.TrimPrefix(b, []byte{0xef, 0xbb, 0xbf}))
		}
		if len(b) == 0 {
			continue
		}
		if len(out.Events) >= MaxEvents {
			return nil, invalid(locale.T("各データセットは最大%d件のイベントです"), MaxEvents)
		}
		var e Event
		if err := decodeEvent(b, &e); err != nil {
			return nil, invalid(locale.T("%d行目の JSON またはフィールドを確認してください"), line)
		}
		if e.EventID == "" || len(e.EventID) > 128 || strings.TrimSpace(e.EventID) != e.EventID {
			return nil, invalid(locale.T("%d行目の event_id は、空白を含まない1~128バイトの識別子にしてください"), line)
		}
		if ids[e.EventID] {
			return nil, invalid(locale.T("event_id が重複しています: %s"), e.EventID)
		}
		ids[e.EventID] = true
		if e.Label != "attack" && e.Label != "benign" {
			return nil, invalid(locale.T("%d行目の label は attack または benign にしてください"), line)
		}
		if len(e.Fields) == 0 || len(e.Fields) > 64 {
			return nil, invalid(locale.T("%d行目の fields は、1~64個のスカラーフィールドにしてください"), line)
		}
		scalars := make(map[string]string, len(e.Fields))
		for field, value := range e.Fields {
			if len(field) == 0 || len(field) > 128 || strings.TrimSpace(field) != field || reservedField(field) {
				return nil, invalid(locale.T("%d行目のフィールド名を確認してください"), line)
			}
			text, ok := scalar(value)
			if !ok || len(text) > 4096 {
				return nil, invalid(locale.T("%d行目の %s の値は、4096バイト以下の文字列・数値・ブール値にしてください"), line, field)
			}
			scalars[field] = text
		}
		occ, okOcc := parseTimestamp(e.OccurredAt)
		baseAt, okBase := parseTimestamp(e.BaselineAlertAt)
		candAt, okCand := parseTimestamp(e.CandidateAlertAt)
		if !okOcc || !okBase || !okCand {
			return nil, invalid(locale.T("%d行目の時刻は RFC3339 形式にしてください"), line)
		}
		for _, at := range []time.Time{baseAt, candAt} {
			if !at.IsZero() {
				if occ.IsZero() {
					return nil, invalid(locale.T("%d行目のアラート時刻には occurred_at が必要です"), line)
				}
				if at.Before(occ) {
					return nil, invalid(locale.T("%d行目のアラート時刻は、攻撃の時刻より前にできません"), line)
				}
			}
		}
		e.scalars = scalars
		e.occurredTime = occ
		e.baselineAlertTime = baseAt
		e.candidateAlertTime = candAt
		key := contentHashScalars(scalars)
		e.contentDigest = key
		if contents[key] {
			return nil, invalid(locale.T("%d行目は、同じ fields の内容を持つ重複イベントです"), line)
		}
		contents[key] = true
		out.Events = append(out.Events, e)
		if e.Label == "attack" {
			out.Provenance.Attacks++
		} else {
			out.Provenance.Benign++
		}
	}
	if err := scanner.Err(); err != nil {
		return nil, invalidMsg(locale.T("JSONL の1行は 64 KiB 以下にしてください"))
	}
	if len(out.Events) == 0 {
		return nil, invalidMsg(locale.T("ログにイベントがありません"))
	}
	out.Provenance.Events = len(out.Events)
	return out, nil
}

// Canonical searchable scalar values ignore IDs, labels and observation times.
// Relabeling/reidentifying the same log cannot turn tuning data into held-out data.
func contentHash(e Event) string {
	if e.contentDigest != "" {
		return e.contentDigest
	}
	if e.scalars != nil {
		return contentHashScalars(e.scalars)
	}
	normalized := make(map[string]string, len(e.Fields))
	for key, raw := range e.Fields {
		normalized[key], _ = scalar(raw)
	}
	return contentHashScalars(normalized)
}

func contentHashScalars(normalized map[string]string) string {
	b, _ := json.Marshal(normalized)
	return Hash(b)
}
