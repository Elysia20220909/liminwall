package webfetch

import (
	"strings"
	"testing"
)

func TestStreamingDispatchMatchesDOMOnAllFixtures(t *testing.T) {
	cases := []struct {
		name, src string
	}{
		{"norma_page", page},
		{"rows2M", rowsPage},
		{"article2M", articlePage},
		{"empty", ""},
		{"whitespace_only", "  \t\n\r\u00a0 \n\t "},
		{"nbsp_and_cr", "<p>a\r\n  \t \r\n\u00a0b</p><pre>  line1\n\tline2\r\n</pre>"},
		{"links_edge", `<a href="/x">   </a><a href="">text</a><a href="/y">  hi <b>bold</b>  </a><img src="/i.png" alt="a"><img src="">`},
		{"forms_edge", `<form method="pOst" action="/a"><input type="hidden" name="k" value="  日本語  ` + strings.Repeat("あ", 30) + `  "><textarea name="t"></textarea><select name="s"></select></form>`},
		{"scripts_and_comments", `<!-- ` + strings.Repeat("x y\t\n", 100) + ` --><script>var x=1+2;</script><script>fetch("/api/a")</script><meta property="og:title" content="` + strings.Repeat("語 ", 100) + `">`},
		{"unicode_method", `<form method="ıi" action="/u"><input name="x"></form>`},
		{"non_alpha_lt", `<0> <= 1`},
		{"bogus_comments", `<!0><?xml version="1.0"?><p>ok</p>`},
		{"unmatched_close", `0</div>0`},
		{"entities", `<p>&amp;&lt;&gt;&quot;&#39;&apos;&nbsp;&mdash;&#8212;</p><a href="/q?a=1&amp;b=2">ok</a>`},
		{"broken_attr_nameless_eq", `<form><input =""nAme="0"></form>`},
		{"broken_attr_unseparated_quote", `<form><input type="text"name="x"></form>`},
		{"orphan_table_row", `0<tr>0</tr>`},
		{"truncated_doctype", `<!doCtYpe`},
		{"invalid_utf8_vtab", "\xdd\v"},
		{"non_void_self_close", `<B/>`},
		{"invalid_utf8_comment", "<!--\x88-->"},
		{"fake_script_close", `<sCript></sCript0>0`},
		{"malformed_numeric_entity", `&#0A0;`},
		{"malformed_fallback", `<table>bad text<tr><td><a><b>unclosed`},
	}
	for _, tc := range cases {
		for _, withRecon := range []bool{false, true} {
			wantMD, wantRecon := parseHTMLAndReconDOM([]byte(tc.src), withRecon)
			gotMD, gotRecon := parseHTMLAndReconDispatch([]byte(tc.src), withRecon)
			if gotMD != wantMD {
				t.Fatalf("%s (recon=%v): markdown differs\n got: %q\nwant: %q", tc.name, withRecon, gotMD, wantMD)
			}
			if gotRecon != wantRecon {
				t.Fatalf("%s (recon=%v): recon differs\n got: %q\nwant: %q", tc.name, withRecon, gotRecon, wantRecon)
			}
		}
	}
}

type rawTextCase struct {
	name, src string
	// markup is set where html.Parse itself reads the content as markup: inside
	// SVG and MathML the raw-text rule does not apply.
	markup bool
}

// rawTextElementCases are pages where markup-looking text sits inside an element
// whose content html.Parse reads as literal text (iframe, xmp, noembed, noframes,
// noscript with scripting on, plaintext). Outside SVG and MathML, none of them
// holds a real link, form, meta, script or comment.
func rawTextElementCases() []rawTextCase {
	const body = `<a href="/fake">not a link</a><link href="/fake2"><!-- no comment --><form action="/fake3"><input name="q"></form><meta name="k" content="v"><script src="/fake4.js"></script>`
	var cases []rawTextCase
	for _, tag := range []string{"iframe", "xmp", "noembed", "noframes", "noscript", "plaintext"} {
		open, shut := "<"+tag+">", "</"+tag+">"
		upper := strings.ToUpper(tag)
		cases = append(cases,
			rawTextCase{name: tag + "_alone", src: open + body + shut},
			rawTextCase{name: tag + "_between_blocks", src: `<p>before</p>` + open + body + shut + `<p>after <a href="/real">real</a></p>`},
			rawTextCase{name: tag + "_in_head", src: `<html><head><title>t</title>` + open + body + shut + `</head><body><p>b</p></body></html>`},
			rawTextCase{name: tag + "_in_div", src: `<div>` + open + body + shut + `</div>`},
			rawTextCase{name: tag + "_in_table_cell", src: `<table><tr><td>` + open + body + shut + `</td></tr></table>`},
			rawTextCase{name: tag + "_in_anchor", src: `<a href="/real">x` + open + body + shut + `</a>`},
			rawTextCase{name: tag + "_in_pre", src: `<pre>x` + open + body + shut + `</pre>`},
			rawTextCase{name: tag + "_in_paragraph", src: `<p>x` + open + body + shut + `</p>`},
			rawTextCase{name: tag + "_in_span_in_paragraph", src: `<p><span>x` + open + body + shut + `</span></p>`},
			rawTextCase{name: tag + "_in_select", src: `<select><option>o</option>` + open + body + shut + `</select>`},
			rawTextCase{name: tag + "_in_template", src: `<template>` + open + body + shut + `</template>`},
			rawTextCase{name: tag + "_in_frameset", src: `<frameset>` + open + body + shut + `</frameset>`},
			rawTextCase{name: tag + "_in_svg", src: `<svg>` + open + body + shut + `</svg>`, markup: true},
			rawTextCase{name: tag + "_in_math", src: `<math>` + open + body + shut + `</math>`, markup: true},
			rawTextCase{name: tag + "_upper_with_attrs", src: `<` + upper + ` src="/frame" title="a>b">` + body + `</` + upper + ` >`},
			rawTextCase{name: tag + "_entities_and_newlines", src: open + "a &amp; b &lt;\r\n  c\n\td" + shut + `<p>z</p>`},
			rawTextCase{name: tag + "_empty", src: `<p>a</p>` + open + shut + `<p>b</p>`},
			rawTextCase{name: tag + "_unclosed", src: `<p>a</p>` + open + body},
			rawTextCase{name: tag + "_near_miss_close", src: open + `</` + tag + `x>` + body + shut},
			rawTextCase{name: tag + "_near_miss_close_only", src: open + `</` + tag + `x>` + body},
			rawTextCase{name: tag + "_stray_close", src: `<p>a</p>` + shut + `<a href="/real">r</a>`},
			rawTextCase{name: tag + "_stray_close_twice", src: shut + `<a href="/real">r</a>` + shut},
			rawTextCase{name: tag + "_self_closing", src: `<` + tag + `/>` + body + shut},
			rawTextCase{name: tag + "_twice", src: open + body + shut + `<i>mid</i>` + open + `<a href="/fake5">x</a>` + shut},
		)
	}
	return cases
}

// The streaming parsers must not read the content of a raw-text element as markup:
// html.Parse sees literal text there, so a link, form, meta, script or comment that
// only appears inside one must not reach the Markdown links or the RECON sections.
// Breaks when the raw-text handling in parseHTMLAndReconStreamingGo (or in the Rust
// parser, with -tags rustaccel) is removed.
func TestStreamingReadsRawTextElementContentAsText(t *testing.T) {
	for _, tc := range rawTextElementCases() {
		for _, withRecon := range []bool{false, true} {
			wantMD, wantRecon := parseHTMLAndReconDOM([]byte(tc.src), withRecon)
			gotMD, gotRecon := parseHTMLAndReconDispatch([]byte(tc.src), withRecon)
			if gotMD != wantMD {
				t.Errorf("%s (recon=%v): markdown differs\n got: %q\nwant: %q", tc.name, withRecon, gotMD, wantMD)
			}
			if gotRecon != wantRecon {
				t.Errorf("%s (recon=%v): recon differs\n got: %q\nwant: %q", tc.name, withRecon, gotRecon, wantRecon)
			}
			if tc.markup {
				continue
			}
			if strings.Contains(gotMD, "](/fake") {
				t.Errorf("%s (recon=%v): text inside a raw-text element became a Markdown link\n md: %q", tc.name, withRecon, gotMD)
			}
			for _, fake := range []string{"/fake", "no comment", "k=v"} {
				if strings.Contains(gotRecon, fake) {
					t.Errorf("%s: text inside a raw-text element reached RECON (%q)\nrecon: %q", tc.name, fake, gotRecon)
				}
			}
		}
	}
}

// The common shapes of these elements (an empty iframe, a noscript fallback block)
// stay on the streaming path: sending every page that has one to html.Parse would
// give up the single-pass parser for most real pages.
func TestStreamingKeepsFastPathForCommonRawTextElements(t *testing.T) {
	for _, src := range []string{
		`<div><iframe src="https://example.com/embed" width="560" allowfullscreen></iframe></div>`,
		`<body><noscript><iframe src="https://example.com/ns.html" height="0"></iframe></noscript><p>ok</p></body>`,
		`<head><noscript><link rel="stylesheet" href="/nojs.css"></noscript></head><body><p>ok</p></body>`,
		`<p>code:</p><xmp><b>literal</b></xmp>`,
	} {
		if _, _, ok := parseHTMLAndReconStreamingGo([]byte(src), true); !ok {
			t.Errorf("streaming parser fell back to the DOM parser on %q", src)
		}
	}
}

func FuzzStreamingDispatchMatchesDOM(f *testing.F) {
	f.Add(page)
	f.Add(`<p>  hello \t\n\n  world  </p><a href="/x">  <span>link</span> </a><pre>  a\nb  </pre>`)
	f.Add(`<!-- comment --><form method="post" action="/s"><input type="hidden" name="h" value="v1   v2"></form>`)
	f.Add(`<script>var a="https://example.com/x"; var b='/api/v1/ok';</script>`)
	f.Add("<table>loose<tr><td><a href=\"/\">1</a><div>2</div></td></tr></table>")
	for _, tc := range rawTextElementCases() {
		f.Add(tc.src)
	}
	f.Fuzz(func(t *testing.T, raw string) {
		for _, withRecon := range []bool{false, true} {
			wantMD, wantRecon := parseHTMLAndReconDOM([]byte(raw), withRecon)
			gotMD, gotRecon := parseHTMLAndReconDispatch([]byte(raw), withRecon)
			if gotMD != wantMD {
				t.Fatalf("markdown differs (recon=%v) on %q:\n got=%q\nwant=%q", withRecon, raw, gotMD, wantMD)
			}
			if gotRecon != wantRecon {
				t.Fatalf("recon differs (recon=%v) on %q:\n got=%q\nwant=%q", withRecon, raw, gotRecon, wantRecon)
			}
		}
	})
}
