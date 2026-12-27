package webfetch

import (
	"bytes"
	"fmt"
	"unicode/utf8"
)

// parseHTMLAndReconStreamingGo converts well-formed HTML to Markdown and optional RECON
// metadata in a single zero-DOM linear pass using stdlib AVX2 byte primitives.
// On malformed nesting or edge constructs that depend on HTML5 foster-parenting /
// adoption agency, it returns ok=false so callers fall back transparently to DOM parsing.
func parseHTMLAndReconStreamingGo(src []byte, withRecon bool) (mdOut, reconOut string, ok bool) {
	if len(src) == 0 {
		return "", "", true
	}
	if len(src) >= 1<<30 || bytes.IndexByte(src, 0) >= 0 {
		return "", "", false
	}
	hasCR := bytes.IndexByte(src, '\r') >= 0
	hasAmp := bytes.IndexByte(src, '&') >= 0

	sc := streamScratchPool.Get().(*streamParseScratch)
	if cap(sc.mdBuf) < len(src)/2+256 {
		sc.mdBuf = make([]byte, 0, len(src)/2+256)
	}
	md := mdStreamWriter{buf: sc.mdBuf[:0]}
	commentsBuf := sc.commentsBuf[:0]
	scriptsBuf := sc.scriptsBuf[:0]
	endpointsBuf := sc.endpointsBuf[:0]
	formsBuf := sc.formsBuf[:0]
	metasBuf := sc.metasBuf[:0]
	linksBuf := sc.linksBuf[:0]
	preBuf := sc.preBuf[:0]
	anchorBuf := sc.anchorBuf[:0]
	anchorHref := sc.anchorHref[:0]
	attrTmp := sc.attrTmp[:0]
	attrTmp2 := sc.attrTmp2[:0]
	textTmp := sc.textTmp[:0]
	seenLink := &sc.seenLink
	seenLink.reset()
	defer func() {
		sc.mdBuf = md.buf[:0]
		sc.commentsBuf = commentsBuf[:0]
		sc.scriptsBuf = scriptsBuf[:0]
		sc.endpointsBuf = endpointsBuf[:0]
		sc.formsBuf = formsBuf[:0]
		sc.metasBuf = metasBuf[:0]
		sc.linksBuf = linksBuf[:0]
		sc.preBuf = preBuf[:0]
		sc.anchorBuf = anchorBuf[:0]
		sc.anchorHref = anchorHref[:0]
		sc.attrTmp = attrTmp[:0]
		sc.attrTmp2 = attrTmp2[:0]
		sc.textTmp = textTmp[:0]
		if sc.resetForReturn() {
			streamScratchPool.Put(sc)
		}
	}()

	var (
		seenScript    map[string]struct{}
		seenEndpoint  map[string]struct{}
		uniqueLinks   int
		epStarts      [40]uint32
		epLens        [40]uint32
		inForm        bool
		formFirstItem bool
	)
	if withRecon {
		seenScript = map[string]struct{}{}
		seenEndpoint = map[string]struct{}{}
	}

	var (
		skipDepth  int
		inPre      bool
		inAnchor   bool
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
				md.writeByteLiteral('<')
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
				if inPre {
					var decOK bool
					preBuf, decOK = appendDecodedTextFast(preBuf, txt, false, hasCR, hasAmp)
					if !decOK {
						return "", "", false
					}
				} else if inAnchor {
					var decOK bool
					anchorBuf, decOK = appendDecodedTextFast(anchorBuf, txt, true, hasCR, hasAmp)
					if !decOK {
						return "", "", false
					}
				} else {
					needCR := hasCR && bytes.IndexByte(txt, '\r') >= 0
					needAmp := hasAmp && bytes.IndexByte(txt, '&') >= 0
					if !needCR && !needAmp {
						md.writeTextNoDecode(txt)
					} else {
						var decOK bool
						textTmp, decOK = appendDecodedBytesFast(textTmp[:0], txt, true, false, needCR, needAmp)
						if !decOK {
							return "", "", false
						}
						md.writeBytes(textTmp)
					}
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
					cBody := src[start:end]
					if hasCR {
						cBody = normalizeCRTemp(cBody)
					}
					commentsBuf = appendOneLineHTMLBytes(commentsBuf, cBody, 300)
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
				return "", "", false
			}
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
		kind := classifyHTMLTag(tag)

		if inTitle && !(isClose && kind == tagTitle) {
			appendLiteralLT()
			i++
			continue
		}
		if inTextarea && !(isClose && kind == tagTextarea) {
			appendLiteralLT()
			i++
			continue
		}

		var k1, k2, k3 string
		if !isClose {
			switch kind {
			case tagA:
				k1 = "href"
			case tagLink:
				if withRecon {
					k1 = "href"
				}
			case tagForm:
				if withRecon {
					k1, k2 = "method", "action"
				}
			case tagInput, tagTextarea, tagSelect:
				if withRecon && inForm {
					k1, k2, k3 = "name", "type", "value"
				}
			case tagMeta:
				if withRecon {
					k1, k2, k3 = "name", "property", "content"
				}
			case tagImg:
				if skipDepth == 0 && !inPre {
					k1, k2 = "src", "alt"
				}
			case tagScript:
				if withRecon {
					k1 = "src"
				}
			}
		}

		gt, selfClose, sp1, sp2, sp3, attrOK := findTagEndAndAttrs(src, p, k1, k2, k3)
		if !attrOK {
			return "", "", false
		}
		i = gt + 1

		props := tagProps[kind]
		isVoid := props&tfVoid != 0
		isTableStruct := props&tfTableStruct != 0
		isScriptOrStyle := kind == tagScript || kind == tagStyle

		if selfClose && (isClose || (!isVoid && inSVG == 0 && kind != tagSvg)) {
			return "", "", false
		}
		if inTable == 0 && isTableStruct && kind != tagTable {
			return "", "", false
		}
		if inTable > 0 && inCell == 0 && !isTableStruct && !isScriptOrStyle && kind != tagTemplate {
			return "", "", false
		}

		// Maintain strict tag-nesting discipline for non-void elements so single-pass
		// DFS traversal is guaranteed identical to HTML5 DOM construction.
		if !isScriptOrStyle {
			if isClose {
				if isVoid || openLen == 0 || !openStack[openLen-1].equals(kind, tag) {
					return "", "", false
				}
				openLen--
			} else if !selfClose && !isVoid {
				if openLen >= len(openStack) {
					return "", "", false
				}
				if openLen > 0 && openStack[openLen-1].isP() && (props&tfBlock != 0) {
					return "", "", false
				}
				openStack[openLen].kind = kind
				openStack[openLen].n = uint8(tlen)
				if kind == tagOther {
					copy(openStack[openLen].buf[:], tag)
				}
				openLen++
			}
		}

		// Raw-text elements <script>, <style>
		if !isClose && isScriptOrStyle {
			if inPre || inAnchor {
				return "", "", false
			}
			isScript := kind == tagScript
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
				closeGt, _, _, _, _, okEnd := findTagEndAndAttrs(src, after, "", "", "")
				if !okEnd {
					return "", "", false
				}
				if withRecon && isScript {
					srcRaw, _, ok := decodeAttrSpan(src, sp1, hasCR, hasAmp, &attrTmp)
					if !ok {
						return "", "", false
					}
					if len(srcRaw) > 0 {
						scriptsBuf = appendReconScriptSrc(scriptsBuf, seenScript, srcRaw)
					} else {
						endpointsBuf = appendReconEndpoints(endpointsBuf, seenEndpoint, src[i:closePos], hasCR, epStarts[:], epLens[:])
					}
				}
				i = closeGt + 1
			} else if withRecon && isScript && sp1.found {
				srcRaw, _, ok := decodeAttrSpan(src, sp1, hasCR, hasAmp, &attrTmp)
				if !ok {
					return "", "", false
				}
				scriptsBuf = appendReconScriptSrc(scriptsBuf, seenScript, srcRaw)
			}
			continue
		}

		// Elements whose Markdown subtree is skipped (RECON still walks elements inside them).
		if props&tfSkip != 0 {
			if inAnchor {
				return "", "", false
			}
			if isClose {
				if skipDepth == 0 {
					return "", "", false
				}
				skipDepth--
				if kind == tagSvg {
					inSVG--
				}
			} else if !selfClose {
				skipDepth++
				if kind == tagSvg {
					inSVG++
				}
			}
			continue
		}

		switch kind {
		case tagTitle:
			if !isClose {
				if inTitle || selfClose || inPre || inAnchor {
					return "", "", false
				}
				inTitle = true
			} else {
				inTitle = false
			}
		case tagTextarea:
			if !isClose {
				if inTextarea || selfClose || inPre || inAnchor {
					return "", "", false
				}
				inTextarea = true
			} else {
				inTextarea = false
			}
		case tagTable:
			if !isClose && !selfClose {
				inTable++
			} else if isClose {
				if inTable == 0 {
					return "", "", false
				}
				inTable--
			}
		case tagTd, tagTh:
			if !isClose && !selfClose {
				inCell++
			} else if isClose {
				if inCell == 0 {
					return "", "", false
				}
				inCell--
			}
		}

		var sharedAHref []byte
		sharedAHrefReady := false

		if withRecon {
			if !isClose {
				switch kind {
				case tagForm:
					if inForm || selfClose {
						return "", "", false
					}
					inForm = true
					formFirstItem = true
					method, _, ok := decodeAttrSpan(src, sp1, hasCR, hasAmp, &attrTmp)
					if !ok {
						return "", "", false
					}
					action, _, ok := decodeAttrSpan(src, sp2, hasCR, hasAmp, &attrTmp2)
					if !ok {
						return "", "", false
					}
					formsBuf = appendReconFormStart(formsBuf, method, action)
				case tagInput, tagTextarea, tagSelect:
					if inForm {
						nameAttr, _, ok := decodeAttrSpan(src, sp1, hasCR, hasAmp, &attrTmp)
						if !ok {
							return "", "", false
						}
						typ, _, ok := decodeAttrSpan(src, sp2, hasCR, hasAmp, &attrTmp2)
						if !ok {
							return "", "", false
						}
						var hiddenVal []byte
						if len(typ) == 6 && string(typ) == "hidden" {
							hiddenVal, _, ok = decodeAttrSpan(src, sp3, hasCR, hasAmp, &attrTmp)
							if !ok {
								return "", "", false
							}
						}
						formsBuf = appendReconFormControl(formsBuf, tag, nameAttr, typ, hiddenVal, formFirstItem)
						formFirstItem = false
					}
				case tagMeta:
					if sp1.found || sp2.found {
						nm, _, ok := decodeAttrSpan(src, sp1, hasCR, hasAmp, &attrTmp)
						if !ok {
							return "", "", false
						}
						if len(nm) == 0 {
							nm, _, ok = decodeAttrSpan(src, sp2, hasCR, hasAmp, &attrTmp)
							if !ok {
								return "", "", false
							}
						}
						if len(nm) > 0 {
							ct, _, ok := decodeAttrSpan(src, sp3, hasCR, hasAmp, &attrTmp2)
							if !ok {
								return "", "", false
							}
							if len(ct) > 0 {
								metasBuf = appendReconMeta(metasBuf, nm, ct)
							}
						}
					}
				case tagA, tagLink:
					href, inSrc, ok := decodeAttrSpan(src, sp1, hasCR, hasAmp, &attrTmp)
					if !ok {
						return "", "", false
					}
					if kind == tagA {
						sharedAHref = href
						sharedAHrefReady = true
					}
					if len(href) > 0 {
						if seenLink.insert(src, href, sp1.start, inSrc) {
							uniqueLinks++
							if uniqueLinks <= 100 {
								linksBuf = append(linksBuf, '-', ' ')
								linksBuf = append(linksBuf, href...)
								linksBuf = append(linksBuf, '\n')
							}
						}
					}
				}
			} else if kind == tagForm {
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
			if isClose && kind == tagPre {
				inPre = false
				trimmed := bytes.TrimSpace(preBuf)
				md.writeNL()
				md.flushPending()
				md.buf = append(md.buf, '`', '`', '`')
				md.hasOut = true
				md.pendingNL = true
				md.pendingSpace = false
				md.writeBytes(trimmed)
				md.writeNL()
				md.flushPending()
				md.buf = append(md.buf, '`', '`', '`')
				md.hasOut = true
				md.pendingNL = true
				md.pendingSpace = false
				preBuf = preBuf[:0]
			} else if !isClose && kind == tagPre {
				return "", "", false
			}
			continue
		}

		if inAnchor && kind != tagA {
			if props&tfBlock != 0 {
				return "", "", false
			}
			switch kind {
			case tagImg:
				if !isClose && sp1.found {
					srcAttr, _, ok := decodeAttrSpan(src, sp1, hasCR, hasAmp, &attrTmp)
					if !ok {
						return "", "", false
					}
					if len(srcAttr) > 0 {
						altAttr, _, ok := decodeAttrSpan(src, sp2, hasCR, hasAmp, &attrTmp2)
						if !ok {
							return "", "", false
						}
						anchorBuf = append(anchorBuf, '!', '[')
						anchorBuf = append(anchorBuf, altAttr...)
						anchorBuf = append(anchorBuf, ']', '(')
						anchorBuf = append(anchorBuf, srcAttr...)
						anchorBuf = append(anchorBuf, ')')
					}
				}
			case tagBr:
				if !isClose {
					anchorBuf = append(anchorBuf, '\n')
				}
			case tagStrong, tagB:
				anchorBuf = append(anchorBuf, '*', '*')
			case tagEm, tagI:
				anchorBuf = append(anchorBuf, '*')
			case tagCode:
				anchorBuf = append(anchorBuf, '`')
			}
			continue
		}

		if !isClose {
			switch kind {
			case tagH1, tagH2, tagH3, tagH4, tagH5, tagH6:
				md.writeHeading(int(kind - tagH1 + 1))
			case tagTitle:
				md.writeHeading(1)
			case tagP, tagDiv, tagSection, tagArticle, tagHeader, tagFooter, tagMain, tagUl, tagOl, tagTable, tagTr, tagBlockquote, tagBr:
				md.writeNL()
			case tagHr:
				md.writeHR()
			case tagLi:
				md.writeListItem()
			case tagStrong, tagB:
				md.writeDoubleStar()
			case tagEm, tagI:
				md.writeByteLiteral('*')
			case tagCode:
				md.writeByteLiteral('`')
			case tagPre:
				inPre = true
				preBuf = preBuf[:0]
			case tagA:
				if inAnchor || selfClose {
					return "", "", false
				}
				var href []byte
				if sharedAHrefReady {
					href = sharedAHref
				} else if sp1.found {
					var ok bool
					href, _, ok = decodeAttrSpan(src, sp1, hasCR, hasAmp, &attrTmp)
					if !ok {
						return "", "", false
					}
				}
				inAnchor = true
				anchorBuf = anchorBuf[:0]
				anchorHref = append(anchorHref[:0], href...)
			case tagImg:
				if sp1.found {
					srcAttr, _, ok := decodeAttrSpan(src, sp1, hasCR, hasAmp, &attrTmp)
					if !ok {
						return "", "", false
					}
					if len(srcAttr) > 0 {
						altAttr, _, ok := decodeAttrSpan(src, sp2, hasCR, hasAmp, &attrTmp2)
						if !ok {
							return "", "", false
						}
						md.writeByteLiteral('!')
						md.writeByteLiteral('[')
						md.writeBytes(altAttr)
						md.writeByteLiteral(']')
						md.writeByteLiteral('(')
						md.writeBytes(srcAttr)
						md.writeByteLiteral(')')
					}
				}
			}
		} else {
			switch kind {
			case tagH1, tagH2, tagH3, tagH4, tagH5, tagH6, tagTitle, tagP, tagDiv, tagSection, tagArticle, tagHeader, tagFooter, tagMain, tagUl, tagOl, tagTable, tagTr, tagBlockquote:
				md.writeNL()
			case tagStrong, tagB:
				md.writeDoubleStar()
			case tagEm, tagI:
				md.writeByteLiteral('*')
			case tagCode:
				md.writeByteLiteral('`')
			case tagA:
				if !inAnchor {
					return "", "", false
				}
				inAnchor = false
				trimmed := bytes.TrimSpace(anchorBuf)
				if len(anchorHref) > 0 && len(trimmed) > 0 {
					md.writeByteLiteral('[')
					md.writeBytes(trimmed)
					md.writeByteLiteral(']')
					md.writeByteLiteral('(')
					md.writeBytes(anchorHref)
					md.writeByteLiteral(')')
				} else {
					md.writeBytes(trimmed)
				}
				anchorBuf = anchorBuf[:0]
				anchorHref = anchorHref[:0]
			}
		}
	}

	if inAnchor || inPre || inForm || inTitle || inTextarea || skipDepth != 0 || openLen != 0 {
		return "", "", false
	}

	out := md.buf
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
