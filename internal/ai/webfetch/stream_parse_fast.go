package webfetch

import (
	"bytes"
	"encoding/binary"
	"sync"
)

// tagKind enumerates HTML tags handled by the streaming parser so tag dispatch
// performs a single classification per tag instead of repeated string switches.
type tagKind uint8

const (
	tagOther tagKind = iota
	tagH1
	tagH2
	tagH3
	tagH4
	tagH5
	tagH6
	tagTitle
	tagP
	tagDiv
	tagSection
	tagArticle
	tagHeader
	tagFooter
	tagMain
	tagUl
	tagOl
	tagLi
	tagTable
	tagThead
	tagTbody
	tagTfoot
	tagTr
	tagTd
	tagTh
	tagCaption
	tagColgroup
	tagCol
	tagBlockquote
	tagPre
	tagBr
	tagHr
	tagStrong
	tagB
	tagEm
	tagI
	tagCode
	tagA
	tagImg
	tagForm
	tagInput
	tagTextarea
	tagSelect
	tagMeta
	tagLink
	tagScript
	tagStyle
	tagNoscript
	tagSvg
	tagTemplate
	tagArea
	tagBase
	tagEmbed
	tagParam
	tagSource
	tagTrack
	tagWbr
)

const (
	tfVoid uint8 = 1 << iota
	tfTableStruct
	tfBlock
	tfSkip
	tfBlockNL
)

var tagProps = [64]uint8{
	tagH1:         tfBlock | tfBlockNL,
	tagH2:         tfBlock | tfBlockNL,
	tagH3:         tfBlock | tfBlockNL,
	tagH4:         tfBlock | tfBlockNL,
	tagH5:         tfBlock | tfBlockNL,
	tagH6:         tfBlock | tfBlockNL,
	tagTitle:      tfBlock | tfBlockNL,
	tagP:          tfBlock | tfBlockNL,
	tagDiv:        tfBlock | tfBlockNL,
	tagSection:    tfBlock | tfBlockNL,
	tagArticle:    tfBlock | tfBlockNL,
	tagHeader:     tfBlock | tfBlockNL,
	tagFooter:     tfBlock | tfBlockNL,
	tagMain:       tfBlock | tfBlockNL,
	tagUl:         tfBlock | tfBlockNL,
	tagOl:         tfBlock | tfBlockNL,
	tagLi:         tfBlock,
	tagTable:      tfTableStruct | tfBlock | tfBlockNL,
	tagThead:      tfTableStruct,
	tagTbody:      tfTableStruct,
	tagTfoot:      tfTableStruct,
	tagTr:         tfTableStruct | tfBlock | tfBlockNL,
	tagTd:         tfTableStruct | tfBlock,
	tagTh:         tfTableStruct | tfBlock,
	tagCaption:    tfTableStruct,
	tagColgroup:   tfTableStruct,
	tagCol:        tfVoid | tfTableStruct,
	tagBlockquote: tfBlock | tfBlockNL,
	tagPre:        tfBlock,
	tagBr:         tfVoid,
	tagHr:         tfVoid | tfBlock,
	tagImg:        tfVoid,
	tagForm:       tfBlock,
	tagInput:      tfVoid,
	tagMeta:       tfVoid,
	tagLink:       tfVoid,
	tagNoscript:   tfSkip,
	tagSvg:        tfSkip,
	tagTemplate:   tfSkip,
	tagArea:       tfVoid,
	tagBase:       tfVoid,
	tagEmbed:      tfVoid,
	tagParam:      tfVoid,
	tagSource:     tfVoid,
	tagTrack:      tfVoid,
	tagWbr:        tfVoid,
}

func classifyHTMLTag(tag []byte) tagKind {
	switch len(tag) {
	case 1:
		switch tag[0] {
		case 'a':
			return tagA
		case 'p':
			return tagP
		case 'b':
			return tagB
		case 'i':
			return tagI
		}
	case 2:
		switch string(tag) {
		case "br":
			return tagBr
		case "hr":
			return tagHr
		case "li":
			return tagLi
		case "em":
			return tagEm
		case "tr":
			return tagTr
		case "td":
			return tagTd
		case "th":
			return tagTh
		case "ul":
			return tagUl
		case "ol":
			return tagOl
		case "h1":
			return tagH1
		case "h2":
			return tagH2
		case "h3":
			return tagH3
		case "h4":
			return tagH4
		case "h5":
			return tagH5
		case "h6":
			return tagH6
		}
	case 3:
		switch string(tag) {
		case "div":
			return tagDiv
		case "img":
			return tagImg
		case "pre":
			return tagPre
		case "svg":
			return tagSvg
		case "col":
			return tagCol
		case "wbr":
			return tagWbr
		}
	case 4:
		switch string(tag) {
		case "form":
			return tagForm
		case "meta":
			return tagMeta
		case "link":
			return tagLink
		case "code":
			return tagCode
		case "main":
			return tagMain
		case "area":
			return tagArea
		case "base":
			return tagBase
		}
	case 5:
		switch string(tag) {
		case "input":
			return tagInput
		case "title":
			return tagTitle
		case "style":
			return tagStyle
		case "table":
			return tagTable
		case "thead":
			return tagThead
		case "tbody":
			return tagTbody
		case "tfoot":
			return tagTfoot
		case "embed":
			return tagEmbed
		case "param":
			return tagParam
		case "track":
			return tagTrack
		}
	case 6:
		switch string(tag) {
		case "script":
			return tagScript
		case "strong":
			return tagStrong
		case "select":
			return tagSelect
		case "header":
			return tagHeader
		case "footer":
			return tagFooter
		case "source":
			return tagSource
		}
	case 7:
		switch string(tag) {
		case "section":
			return tagSection
		case "article":
			return tagArticle
		case "caption":
			return tagCaption
		}
	case 8:
		switch string(tag) {
		case "textarea":
			return tagTextarea
		case "noscript":
			return tagNoscript
		case "template":
			return tagTemplate
		case "colgroup":
			return tagColgroup
		}
	case 10:
		if string(tag) == "blockquote" {
			return tagBlockquote
		}
	}
	return tagOther
}

// mdStreamWriter performs single-pass whitespace collapsing while streaming
// Markdown output, eliminating the second full-buffer pass of collapseMarkdownWS.
type mdStreamWriter struct {
	buf          []byte
	hasOut       bool
	pendingSpace bool
	pendingNL    bool
}

func (w *mdStreamWriter) writeNL() {
	if w.hasOut {
		w.pendingNL = true
		w.pendingSpace = false
	}
}

func (w *mdStreamWriter) flushPending() {
	if w.pendingNL {
		w.buf = append(w.buf, '\n')
		w.pendingNL = false
	} else if w.pendingSpace {
		w.buf = append(w.buf, ' ')
		w.pendingSpace = false
	}
}

func (w *mdStreamWriter) writeByteLiteral(c byte) {
	w.flushPending()
	w.buf = append(w.buf, c)
	w.hasOut = true
}

func (w *mdStreamWriter) writeDoubleStar() {
	w.flushPending()
	w.buf = append(w.buf, '*', '*')
	w.hasOut = true
}

func (w *mdStreamWriter) writeHeading(level int) {
	w.writeNL()
	w.flushPending()
	for k := 0; k < level; k++ {
		w.buf = append(w.buf, '#')
	}
	w.hasOut = true
	w.pendingSpace = true
}

func (w *mdStreamWriter) writeListItem() {
	w.writeNL()
	w.flushPending()
	w.buf = append(w.buf, '-')
	w.hasOut = true
	w.pendingSpace = true
}

func (w *mdStreamWriter) writeHR() {
	w.writeNL()
	w.flushPending()
	w.buf = append(w.buf, '-', '-', '-')
	w.hasOut = true
	w.pendingNL = true
	w.pendingSpace = false
}

// writeBytes writes arbitrary bytes applying exact collapseMarkdownWS rules.
func (w *mdStreamWriter) writeBytes(s []byte) {
	n := len(s)
	i := 0
	for i < n {
		c := s[i]
		if c > ' ' {
			start := i
			i++
			for i < n && s[i] > ' ' {
				i++
			}
			w.flushPending()
			w.buf = append(w.buf, s[start:i]...)
			w.hasOut = true
			continue
		}
		switch c {
		case ' ', '\t':
			if w.hasOut && !w.pendingNL {
				w.pendingSpace = true
			}
		case '\n':
			if w.hasOut {
				w.pendingNL = true
				w.pendingSpace = false
			}
		default:
			w.flushPending()
			w.buf = append(w.buf, c)
			w.hasOut = true
		}
		i++
	}
}

// writeTextNoDecode writes a text node with no CR or entities, treating '\n'
// identically to ' ' and '\t' (matching appendDecodedText(..., nlToSpace=true)
// followed by collapseMarkdownWS).
func (w *mdStreamWriter) writeTextNoDecode(s []byte) {
	n := len(s)
	i := 0
	for i < n {
		c := s[i]
		if c > ' ' {
			start := i
			i++
			for i < n && s[i] > ' ' {
				i++
			}
			w.flushPending()
			w.buf = append(w.buf, s[start:i]...)
			w.hasOut = true
			continue
		}
		if c == ' ' || c == '\t' || c == '\n' {
			if w.hasOut && !w.pendingNL {
				w.pendingSpace = true
			}
		} else {
			w.flushPending()
			w.buf = append(w.buf, c)
			w.hasOut = true
		}
		i++
	}
}

// linkSlot stores an entry in linkByteSet. length == 0 marks an empty slot.
// Bit 31 of off selects the backing slice: 0 = input src, 1 = decoded arena.
type linkSlot struct {
	hash   uint64
	off    uint32
	length uint32
}

const linkArenaBit uint32 = 1 << 31

type linkByteSet struct {
	slots []linkSlot
	arena []byte
	count int
}

type streamParseScratch struct {
	mdBuf        []byte
	commentsBuf  []byte
	scriptsBuf   []byte
	endpointsBuf []byte
	formsBuf     []byte
	metasBuf     []byte
	linksBuf     []byte
	preBuf       []byte
	anchorBuf    []byte
	anchorHref   []byte
	attrTmp      []byte
	attrTmp2     []byte
	textTmp      []byte
	seenLink     linkByteSet
}

var streamScratchPool = sync.Pool{
	New: func() any {
		return &streamParseScratch{
			mdBuf: make([]byte, 0, 16*1024),
			seenLink: linkByteSet{
				slots: make([]linkSlot, 128),
			},
		}
	},
}

func (sc *streamParseScratch) resetForReturn() bool {
	if cap(sc.mdBuf) > 8<<20 || cap(sc.formsBuf) > 4<<20 || len(sc.seenLink.slots) > 65536 || cap(sc.seenLink.arena) > 1<<20 {
		return false
	}
	sc.mdBuf = sc.mdBuf[:0]
	sc.commentsBuf = sc.commentsBuf[:0]
	sc.scriptsBuf = sc.scriptsBuf[:0]
	sc.endpointsBuf = sc.endpointsBuf[:0]
	sc.formsBuf = sc.formsBuf[:0]
	sc.metasBuf = sc.metasBuf[:0]
	sc.linksBuf = sc.linksBuf[:0]
	sc.preBuf = sc.preBuf[:0]
	sc.anchorBuf = sc.anchorBuf[:0]
	sc.anchorHref = sc.anchorHref[:0]
	sc.attrTmp = sc.attrTmp[:0]
	sc.attrTmp2 = sc.attrTmp2[:0]
	sc.textTmp = sc.textTmp[:0]
	sc.seenLink.reset()
	return true
}

func (s *linkByteSet) reset() {
	if s.count > 0 {
		clear(s.slots)
		s.arena = s.arena[:0]
		s.count = 0
	}
}

func hashLinkBytes(b []byte) uint64 {
	const k uint64 = 0x517cc1b727220a95
	h := uint64(len(b)) * k
	i := 0
	for i+8 <= len(b) {
		h = (h ^ binary.LittleEndian.Uint64(b[i:])) * k
		i += 8
	}
	for ; i < len(b); i++ {
		h = (h ^ uint64(b[i])) * k
	}
	return h ^ (h >> 32)
}

func (s *linkByteSet) grow() {
	newCap := len(s.slots) * 2
	if newCap < 128 {
		newCap = 128
	}
	next := make([]linkSlot, newCap)
	mask := uint64(newCap - 1)
	for _, sl := range s.slots {
		if sl.length == 0 {
			continue
		}
		idx := sl.hash & mask
		for next[idx].length != 0 {
			idx = (idx + 1) & mask
		}
		next[idx] = sl
	}
	s.slots = next
}

// insert records val into the set without allocating a Go string copy when val
// is a direct subslice of src. Returns true if val was newly inserted.
func (s *linkByteSet) insert(src, val []byte, srcOff int, inSrc bool) bool {
	if (s.count+1)*10 >= len(s.slots)*7 {
		s.grow()
	}
	h := hashLinkBytes(val)
	mask := uint64(len(s.slots) - 1)
	idx := h & mask
	for {
		sl := s.slots[idx]
		if sl.length == 0 {
			var off uint32
			if inSrc && srcOff >= 0 && uint64(srcOff) < uint64(linkArenaBit) {
				off = uint32(srcOff)
			} else {
				aoff := len(s.arena)
				s.arena = append(s.arena, val...)
				off = uint32(aoff) | linkArenaBit
			}
			s.slots[idx] = linkSlot{hash: h, off: off, length: uint32(len(val))}
			s.count++
			return true
		}
		if sl.hash == h && int(sl.length) == len(val) {
			var existing []byte
			if sl.off&linkArenaBit == 0 {
				o := sl.off
				existing = src[o : o+sl.length]
			} else {
				o := sl.off &^ linkArenaBit
				existing = s.arena[o : o+sl.length]
			}
			if bytes.Equal(existing, val) {
				return false
			}
		}
		idx = (idx + 1) & mask
	}
}

type rawAttrSpan struct {
	start int
	end   int
	found bool
}

// attrNameStop marks bytes that terminate an attribute name in findTagEndAndAttrs.
var attrNameStop = func() [256]bool {
	var t [256]bool
	t[' '] = true
	t['\t'] = true
	t['\n'] = true
	t['\r'] = true
	t['\f'] = true
	t['='] = true
	t['/'] = true
	t['>'] = true
	t['<'] = true
	t['"'] = true
	t['\''] = true
	return t
}()

// findTagEndAndAttrs validates HTML tag attributes identically to findTagEnd
// while simultaneously capturing up to three first-occurrence raw attribute
// value spans in a single pass. Passing k1 == "" performs validation only.
func findTagEndAndAttrs(src []byte, i int, k1, k2, k3 string) (gt int, selfClose bool, a1, a2, a3 rawAttrSpan, ok bool) {
	n := len(src)
	if i < n && src[i] == '>' {
		return i, false, a1, a2, a3, true
	}
	capture := k1 != ""
	for i < n {
		// Skip whitespace between attributes.
		for i < n && isHTMLSpace(src[i]) {
			i++
		}
		if i >= n {
			return 0, false, a1, a2, a3, false
		}
		c := src[i]
		if c == '>' {
			return i, false, a1, a2, a3, true
		}
		if c == '/' {
			if i+1 >= n || src[i+1] != '>' {
				return 0, false, a1, a2, a3, false
			}
			return i + 1, true, a1, a2, a3, true
		}
		if c == '=' || c == '"' || c == '\'' || c == '<' {
			return 0, false, a1, a2, a3, false
		}

		// Parse attribute name.
		ks := i
		i++
		for i < n && !attrNameStop[src[i]] {
			i++
		}
		if i >= n {
			return 0, false, a1, a2, a3, false
		}
		ke := i

		// Skip whitespace after attribute name.
		for i < n && isHTMLSpace(src[i]) {
			i++
		}
		if i >= n {
			return 0, false, a1, a2, a3, false
		}

		vs, ve := ke, ke
		c = src[i]
		if c == '=' {
			i++
			for i < n && isHTMLSpace(src[i]) {
				i++
			}
			if i >= n {
				return 0, false, a1, a2, a3, false
			}
			c = src[i]
			if c == '"' || c == '\'' {
				q := c
				i++
				vs = i
				for i < n && src[i] != q {
					i++
				}
				if i >= n {
					return 0, false, a1, a2, a3, false
				}
				ve = i
				i++
				// After closing quote: must be whitespace, '>', or "/>".
				if i >= n {
					return 0, false, a1, a2, a3, false
				}
				next := src[i]
				if next != '>' && !isHTMLSpace(next) && !(next == '/' && i+1 < n && src[i+1] == '>') {
					return 0, false, a1, a2, a3, false
				}
			} else if c == '>' || c == '<' || c == '=' || c == '/' {
				return 0, false, a1, a2, a3, false
			} else {
				vs = i
				i++
				for i < n && !attrNameStop[src[i]] {
					i++
				}
				if i >= n {
					return 0, false, a1, a2, a3, false
				}
				ve = i
				next := src[i]
				if next == '"' || next == '\'' || next == '=' || next == '/' || next == '<' {
					return 0, false, a1, a2, a3, false
				}
			}
		} else if c == '"' || c == '\'' || c == '<' {
			return 0, false, a1, a2, a3, false
		} else if c == '/' {
			if i+1 >= n || src[i+1] != '>' {
				return 0, false, a1, a2, a3, false
			}
		}

		if capture {
			klen := ke - ks
			if !a1.found && klen == len(k1) && equalASCIICI(src[ks:ke], k1) {
				a1 = rawAttrSpan{start: vs, end: ve, found: true}
			} else if k2 != "" && !a2.found && klen == len(k2) && equalASCIICI(src[ks:ke], k2) {
				a2 = rawAttrSpan{start: vs, end: ve, found: true}
			} else if k3 != "" && !a3.found && klen == len(k3) && equalASCIICI(src[ks:ke], k3) {
				a3 = rawAttrSpan{start: vs, end: ve, found: true}
			}
		}
	}
	return 0, false, a1, a2, a3, false
}

// decodeAttrSpan decodes raw attribute bytes into tmp only if CR or entity
// decoding is actually needed. inSrc reports whether the returned slice points
// directly into src without modification.
func decodeAttrSpan(src []byte, sp rawAttrSpan, hasCR, hasAmp bool, tmp *[]byte) (val []byte, inSrc bool, ok bool) {
	if !sp.found || sp.start == sp.end {
		return nil, true, true
	}
	raw := src[sp.start:sp.end]
	needCR := hasCR && bytes.IndexByte(raw, '\r') >= 0
	needAmp := hasAmp && bytes.IndexByte(raw, '&') >= 0
	if !needCR && !needAmp {
		return raw, true, true
	}
	dec, decOK := appendDecodedBytesFast((*tmp)[:0], raw, false, true, needCR, needAmp)
	if !decOK {
		return nil, false, false
	}
	*tmp = dec
	return *tmp, false, true
}
