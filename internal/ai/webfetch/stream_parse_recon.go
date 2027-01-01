package webfetch

import (
	"bytes"
	"golang.org/x/net/html"
)

type stackTag struct {
	buf  [24]byte
	n    uint8
	kind tagKind
}

func (s stackTag) equals(kind tagKind, b []byte) bool {
	if s.kind != kind {
		return false
	}
	if kind != tagOther {
		return true
	}
	return int(s.n) == len(b) && bytes.Equal(s.buf[:s.n], b)
}

func (s stackTag) isP() bool {
	return s.kind == tagP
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

func appendReconScriptSrc(scriptsBuf []byte, seenScript map[string]struct{}, srcRaw []byte) []byte {
	if len(srcRaw) == 0 {
		return scriptsBuf
	}
	if _, dup := seenScript[string(srcRaw)]; !dup {
		seenScript[string(srcRaw)] = struct{}{}
		scriptsBuf = append(scriptsBuf, '-', ' ')
		scriptsBuf = append(scriptsBuf, srcRaw...)
		scriptsBuf = append(scriptsBuf, '\n')
	}
	return scriptsBuf
}

func appendReconEndpoints(
	endpointsBuf []byte,
	seenEndpoint map[string]struct{},
	body []byte,
	hasCR bool,
	epStarts, epLens []uint32,
) []byte {
	if hasCR {
		body = normalizeCRTemp(body)
	}
	if bytes.IndexByte(body, '/') < 0 {
		return endpointsBuf
	}
	found := scanEndpointsDispatch(body, 40, epStarts, epLens)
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
	return endpointsBuf
}

func appendReconFormStart(formsBuf, method, action []byte) []byte {
	formsBuf = append(formsBuf, '-', ' ')
	if len(method) == 0 {
		formsBuf = append(formsBuf, "GET"...)
	} else {
		formsBuf = appendUpperASCIIBytes(formsBuf, method)
	}
	formsBuf = append(formsBuf, ' ')
	formsBuf = append(formsBuf, action...)
	return append(formsBuf, " → "...)
}

func appendReconFormControl(
	formsBuf, tag, nameAttr, typ, hiddenVal []byte,
	firstItem bool,
) []byte {
	if !firstItem {
		formsBuf = append(formsBuf, ' ')
	}
	formsBuf = append(formsBuf, nameAttr...)
	formsBuf = append(formsBuf, '(')
	if len(typ) == 0 {
		formsBuf = append(formsBuf, tag...)
	} else {
		formsBuf = append(formsBuf, typ...)
		if len(hiddenVal) > 0 {
			formsBuf = append(formsBuf, '=')
			formsBuf = appendOneLineHTMLBytes(formsBuf, hiddenVal, 60)
		}
	}
	return append(formsBuf, ')')
}

func appendReconMeta(metasBuf, nm, ct []byte) []byte {
	metasBuf = append(metasBuf, '-', ' ')
	metasBuf = append(metasBuf, nm...)
	metasBuf = append(metasBuf, '=')
	metasBuf = appendOneLineHTMLBytes(metasBuf, ct, 120)
	return append(metasBuf, '\n')
}
