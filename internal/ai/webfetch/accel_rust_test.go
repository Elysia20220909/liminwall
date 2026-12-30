//go:build rustaccel

package webfetch

import (
	"fmt"
	"math/rand/v2"
	"strings"
	"testing"
)

func TestRustStreamingMatchesGoOnBenchPages(t *testing.T) {
	for _, tc := range []struct {
		name, src string
	}{
		{"norma_page", page},
		{"rows2M", rowsPage},
		{"article2M", articlePage},
	} {
		t.Run(tc.name, func(t *testing.T) {
			doc := parsePage(t, tc.src)
			wantMD := htmlToMarkdown(doc)
			wantRecon := extractRecon(doc)
			gotMD, gotRecon, ok := parseHTMLAndReconRustTry([]byte(tc.src), true)
			if !ok {
				t.Fatalf("%s: Rust streaming unexpectedly fell back", tc.name)
			}
			if gotMD != wantMD {
				t.Fatalf("Rust streaming Markdown differs (got len=%d want len=%d)\n got: %.300q\nwant: %.300q", len(gotMD), len(wantMD), gotMD, wantMD)
			}
			if gotRecon != wantRecon {
				t.Fatalf("Rust streaming Recon differs (got len=%d want len=%d)\n got: %.300q\nwant: %.300q", len(gotRecon), len(wantRecon), gotRecon, wantRecon)
			}
		})
	}
}

func TestPBTThreeWayDOMGoRustExactMatch(t *testing.T) {
	rng := rand.New(rand.NewPCG(20261227, 2))
	for iter := range 150 {
		linkCount := 5 + rng.IntN(160) // exercises <=100 and >100 with duplicates
		raw := []byte(generateRealWorldHTML(rng, linkCount))
		for _, withRecon := range []bool{false, true} {
			domMD, domRecon := parseHTMLAndReconDOM(raw, withRecon)
			goMD, goRecon, goOK := parseHTMLAndReconStreamingGo(raw, withRecon)
			if !goOK {
				t.Fatalf("iter %d (recon=%v): Pure-Go streaming fell back", iter, withRecon)
			}
			rustMD, rustRecon, rustOK := parseHTMLAndReconRustTry(raw, withRecon)
			if !rustOK {
				t.Fatalf("iter %d (recon=%v): Rust streaming fell back on real-world HTML", iter, withRecon)
			}
			if goMD != domMD || rustMD != domMD {
				t.Fatalf("iter %d (recon=%v): 3-way Markdown divergence\n dom: %.250q\n  go: %.250q\nrust: %.250q",
					iter, withRecon, domMD, goMD, rustMD)
			}
			if goRecon != domRecon || rustRecon != domRecon {
				t.Fatalf("iter %d (recon=%v): 3-way Recon divergence\n dom: %.250q\n  go: %.250q\nrust: %.250q",
					iter, withRecon, domRecon, goRecon, rustRecon)
			}
		}
	}
}

func TestThreeWayEntitiesAndWin1252ExactMatch(t *testing.T) {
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
		"&#xD800;", "&#xDFFF;", "&#x110000;", "&#999999999;",
	}
	for cp := 0x80; cp <= 0x9F; cp++ {
		entities = append(entities, fmt.Sprintf("&#%d;", cp), fmt.Sprintf("&#x%x;", cp))
	}
	var b strings.Builder
	b.WriteString("<html><body><p>")
	for i, ent := range entities {
		fmt.Fprintf(&b, "[%d:%s]\r\n", i, ent)
	}
	b.WriteString(`</p><a href="/q?a=1&b=2&amp;page=3&amp;copy=4&amp;reg=5&amp;amp=6&amp;lt=7&amp;a1=8&amp;z=9">q</a>`)
	// A script with an empty src is an inline script, so its endpoints are listed.
	b.WriteString(`<script src="">fetch("/api/empty-src")</script>`)
	b.WriteString("<script\rsrc>fetch(\"/api/bare-src\")</script></body></html>")
	raw := []byte(b.String())

	domMD, domRecon := parseHTMLAndReconDOM(raw, true)
	goMD, goRecon, goOK := parseHTMLAndReconStreamingGo(raw, true)
	rustMD, rustRecon, rustOK := parseHTMLAndReconRustTry(raw, true)
	if !goOK || !rustOK {
		t.Fatalf("unexpected fallback: goOK=%v rustOK=%v", goOK, rustOK)
	}
	if goMD != domMD || rustMD != domMD {
		t.Fatalf("3-way entity Markdown mismatch\n dom: %q\n  go: %q\nrust: %q", domMD, goMD, rustMD)
	}
	if goRecon != domRecon || rustRecon != domRecon {
		t.Fatalf("3-way entity Recon mismatch\n dom: %q\n  go: %q\nrust: %q", domRecon, goRecon, rustRecon)
	}
}

func BenchmarkParseMarkdownReconRustStreaming(b *testing.B) {
	for _, tc := range []struct {
		name string
		raw  []byte
	}{{"rows2M", []byte(rowsPage)}, {"article2M", []byte(articlePage)}} {
		b.Run(tc.name, func(b *testing.B) {
			b.SetBytes(int64(len(tc.raw)))
			b.ReportAllocs()
			for b.Loop() {
				md, recon := parseHTMLAndReconRust(tc.raw, true)
				if len(md) == 0 || len(recon) == 0 {
					b.Fatal("unexpected empty rust output")
				}
			}
		})
	}
}
