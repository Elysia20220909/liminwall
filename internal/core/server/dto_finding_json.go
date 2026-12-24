package server

import (
	"encoding/json"
	"strconv"
	"strings"
	"unicode/utf8"
)

// parseFindingPayloadFast extracts the 5 fixed findingPayload fields without
// reflection or intermediate json.RawMessage copying. Any escapes, ambiguous case
// keys, duplicate target keys, or invalid UTF-8 fall back to json.Unmarshal.
func parseFindingPayloadFast(raw []byte) (vulnClass, name, severity, summary, evidence string, ok bool) {
	i, n := skipJSONWS(raw, 0), len(raw)
	if i >= n || raw[i] != '{' {
		return "", "", "", "", "", false
	}
	i = skipJSONWS(raw, i+1)
	if i >= n {
		return "", "", "", "", "", false
	}
	if raw[i] == '}' {
		i = skipJSONWS(raw, i+1)
		return "", "", "", "", "", i == n
	}

	var seen uint8
	for {
		if i >= n || raw[i] != '"' {
			return "", "", "", "", "", false
		}
		ks := i + 1
		ke := ks
		for ke < n {
			c := raw[ke]
			if c == '"' {
				break
			}
			if c == '\\' || c < 0x20 || c >= utf8.RuneSelf {
				return "", "", "", "", "", false
			}
			ke++
		}
		if ke >= n {
			return "", "", "", "", "", false
		}
		key := raw[ks:ke]
		i = skipJSONWS(raw, ke+1)
		if i >= n || raw[i] != ':' {
			return "", "", "", "", "", false
		}
		i = skipJSONWS(raw, i+1)
		if i >= n {
			return "", "", "", "", "", false
		}

		switch string(key) {
		case "vulnclass":
			if seen&1 != 0 {
				return "", "", "", "", "", false
			}
			seen |= 1
			s, next, valid := parseSimpleJSONString(raw, i)
			if !valid {
				return "", "", "", "", "", false
			}
			vulnClass, i = s, next
		case "name":
			if seen&2 != 0 {
				return "", "", "", "", "", false
			}
			seen |= 2
			s, next, valid := parseSimpleJSONString(raw, i)
			if !valid {
				return "", "", "", "", "", false
			}
			name, i = s, next
		case "severity":
			if seen&4 != 0 {
				return "", "", "", "", "", false
			}
			seen |= 4
			s, next, valid := parseSimpleJSONString(raw, i)
			if !valid {
				return "", "", "", "", "", false
			}
			severity, i = s, next
		case "summary":
			if seen&8 != 0 {
				return "", "", "", "", "", false
			}
			seen |= 8
			s, next, valid := parseSimpleJSONString(raw, i)
			if !valid {
				return "", "", "", "", "", false
			}
			summary, i = s, next
		case "evidence":
			if seen&16 != 0 {
				return "", "", "", "", "", false
			}
			seen |= 16
			end, valid := scanJSONValueEnd(raw, i)
			if !valid {
				return "", "", "", "", "", false
			}
			evidence = string(raw[i:end])
			i = end
		default:
			if klen := len(key); klen == 4 || klen == 7 || klen == 8 || klen == 9 {
				if strings.EqualFold(string(key), "name") ||
					strings.EqualFold(string(key), "summary") ||
					strings.EqualFold(string(key), "severity") ||
					strings.EqualFold(string(key), "evidence") ||
					strings.EqualFold(string(key), "vulnclass") {
					return "", "", "", "", "", false
				}
			}
			end, valid := scanJSONValueEnd(raw, i)
			if !valid {
				return "", "", "", "", "", false
			}
			i = end
		}

		i = skipJSONWS(raw, i)
		if i >= n {
			return "", "", "", "", "", false
		}
		if raw[i] == ',' {
			i = skipJSONWS(raw, i+1)
			continue
		}
		if raw[i] == '}' {
			i = skipJSONWS(raw, i+1)
			if i != n {
				return "", "", "", "", "", false
			}
			return vulnClass, name, severity, summary, evidence, true
		}
		return "", "", "", "", "", false
	}
}

func skipJSONWS(b []byte, i int) int {
	for i < len(b) {
		switch b[i] {
		case ' ', '\t', '\n', '\r':
			i++
		default:
			return i
		}
	}
	return i
}

func parseSimpleJSONString(raw []byte, i int) (string, int, bool) {
	n := len(raw)
	if i+4 <= n && raw[i] == 'n' && raw[i+1] == 'u' && raw[i+2] == 'l' && raw[i+3] == 'l' {
		return "", i + 4, true
	}
	if i >= n || raw[i] != '"' {
		return "", 0, false
	}
	start := i + 1
	p := start
	hasNonASCII := false
	for p < n {
		c := raw[p]
		if c == '"' {
			slice := raw[start:p]
			if hasNonASCII && !utf8.Valid(slice) {
				return "", 0, false
			}
			return string(slice), p + 1, true
		}
		if c == '\\' || c < 0x20 {
			return "", 0, false
		}
		if c >= utf8.RuneSelf {
			hasNonASCII = true
		}
		p++
	}
	return "", 0, false
}

// scanJSONValueEnd returns the index right after one valid RFC 8259 JSON value
// starting at i, without allocating or copying.
func scanJSONValueEnd(b []byte, i int) (int, bool) {
	n := len(b)
	if i >= n {
		return 0, false
	}
	const maxDepth = 256
	// depth tracks nested container expectations: 'o' = object expecting key/}, 'a' = array.
	var stack [maxDepth]byte
	depth := 0

	nextToken := func(pos int) (int, bool) {
		pos = skipJSONWS(b, pos)
		for depth > 0 {
			if pos >= n {
				return 0, false
			}
			top := stack[depth-1]
			switch top {
			case '{':
				if b[pos] == '}' {
					depth--
					pos = skipJSONWS(b, pos+1)
					continue
				}
				if b[pos] != ',' {
					return 0, false
				}
				pos = skipJSONWS(b, pos+1)
				if pos >= n || b[pos] != '"' {
					return 0, false
				}
				var ok bool
				pos, ok = scanJSONStringEnd(b, pos)
				if !ok {
					return 0, false
				}
				pos = skipJSONWS(b, pos)
				if pos >= n || b[pos] != ':' {
					return 0, false
				}
				return skipJSONWS(b, pos+1), true
			case '[':
				if b[pos] == ']' {
					depth--
					pos = skipJSONWS(b, pos+1)
					continue
				}
				if b[pos] != ',' {
					return 0, false
				}
				return skipJSONWS(b, pos+1), true
			}
		}
		return pos, true
	}

	for {
		if i >= n {
			return 0, false
		}
		switch b[i] {
		case '"':
			var ok bool
			i, ok = scanJSONStringEnd(b, i)
			if !ok {
				return 0, false
			}
		case '{':
			i = skipJSONWS(b, i+1)
			if i >= n {
				return 0, false
			}
			if b[i] == '}' {
				i++
				break
			}
			if depth >= maxDepth || b[i] != '"' {
				return 0, false
			}
			var ok bool
			i, ok = scanJSONStringEnd(b, i)
			if !ok {
				return 0, false
			}
			i = skipJSONWS(b, i)
			if i >= n || b[i] != ':' {
				return 0, false
			}
			i = skipJSONWS(b, i+1)
			stack[depth] = '{'
			depth++
			continue
		case '[':
			i = skipJSONWS(b, i+1)
			if i >= n {
				return 0, false
			}
			if b[i] == ']' {
				i++
				break
			}
			if depth >= maxDepth {
				return 0, false
			}
			stack[depth] = '['
			depth++
			continue
		case 't':
			if i+4 <= n && b[i+1] == 'r' && b[i+2] == 'u' && b[i+3] == 'e' {
				i += 4
			} else {
				return 0, false
			}
		case 'f':
			if i+5 <= n && b[i+1] == 'a' && b[i+2] == 'l' && b[i+3] == 's' && b[i+4] == 'e' {
				i += 5
			} else {
				return 0, false
			}
		case 'n':
			if i+4 <= n && b[i+1] == 'u' && b[i+2] == 'l' && b[i+3] == 'l' {
				i += 4
			} else {
				return 0, false
			}
		default:
			var ok bool
			i, ok = scanJSONNumberEnd(b, i)
			if !ok {
				return 0, false
			}
		}

		var ok bool
		i, ok = nextToken(i)
		if !ok {
			return 0, false
		}
		if depth == 0 {
			return i, true
		}
	}
}

func scanJSONStringEnd(b []byte, i int) (int, bool) {
	n := len(b)
	if i >= n || b[i] != '"' {
		return 0, false
	}
	i++
	for i < n {
		c := b[i]
		if c == '"' {
			return i + 1, true
		}
		if c == '\\' {
			i++
			if i >= n {
				return 0, false
			}
			switch b[i] {
			case '"', '\\', '/', 'b', 'f', 'n', 'r', 't':
				i++
			case 'u':
				if i+5 > n {
					return 0, false
				}
				for j := 1; j <= 4; j++ {
					if !isHexDigit(b[i+j]) {
						return 0, false
					}
				}
				i += 5
			default:
				return 0, false
			}
			continue
		}
		if c < 0x20 {
			return 0, false
		}
		i++
	}
	return 0, false
}

func isHexDigit(c byte) bool {
	return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')
}

func scanJSONNumberEnd(b []byte, i int) (int, bool) {
	n := len(b)
	if i < n && b[i] == '-' {
		i++
	}
	if i >= n {
		return 0, false
	}
	if b[i] == '0' {
		i++
	} else if b[i] >= '1' && b[i] <= '9' {
		i++
		for i < n && b[i] >= '0' && b[i] <= '9' {
			i++
		}
	} else {
		return 0, false
	}
	if i < n && b[i] == '.' {
		i++
		if i >= n || b[i] < '0' || b[i] > '9' {
			return 0, false
		}
		for i < n && b[i] >= '0' && b[i] <= '9' {
			i++
		}
	}
	if i < n && (b[i] == 'e' || b[i] == 'E') {
		i++
		if i < n && (b[i] == '+' || b[i] == '-') {
			i++
		}
		if i >= n || b[i] < '0' || b[i] > '9' {
			return 0, false
		}
		for i < n && b[i] >= '0' && b[i] <= '9' {
			i++
		}
	}
	return i, true
}

const hexDigits = "0123456789abcdef"

func appendJSONHTMLSafeString(dst []byte, s string) []byte {
	dst = append(dst, '"')
	start := 0
	for i := 0; i < len(s); {
		b := s[i]
		if b < utf8.RuneSelf {
			if b >= 0x20 && b != '\\' && b != '"' && b != '<' && b != '>' && b != '&' {
				i++
				continue
			}
			if start < i {
				dst = append(dst, s[start:i]...)
			}
			switch b {
			case '\\', '"':
				dst = append(dst, '\\', b)
			case '\n':
				dst = append(dst, '\\', 'n')
			case '\r':
				dst = append(dst, '\\', 'r')
			case '\t':
				dst = append(dst, '\\', 't')
			default:
				dst = append(dst, '\\', 'u', '0', '0', hexDigits[b>>4], hexDigits[b&0x0f])
			}
			i++
			start = i
			continue
		}
		c, size := utf8.DecodeRuneInString(s[i:])
		if c == utf8.RuneError && size == 1 {
			if start < i {
				dst = append(dst, s[start:i]...)
			}
			dst = append(dst, `\ufffd`...)
			i += size
			start = i
			continue
		}
		if c == '\u2028' || c == '\u2029' {
			if start < i {
				dst = append(dst, s[start:i]...)
			}
			dst = append(dst, `\u202`...)
			dst = append(dst, hexDigits[c&0x0f])
			i += size
			start = i
			continue
		}
		i += size
	}
	if start < len(s) {
		dst = append(dst, s[start:]...)
	}
	return append(dst, '"')
}

func appendFindingDTOsJSON(dst []byte, items []FindingDTO) []byte {
	if items == nil {
		return append(dst, "null\n"...)
	}
	if len(items) == 0 {
		return append(dst, "[]\n"...)
	}
	est := 2
	for idx := range items {
		est += 220 + len(items[idx].Evidence) + len(items[idx].Summary) + len(items[idx].Report)
	}
	if cap(dst)-len(dst) < est {
		grown := make([]byte, len(dst), len(dst)+est)
		copy(grown, dst)
		dst = grown
	}
	dst = append(dst, '[')
	for idx := range items {
		if idx > 0 {
			dst = append(dst, ',')
		}
		d := &items[idx]
		dst = append(dst, `{"traffic_count":`...)
		dst = strconv.AppendInt(dst, int64(d.TrafficCount), 10)
		dst = append(dst, `,"evidence_version":`...)
		dst = strconv.AppendInt(dst, d.EvidenceVersion, 10)
		dst = append(dst, `,"report_evidence_version":`...)
		dst = strconv.AppendInt(dst, d.ReportEvidenceVersion, 10)
		dst = append(dst, `,"report_stale":`...)
		dst = strconv.AppendBool(dst, d.ReportStale)
		if len(d.TrafficBindings) > 0 {
			if tb, err := json.Marshal(d.TrafficBindings); err == nil {
				dst = append(dst, `,"traffic_bindings":`...)
				dst = append(dst, tb...)
			}
		}
		dst = append(dst, `,"id":`...)
		dst = appendJSONHTMLSafeString(dst, d.ID)
		if d.FindingID != "" {
			dst = append(dst, `,"finding_id":`...)
			dst = appendJSONHTMLSafeString(dst, d.FindingID)
		}
		dst = append(dst, `,"vulnclass":`...)
		dst = appendJSONHTMLSafeString(dst, d.VulnClass)
		if d.Name != "" {
			dst = append(dst, `,"name":`...)
			dst = appendJSONHTMLSafeString(dst, d.Name)
		}
		dst = append(dst, `,"severity":`...)
		dst = appendJSONHTMLSafeString(dst, d.Severity)
		dst = append(dst, `,"status":`...)
		dst = appendJSONHTMLSafeString(dst, d.Status)
		dst = append(dst, `,"summary":`...)
		dst = appendJSONHTMLSafeString(dst, d.Summary)
		dst = append(dst, `,"evidence":`...)
		dst = appendJSONHTMLSafeString(dst, d.Evidence)
		if d.Report != "" {
			dst = append(dst, `,"report":`...)
			dst = appendJSONHTMLSafeString(dst, d.Report)
		}
		if d.IntentID != "" {
			dst = append(dst, `,"intent_id":`...)
			dst = appendJSONHTMLSafeString(dst, d.IntentID)
		}
		if d.ParamID != "" {
			dst = append(dst, `,"param_id":`...)
			dst = appendJSONHTMLSafeString(dst, d.ParamID)
		}
		if d.TaskID != "" {
			dst = append(dst, `,"task_id":`...)
			dst = appendJSONHTMLSafeString(dst, d.TaskID)
		}
		if d.TaskDescription != "" {
			dst = append(dst, `,"task_description":`...)
			dst = appendJSONHTMLSafeString(dst, d.TaskDescription)
		}
		if d.SourceTaskID != "" {
			dst = append(dst, `,"source_task_id":`...)
			dst = appendJSONHTMLSafeString(dst, d.SourceTaskID)
		}
		if d.Inherited {
			dst = append(dst, `,"inherited":true`...)
		}
		if len(d.Assets) > 0 {
			dst = append(dst, `,"assets":[`...)
			for ai := range d.Assets {
				if ai > 0 {
					dst = append(dst, ',')
				}
				a := &d.Assets[ai]
				dst = append(dst, `{"id":`...)
				dst = appendJSONHTMLSafeString(dst, a.ID)
				dst = append(dst, `,"type":`...)
				dst = appendJSONHTMLSafeString(dst, a.Type)
				dst = append(dst, `,"label":`...)
				dst = appendJSONHTMLSafeString(dst, a.Label)
				dst = append(dst, '}')
			}
			dst = append(dst, ']')
		}
		dst = append(dst, `,"ts":`...)
		dst = appendJSONHTMLSafeString(dst, d.TS)
		dst = append(dst, '}')
	}
	return append(dst, "]\n"...)
}
