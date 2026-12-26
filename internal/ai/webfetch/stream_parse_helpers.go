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

func isVoidHTMLTag(tag []byte) bool {
	switch string(tag) {
	case "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr":
		return true
	}
	return false
}

func isTableStructureTag(tag []byte) bool {
	switch string(tag) {
	case "table", "thead", "tbody", "tfoot", "tr", "td", "th", "caption", "colgroup", "col":
		return true
	}
	return false
}

func isBlockHTMLTag(tag []byte) bool {
	switch string(tag) {
	case "h1", "h2", "h3", "h4", "h5", "h6", "title", "p", "div", "section", "article", "header", "footer", "main", "ul", "ol", "li", "table", "tr", "td", "th", "blockquote", "pre", "hr", "form":
		return true
	}
	return false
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

func appendDecodedText(dst, src []byte, nlToSpace bool) ([]byte, bool) {
	return appendDecodedBytes(dst, src, nlToSpace, false)
}

func appendDecodedBytes(dst, src []byte, nlToSpace, inAttr bool) ([]byte, bool) {
	if bytes.IndexByte(src, '\r') >= 0 {
		src = normalizeCRTemp(src)
	}
	hasAmp := bytes.IndexByte(src, '&') >= 0
	if !hasAmp {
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
			semi := bytes.IndexByte(src[i+1:], ';')
			if semi > 0 && semi <= 12 && isStrictEntityBody(src[i+1:i+1+semi]) {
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

func findTagEnd(src []byte, i int) (int, bool) {
	const (
		stWSOrSlash = iota
		stInName
		stAfterName
		stAfterEq
		stUnquoted
		stAfterQuote
		stAfterSlash
	)
	var q byte
	state := stWSOrSlash
	n := len(src)
	for i < n {
		c := src[i]
		if q != 0 {
			if c == q {
				q = 0
				state = stAfterQuote
			}
			i++
			continue
		}
		if c == '>' {
			if state == stAfterEq {
				return 0, false
			}
			return i, true
		}
		if c == '<' {
			return 0, false
		}
		switch state {
		case stAfterQuote:
			if isHTMLSpace(c) {
				state = stWSOrSlash
			} else if c == '/' {
				if i+1 >= n || src[i+1] != '>' {
					return 0, false
				}
				state = stAfterSlash
			} else {
				return 0, false
			}
		case stAfterSlash:
			// Only '>' (already handled above) is allowed after trailing '/'.
			return 0, false
		case stWSOrSlash:
			if isHTMLSpace(c) {
				// stay
			} else if c == '/' {
				if i+1 >= n || src[i+1] != '>' {
					return 0, false
				}
				state = stAfterSlash
			} else if c == '=' || c == '"' || c == '\'' {
				return 0, false
			} else {
				state = stInName
			}
		case stInName:
			if isHTMLSpace(c) {
				state = stAfterName
			} else if c == '=' {
				state = stAfterEq
			} else if c == '/' {
				if i+1 >= n || src[i+1] != '>' {
					return 0, false
				}
				state = stAfterSlash
			} else if c == '"' || c == '\'' {
				return 0, false
			}
		case stAfterName:
			if isHTMLSpace(c) {
				// stay
			} else if c == '=' {
				state = stAfterEq
			} else if c == '/' {
				if i+1 >= n || src[i+1] != '>' {
					return 0, false
				}
				state = stAfterSlash
			} else if c == '"' || c == '\'' {
				return 0, false
			} else {
				state = stInName
			}
		case stAfterEq:
			if isHTMLSpace(c) {
				// stay
			} else if c == '"' || c == '\'' {
				q = c
			} else if c == '=' || c == '/' {
				return 0, false
			} else {
				state = stUnquoted
			}
		case stUnquoted:
			if isHTMLSpace(c) {
				state = stWSOrSlash
			} else if c == '"' || c == '\'' || c == '=' || c == '/' {
				return 0, false
			}
		}
		i++
	}
	return 0, false
}

// getAttrBytes returns the attribute value slice without heap allocation when no
// CR normalization or HTML entity unescaping is required. If tmp is passed and
// decoding is needed, tmp is overwritten and returned.
func getAttrBytes(attrs []byte, target string, tmp *[]byte) ([]byte, bool) {
	n := len(attrs)
	i := 0
	for i < n {
		for i < n && (isHTMLSpace(attrs[i]) || attrs[i] == '/') {
			i++
		}
		if i >= n {
			break
		}
		ks := i
		for i < n && !isHTMLSpace(attrs[i]) && attrs[i] != '=' && attrs[i] != '/' {
			i++
		}
		ke := i
		for i < n && isHTMLSpace(attrs[i]) {
			i++
		}
		vs, ve := i, i
		if i < n && attrs[i] == '=' {
			i++
			for i < n && isHTMLSpace(attrs[i]) {
				i++
			}
			if i < n && (attrs[i] == '"' || attrs[i] == '\'') {
				q := attrs[i]
				i++
				vs = i
				for i < n && attrs[i] != q {
					i++
				}
				ve = i
				if i < n {
					i++
				}
			} else {
				vs = i
				for i < n && !isHTMLSpace(attrs[i]) {
					i++
				}
				ve = i
			}
		}
		if ke-ks == len(target) && equalASCIICI(attrs[ks:ke], target) {
			raw := attrs[vs:ve]
			if bytes.IndexByte(raw, '\r') < 0 && bytes.IndexByte(raw, '&') < 0 {
				return raw, true
			}
			dec, ok := appendDecodedBytes((*tmp)[:0], raw, false, true)
			if !ok {
				return nil, false
			}
			*tmp = dec
			return *tmp, true
		}
	}
	return nil, true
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
