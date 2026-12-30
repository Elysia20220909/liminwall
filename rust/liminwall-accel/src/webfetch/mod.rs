mod endpoints;
mod entities;
mod html_helpers;
mod md_writer;
mod recon;
mod tags;
#[cfg(test)]
mod tests;

pub use endpoints::{scan_endpoints, scan_endpoints_slices};

use std::borrow::Cow;

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
use endpoints::scan_endpoints_vec_avx2;
use endpoints::scan_endpoints_vec_scalar;
#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
use html_helpers::{
    decode_attr_span_avx2, decode_text_into_avx2, find_ascii_ci_avx2, find_byte_avx2,
    find_subslice_avx2, normalize_cr_avx2, prescan_flags_avx2,
};
use html_helpers::{
    decode_attr_span_scalar, decode_text_into_scalar, find_ascii_ci_scalar, find_byte_scalar,
    find_subslice_scalar, normalize_cr_scalar, prescan_flags_scalar, trim_go_bytes,
};
use md_writer::MdWriter;
use recon::ReconState;
use tags::{
    classify_tag, find_tag_end_and_attrs, find_tag_end_only, RawAttrSpan, TagKind, TAG_PROPS,
    TF_BLOCK, TF_SKIP, TF_TABLE_STRUCT, TF_VOID,
};

pub fn parse_html_streaming(src: &[u8], extract_recon: bool) -> (Vec<u8>, Vec<u8>) {
    try_parse_html_streaming(src, extract_recon).unwrap_or_default()
}

/// Zero-DOM streaming HTML parser returning `None` on malformed/ambiguous HTML5 constructs
/// (such as `\0`, foster-parented tables, unclosed tags, or uncommon entities) so callers
/// can fall back transparently to the DOM parser without divergence.
pub fn try_parse_html_streaming(src: &[u8], extract_recon: bool) -> Option<(Vec<u8>, Vec<u8>)> {
    if src.is_empty() {
        return Some((Vec::new(), Vec::new()));
    }
    if src.len() >= u32::MAX as usize {
        return None;
    }
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if std::is_x86_feature_detected!("avx2") {
            return unsafe { parse_html_streaming_avx2(src, extract_recon) };
        }
    }
    parse_html_streaming_scalar(src, extract_recon)
}

macro_rules! parse_html_body_impl {
    (
        $src:ident,
        $has_amp:ident,
        $extract_recon:ident,
        $find_byte:ident,
        $find_subslice:ident,
        $find_ascii_ci:ident,
        $decode_attr:ident,
        $decode_text:ident,
        $scan_ep:ident
    ) => {{
        let mut md = MdWriter::with_capacity($src.len() / 2 + 256);
        let mut recon = ReconState::new($src.len(), $extract_recon);

        let mut skip_depth: usize = 0;
        let mut in_pre: bool = false;
        let mut pre_buf: Vec<u8> = Vec::new();
        let mut in_anchor: bool = false;
        let mut anchor_href: Cow<'_, [u8]> = Cow::Borrowed(&[]);
        let mut anchor_buf: Vec<u8> = Vec::new();
        let mut in_title: bool = false;
        let mut in_textarea: bool = false;
        let mut in_table: usize = 0;
        let mut in_cell: usize = 0;
        let mut in_svg: usize = 0;
        let mut open_stack: Vec<TagKind> = Vec::with_capacity(32);
        let mut other_stack: Vec<([u8; 24], u8)> = Vec::new();
        let mut ep_scratch: Vec<(u32, u32)> = Vec::with_capacity(40);
        let mut tag_buf = [0u8; 24];

        let n = $src.len();
        let mut i = 0usize;

        while i < n {
            let lt = if $src[i] == b'<' {
                i
            } else {
                $find_byte($src, i, b'<')
            };
            if lt > i {
                let txt = &$src[i..lt];
                if in_table > 0 && in_cell == 0 && txt.iter().any(|b| !b.is_ascii_whitespace()) {
                    return None;
                }
                if skip_depth == 0 {
                    if in_pre {
                        if !$decode_text(txt, &mut pre_buf, false, $has_amp) {
                            return None;
                        }
                    } else if in_anchor {
                        if !$decode_text(txt, &mut anchor_buf, true, $has_amp) {
                            return None;
                        }
                    } else if !$has_amp {
                        md.write_text_no_decode(txt);
                    } else if !md.write_text_with_amp(txt) {
                        return None;
                    }
                }
            }
            if lt >= n {
                break;
            }
            i = lt;

            if i + 1 >= n {
                if skip_depth == 0 {
                    if in_pre {
                        pre_buf.push(b'<');
                    } else if in_anchor {
                        anchor_buf.push(b'<');
                    } else {
                        md.write_byte_literal(b'<');
                    }
                }
                i += 1;
                continue;
            }

            let next_c = $src[i + 1];
            if next_c == b'!' {
                if in_title || in_textarea {
                    if skip_depth == 0 {
                        if in_pre {
                            pre_buf.push(b'<');
                        } else if in_anchor {
                            anchor_buf.push(b'<');
                        } else {
                            md.write_byte_literal(b'<');
                        }
                    }
                    i += 1;
                    continue;
                }
                if i + 4 <= n && $src[i + 2] == b'-' && $src[i + 3] == b'-' {
                    let start = i + 4;
                    if start < n && ($src[start] == b'>' || $src[start..].starts_with(b"->")) {
                        return None;
                    }
                    let end = $find_subslice($src, start, b"-->")?;
                    if $find_subslice(&$src[..end], start, b"--!>").is_some() {
                        return None;
                    }
                    if $extract_recon {
                        recon.record_comment(&$src[start..end])?;
                    }
                    i = end + 3;
                    continue;
                }
                if i + 9 < n
                    && $src[i + 2..i + 9].eq_ignore_ascii_case(b"doctype")
                    && ($src[i + 9].is_ascii_whitespace() || $src[i + 9] == b'>')
                {
                    let gt = $find_byte($src, i + 9, b'>');
                    if gt >= n {
                        return None;
                    }
                    i = gt + 1;
                    continue;
                }
                return None;
            }
            if next_c == b'?' {
                if in_title || in_textarea {
                    if skip_depth == 0 {
                        if in_pre {
                            pre_buf.push(b'<');
                        } else if in_anchor {
                            anchor_buf.push(b'<');
                        } else {
                            md.write_byte_literal(b'<');
                        }
                    }
                    i += 1;
                    continue;
                }
                return None;
            }

            let is_close = next_c == b'/';
            let name_start = if is_close { i + 2 } else { i + 1 };
            if name_start >= n || !$src[name_start].is_ascii_alphabetic() {
                if is_close {
                    return None;
                }
                if skip_depth == 0 {
                    if in_pre {
                        pre_buf.push(b'<');
                    } else if in_anchor {
                        anchor_buf.push(b'<');
                    } else {
                        md.write_byte_literal(b'<');
                    }
                }
                i += 1;
                continue;
            }

            let mut p = name_start;
            let mut tlen = 0usize;
            while p < n {
                let c = $src[p];
                if c == b'>' || c == b'/' || c.is_ascii_whitespace() {
                    break;
                }
                if tlen >= tag_buf.len() {
                    return None;
                }
                tag_buf[tlen] = c.to_ascii_lowercase();
                tlen += 1;
                p += 1;
            }
            let tag = &tag_buf[..tlen];
            let kind = classify_tag(tag);

            if (in_title && !(is_close && kind == TagKind::Title))
                || (in_textarea && !(is_close && kind == TagKind::Textarea))
            {
                if skip_depth == 0 {
                    if in_pre {
                        pre_buf.push(b'<');
                    } else if in_anchor {
                        anchor_buf.push(b'<');
                    } else {
                        md.write_byte_literal(b'<');
                    }
                }
                i += 1;
                continue;
            }

            let mut spans = [RawAttrSpan::NONE; 3];
            let (gt, self_close) = if p < n && $src[p] == b'>' {
                (p, false)
            } else {
                let (k1, k2, k3): (&[u8], &[u8], &[u8]) = if !is_close {
                    match kind {
                        TagKind::A => (b"href", b"", b""),
                        TagKind::Link if $extract_recon => (b"href", b"", b""),
                        TagKind::Form if $extract_recon => (b"method", b"action", b""),
                        TagKind::Input | TagKind::Textarea | TagKind::Select
                            if $extract_recon && recon.in_form =>
                        {
                            (b"name", b"type", b"value")
                        }
                        TagKind::Meta if $extract_recon => (b"name", b"property", b"content"),
                        TagKind::Img if skip_depth == 0 && !in_pre => (b"src", b"alt", b""),
                        TagKind::Script if $extract_recon => (b"src", b"", b""),
                        _ => (b"", b"", b""),
                    }
                } else {
                    (b"", b"", b"")
                };
                if k1.is_empty() {
                    find_tag_end_only($src, p)?
                } else {
                    find_tag_end_and_attrs($src, p, k1, k2, k3, &mut spans)?
                }
            };
            let (sp1, sp2, sp3) = (spans[0], spans[1], spans[2]);
            i = gt + 1;

            let props = TAG_PROPS[kind as usize];
            let is_void = (props & TF_VOID) != 0;
            let is_table_struct = (props & TF_TABLE_STRUCT) != 0;
            let is_script_or_style = kind == TagKind::Script || kind == TagKind::Style;

            if self_close && (is_close || (!is_void && in_svg == 0 && kind != TagKind::Svg)) {
                return None;
            }
            if in_table == 0 && is_table_struct && kind != TagKind::Table {
                return None;
            }
            if in_table > 0
                && in_cell == 0
                && !is_table_struct
                && !is_script_or_style
                && kind != TagKind::Template
            {
                return None;
            }

            if !is_script_or_style {
                if is_close {
                    if is_void {
                        return None;
                    }
                    match open_stack.pop() {
                        Some(top) if top == kind => {
                            if kind == TagKind::Other {
                                match other_stack.pop() {
                                    Some((ref obuf, olen)) if &obuf[..olen as usize] == tag => {}
                                    _ => return None,
                                }
                            }
                        }
                        _ => return None,
                    }
                } else if !self_close && !is_void {
                    if open_stack.len() >= 128 {
                        return None;
                    }
                    if let Some(&top) = open_stack.last() {
                        if top == TagKind::P && (props & TF_BLOCK) != 0 {
                            return None;
                        }
                    }
                    open_stack.push(kind);
                    if kind == TagKind::Other {
                        other_stack.push((tag_buf, tlen as u8));
                    }
                }
            }

            // Raw-text elements (<script>, <style>)
            if !is_close && is_script_or_style {
                if in_pre || in_anchor {
                    return None;
                }
                let is_script = kind == TagKind::Script;
                if !self_close {
                    let close_pat: &[u8] = if is_script { b"</script" } else { b"</style" };
                    let body_start = i;
                    let close_pos = $find_ascii_ci($src, body_start, close_pat)?;
                    let after = close_pos + close_pat.len();
                    if after >= n
                        || (!$src[after].is_ascii_whitespace()
                            && $src[after] != b'>'
                            && $src[after] != b'/')
                    {
                        return None;
                    }
                    if is_script
                        && $find_subslice(&$src[..close_pos], body_start, b"<!--").is_some()
                    {
                        return None;
                    }
                    let close_gt = if $src[after] == b'>' {
                        after
                    } else {
                        find_tag_end_only($src, after)?.0
                    };
                    if $extract_recon && is_script {
                        if let Some(s) =
                            $decode_attr($src, sp1, $has_amp)?.filter(|s| !s.is_empty())
                        {
                            recon.record_script_src(s);
                        } else {
                            let body = &$src[body_start..close_pos];
                            if $find_byte(body, 0, b'/') < body.len() {
                                $scan_ep(body, 40, &mut ep_scratch);
                                recon.record_endpoints(body, &ep_scratch);
                            }
                        }
                    }
                    i = close_gt + 1;
                } else if $extract_recon && is_script {
                    if let Some(s) = $decode_attr($src, sp1, $has_amp)? {
                        recon.record_script_src(s);
                    }
                }
                continue;
            }

            if (props & TF_SKIP) != 0 {
                if in_anchor {
                    return None;
                }
                if is_close {
                    if skip_depth == 0 {
                        return None;
                    }
                    skip_depth -= 1;
                    if kind == TagKind::Svg {
                        in_svg -= 1;
                    }
                } else if !self_close {
                    skip_depth += 1;
                    if kind == TagKind::Svg {
                        in_svg += 1;
                    }
                }
                continue;
            }

            match kind {
                TagKind::Title => {
                    if !is_close {
                        if in_title || self_close || in_pre || in_anchor {
                            return None;
                        }
                        in_title = true;
                    } else {
                        in_title = false;
                    }
                }
                TagKind::Textarea => {
                    if !is_close {
                        if in_textarea || self_close || in_pre || in_anchor {
                            return None;
                        }
                        in_textarea = true;
                    } else {
                        in_textarea = false;
                    }
                }
                TagKind::Table => {
                    if !is_close && !self_close {
                        in_table += 1;
                    } else if is_close {
                        if in_table == 0 {
                            return None;
                        }
                        in_table -= 1;
                    }
                }
                TagKind::Td | TagKind::Th => {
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

            let mut shared_a_href: Option<Cow<'_, [u8]>> = None;
            let mut shared_a_ready = false;

            if $extract_recon {
                if !is_close {
                    match kind {
                        TagKind::Form => {
                            let method = $decode_attr($src, sp1, $has_amp)?;
                            let action = $decode_attr($src, sp2, $has_amp)?;
                            recon.begin_form(self_close, method, action)?;
                        }
                        TagKind::Input | TagKind::Textarea | TagKind::Select if recon.in_form => {
                            let name = $decode_attr($src, sp1, $has_amp)?;
                            let typ = $decode_attr($src, sp2, $has_amp)?;
                            let hidden_val = if typ.as_deref() == Some(b"hidden") {
                                $decode_attr($src, sp3, $has_amp)?
                            } else {
                                None
                            };
                            recon.record_form_control(tag, name, typ, hidden_val)?;
                        }
                        TagKind::Meta => {
                            let name = $decode_attr($src, sp1, $has_amp)?
                                .filter(|s| !s.is_empty())
                                .or($decode_attr($src, sp2, $has_amp)?.filter(|s| !s.is_empty()));
                            if let Some(nm) = name {
                                if let Some(ct) =
                                    $decode_attr($src, sp3, $has_amp)?.filter(|s| !s.is_empty())
                                {
                                    recon.record_meta(&nm, &ct)?;
                                }
                            }
                        }
                        TagKind::A | TagKind::Link => {
                            let is_anchor_tag = kind == TagKind::A;
                            if let Some(h) = $decode_attr($src, sp1, $has_amp)? {
                                shared_a_href = recon.record_link(h, is_anchor_tag);
                            }
                            if is_anchor_tag {
                                shared_a_ready = true;
                            }
                        }
                        _ => {}
                    }
                } else if kind == TagKind::Form {
                    recon.end_form()?;
                }
            }

            if skip_depth > 0 {
                continue;
            }

            if in_pre {
                if is_close && kind == TagKind::Pre {
                    in_pre = false;
                    let trimmed = trim_go_bytes(&pre_buf)?;
                    md.write_pre_fence();
                    md.write_bytes(trimmed);
                    md.write_pre_fence();
                    pre_buf.clear();
                } else if !is_close && kind == TagKind::Pre {
                    return None;
                }
                continue;
            }

            if in_anchor && kind != TagKind::A {
                if (props & TF_BLOCK) != 0 {
                    return None;
                }
                match kind {
                    TagKind::Img if !is_close => {
                        if let Some(src_val) = $decode_attr($src, sp1, $has_amp)? {
                            if !src_val.is_empty() {
                                anchor_buf.extend_from_slice(b"![");
                                if let Some(alt) = $decode_attr($src, sp2, $has_amp)? {
                                    anchor_buf.extend_from_slice(&alt);
                                }
                                anchor_buf.extend_from_slice(b"](");
                                anchor_buf.extend_from_slice(&src_val);
                                anchor_buf.push(b')');
                            }
                        }
                    }
                    TagKind::Br if !is_close => anchor_buf.push(b'\n'),
                    TagKind::Strong | TagKind::B => anchor_buf.extend_from_slice(b"**"),
                    TagKind::Em | TagKind::I => anchor_buf.push(b'*'),
                    TagKind::Code => anchor_buf.push(b'`'),
                    _ => {}
                }
                continue;
            }

            if !is_close {
                match kind {
                    TagKind::H1 => md.write_heading(1),
                    TagKind::H2 => md.write_heading(2),
                    TagKind::H3 => md.write_heading(3),
                    TagKind::H4 => md.write_heading(4),
                    TagKind::H5 => md.write_heading(5),
                    TagKind::H6 => md.write_heading(6),
                    TagKind::Title => md.write_heading(1),
                    TagKind::P
                    | TagKind::Div
                    | TagKind::Section
                    | TagKind::Article
                    | TagKind::Header
                    | TagKind::Footer
                    | TagKind::Main
                    | TagKind::Ul
                    | TagKind::Ol
                    | TagKind::Table
                    | TagKind::Tr
                    | TagKind::Blockquote
                    | TagKind::Br => md.write_nl(),
                    TagKind::Hr => md.write_hr(),
                    TagKind::Li => md.write_list_item(),
                    TagKind::Strong | TagKind::B => md.write_double_star(),
                    TagKind::Em | TagKind::I => md.write_byte_literal(b'*'),
                    TagKind::Code => md.write_byte_literal(b'`'),
                    TagKind::Pre => {
                        in_pre = true;
                        pre_buf.clear();
                    }
                    TagKind::A => {
                        if in_anchor || self_close {
                            return None;
                        }
                        in_anchor = true;
                        anchor_buf.clear();
                        anchor_href = if shared_a_ready {
                            shared_a_href.unwrap_or(Cow::Borrowed(&[]))
                        } else {
                            $decode_attr($src, sp1, $has_amp)?.unwrap_or(Cow::Borrowed(&[]))
                        };
                    }
                    TagKind::Img => {
                        if let Some(src_val) = $decode_attr($src, sp1, $has_amp)? {
                            if !src_val.is_empty() {
                                let alt = $decode_attr($src, sp2, $has_amp)?;
                                md.write_byte_literal(b'!');
                                md.write_byte_literal(b'[');
                                if let Some(a) = alt {
                                    md.write_bytes(&a);
                                }
                                md.write_byte_literal(b']');
                                md.write_byte_literal(b'(');
                                md.write_bytes(&src_val);
                                md.write_byte_literal(b')');
                            }
                        }
                    }
                    _ => {}
                }
            } else {
                match kind {
                    TagKind::H1
                    | TagKind::H2
                    | TagKind::H3
                    | TagKind::H4
                    | TagKind::H5
                    | TagKind::H6
                    | TagKind::Title
                    | TagKind::P
                    | TagKind::Div
                    | TagKind::Section
                    | TagKind::Article
                    | TagKind::Header
                    | TagKind::Footer
                    | TagKind::Main
                    | TagKind::Ul
                    | TagKind::Ol
                    | TagKind::Table
                    | TagKind::Tr
                    | TagKind::Blockquote => md.write_nl(),
                    TagKind::Strong | TagKind::B => md.write_double_star(),
                    TagKind::Em | TagKind::I => md.write_byte_literal(b'*'),
                    TagKind::Code => md.write_byte_literal(b'`'),
                    TagKind::A => {
                        if !in_anchor {
                            return None;
                        }
                        in_anchor = false;
                        let trimmed = trim_go_bytes(&anchor_buf)?;
                        if !anchor_href.is_empty() && !trimmed.is_empty() {
                            md.write_byte_literal(b'[');
                            md.write_bytes(trimmed);
                            md.write_byte_literal(b']');
                            md.write_byte_literal(b'(');
                            md.write_bytes(&anchor_href);
                            md.write_byte_literal(b')');
                        } else {
                            md.write_bytes(trimmed);
                        }
                        anchor_buf.clear();
                        anchor_href = Cow::Borrowed(&[]);
                    }
                    _ => {}
                }
            }
        }

        if in_anchor
            || in_pre
            || recon.in_form
            || in_title
            || in_textarea
            || skip_depth != 0
            || !open_stack.is_empty()
        {
            return None;
        }

        let md_out = md.finish()?;
        let recon_out = if $extract_recon {
            recon.finish()
        } else {
            Vec::new()
        };
        Some((md_out, recon_out))
    }};
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
unsafe fn parse_html_body_avx2(
    src: &[u8],
    has_amp: bool,
    extract_recon: bool,
) -> Option<(Vec<u8>, Vec<u8>)> {
    parse_html_body_impl!(
        src,
        has_amp,
        extract_recon,
        find_byte_avx2,
        find_subslice_avx2,
        find_ascii_ci_avx2,
        decode_attr_span_avx2,
        decode_text_into_avx2,
        scan_endpoints_vec_avx2
    )
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
unsafe fn parse_html_streaming_avx2(raw: &[u8], extract_recon: bool) -> Option<(Vec<u8>, Vec<u8>)> {
    let (has_nul, has_cr, has_amp) = prescan_flags_avx2(raw);
    if has_nul {
        return None;
    }
    if has_cr {
        let norm = normalize_cr_avx2(raw);
        parse_html_body_avx2(&norm, has_amp, extract_recon)
    } else {
        parse_html_body_avx2(raw, has_amp, extract_recon)
    }
}

fn parse_html_body_scalar(
    src: &[u8],
    has_amp: bool,
    extract_recon: bool,
) -> Option<(Vec<u8>, Vec<u8>)> {
    parse_html_body_impl!(
        src,
        has_amp,
        extract_recon,
        find_byte_scalar,
        find_subslice_scalar,
        find_ascii_ci_scalar,
        decode_attr_span_scalar,
        decode_text_into_scalar,
        scan_endpoints_vec_scalar
    )
}

fn parse_html_streaming_scalar(raw: &[u8], extract_recon: bool) -> Option<(Vec<u8>, Vec<u8>)> {
    let (has_nul, has_cr, has_amp) = prescan_flags_scalar(raw);
    if has_nul {
        return None;
    }
    if has_cr {
        let norm = normalize_cr_scalar(raw);
        parse_html_body_scalar(&norm, has_amp, extract_recon)
    } else {
        parse_html_body_scalar(raw, has_amp, extract_recon)
    }
}
