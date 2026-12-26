use std::borrow::Cow;

#[inline]
pub(super) fn is_block_tag(tag: &[u8]) -> bool {
    matches!(
        tag,
        b"h1" | b"h2" | b"h3" | b"h4" | b"h5" | b"h6" | b"title" | b"p" | b"div" | b"section"
            | b"article" | b"header" | b"footer" | b"main" | b"ul" | b"ol" | b"li" | b"table"
            | b"tr" | b"td" | b"th" | b"blockquote" | b"pre" | b"hr" | b"form"
    )
}

pub(super) fn assemble_recon(
    comments: &[u8],
    scripts: &[u8],
    endpoints: &[u8],
    forms: &[u8],
    metas: &[u8],
    links: &[u8],
) -> Vec<u8> {
    let total = comments.len() + scripts.len() + endpoints.len() + forms.len() + metas.len() + links.len();
    if total == 0 {
        return Vec::new();
    }
    let mut out = Vec::with_capacity(total + 192);
    out.extend_from_slice(b"=== RECON ===");
    for (title, body) in [
        (b"COMMENTS" as &[u8], comments),
        (b"SCRIPTS (src)", scripts),
        (b"INLINE ENDPOINTS", endpoints),
        (b"FORMS", forms),
        (b"META", metas),
        (b"LINKS", links),
    ] {
        if body.is_empty() {
            continue;
        }
        out.extend_from_slice(b"\n\n## ");
        out.extend_from_slice(title);
        out.push(b'\n');
        out.extend_from_slice(body);
    }
    out
}

pub(super) fn collapse_markdown_ws(mut b: Vec<u8>) -> Option<Vec<u8>> {
    let mut w = 0usize;
    let mut has_out = false;
    let mut pending_space = false;
    let mut pending_nl = false;
    for r in 0..b.len() {
        let c = b[r];
        match c {
            b' ' | b'\t' => {
                if has_out && !pending_nl {
                    pending_space = true;
                }
            }
            b'\n' => {
                if has_out {
                    pending_nl = true;
                    pending_space = false;
                }
            }
            _ => {
                if pending_nl {
                    b[w] = b'\n';
                    w += 1;
                    pending_nl = false;
                } else if pending_space {
                    b[w] = b' ';
                    w += 1;
                    pending_space = false;
                }
                b[w] = c;
                w += 1;
                has_out = true;
            }
        }
    }
    b.truncate(w);
    let trimmed = trim_go_bytes(&b)?;
    if trimmed.len() == b.len() {
        Some(b)
    } else {
        Some(trimmed.to_vec())
    }
}

#[inline(always)]
pub(super) fn trim_go_bytes(b: &[u8]) -> Option<&[u8]> {
    let mut s = 0usize;
    let mut e = b.len();
    while s < e && matches!(b[s], b' ' | b'\t' | b'\n' | b'\r' | b'\x0c' | b'\x0b') {
        s += 1;
    }
    while e > s && matches!(b[e - 1], b' ' | b'\t' | b'\n' | b'\r' | b'\x0c' | b'\x0b') {
        e -= 1;
    }
    let slice = &b[s..e];
    if !slice.is_empty() && (slice[0] >= 0x80 || slice[slice.len() - 1] >= 0x80) {
        let txt = std::str::from_utf8(slice).ok()?;
        return Some(txt.trim().as_bytes());
    }
    Some(slice)
}

pub(super) fn decode_entities_into(src: &[u8], out: &mut Vec<u8>, nl_to_space: bool) -> bool {
    let has_amp = find_byte_fast(src, 0, b'&') < src.len();
    if !has_amp {
        if !nl_to_space {
            out.extend_from_slice(src);
            return true;
        }
        let mut i = 0;
        while i < src.len() {
            let nl = find_byte_fast(src, i, b'\n');
            out.extend_from_slice(&src[i..nl]);
            if nl < src.len() {
                out.push(b' ');
                i = nl + 1;
            } else {
                break;
            }
        }
        return true;
    }
    let mut i = 0usize;
    let n = src.len();
    while i < n {
        let c = src[i];
        if c == b'\n' && nl_to_space {
            out.push(b' ');
            i += 1;
            continue;
        }
        if c == b'&' {
            if let Some((decoded, consumed)) = try_decode_entity(&src[i..]) {
                out.extend_from_slice(decoded.as_bytes());
                i += consumed;
                continue;
            }
            return false;
        }
        out.push(c);
        i += 1;
    }
    true
}

#[inline]
pub(super) fn try_decode_entity(s: &[u8]) -> Option<(&'static str, usize)> {
    if s.starts_with(b"&amp;") {
        Some(("&", 5))
    } else if s.starts_with(b"&lt;") {
        Some(("<", 4))
    } else if s.starts_with(b"&gt;") {
        Some((">", 4))
    } else if s.starts_with(b"&quot;") {
        Some(("\"", 6))
    } else if s.starts_with(b"&#39;") {
        Some(("'", 5))
    } else if s.starts_with(b"&apos;") {
        Some(("'", 6))
    } else if s.starts_with(b"&nbsp;") {
        Some(("\u{00a0}", 6))
    } else {
        None
    }
}

pub(super) fn append_one_line(dst: &mut Vec<u8>, src: &[u8], max_len: usize) -> Option<()> {
    let start = dst.len();
    let mut in_space = false;
    let mut has_out = false;
    let text = std::str::from_utf8(src).ok()?;
    for ch in text.chars() {
        if ch.is_whitespace() {
            if has_out {
                in_space = true;
            }
            continue;
        }
        if in_space {
            if dst.len() - start >= max_len {
                dst.extend_from_slice("…".as_bytes());
                return Some(());
            }
            dst.push(b' ');
            in_space = false;
        }
        let mut buf = [0u8; 4];
        let enc = ch.encode_utf8(&mut buf);
        if (dst.len() - start) + enc.len() > max_len {
            let rem = max_len.saturating_sub(dst.len() - start);
            if rem > 0 {
                dst.extend_from_slice(&enc.as_bytes()[..rem]);
            }
            dst.extend_from_slice("…".as_bytes());
            return Some(());
        }
        dst.extend_from_slice(enc.as_bytes());
        has_out = true;
    }
    Some(())
}

#[inline]
pub(super) fn get_attr_cow<'a>(attrs: &'a [u8], target: &[u8]) -> Option<Option<Cow<'a, [u8]>>> {
    let n = attrs.len();
    let mut i = 0usize;
    while i < n {
        while i < n && (attrs[i].is_ascii_whitespace() || attrs[i] == b'/') {
            i += 1;
        }
        let ks = i;
        while i < n && !attrs[i].is_ascii_whitespace() && attrs[i] != b'=' && attrs[i] != b'/' {
            i += 1;
        }
        let ke = i;
        while i < n && attrs[i].is_ascii_whitespace() {
            i += 1;
        }
        let mut vs = i;
        let mut ve = i;
        if i < n && attrs[i] == b'=' {
            i += 1;
            while i < n && attrs[i].is_ascii_whitespace() {
                i += 1;
            }
            if i < n && (attrs[i] == b'"' || attrs[i] == b'\'') {
                let q = attrs[i];
                i += 1;
                vs = i;
                while i < n && attrs[i] != q {
                    i += 1;
                }
                ve = i;
                if i < n {
                    i += 1;
                }
            } else {
                vs = i;
                while i < n && !attrs[i].is_ascii_whitespace() {
                    i += 1;
                }
                ve = i;
            }
        }
        if ke == ks {
            return None;
        }
        if ke - ks == target.len() && attrs[ks..ke].eq_ignore_ascii_case(target) {
            let raw = &attrs[vs..ve];
            if find_byte_fast(raw, 0, b'\r') < raw.len() {
                return None;
            }
            if find_byte_fast(raw, 0, b'&') >= raw.len() {
                return Some(Some(Cow::Borrowed(raw)));
            }
            let mut decoded = Vec::with_capacity(raw.len());
            if !decode_entities_into(raw, &mut decoded, false) {
                return None;
            }
            return Some(Some(Cow::Owned(decoded)));
        }
    }
    Some(None)
}

#[inline]
pub(super) fn find_tag_end(src: &[u8], mut i: usize) -> Option<usize> {
    #[derive(Clone, Copy, PartialEq, Eq)]
    enum AttrState {
        WsOrSlash,
        InName,
        AfterName,
        AfterEq,
        Unquoted,
        AfterQuote,
        AfterSlash,
    }
    let n = src.len();
    let mut q: u8 = 0;
    let mut state = AttrState::WsOrSlash;
    while i < n {
        let c = src[i];
        if q != 0 {
            if c == q {
                q = 0;
                state = AttrState::AfterQuote;
            }
            i += 1;
            continue;
        }
        if c == b'>' {
            if state == AttrState::AfterEq {
                return None;
            }
            return Some(i);
        }
        if c == b'<' {
            return None;
        }
        match state {
            AttrState::AfterQuote => {
                if c.is_ascii_whitespace() {
                    state = AttrState::WsOrSlash;
                } else if c == b'/' {
                    if i + 1 >= n || src[i + 1] != b'>' {
                        return None;
                    }
                    state = AttrState::AfterSlash;
                } else {
                    return None;
                }
            }
            AttrState::AfterSlash => {
                return None;
            }
            AttrState::WsOrSlash => {
                if c.is_ascii_whitespace() {
                    // stay
                } else if c == b'/' {
                    if i + 1 >= n || src[i + 1] != b'>' {
                        return None;
                    }
                    state = AttrState::AfterSlash;
                } else if c == b'=' || c == b'"' || c == b'\'' {
                    return None;
                } else {
                    state = AttrState::InName;
                }
            }
            AttrState::InName => {
                if c.is_ascii_whitespace() {
                    state = AttrState::AfterName;
                } else if c == b'=' {
                    state = AttrState::AfterEq;
                } else if c == b'/' {
                    if i + 1 >= n || src[i + 1] != b'>' {
                        return None;
                    }
                    state = AttrState::AfterSlash;
                } else if c == b'"' || c == b'\'' {
                    return None;
                }
            }
            AttrState::AfterName => {
                if c.is_ascii_whitespace() {
                    // stay
                } else if c == b'=' {
                    state = AttrState::AfterEq;
                } else if c == b'/' {
                    if i + 1 >= n || src[i + 1] != b'>' {
                        return None;
                    }
                    state = AttrState::AfterSlash;
                } else if c == b'"' || c == b'\'' {
                    return None;
                } else {
                    state = AttrState::InName;
                }
            }
            AttrState::AfterEq => {
                if c.is_ascii_whitespace() {
                    // stay
                } else if c == b'"' || c == b'\'' {
                    q = c;
                } else if c == b'=' || c == b'/' {
                    return None;
                } else {
                    state = AttrState::Unquoted;
                }
            }
            AttrState::Unquoted => {
                if c.is_ascii_whitespace() {
                    state = AttrState::WsOrSlash;
                } else if c == b'"' || c == b'\'' || c == b'=' || c == b'/' {
                    return None;
                }
            }
        }
        i += 1;
    }
    None
}

#[inline]
pub(super) fn find_byte_fast(src: &[u8], start: usize, needle: u8) -> usize {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if src.len().saturating_sub(start) >= 32 && std::is_x86_feature_detected!("avx2") {
            return unsafe { find_byte_avx2(src, start, needle) };
        }
    }
    let mut i = start;
    while i < src.len() {
        if src[i] == needle {
            return i;
        }
        i += 1;
    }
    src.len()
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
pub(super) unsafe fn find_byte_avx2(src: &[u8], start: usize, needle: u8) -> usize {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let vn = _mm256_set1_epi8(needle as i8);
    let ptr = src.as_ptr();
    let n = src.len();
    let mut i = start;
    while i + 32 <= n {
        let v = _mm256_loadu_si256(ptr.add(i) as *const __m256i);
        let mask = _mm256_movemask_epi8(_mm256_cmpeq_epi8(v, vn)) as u32;
        if mask != 0 {
            return i + mask.trailing_zeros() as usize;
        }
        i += 32;
    }
    while i < n {
        if src[i] == needle {
            return i;
        }
        i += 1;
    }
    n
}

pub(super) fn find_subslice(hay: &[u8], start: usize, pat: &[u8]) -> Option<usize> {
    if pat.is_empty() || start + pat.len() > hay.len() {
        return None;
    }
    let first = pat[0];
    let mut i = start;
    while i + pat.len() <= hay.len() {
        let pos = find_byte_fast(hay, i, first);
        if pos + pat.len() > hay.len() {
            return None;
        }
        if &hay[pos..pos + pat.len()] == pat {
            return Some(pos);
        }
        i = pos + 1;
    }
    None
}

pub(super) fn find_ascii_ci(hay: &[u8], start: usize, pat_lower: &[u8]) -> Option<usize> {
    if pat_lower.is_empty() || start + pat_lower.len() > hay.len() {
        return None;
    }
    let first = pat_lower[0];
    let mut i = start;
    while i + pat_lower.len() <= hay.len() {
        let pos = find_byte_fast(hay, i, first);
        if pos + pat_lower.len() > hay.len() {
            return None;
        }
        if hay[pos..pos + pat_lower.len()].eq_ignore_ascii_case(pat_lower) {
            return Some(pos);
        }
        i = pos + 1;
    }
    None
}
