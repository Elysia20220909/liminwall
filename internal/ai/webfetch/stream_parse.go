package webfetch

import (
	"bytes"
	"fmt"
	"golang.org/x/net/html"
	"sync"
	"unicode/utf8"
)

type stackTag struct {
	buf [24]byte
	n   uint8
}

func (s stackTag) equals(b []byte) bool {
	return int(s.n) == len(b) && bytes.Equal(s.buf[:s.n], b)
}

func (s stackTag) isP() bool {
	return s.n == 1 && s.buf[0] == 'p'
}

var streamBufPool = sync.Pool{
	New: func() any {
		b := make([]byte, 0, 16*1024)
		return &b
	},
}

// parseHTMLAndRecon formats HTML into Markdown plus optional RECON sections.
func parseHTMLAndRecon(raw []byte, withRecon bool) string {
	md, recon := parseHTMLAndReconDispatch(raw, withRecon)
	if !withRecon || recon == "" {
		return md
	}
	if md == "" {
		return recon
	}
	return md + "\n\n" + recon
}

// parseHTMLAndReconDOM is the reference DOM-building implementation matching norma v0.4.4.
func parseHTMLAndReconDOM(raw []byte, withRecon bool) (string, string) {
	doc, err := html.Parse(bytes.NewReader(raw))
	if err != nil {
		return string(raw), ""
	}
	md := htmlToMarkdown(doc)
	if !withRecon {
		return md, ""
	}
	return md, extractRecon(doc)
}

func isASCIIAlpha(c byte) bool {
	return ('a' <= c && c <= 'z') || ('A' <= c && c <= 'Z')
}

// parseHTMLAndReconStreamingGo converts well-formed HTML to Markdown and optional RECON
// metadata in a single zero-DOM linear pass using stdlib AVX2 byte primitives.
// On malformed nesting or edge constructs that depend on HTML5 foster-parenting /
// adoption agency, it returns ok=false so callers fall back transparently to DOM parsing.
func parseHTMLAndReconStreamingGo(src []byte, withRecon bool) (mdOut, reconOut string, ok bool) {
	if len(src) == 0 {
		return "", "", true
	}
	if bytes.IndexByte(src, 0) >= 0 {
		return "", "", false
	}

	bp := streamBufPool.Get().(*[]byte)
	mdRaw := (*bp)[:0]
	if cap(mdRaw) < len(src)/2+256 {
		mdRaw = make([]byte, 0, len(src)/2+256)
	}
	defer func() {
		if cap(mdRaw) <= 8<<20 {
			*bp = mdRaw[:0]
			streamBufPool.Put(bp)
		}
	}()

	var (
		commentsBuf  []byte
		scriptsBuf   []byte
		endpointsBuf []byte
		formsBuf     []byte
		metasBuf     []byte
		linksBuf     []byte
	)
	var (
		seenScript    map[string]struct{}
		seenEndpoint  map[string]struct{}
		seenLink      map[string]struct{}
		uniqueLinks   int
		epStarts      [40]uint32
		epLens        [40]uint32
		inForm        bool
		formFirstItem bool
	)
	if withRecon {
		seenScript = map[string]struct{}{}
		seenEndpoint = map[string]struct{}{}
		seenLink = make(map[string]struct{}, 64)
	}

	var (
		skipDepth  int
		inPre      bool
		preBuf     []byte
		inAnchor   bool
		anchorHref []byte
		anchorBuf  []byte
		attrTmp    []byte
		attrTmp2   []byte
		inTitle    bool
		inTextarea bool
		inTable    int
		inCell     int
		inSVG      int
		openStack  [128]stackTag
		openLen    int
	)

	appendLiteralLT := func() {
		if skipDepth == 0 {
			if inPre {
				preBuf = append(preBuf, '<')
			} else if inAnchor {
				anchorBuf = append(anchorBuf, '<')
			} else {
				mdRaw = append(mdRaw, '<')
			}
		}
	}

	n := len(src)
	i := 0
	for i < n {
		rel := bytes.IndexByte(src[i:], '<')
		var lt int
		if rel < 0 {
			lt = n
		} else {
			lt = i + rel
		}
		if lt > i {
			txt := src[i:lt]
			if inTable > 0 && inCell == 0 && !isAllHTMLWS(txt) {
				return "", "", false
			}
			if skipDepth == 0 {
				var decOK bool
				if inPre {
					preBuf, decOK = appendDecodedText(preBuf, txt, false)
				} else if inAnchor {
					anchorBuf, decOK = appendDecodedText(anchorBuf, txt, true)
				} else {
					mdRaw, decOK = appendDecodedText(mdRaw, txt, true)
				}
				if !decOK {
					return "", "", false
				}
			}
		}
		if lt >= n {
			break
		}
		i = lt

		if i+1 >= n {
			appendLiteralLT()
			i++
			continue
		}

		nextC := src[i+1]
		// Comments and DOCTYPE; bogus <!...> / <?...> produce CommentNode in html.Parse.
		if nextC == '!' {
			if inTitle || inTextarea {
				appendLiteralLT()
				i++
				continue
			}
			if i+4 <= n && src[i+2] == '-' && src[i+3] == '-' {
				start := i + 4
				if start < n && (src[start] == '>' || bytes.HasPrefix(src[start:], []byte("->"))) {
					return "", "", false
				}
				endRel := bytes.Index(src[start:], []byte("-->"))
				if endRel < 0 {
					return "", "", false
				}
				end := start + endRel
				if bytes.Contains(src[start:end], []byte("--!>")) {
					return "", "", false
				}
				if withRecon {
					mark := len(commentsBuf)
					commentsBuf = append(commentsBuf, '-', ' ')
					commentsBuf = appendOneLineHTMLBytes(commentsBuf, normalizeCRTemp(src[start:end]), 300)
					if len(commentsBuf) > mark+2 {
						commentsBuf = append(commentsBuf, '\n')
					} else {
						commentsBuf = commentsBuf[:mark]
					}
				}
				i = end + 3
				continue
			}
			if i+9 < n && equalASCIICI(src[i+2:i+9], "doctype") && (isHTMLSpace(src[i+9]) || src[i+9] == '>') {
				gtRel := bytes.IndexByte(src[i+9:], '>')
				if gtRel < 0 {
					return "", "", false
				}
				i = i + 9 + gtRel + 1
				continue
			}
			return "", "", false
		}
		if nextC == '?' {
			if inTitle || inTextarea {
				appendLiteralLT()
				i++
				continue
			}
			return "", "", false
		}

		isClose := nextC == '/'
		nameStart := i + 1
		if isClose {
			nameStart = i + 2
		}
		if nameStart >= n || !isASCIIAlpha(src[nameStart]) {
			if isClose {
				// `</` followed by non-alpha is a bogus comment in HTML5, or literal inside RCDATA.
				return "", "", false
			}
			// `<` not followed by `!`, `?`, `/`, or ASCII alpha is literal text `'<'` in HTML5.
			appendLiteralLT()
			i++
			continue
		}

		p := nameStart
		for p < n && !isHTMLSpace(src[p]) && src[p] != '>' && src[p] != '/' {
			p++
		}

		var tagBuf [24]byte
		tlen := p - nameStart
		if tlen > len(tagBuf) {
			return "", "", false
		}
		for k := 0; k < tlen; k++ {
			c := src[nameStart+k]
			if 'A' <= c && c <= 'Z' {
				c += 'a' - 'A'
			}
			tagBuf[k] = c
		}
		tag := tagBuf[:tlen]

		if inTitle && !(isClose && tlen == 5 && string(tag) == "title") {
			appendLiteralLT()
			i++
			continue
		}
		if inTextarea && !(isClose && tlen == 8 && string(tag) == "textarea") {
			appendLiteralLT()
			i++
			continue
		}

		gt, attrOK := findTagEnd(src, p)
		if !attrOK {
			return "", "", false
		}
		attrSlice := src[p:gt]
		selfClose := gt > p && src[gt-1] == '/'
		if selfClose && len(attrSlice) > 0 {
			attrSlice = attrSlice[:len(attrSlice)-1]
		}
		i = gt + 1

		isScriptOrStyle := (tlen == 6 && string(tag) == "script") || (tlen == 5 && string(tag) == "style")
		if selfClose && (isClose || (!isVoidHTMLTag(tag) && inSVG == 0 && string(tag) != "svg")) {
			return "", "", false
		}
		if inTable == 0 && isTableStructureTag(tag) && string(tag) != "table" {
			return "", "", false
		}
		if inTable > 0 && inCell == 0 && !isTableStructureTag(tag) && !isScriptOrStyle && string(tag) != "template" {
			return "", "", false
		}

		// Maintain strict tag-nesting discipline for non-void elements so single-pass
		// DFS traversal is guaranteed identical to HTML5 DOM construction.
		if !isScriptOrStyle {
			if isClose {
				if isVoidHTMLTag(tag) || openLen == 0 || !openStack[openLen-1].equals(tag) {
					return "", "", false
				}
				openLen--
			} else if !selfClose && !isVoidHTMLTag(tag) {
				if openLen >= len(openStack) {
					return "", "", false
				}
				if openLen > 0 && openStack[openLen-1].isP() && isBlockHTMLTag(tag) {
					return "", "", false
				}
				openStack[openLen].n = uint8(tlen)
				copy(openStack[openLen].buf[:], tag)
				openLen++
			}
		}

		// Raw-text elements <script>, <style>
		if !isClose && isScriptOrStyle {
			if inPre || inAnchor {
				return "", "", false
			}
			isScript := tag[1] == 'c'
			if !selfClose {
				closePat := "</script"
				if !isScript {
					closePat = "</style"
				}
				closePos := indexASCIICI(src, i, closePat)
				if closePos < 0 {
					return "", "", false
				}
				after := closePos + len(closePat)
				if after >= n || (!isHTMLSpace(src[after]) && src[after] != '>' && src[after] != '/') {
					return "", "", false
				}
				if isScript && bytes.Contains(src[i:closePos], []byte("<!--")) {
					return "", "", false
				}
				closeGt, okEnd := findTagEnd(src, after)
				if !okEnd {
					return "", "", false
				}
				if withRecon && isScript {
					srcRaw, ok := getAttrBytes(attrSlice, "src", &attrTmp)
					if !ok {
						return "", "", false
					}
					if len(srcRaw) > 0 {
						if _, dup := seenScript[string(srcRaw)]; !dup {
							seenScript[string(srcRaw)] = struct{}{}
							scriptsBuf = append(scriptsBuf, '-', ' ')
							scriptsBuf = append(scriptsBuf, srcRaw...)
							scriptsBuf = append(scriptsBuf, '\n')
						}
					} else {
						body := normalizeCRTemp(src[i:closePos])
						if bytes.IndexByte(body, '/') >= 0 {
							found := scanEndpointsDispatch(body, 40, epStarts[:], epLens[:])
							for k := 0; k < found; k++ {
								st := epStarts[k]
								cand := body[st : st+epLens[k]]
								if len(cand) == 0 {
									continue
								}
								if _, dup := seenEndpoint[string(cand)]; !dup {
									seenEndpoint[string(cand)] = struct{}{}
									endpointsBuf = append(endpointsBuf, '-', ' ')
									endpointsBuf = append(endpointsBuf, cand...)
									endpointsBuf = append(endpointsBuf, '\n')
								}
							}
						}
					}
				}
				i = closeGt + 1
			} else if withRecon && isScript {
				srcRaw, ok := getAttrBytes(attrSlice, "src", &attrTmp)
				if !ok {
					return "", "", false
				}
				if len(srcRaw) > 0 {
					if _, dup := seenScript[string(srcRaw)]; !dup {
						seenScript[string(srcRaw)] = struct{}{}
						scriptsBuf = append(scriptsBuf, '-', ' ')
						scriptsBuf = append(scriptsBuf, srcRaw...)
						scriptsBuf = append(scriptsBuf, '\n')
					}
				}
			}
			continue
		}

		// Elements whose Markdown subtree is skipped (RECON still walks elements inside them).
		switch string(tag) {
		case "noscript", "svg", "template":
			if inAnchor {
				return "", "", false
			}
			if isClose {
				if skipDepth == 0 {
					return "", "", false
				}
				skipDepth--
				if string(tag) == "svg" {
					inSVG--
				}
			} else if !selfClose {
				skipDepth++
				if string(tag) == "svg" {
					inSVG++
				}
			}
			continue
		}

		switch string(tag) {
		case "title":
			if !isClose {
				if inTitle || selfClose || inPre || inAnchor {
					return "", "", false
				}
				inTitle = true
			} else {
				inTitle = false
			}
		case "textarea":
			if !isClose {
				if inTextarea || selfClose || inPre || inAnchor {
					return "", "", false
				}
				inTextarea = true
			} else {
				inTextarea = false
			}
		case "table":
			if !isClose && !selfClose {
				inTable++
			} else if isClose {
				if inTable == 0 {
					return "", "", false
				}
				inTable--
			}
		case "td", "th":
			if !isClose && !selfClose {
				inCell++
			} else if isClose {
				if inCell == 0 {
					return "", "", false
				}
				inCell--
			}
		}

		if withRecon {
			if !isClose {
				switch string(tag) {
				case "form":
					if inForm || selfClose {
						return "", "", false
					}
					inForm = true
					formFirstItem = true
					formsBuf = append(formsBuf, '-', ' ')
					method, ok := getAttrBytes(attrSlice, "method", &attrTmp)
					if !ok {
						return "", "", false
					}
					if len(method) == 0 {
						formsBuf = append(formsBuf, "GET"...)
					} else {
						formsBuf = appendUpperASCIIBytes(formsBuf, method)
					}
					formsBuf = append(formsBuf, ' ')
					action, ok := getAttrBytes(attrSlice, "action", &attrTmp)
					if !ok {
						return "", "", false
					}
					formsBuf = append(formsBuf, action...)
					formsBuf = append(formsBuf, " → "...)
				case "input", "textarea", "select":
					if inForm {
						if !formFirstItem {
							formsBuf = append(formsBuf, ' ')
						}
						formFirstItem = false
						nameAttr, ok := getAttrBytes(attrSlice, "name", &attrTmp)
						if !ok {
							return "", "", false
						}
						formsBuf = append(formsBuf, nameAttr...)
						formsBuf = append(formsBuf, '(')
						typ, ok := getAttrBytes(attrSlice, "type", &attrTmp)
						if !ok {
							return "", "", false
						}
						if len(typ) == 0 {
							formsBuf = append(formsBuf, tag...)
							formsBuf = append(formsBuf, ')')
						} else {
							formsBuf = append(formsBuf, typ...)
							if len(typ) == 6 && string(typ) == "hidden" {
								val, ok := getAttrBytes(attrSlice, "value", &attrTmp)
								if !ok {
									return "", "", false
								}
								if len(val) > 0 {
									formsBuf = append(formsBuf, '=')
									formsBuf = appendOneLineHTMLBytes(formsBuf, val, 60)
								}
							}
							formsBuf = append(formsBuf, ')')
						}
					}
				case "meta":
					nm, ok := getAttrBytes(attrSlice, "name", &attrTmp)
					if !ok {
						return "", "", false
					}
					if len(nm) == 0 {
						nm, ok = getAttrBytes(attrSlice, "property", &attrTmp)
						if !ok {
							return "", "", false
						}
					}
					if len(nm) > 0 {
						// Copy nm before overwriting attrTmp with content!
						nmLen := len(nm)
						metasBuf = append(metasBuf, '-', ' ')
						metasBuf = append(metasBuf, nm...)
						ct, ok := getAttrBytes(attrSlice, "content", &attrTmp)
						if !ok {
							return "", "", false
						}
						if len(ct) > 0 {
							metasBuf = append(metasBuf, '=')
							metasBuf = appendOneLineHTMLBytes(metasBuf, ct, 120)
							metasBuf = append(metasBuf, '\n')
						} else {
							metasBuf = metasBuf[:len(metasBuf)-2-nmLen]
						}
					}
				case "a", "link":
					href, ok := getAttrBytes(attrSlice, "href", &attrTmp)
					if !ok {
						return "", "", false
					}
					if len(href) > 0 {
						if _, dup := seenLink[string(href)]; !dup {
							seenLink[string(href)] = struct{}{}
							uniqueLinks++
							if uniqueLinks <= 100 {
								linksBuf = append(linksBuf, '-', ' ')
								linksBuf = append(linksBuf, href...)
								linksBuf = append(linksBuf, '\n')
							}
						}
					}
				}
			} else if string(tag) == "form" {
				if !inForm {
					return "", "", false
				}
				formsBuf = append(formsBuf, '\n')
				inForm = false
			}
		}

		if skipDepth > 0 {
			continue
		}

		if inPre {
			if isClose && string(tag) == "pre" {
				inPre = false
				trimmed := bytes.TrimSpace(preBuf)
				mdRaw = append(mdRaw, "\n\n```\n"...)
				mdRaw = append(mdRaw, trimmed...)
				mdRaw = append(mdRaw, "\n```\n\n"...)
				preBuf = preBuf[:0]
			} else if !isClose && string(tag) == "pre" {
				return "", "", false
			}
			continue
		}

		if inAnchor && string(tag) != "a" {
			if isBlockHTMLTag(tag) {
				return "", "", false
			}
			switch string(tag) {
			case "img":
				if !isClose {
					srcAttr, ok := getAttrBytes(attrSlice, "src", &attrTmp)
					if !ok {
						return "", "", false
					}
					if len(srcAttr) > 0 {
						anchorBuf = append(anchorBuf, '!', '[')
						altAttr, ok := getAttrBytes(attrSlice, "alt", &attrTmp2)
						if !ok {
							return "", "", false
						}
						anchorBuf = append(anchorBuf, altAttr...)
						anchorBuf = append(anchorBuf, ']', '(')
						anchorBuf = append(anchorBuf, srcAttr...)
						anchorBuf = append(anchorBuf, ')')
					}
				}
			case "br":
				if !isClose {
					anchorBuf = append(anchorBuf, '\n')
				}
			case "strong", "b":
				anchorBuf = append(anchorBuf, '*', '*')
			case "em", "i":
				anchorBuf = append(anchorBuf, '*')
			case "code":
				anchorBuf = append(anchorBuf, '`')
			}
			continue
		}

		if !isClose {
			switch string(tag) {
			case "h1", "h2", "h3", "h4", "h5", "h6":
				mdRaw = append(mdRaw, headingPrefixes[tag[1]-'0']...)
			case "title":
				mdRaw = append(mdRaw, "\n\n# "...)
			case "p", "div", "section", "article", "header", "footer", "main", "ul", "ol", "table", "tr", "blockquote":
				mdRaw = append(mdRaw, '\n', '\n')
			case "br":
				mdRaw = append(mdRaw, '\n')
			case "hr":
				mdRaw = append(mdRaw, "\n\n---\n\n"...)
			case "li":
				mdRaw = append(mdRaw, "\n- "...)
			case "strong", "b":
				mdRaw = append(mdRaw, '*', '*')
			case "em", "i":
				mdRaw = append(mdRaw, '*')
			case "code":
				mdRaw = append(mdRaw, '`')
			case "pre":
				inPre = true
				preBuf = preBuf[:0]
			case "a":
				if inAnchor || selfClose {
					return "", "", false
				}
				href, ok := getAttrBytes(attrSlice, "href", &attrTmp)
				if !ok {
					return "", "", false
				}
				inAnchor = true
				anchorBuf = anchorBuf[:0]
				anchorHref = append(anchorHref[:0], href...)
			case "img":
				srcAttr, ok := getAttrBytes(attrSlice, "src", &attrTmp)
				if !ok {
					return "", "", false
				}
				if len(srcAttr) > 0 {
					altAttr, ok := getAttrBytes(attrSlice, "alt", &attrTmp2)
					if !ok {
						return "", "", false
					}
					mdRaw = append(mdRaw, '!', '[')
					mdRaw = append(mdRaw, altAttr...)
					mdRaw = append(mdRaw, ']', '(')
					mdRaw = append(mdRaw, srcAttr...)
					mdRaw = append(mdRaw, ')')
				}
			}
		} else {
			switch string(tag) {
			case "h1", "h2", "h3", "h4", "h5", "h6", "title", "p", "div", "section", "article", "header", "footer", "main", "ul", "ol", "table", "tr", "blockquote":
				mdRaw = append(mdRaw, '\n', '\n')
			case "strong", "b":
				mdRaw = append(mdRaw, '*', '*')
			case "em", "i":
				mdRaw = append(mdRaw, '*')
			case "code":
				mdRaw = append(mdRaw, '`')
			case "a":
				if !inAnchor {
					return "", "", false
				}
				inAnchor = false
				trimmed := bytes.TrimSpace(anchorBuf)
				if len(anchorHref) > 0 && len(trimmed) > 0 {
					mdRaw = append(mdRaw, '[')
					mdRaw = append(mdRaw, trimmed...)
					mdRaw = append(mdRaw, ']', '(')
					mdRaw = append(mdRaw, anchorHref...)
					mdRaw = append(mdRaw, ')')
				} else {
					mdRaw = append(mdRaw, trimmed...)
				}
				anchorBuf = anchorBuf[:0]
				anchorHref = anchorHref[:0]
			}
		}
	}

	if inAnchor || inPre || inForm || inTitle || inTextarea || skipDepth != 0 || openLen != 0 {
		return "", "", false
	}

	out := collapseMarkdownWS(mdRaw)
	if len(out) > 0 && (out[0] <= ' ' || out[0] >= utf8.RuneSelf || out[len(out)-1] <= ' ' || out[len(out)-1] >= utf8.RuneSelf) {
		out = bytes.TrimSpace(out)
	}
	mdOut = string(out)

	if !withRecon {
		return mdOut, "", true
	}
	if uniqueLinks > 100 {
		linksBuf = fmt.Appendf(linksBuf, "- … (%d more)\n", uniqueLinks-100)
	}
	reconOut = assembleReconBytes(commentsBuf, scriptsBuf, endpointsBuf, formsBuf, metasBuf, linksBuf)
	return mdOut, reconOut, true
}
