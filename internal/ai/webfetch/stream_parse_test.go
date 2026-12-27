package webfetch

import (
	"fmt"
	"math/rand/v2"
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

func FuzzStreamingDispatchMatchesDOM(f *testing.F) {
	f.Add(page)
	f.Add(`<p>  hello \t\n\n  world  </p><a href="/x">  <span>link</span> </a><pre>  a\nb  </pre>`)
	f.Add(`<!-- comment --><form method="post" action="/s"><input type="hidden" name="h" value="v1   v2"></form>`)
	f.Add(`<script>var a="https://example.com/x"; var b='/api/v1/ok';</script>`)
	f.Add("<table>loose<tr><td><a href=\"/\">1</a><div>2</div></td></tr></table>")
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

// generateRealWorldHTML builds deterministic real-world HTML documents combining CRLF/CR/LF,
// query-string URLs (?a=1&b=2&page=3), numeric & named entities, multi-attribute & duplicate-attr
// tags, 24-byte custom tags, and >100 links with duplicates.
func generateRealWorldHTML(rng *rand.Rand, linkCount int) string {
	nls := []string{"\n", "\r\n", "\r"}
	nl := func() string { return nls[rng.IntN(len(nls))] }
	entities := []string{
		"&amp;", "&lt;", "&gt;", "&quot;", "&#39;", "&apos;", "&nbsp;",
		"&copy;", "&reg;", "&trade;", "&mdash;", "&ndash;", "&hellip;",
		"&lsquo;", "&rsquo;", "&ldquo;", "&rdquo;", "&laquo;", "&raquo;",
		"&bull;", "&middot;", "&times;", "&divide;", "&plusmn;", "&deg;",
		"&euro;", "&pound;", "&yen;", "&cent;", "&rarr;", "&larr;", "&harr;",
		"&frac12;", "&frac14;", "&frac34;", "&ne;", "&le;", "&ge;", "&infin;",
		"&#8212;", "&#x2014;", "&#X20AC;", "&#128;", "&#147;", "&#148;", "&#153;",
		"&#0;", "&#xD800;", "&#99999999;", "&#10;", "&#9;", "&#32;",
	}
	var b strings.Builder
	b.WriteString("<!doctype html>" + nl() + "<html><head><title>  Real  Page " + nl() + " Title </title>")
	b.WriteString(`<meta charset="utf-8">`)
	b.WriteString(`<meta data-x="1" NAME="description" name="ignored-dup" CONTENT="Hello   world ` + nl() + ` &amp; more">`)
	b.WriteString(`<meta property="og:title" content="OG ` + entities[rng.IntN(len(entities))] + ` title">`)
	b.WriteString(`<script src="/static/app.js?v=1&mode=prod&copy=2"></script>`)
	b.WriteString(`</head><body>`)
	b.WriteString("<!-- build " + nl() + " info 42 -->")
	b.WriteString(`<custom-element-name-24b data-a="1" class="wrap">` + nl())

	for s := range 4 {
		e1 := entities[rng.IntN(len(entities))]
		e2 := entities[rng.IntN(len(entities))]
		b.WriteString(fmt.Sprintf(`<section id="s%d" data-z="x" class="sec"><h2>Sec %d %s</h2>`, s, s, e1))
		b.WriteString(fmt.Sprintf(`<p class="lead">Text %s & 100%% %s <b>bold</b> <i>em</i> <code>x &lt; y</code>`+nl()+`next line</p>`, e1, e2))
		b.WriteString(fmt.Sprintf(`<img class="pic" alt="pic %d &amp; ok" data-lazy="1" src="/img/%d.png?w=10&h=20" src="/dup.png">`, s, s))
		b.WriteString(fmt.Sprintf(`<form id="f%d" data-csrf="y" Method="pOsT" method="get" Action="/submit?step=%d&mode=fast&amp;ok=1" action="/dup">`, s, s))
		b.WriteString(`<input class="in" name="user" name="dup" data-k="v" TYPE="text" type="email">`)
		b.WriteString(`<input data-h="1" type="hidden" name="tok" value="v1  ` + nl() + `  v2 &amp; tok" value="ignored">`)
		b.WriteString(`<select name="role" data-s="1"><option>a</option></select><textarea name="bio">raw <0> text</textarea></form>`)
		b.WriteString(`<pre>  code` + nl() + `  line2 &amp; ` + e2 + nl() + `</pre>`)
		b.WriteString(`<script>var u = "/api/v1/ep` + fmt.Sprintf("%d", s) + `?a=1&b=2"; var h = 'https://example.test/x';` + nl() + `</script></section>` + nl())
	}

	b.WriteString(`<ul>`)
	for i := range linkCount {
		id := i
		if i > 10 && rng.IntN(3) == 0 {
			id = rng.IntN(i) // inject duplicates both before and after the 100-link cap
		}
		href := fmt.Sprintf(`/items/%d?a=1&b=%d&page=2&copy=1&amp;ref=top`, id, id%7)
		if rng.IntN(2) == 0 {
			b.WriteString(fmt.Sprintf(`<li><a data-i="%d" class="lnk" HREF="%s" href="/dup-ignored"> Item %d <b>#</b> </a></li>`+nl(), i, href, id))
		} else {
			b.WriteString(fmt.Sprintf(`<li><link rel="next" href='%s'><a href="%s">L%d</a></li>`+nl(), href, href, id))
		}
	}
	b.WriteString(`</ul></custom-element-name-24b></body></html>`)
	return b.String()
}

func TestStreamingEntitiesMatchDOM(t *testing.T) {
	entities := []string{
		"&amp;", "&AMP;", "&lt;", "&LT;", "&gt;", "&GT;", "&quot;", "&QUOT;",
		"&#39;", "&apos;", "&nbsp;", "&copy;", "&COPY;", "&reg;", "&REG;",
		"&trade;", "&TRADE;", "&mdash;", "&ndash;", "&hellip;",
		"&lsquo;", "&rsquo;", "&ldquo;", "&rdquo;", "&laquo;", "&raquo;",
		"&lsaquo;", "&rsaquo;", "&bull;", "&middot;", "&times;", "&divide;",
		"&plusmn;", "&deg;", "&sect;", "&para;", "&euro;", "&pound;", "&yen;", "&cent;",
		"&rarr;", "&larr;", "&uarr;", "&darr;", "&harr;",
		"&ensp;", "&emsp;", "&thinsp;", "&zwj;", "&zwnj;", "&shy;",
		"&frac12;", "&frac14;", "&frac34;", "&ne;", "&le;", "&ge;", "&infin;",
		"&#0;", "&#9;", "&#10;", "&#13;", "&#32;", "&#65;", "&#x41;", "&#X20AC;",
		"&#128;", "&#129;", "&#130;", "&#141;", "&#145;", "&#147;", "&#153;", "&#159;",
		"&#xD800;", "&#xDFFF;", "&#x110000;", "&#999999999;",
	}
	var b strings.Builder
	b.WriteString("<html><body><p>")
	for i, ent := range entities {
		fmt.Fprintf(&b, "[%d:%s] ", i, ent)
	}
	b.WriteString(`</p><a href="/q?a=1&b=2&page=3&copy=4&reg=5&amp=6&lt=7&a1=8&amp;z=9">q</a></body></html>`)
	raw := []byte(b.String())

	wantMD, wantRecon := parseHTMLAndReconDOM(raw, true)
	gotMD, gotRecon, ok := parseHTMLAndReconStreamingGo(raw, true)
	if !ok {
		t.Fatal("Pure-Go streaming unexpectedly fell back to DOM on supported entities/query URL")
	}
	if gotMD != wantMD {
		t.Fatalf("Pure-Go streaming Markdown differs from DOM\n got: %q\nwant: %q", gotMD, wantMD)
	}
	if gotRecon != wantRecon {
		t.Fatalf("Pure-Go streaming Recon differs from DOM\n got: %q\nwant: %q", gotRecon, wantRecon)
	}
}

func TestPBTStreamingMatchesDOMRealWorldHTML(t *testing.T) {
	rng := rand.New(rand.NewPCG(20261227, 1))
	for iter := range 120 {
		linkCount := 5 + rng.IntN(155) // covers both <=100 and >100 with duplicates
		raw := []byte(generateRealWorldHTML(rng, linkCount))
		for _, withRecon := range []bool{false, true} {
			wantMD, wantRecon := parseHTMLAndReconDOM(raw, withRecon)
			gotMD, gotRecon, ok := parseHTMLAndReconStreamingGo(raw, withRecon)
			if !ok {
				t.Fatalf("iter %d (recon=%v): Pure-Go streaming fell back to DOM", iter, withRecon)
			}
			if gotMD != wantMD {
				t.Fatalf("iter %d (recon=%v): Markdown mismatch\n got: %.300q\nwant: %.300q", iter, withRecon, gotMD, wantMD)
			}
			if gotRecon != wantRecon {
				t.Fatalf("iter %d (recon=%v): Recon mismatch\n got: %.300q\nwant: %.300q", iter, withRecon, gotRecon, wantRecon)
			}
		}
	}
}
