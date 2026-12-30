package webfetch

import (
	"bytes"
	"golang.org/x/net/html"
	"strings"
	"unicode"
	"unicode/utf8"
)

func appendUpperASCIIBytes(b, s []byte) []byte {
	for i := 0; i < len(s); i++ {
		c := s[i]
		if c >= utf8.RuneSelf {
			return append(b, strings.ToUpper(string(s[i:]))...)
		}
		if 'a' <= c && c <= 'z' {
			c -= 'a' - 'A'
		}
		b = append(b, c)
	}
	return b
}

func assembleReconBytes(comments, scripts, endpoints, forms, metas, links []byte) string {
	total := len(comments) + len(scripts) + len(endpoints) + len(forms) + len(metas) + len(links)
	if total == 0 {
		return ""
	}
	var b strings.Builder
	b.Grow(len("=== RECON ===") + total + 128)
	b.WriteString("=== RECON ===")
	sections := [...]struct {
		title string
		body  []byte
	}{
		{"COMMENTS", comments},
		{"SCRIPTS (src)", scripts},
		{"INLINE ENDPOINTS", endpoints},
		{"FORMS", forms},
		{"META", metas},
		{"LINKS", links},
	}
	for _, sec := range sections {
		if len(sec.body) == 0 {
			continue
		}
		b.WriteString("\n\n## ")
		b.WriteString(sec.title)
		b.WriteByte('\n')
		b.Write(sec.body)
	}
	return b.String()
}

func isHTMLSpace(c byte) bool {
	return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f'
}

func isAllHTMLWS(b []byte) bool {
	for _, c := range b {
		if !isHTMLSpace(c) {
			return false
		}
	}
	return true
}

func normalizeCRTemp(b []byte) []byte {
	if bytes.IndexByte(b, '\r') < 0 {
		return b
	}
	out := make([]byte, 0, len(b))
	for i := 0; i < len(b); i++ {
		if b[i] == '\r' {
			out = append(out, '\n')
			if i+1 < len(b) && b[i+1] == '\n' {
				i++
			}
			continue
		}
		out = append(out, b[i])
	}
	return out
}

// maxEntityBody is the longest text between '&' and ';' that is decoded here. The search for the
// ';' stops there: searching the rest of the text at every '&' takes quadratic time.
const maxEntityBody = 12

func appendDecodedTextFast(dst, src []byte, nlToSpace, hasCR, hasAmp bool) ([]byte, bool) {
	needCR := hasCR && bytes.IndexByte(src, '\r') >= 0
	needAmp := hasAmp && bytes.IndexByte(src, '&') >= 0
	return appendDecodedBytesFast(dst, src, nlToSpace, false, needCR, needAmp)
}

func appendDecodedBytesFast(dst, src []byte, nlToSpace, inAttr, needCR, needAmp bool) ([]byte, bool) {
	if needCR {
		src = normalizeCRTemp(src)
	}
	if !needAmp {
		if !nlToSpace {
			return append(dst, src...), true
		}
		for {
			rel := bytes.IndexByte(src, '\n')
			if rel < 0 {
				return append(dst, src...), true
			}
			dst = append(dst, src[:rel]...)
			dst = append(dst, ' ')
			src = src[rel+1:]
		}
	}
	i := 0
	for i < len(src) {
		c := src[i]
		if c == '\n' && nlToSpace {
			dst = append(dst, ' ')
			i++
			continue
		}
		if c == '&' {
			if dec, n, ok := tryFastEntity(src[i:]); ok {
				dst = append(dst, dec...)
				i += n
				continue
			}
			body := src[i+1 : min(len(src), i+2+maxEntityBody)]
			semi := bytes.IndexByte(body, ';')
			if semi > 0 && isStrictEntityBody(body[:semi]) {
				orig := string(src[i : i+semi+2])
				unescaped := html.UnescapeString(orig)
				if inAttr && unescaped != orig && (src[i+1] != '#' && strings.Contains(unescaped, ";")) {
					return dst, false
				}
				if nlToSpace {
					unescaped = strings.ReplaceAll(unescaped, "\n", " ")
				}
				dst = append(dst, unescaped...)
				i += semi + 2
				continue
			}
			if i+1 >= len(src) || isHTMLSpace(src[i+1]) || src[i+1] == '&' {
				dst = append(dst, '&')
				i++
				continue
			}
			if inAttr && i+2 < len(src) && isASCIIAlpha(src[i+1]) && src[i+2] == '=' {
				dst = append(dst, '&')
				i++
				continue
			}
			// More spellings of a literal '&' exist, such as "?a=1&page=2". Accepting them would
			// move pages from the DOM parser to this one, and the two do not yet agree on every
			// construct those pages contain.
			return dst, false
		}
		dst = append(dst, c)
		i++
	}
	return dst, true
}

func isStrictEntityBody(body []byte) bool {
	if len(body) == 0 {
		return false
	}
	if body[0] == '#' {
		if len(body) >= 3 && (body[1] == 'x' || body[1] == 'X') {
			for _, b := range body[2:] {
				if !(('0' <= b && b <= '9') || ('a' <= b && b <= 'f') || ('A' <= b && b <= 'F')) {
					return false
				}
			}
			return true
		}
		if len(body) < 2 {
			return false
		}
		for _, b := range body[1:] {
			if !('0' <= b && b <= '9') {
				return false
			}
		}
		return true
	}
	if !isASCIIAlpha(body[0]) {
		return false
	}
	for _, b := range body[1:] {
		if !isASCIIAlpha(b) && !('0' <= b && b <= '9') {
			return false
		}
	}
	return true
}

func tryFastEntity(s []byte) (string, int, bool) {
	switch {
	case len(s) >= 5 && s[1] == 'a' && s[2] == 'm' && s[3] == 'p' && s[4] == ';':
		return "&", 5, true
	case len(s) >= 4 && s[1] == 'l' && s[2] == 't' && s[3] == ';':
		return "<", 4, true
	case len(s) >= 4 && s[1] == 'g' && s[2] == 't' && s[3] == ';':
		return ">", 4, true
	case len(s) >= 6 && bytes.HasPrefix(s, []byte("&quot;")):
		return `"`, 6, true
	case len(s) >= 5 && bytes.HasPrefix(s, []byte("&#39;")):
		return `'`, 5, true
	case len(s) >= 6 && bytes.HasPrefix(s, []byte("&apos;")):
		return `'`, 6, true
	case len(s) >= 6 && bytes.HasPrefix(s, []byte("&nbsp;")):
		return "\u00a0", 6, true
	default:
		return "", 0, false
	}
}

func equalASCIICI(b []byte, lowerTarget string) bool {
	if len(b) != len(lowerTarget) {
		return false
	}
	for i := 0; i < len(b); i++ {
		c := b[i]
		if 'A' <= c && c <= 'Z' {
			c += 'a' - 'A'
		}
		if c != lowerTarget[i] {
			return false
		}
	}
	return true
}

func indexASCIICI(hay []byte, start int, lowerPat string) int {
	n := len(hay)
	plen := len(lowerPat)
	if plen == 0 || start+plen > n {
		return -1
	}
	firstLo := lowerPat[0]
	i := start
	for i+plen <= n {
		rel := bytes.IndexByte(hay[i:n-plen+1], firstLo)
		if rel < 0 {
			return -1
		}
		i += rel
		if equalASCIICI(hay[i:i+plen], lowerPat) {
			return i
		}
		i++
	}
	return -1
}

func appendOneLineHTMLBytes(dst, src []byte, maxLen int) []byte {
	start := len(dst)
	inSpace := false
	hasOut := false
	for i := 0; i < len(src); {
		var r rune
		var sz int
		if src[i] < utf8.RuneSelf {
			r, sz = rune(src[i]), 1
		} else {
			r, sz = utf8.DecodeRune(src[i:])
		}
		if unicode.IsSpace(r) {
			if hasOut {
				inSpace = true
			}
			i += sz
			continue
		}
		if inSpace {
			if len(dst)-start >= maxLen {
				return append(dst[:start+maxLen], "…"...)
			}
			dst = append(dst, ' ')
			inSpace = false
		}
		if len(dst)-start+sz > maxLen {
			rem := maxLen - (len(dst) - start)
			if rem > 0 {
				dst = append(dst, src[i:i+rem]...)
			}
			return append(dst, "…"...)
		}
		dst = append(dst, src[i:i+sz]...)
		hasOut = true
		i += sz
	}
	return dst
}
