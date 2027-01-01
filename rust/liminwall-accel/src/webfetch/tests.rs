use super::*;

#[test]
fn endpoint_scan_matches_js_snippets() {
    let js = br#"fetch("/api/v1/items"); var u = 'https://example.com/auth?x=1'; var s = "/x"; var ok = `/admin/panel`;"#;
    let mut out = Vec::new();
    scan_endpoints(js, 40, &mut out);
    let got: Vec<&str> = out
        .iter()
        .map(|&(s, l)| std::str::from_utf8(&js[s as usize..(s + l) as usize]).unwrap())
        .collect();
    assert_eq!(
        got,
        vec![
            "/api/v1/items",
            "https://example.com/auth?x=1",
            "/admin/panel"
        ]
    );
    let mut starts = [0u32; 40];
    let mut lens = [0u32; 40];
    let n = scan_endpoints_slices(js, &mut starts, &mut lens);
    assert_eq!(n, out.len());
    for i in 0..n {
        assert_eq!((starts[i], lens[i]), out[i]);
    }
}

#[test]
fn streaming_html_renders_markdown_and_recon() {
    let html = br#"<html><head><title>Guide</title><meta name="generator" content="Acme 1.2"></head><body><!-- build 42 --><p>Hello <b>world</b> &amp; <a href="/docs/1?a=1&b=2&amp;page=3">link</a></p><form action="/login" method="post"><input name="u"><input name="csrf" type="hidden" value="abc"></form><script>fetch("/api/v1/items")</script></body></html>"#;
    let (md, recon) = try_parse_html_streaming(html, true).expect("should parse via fast path");
    let md_s = String::from_utf8(md).unwrap();
    let recon_s = String::from_utf8(recon).unwrap();
    assert!(md_s.contains("# Guide"));
    assert!(md_s.contains("Hello **world** & [link](/docs/1?a=1&b=2&page=3)"));
    assert!(recon_s.contains("## COMMENTS\n- build 42\n"));
    assert!(recon_s.contains("## INLINE ENDPOINTS\n- /api/v1/items\n"));
    assert!(recon_s.contains("## FORMS\n- POST /login → u(input) csrf(hidden=abc)\n"));
    assert!(recon_s.contains("## META\n- generator=Acme 1.2\n"));
    assert!(recon_s.contains("## LINKS\n- /docs/1?a=1&b=2&page=3\n"));
}

#[test]
fn streaming_html_handles_crlf_entities_and_long_tags() {
    let html = b"<custom-long-tag-123456>\r\n<p>A &mdash; B &#8212; &#x2014; &#128; &copy; &nbsp; C</p>\r\n<a href=\"/q?a=1&amp;b=2&amp;page=3&amp;copy=4\">go</a>\r\n</custom-long-tag-123456>";
    let (md, recon) = try_parse_html_streaming(html, true).expect("should not fall back");
    let md_s = String::from_utf8(md).unwrap();
    let recon_s = String::from_utf8(recon).unwrap();
    assert!(md_s.contains("A — B — — € © \u{00a0} C"));
    assert!(md_s.contains("[go](/q?a=1&b=2&page=3&copy=4)"));
    assert!(recon_s.contains("- /q?a=1&b=2&page=3&copy=4\n"));
}

#[test]
fn streaming_html_caps_links_and_dedups_over_100() {
    let mut html = String::from("<html><body>");
    for i in 0..130 {
        html.push_str(&format!("<a href=\"/p/{}\">l{}</a>", i, i));
        // Duplicate every link to ensure unique count stays exact.
        html.push_str(&format!("<a href=\"/p/{}\">d{}</a>", i, i));
    }
    html.push_str("</body></html>");
    let (_, recon) =
        try_parse_html_streaming(html.as_bytes(), true).expect("should parse via fast path");
    let recon_s = String::from_utf8(recon).unwrap();
    assert!(recon_s.contains("- /p/0\n"));
    assert!(recon_s.contains("- /p/99\n"));
    assert!(!recon_s.contains("- /p/100\n"));
    assert!(recon_s.contains("- … (30 more)\n"));
}

#[test]
fn streaming_html_accepts_only_unambiguous_ampersands() {
    for (html, want) in [
        ("<p>a & b && c &</p>", true),
        ("<a href=\"/q?a=1&b=2\">x</a>", true),
        ("<a href=\"/q?a=1&page=2\">x</a>", false),
        ("<a href=\"/q?a=1&copy=2\">x</a>", false),
        ("<a href=\"/q?a=1&2\">x</a>", false),
        ("<p>a &1 b</p>", false),
        ("<p>a &- b</p>", false),
        ("<p>a&b</p>", false),
        ("<p>&#0000000065;</p>", true),
        ("<p>&#000000000065;</p>", false),
    ] {
        let got = try_parse_html_streaming(html.as_bytes(), true).is_some();
        assert_eq!(got, want, "streaming accepted {html}");
    }
}

#[test]
fn streaming_html_scans_inline_script_with_empty_src() {
    for html in [
        "<script src=\"\">fetch(\"/api/v1/items\")</script>",
        "<script\rsrc>fetch(\"/api/v1/items\")</script>",
    ] {
        let (_, recon) =
            try_parse_html_streaming(html.as_bytes(), true).expect("should not fall back");
        let recon_s = String::from_utf8(recon).unwrap();
        assert!(
            recon_s.contains("## INLINE ENDPOINTS\n- /api/v1/items\n"),
            "{html:?} gave {recon_s:?}"
        );
    }
}
