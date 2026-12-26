mod endpoints;
mod html_helpers;

pub use endpoints::scan_endpoints;
use std::borrow::Cow;
use std::collections::HashSet;
use html_helpers::{
    append_one_line, assemble_recon, collapse_markdown_ws, decode_entities_into, find_ascii_ci,
    find_byte_fast, find_subslice, find_tag_end, get_attr_cow, is_block_tag, trim_go_bytes,
};

pub fn parse_html_streaming(src: &[u8], extract_recon: bool) -> (Vec<u8>, Vec<u8>) {
    try_parse_html_streaming(src, extract_recon).unwrap_or_default()
}

/// Zero-DOM streaming HTML parser returning `None` on malformed/ambiguous HTML5 constructs
/// (such as `\r`, `\0`, foster-parented tables, unclosed tags, or uncommon entities) so
/// callers can fall back to the DOM parser without divergence.
pub fn try_parse_html_streaming<'a>(src: &'a [u8], extract_recon: bool) -> Option<(Vec<u8>, Vec<u8>)> {
    if find_byte_fast(src, 0, 0) < src.len() || find_byte_fast(src, 0, b'\r') < src.len() {
        return None;
    }
    let mut md_raw = Vec::with_capacity(src.len() / 2 + 256);

    // Flat byte arenas + borrowed dedup sets (eliminates tens of thousands of per-tag String allocs!)
    let mut comments_buf: Vec<u8> = Vec::new();
    let mut scripts_buf: Vec<u8> = Vec::new();
    let mut endpoints_buf: Vec<u8> = Vec::new();
    let mut forms_buf: Vec<u8> = Vec::new();
    let mut metas_buf: Vec<u8> = Vec::new();
    let mut links_buf: Vec<u8> = Vec::new();

    let mut seen_script: HashSet<Cow<'a, [u8]>> = HashSet::new();
    let mut seen_endpoint: HashSet<&'a [u8]> = HashSet::new();
    let mut seen_link: HashSet<Cow<'a, [u8]>> = HashSet::new();
    let mut unique_link_count: usize = 0;

    let mut skip_depth: usize = 0;
    let mut in_pre: bool = false;
    let mut pre_buf: Vec<u8> = Vec::new();
    let mut in_anchor: bool = false;
    let mut anchor_href: Cow<'a, [u8]> = Cow::Borrowed(&[]);
    let mut anchor_buf: Vec<u8> = Vec::new();
    let mut in_form: bool = false;
    let mut form_first_input: bool = true;
    let mut in_title: bool = false;
    let mut in_textarea: bool = false;
    let mut in_table: usize = 0;
    let mut in_cell: usize = 0;
    let mut in_svg: usize = 0;
    let mut open_stack: Vec<([u8; 16], u8)> = Vec::with_capacity(32);
    let mut ep_scratch: Vec<(u32, u32)> = Vec::with_capacity(40);

    let n = src.len();
    let mut i = 0usize;

    while i < n {
        let lt = find_byte_fast(src, i, b'<');
        if lt > i {
            let txt = &src[i..lt];
            if in_table > 0 && in_cell == 0 && txt.iter().any(|b| !b.is_ascii_whitespace()) {
                return None;
            }
            if skip_depth == 0 {
                let ok = if in_pre {
                    decode_entities_into(txt, &mut pre_buf, false)
                } else if in_anchor {
                    decode_entities_into(txt, &mut anchor_buf, true)
                } else {
                    decode_entities_into(txt, &mut md_raw, true)
                };
                if !ok {
                    return None;
                }
            }
        }
        if lt >= n {
            break;
        }
        i = lt;

        if i + 4 <= n && &src[i..i + 4] == b"<!--" {
            if in_title || in_textarea {
                if skip_depth == 0 {
                    let target = if in_pre { &mut pre_buf } else if in_anchor { &mut anchor_buf } else { &mut md_raw };
                    target.push(b'<');
                }
                i += 1;
                continue;
            }
            let start = i + 4;
            if start < n && (src[start] == b'>' || src[start..].starts_with(b"->")) {
                return None;
            }
            let end = find_subslice(src, start, b"-->")?;
            if find_subslice(&src[..end], start, b"--!>").is_some() {
                return None;
            }
            if extract_recon {
                let mark = comments_buf.len();
                comments_buf.extend_from_slice(b"- ");
                append_one_line(&mut comments_buf, &src[start..end], 300)?;
                if comments_buf.len() > mark + 2 {
                    comments_buf.push(b'\n');
                } else {
                    comments_buf.truncate(mark);
                }
            }
            i = end + 3;
            continue;
        }
        if i + 2 <= n && src[i + 1] == b'!' {
            if in_title || in_textarea {
                if skip_depth == 0 {
                    let target = if in_pre { &mut pre_buf } else if in_anchor { &mut anchor_buf } else { &mut md_raw };
                    target.push(b'<');
                }
                i += 1;
                continue;
            }
            if i + 9 < n && src[i + 2..i + 9].eq_ignore_ascii_case(b"doctype") && (src[i + 9].is_ascii_whitespace() || src[i + 9] == b'>') {
                let gt = find_byte_fast(src, i + 9, b'>');
                if gt >= n {
                    return None;
                }
                i = gt + 1;
                continue;
            }
            return None;
        }
        if i + 2 <= n && src[i + 1] == b'?' {
            if in_title || in_textarea {
                if skip_depth == 0 {
                    let target = if in_pre { &mut pre_buf } else if in_anchor { &mut anchor_buf } else { &mut md_raw };
                    target.push(b'<');
                }
                i += 1;
                continue;
            }
            return None;
        }

        // Non-alpha after '<' (e.g. "<0>") is literal text '<' in HTML5.
        let is_close = i + 1 < n && src[i + 1] == b'/';
        let name_start = if is_close { i + 2 } else { i + 1 };
        if name_start >= n || !src[name_start].is_ascii_alphabetic() {
            if is_close {
                return None;
            }
            if skip_depth == 0 {
                let target = if in_pre {
                    &mut pre_buf
                } else if in_anchor {
                    &mut anchor_buf
                } else {
                    &mut md_raw
                };
                target.push(b'<');
            }
            i += 1;
            continue;
        }
        let mut p = name_start;
        while p < n && !src[p].is_ascii_whitespace() && src[p] != b'>' && src[p] != b'/' {
            p += 1;
        }
        let mut tag_buf = [0u8; 16];
        let tlen = p - name_start;
        if tlen > tag_buf.len() {
            return None;
        }
        for k in 0..tlen {
            tag_buf[k] = src[name_start + k].to_ascii_lowercase();
        }
        let tag = &tag_buf[..tlen];

        if (in_title && !(is_close && tag == b"title")) || (in_textarea && !(is_close && tag == b"textarea")) {
            if skip_depth == 0 {
                let target = if in_pre { &mut pre_buf } else if in_anchor { &mut anchor_buf } else { &mut md_raw };
                target.push(b'<');
            }
            i += 1;
            continue;
        }

        let gt = find_tag_end(src, p)?;
        let mut attr_slice = &src[p..gt];
        let self_close = gt > p && src[gt - 1] == b'/';
        if self_close && !attr_slice.is_empty() {
            attr_slice = &attr_slice[..attr_slice.len() - 1];
        }
        i = gt + 1;

        if in_table == 0
            && matches!(
                tag,
                b"thead" | b"tbody" | b"tfoot" | b"tr" | b"td" | b"th" | b"caption" | b"colgroup" | b"col"
            )
        {
            return None;
        }
        if in_table > 0
            && in_cell == 0
            && !matches!(
                tag,
                b"table" | b"thead" | b"tbody" | b"tfoot" | b"tr" | b"td" | b"th" | b"caption" | b"colgroup" | b"col" | b"script" | b"style" | b"template"
            )
        {
            return None;
        }

        let is_void = matches!(
            tag,
            b"area" | b"base" | b"br" | b"col" | b"embed" | b"hr" | b"img" | b"input" | b"link" | b"meta" | b"param" | b"source" | b"track" | b"wbr"
        );
        if self_close && (is_close || (!is_void && in_svg == 0 && tag != b"svg")) {
            return None;
        }
        if tag != b"script" && tag != b"style" {
            if is_close {
                if is_void {
                    return None;
                }
                match open_stack.pop() {
                    Some((ref buf, len)) if &buf[..len as usize] == tag => {}
                    _ => return None,
                }
            } else if !self_close && !is_void {
                if open_stack.len() >= 128 {
                    return None;
                }
                if let Some((ref buf, len)) = open_stack.last() {
                    if &buf[..*len as usize] == b"p" && is_block_tag(tag) {
                        return None;
                    }
                }
                open_stack.push((tag_buf, tlen as u8));
            }
        }

        // Raw-text elements (<script>, <style>)
        if !is_close && (tag == b"script" || tag == b"style") {
            if in_pre || in_anchor {
                return None;
            }
            if !self_close {
                let close_pat: &[u8] = if tag == b"script" { b"</script" } else { b"</style" };
                let body_start = i;
                let close_pos = find_ascii_ci(src, body_start, close_pat)?;
                let after = close_pos + close_pat.len();
                if after >= n || (!src[after].is_ascii_whitespace() && src[after] != b'>' && src[after] != b'/') {
                    return None;
                }
                if tag == b"script" && find_subslice(&src[..close_pos], body_start, b"<!--").is_some() {
                    return None;
                }
                let close_gt = find_tag_end(src, after)?;

                if extract_recon && tag == b"script" {
                    if let Some(s) = get_attr_cow(attr_slice, b"src")? {
                        if !s.is_empty() && !seen_script.contains(&s) {
                            scripts_buf.extend_from_slice(b"- ");
                            scripts_buf.extend_from_slice(&s);
                            scripts_buf.push(b'\n');
                            seen_script.insert(s);
                        }
                    } else {
                        let body = &src[body_start..close_pos];
                        if find_byte_fast(body, 0, b'/') < body.len() {
                            scan_endpoints(body, 40, &mut ep_scratch);
                            for &(st, ln) in &ep_scratch {
                                let ep = &body[st as usize..(st + ln) as usize];
                                if seen_endpoint.insert(ep) {
                                    endpoints_buf.extend_from_slice(b"- ");
                                    endpoints_buf.extend_from_slice(ep);
                                    endpoints_buf.push(b'\n');
                                }
                            }
                        }
                    }
                }
                i = close_gt + 1;
            } else if extract_recon && tag == b"script" {
                if let Some(s) = get_attr_cow(attr_slice, b"src")? {
                    if !s.is_empty() && !seen_script.contains(&s) {
                        scripts_buf.extend_from_slice(b"- ");
                        scripts_buf.extend_from_slice(&s);
                        scripts_buf.push(b'\n');
                        seen_script.insert(s);
                    }
                }
            }
            continue;
        }

        if matches!(tag, b"noscript" | b"svg" | b"template") {
            if in_anchor {
                return None;
            }
            if is_close {
                if skip_depth == 0 {
                    return None;
                }
                skip_depth -= 1;
                if tag == b"svg" {
                    in_svg -= 1;
                }
            } else if !self_close {
                skip_depth += 1;
                if tag == b"svg" {
                    in_svg += 1;
                }
            }
            continue;
        }

        match tag {
            b"title" => {
                if !is_close {
                    if in_title || self_close || in_pre || in_anchor {
                        return None;
                    }
                    in_title = true;
                } else {
                    in_title = false;
                }
            }
            b"textarea" => {
                if !is_close {
                    if in_textarea || self_close || in_pre || in_anchor {
                        return None;
                    }
                    in_textarea = true;
                } else {
                    in_textarea = false;
                }
            }
            b"table" => {
                if !is_close && !self_close {
                    in_table += 1;
                } else if is_close {
                    if in_table == 0 {
                        return None;
                    }
                    in_table -= 1;
                }
            }
            b"td" | b"th" => {
                if !is_close && !self_close {
                    in_cell += 1;
                } else if is_close {
                    if in_cell == 0 {
                        return None;
                    }
                    in_cell -= 1;
                }
            }
            _ => {}
        }

        if extract_recon {
            if !is_close {
                match tag {
                    b"form" => {
                        if in_form || self_close {
                            return None;
                        }
                        in_form = true;
                        form_first_input = true;
                        forms_buf.extend_from_slice(b"- ");
                        match get_attr_cow(attr_slice, b"method")? {
                            Some(m) if !m.is_empty() => {
                                if !m.is_ascii() {
                                    return None;
                                }
                                for &c in m.as_ref() {
                                    forms_buf.push(c.to_ascii_uppercase());
                                }
                            }
                            _ => forms_buf.extend_from_slice(b"GET"),
                        }
                        forms_buf.push(b' ');
                        if let Some(act) = get_attr_cow(attr_slice, b"action")? {
                            forms_buf.extend_from_slice(&act);
                        }
                        forms_buf.extend_from_slice(" → ".as_bytes());
                    }
                    b"input" | b"textarea" | b"select" if in_form => {
                        if !form_first_input {
                            forms_buf.push(b' ');
                        }
                        form_first_input = false;
                        let typ = get_attr_cow(attr_slice, b"type")?
                            .filter(|s| !s.is_empty())
                            .unwrap_or(Cow::Borrowed(tag));
                        if let Some(name) = get_attr_cow(attr_slice, b"name")? {
                            forms_buf.extend_from_slice(&name);
                        }
                        forms_buf.push(b'(');
                        forms_buf.extend_from_slice(&typ);
                        if typ.as_ref() == b"hidden" {
                            if let Some(v) = get_attr_cow(attr_slice, b"value")? {
                                if !v.is_empty() {
                                    forms_buf.push(b'=');
                                    append_one_line(&mut forms_buf, &v, 60)?;
                                }
                            }
                        }
                        forms_buf.push(b')');
                    }
                    b"meta" => {
                        let name = get_attr_cow(attr_slice, b"name")?
                            .filter(|s| !s.is_empty())
                            .or(get_attr_cow(attr_slice, b"property")?.filter(|s| !s.is_empty()));
                        let content = get_attr_cow(attr_slice, b"content")?.filter(|s| !s.is_empty());
                        if let (Some(nm), Some(ct)) = (name, content) {
                            metas_buf.extend_from_slice(b"- ");
                            metas_buf.extend_from_slice(&nm);
                            metas_buf.push(b'=');
                            append_one_line(&mut metas_buf, &ct, 120)?;
                            metas_buf.push(b'\n');
                        }
                    }
                    b"a" | b"link" => {
                        if let Some(h) = get_attr_cow(attr_slice, b"href")? {
                            if !h.is_empty() && !seen_link.contains(&h) {
                                unique_link_count += 1;
                                if unique_link_count <= 100 {
                                    links_buf.extend_from_slice(b"- ");
                                    links_buf.extend_from_slice(&h);
                                    links_buf.push(b'\n');
                                }
                                seen_link.insert(h);
                            }
                        }
                    }
                    _ => {}
                }
            } else if tag == b"form" {
                if !in_form {
                    return None;
                }
                forms_buf.push(b'\n');
                in_form = false;
            }
        }

        if skip_depth > 0 {
            continue;
        }

        if in_pre {
            if is_close && tag == b"pre" {
                in_pre = false;
                let trimmed = trim_go_bytes(&pre_buf)?;
                md_raw.extend_from_slice(b"\n\n```\n");
                md_raw.extend_from_slice(trimmed);
                md_raw.extend_from_slice(b"\n```\n\n");
                pre_buf.clear();
            } else if !is_close && tag == b"pre" {
                return None;
            }
            continue;
        }

        if in_anchor && tag != b"a" {
            if matches!(
                tag,
                b"h1" | b"h2" | b"h3" | b"h4" | b"h5" | b"h6" | b"title" | b"p" | b"div" | b"section"
                    | b"article" | b"header" | b"footer" | b"main" | b"ul" | b"ol" | b"li" | b"table"
                    | b"tr" | b"td" | b"th" | b"blockquote" | b"pre" | b"hr" | b"form"
            ) {
                return None;
            }
            match tag {
                b"img" if !is_close => {
                    if let Some(src_val) = get_attr_cow(attr_slice, b"src")? {
                        if !src_val.is_empty() {
                            anchor_buf.extend_from_slice(b"![");
                            if let Some(alt) = get_attr_cow(attr_slice, b"alt")? {
                                anchor_buf.extend_from_slice(&alt);
                            }
                            anchor_buf.extend_from_slice(b"](");
                            anchor_buf.extend_from_slice(&src_val);
                            anchor_buf.push(b')');
                        }
                    }
                }
                b"br" if !is_close => anchor_buf.push(b'\n'),
                b"strong" | b"b" => anchor_buf.extend_from_slice(b"**"),
                b"em" | b"i" => anchor_buf.push(b'*'),
                b"code" => anchor_buf.push(b'`'),
                _ => {}
            }
            continue;
        }

        if !is_close {
            match tag {
                b"h1" => md_raw.extend_from_slice(b"\n\n# "),
                b"h2" => md_raw.extend_from_slice(b"\n\n## "),
                b"h3" => md_raw.extend_from_slice(b"\n\n### "),
                b"h4" => md_raw.extend_from_slice(b"\n\n#### "),
                b"h5" => md_raw.extend_from_slice(b"\n\n##### "),
                b"h6" => md_raw.extend_from_slice(b"\n\n###### "),
                b"title" => md_raw.extend_from_slice(b"\n\n# "),
                b"p" | b"div" | b"section" | b"article" | b"header" | b"footer" | b"main"
                | b"ul" | b"ol" | b"table" | b"tr" | b"blockquote" => md_raw.extend_from_slice(b"\n\n"),
                b"br" => md_raw.push(b'\n'),
                b"hr" => md_raw.extend_from_slice(b"\n\n---\n\n"),
                b"li" => md_raw.extend_from_slice(b"\n- "),
                b"strong" | b"b" => md_raw.extend_from_slice(b"**"),
                b"em" | b"i" => md_raw.push(b'*'),
                b"code" => md_raw.push(b'`'),
                b"pre" => {
                    in_pre = true;
                    pre_buf.clear();
                }
                b"a" => {
                    if in_anchor || self_close {
                        return None;
                    }
                    in_anchor = true;
                    anchor_buf.clear();
                    anchor_href = get_attr_cow(attr_slice, b"href")?.unwrap_or(Cow::Borrowed(&[]));
                }
                b"img" => {
                    if let Some(src_val) = get_attr_cow(attr_slice, b"src")? {
                        if !src_val.is_empty() {
                            md_raw.extend_from_slice(b"![");
                            if let Some(alt) = get_attr_cow(attr_slice, b"alt")? {
                                md_raw.extend_from_slice(&alt);
                            }
                            md_raw.extend_from_slice(b"](");
                            md_raw.extend_from_slice(&src_val);
                            md_raw.push(b')');
                        }
                    }
                }
                _ => {}
            }
        } else {
            match tag {
                b"h1" | b"h2" | b"h3" | b"h4" | b"h5" | b"h6" | b"title"
                | b"p" | b"div" | b"section" | b"article" | b"header" | b"footer" | b"main"
                | b"ul" | b"ol" | b"table" | b"tr" | b"blockquote" => md_raw.extend_from_slice(b"\n\n"),
                b"strong" | b"b" => md_raw.extend_from_slice(b"**"),
                b"em" | b"i" => md_raw.push(b'*'),
                b"code" => md_raw.push(b'`'),
                b"a" => {
                    if !in_anchor {
                        return None;
                    }
                    in_anchor = false;
                    let trimmed = trim_go_bytes(&anchor_buf)?;
                    if !anchor_href.is_empty() && !trimmed.is_empty() {
                        md_raw.push(b'[');
                        md_raw.extend_from_slice(trimmed);
                        md_raw.extend_from_slice(b"](");
                        md_raw.extend_from_slice(&anchor_href);
                        md_raw.push(b')');
                    } else {
                        md_raw.extend_from_slice(trimmed);
                    }
                    anchor_buf.clear();
                    anchor_href = Cow::Borrowed(&[]);
                }
                _ => {}
            }
        }
    }

    if in_anchor || in_pre || in_form || in_title || in_textarea || skip_depth != 0 || !open_stack.is_empty() {
        return None;
    }

    let md = collapse_markdown_ws(md_raw)?;
    let recon = if extract_recon {
        if unique_link_count > 100 {
            let more = format!("- … ({} more)\n", unique_link_count - 100);
            links_buf.extend_from_slice(more.as_bytes());
        }
        assemble_recon(&comments_buf, &scripts_buf, &endpoints_buf, &forms_buf, &metas_buf, &links_buf)
    } else {
        Vec::new()
    };
    Some((md, recon))
}


#[cfg(test)]
mod tests {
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
        assert_eq!(got, vec!["/api/v1/items", "https://example.com/auth?x=1", "/admin/panel"]);
    }

    #[test]
    fn streaming_html_renders_markdown_and_recon() {
        let html = br#"<html><head><title>Guide</title><meta name="generator" content="Acme 1.2"></head><body><!-- build 42 --><p>Hello <b>world</b> &amp; <a href="/docs/1">link</a></p><form action="/login" method="post"><input name="u"><input name="csrf" type="hidden" value="abc"></form><script>fetch("/api/v1/items")</script></body></html>"#;
        let (md, recon) = parse_html_streaming(html, true);
        let md_s = String::from_utf8(md).unwrap();
        let recon_s = String::from_utf8(recon).unwrap();
        assert!(md_s.contains("# Guide"));
        assert!(md_s.contains("Hello **world** & [link](/docs/1)"));
        assert!(recon_s.contains("## COMMENTS\n- build 42\n"));
        assert!(recon_s.contains("## INLINE ENDPOINTS\n- /api/v1/items\n"));
        assert!(recon_s.contains("## FORMS\n- POST /login → u(input) csrf(hidden=abc)\n"));
        assert!(recon_s.contains("## META\n- generator=Acme 1.2\n"));
        assert!(recon_s.contains("## LINKS\n- /docs/1\n"));
    }
}
