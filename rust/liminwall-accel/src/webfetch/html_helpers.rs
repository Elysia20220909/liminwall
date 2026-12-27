use std::borrow::Cow;
use std::collections::HashSet;
use std::hash::{BuildHasherDefault, Hasher};

use super::entities::decode_entities_with_amp;
use super::tags::RawAttrSpan;

/// Fast zero-dependency multiplicative hasher (FxHash) for short byte slices.
#[derive(Default)]
pub(super) struct FxHasher {
    hash: u64,
}

impl Hasher for FxHasher {
    #[inline(always)]
    fn finish(&self) -> u64 {
        self.hash ^ (self.hash >> 32)
    }

    #[inline(always)]
    fn write(&mut self, mut bytes: &[u8]) {
        const K: u64 = 0x517cc1b727220a95;
        let mut h = self.hash;
        while bytes.len() >= 8 {
            let chunk = u64::from_le_bytes(bytes[..8].try_into().unwrap());
            h = (h.rotate_left(5) ^ chunk).wrapping_mul(K);
            bytes = &bytes[8..];
        }
        if bytes.len() >= 4 {
            let chunk = u32::from_le_bytes(bytes[..4].try_into().unwrap()) as u64;
            h = (h.rotate_left(5) ^ chunk).wrapping_mul(K);
            bytes = &bytes[4..];
        }
        for &b in bytes {
            h = (h.rotate_left(5) ^ (b as u64)).wrapping_mul(K);
        }
        self.hash = h;
    }

    #[inline(always)]
    fn write_usize(&mut self, i: usize) {
        const K: u64 = 0x517cc1b727220a95;
        self.hash = (self.hash.rotate_left(5) ^ (i as u64)).wrapping_mul(K);
    }

    #[inline(always)]
    fn write_u8(&mut self, i: u8) {
        const K: u64 = 0x517cc1b727220a95;
        self.hash = (self.hash.rotate_left(5) ^ (i as u64)).wrapping_mul(K);
    }
}

pub(super) type FxHashSet<T> = HashSet<T, BuildHasherDefault<FxHasher>>;

pub(super) fn assemble_recon(
    comments: &[u8],
    scripts: &[u8],
    endpoints: &[u8],
    forms: &[u8],
    metas: &[u8],
    links: &[u8],
) -> Vec<u8> {
    let total =
        comments.len() + scripts.len() + endpoints.len() + forms.len() + metas.len() + links.len();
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

#[cold]
#[inline(never)]
fn decode_attr_slow<'a>(raw: &'a [u8]) -> Option<Option<Cow<'a, [u8]>>> {
    let mut decoded = Vec::with_capacity(raw.len());
    if !decode_entities_with_amp(raw, &mut decoded, false, true) {
        return None;
    }
    Some(Some(Cow::Owned(decoded)))
}

#[inline(always)]
pub(super) fn decode_attr_span_scalar<'a>(
    src: &'a [u8],
    sp: RawAttrSpan,
    has_amp: bool,
) -> Option<Option<Cow<'a, [u8]>>> {
    if !sp.is_found() {
        return Some(None);
    }
    let raw = &src[sp.start as usize..sp.end as usize];
    if !has_amp || find_byte_scalar(raw, 0, b'&') >= raw.len() {
        return Some(Some(Cow::Borrowed(raw)));
    }
    decode_attr_slow(raw)
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
#[inline]
pub(super) unsafe fn decode_attr_span_avx2<'a>(
    src: &'a [u8],
    sp: RawAttrSpan,
    has_amp: bool,
) -> Option<Option<Cow<'a, [u8]>>> {
    if !sp.is_found() {
        return Some(None);
    }
    let raw = &src[sp.start as usize..sp.end as usize];
    if !has_amp || find_byte_avx2(raw, 0, b'&') >= raw.len() {
        return Some(Some(Cow::Borrowed(raw)));
    }
    decode_attr_slow(raw)
}

#[inline(always)]
pub(super) fn decode_text_into_scalar(
    txt: &[u8],
    out: &mut Vec<u8>,
    nl_to_space: bool,
    has_amp: bool,
) -> bool {
    let need_amp = has_amp && find_byte_scalar(txt, 0, b'&') < txt.len();
    if !need_amp {
        if !nl_to_space {
            out.extend_from_slice(txt);
            return true;
        }
        let mut i = 0usize;
        while i < txt.len() {
            let nl = find_byte_scalar(txt, i, b'\n');
            out.extend_from_slice(&txt[i..nl]);
            if nl < txt.len() {
                out.push(b' ');
                i = nl + 1;
            } else {
                break;
            }
        }
        return true;
    }
    decode_entities_with_amp(txt, out, nl_to_space, false)
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
#[inline]
pub(super) unsafe fn decode_text_into_avx2(
    txt: &[u8],
    out: &mut Vec<u8>,
    nl_to_space: bool,
    has_amp: bool,
) -> bool {
    let need_amp = has_amp && find_byte_avx2(txt, 0, b'&') < txt.len();
    if !need_amp {
        if !nl_to_space {
            out.extend_from_slice(txt);
            return true;
        }
        let mut i = 0usize;
        while i < txt.len() {
            let nl = find_byte_avx2(txt, i, b'\n');
            out.extend_from_slice(&txt[i..nl]);
            if nl < txt.len() {
                out.push(b' ');
                i = nl + 1;
            } else {
                break;
            }
        }
        return true;
    }
    decode_entities_with_amp(txt, out, nl_to_space, false)
}

#[inline(always)]
pub(super) fn prescan_flags_scalar(src: &[u8]) -> (bool, bool, bool) {
    let mut has_cr = false;
    let mut has_amp = false;
    for &b in src {
        if b == 0 {
            return (true, false, false);
        }
        if b == b'\r' {
            has_cr = true;
        } else if b == b'&' {
            has_amp = true;
        }
    }
    (false, has_cr, has_amp)
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
#[inline]
pub(super) unsafe fn prescan_flags_avx2(src: &[u8]) -> (bool, bool, bool) {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let v_nul = _mm256_setzero_si256();
    let v_cr = _mm256_set1_epi8(b'\r' as i8);
    let v_amp = _mm256_set1_epi8(b'&' as i8);
    let mut acc_cr = _mm256_setzero_si256();
    let mut acc_amp = _mm256_setzero_si256();

    let ptr = src.as_ptr();
    let n = src.len();
    let mut i = 0usize;
    while i + 32 <= n {
        let v = _mm256_loadu_si256(ptr.add(i) as *const __m256i);
        let eq_nul = _mm256_cmpeq_epi8(v, v_nul);
        if _mm256_testz_si256(eq_nul, eq_nul) == 0 {
            return (true, false, false);
        }
        acc_cr = _mm256_or_si256(acc_cr, _mm256_cmpeq_epi8(v, v_cr));
        acc_amp = _mm256_or_si256(acc_amp, _mm256_cmpeq_epi8(v, v_amp));
        i += 32;
    }
    let mut has_cr = _mm256_testz_si256(acc_cr, acc_cr) == 0;
    let mut has_amp = _mm256_testz_si256(acc_amp, acc_amp) == 0;
    while i < n {
        let b = src[i];
        if b == 0 {
            return (true, false, false);
        }
        if b == b'\r' {
            has_cr = true;
        } else if b == b'&' {
            has_amp = true;
        }
        i += 1;
    }
    (false, has_cr, has_amp)
}

#[inline]
pub(super) fn normalize_cr_scalar(src: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(src.len());
    let n = src.len();
    let mut i = 0usize;
    while i < n {
        let cr = find_byte_scalar(src, i, b'\r');
        out.extend_from_slice(&src[i..cr]);
        if cr >= n {
            break;
        }
        out.push(b'\n');
        i = if cr + 1 < n && src[cr + 1] == b'\n' {
            cr + 2
        } else {
            cr + 1
        };
    }
    out
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
#[inline]
pub(super) unsafe fn normalize_cr_avx2(src: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(src.len());
    let n = src.len();
    let mut i = 0usize;
    while i < n {
        let cr = find_byte_avx2(src, i, b'\r');
        out.extend_from_slice(&src[i..cr]);
        if cr >= n {
            break;
        }
        out.push(b'\n');
        i = if cr + 1 < n && src[cr + 1] == b'\n' {
            cr + 2
        } else {
            cr + 1
        };
    }
    out
}

#[inline(always)]
pub(super) fn find_byte_scalar(src: &[u8], mut i: usize, needle: u8) -> usize {
    let n = src.len();
    while i < n {
        if src[i] == needle {
            return i;
        }
        i += 1;
    }
    n
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
#[inline]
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
        if *ptr.add(i) == needle {
            return i;
        }
        i += 1;
    }
    n
}

#[inline(always)]
pub(super) fn find_subslice_scalar(hay: &[u8], start: usize, pat: &[u8]) -> Option<usize> {
    if pat.is_empty() || start + pat.len() > hay.len() {
        return None;
    }
    let first = pat[0];
    let mut i = start;
    while i + pat.len() <= hay.len() {
        let pos = find_byte_scalar(hay, i, first);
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

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
#[inline]
pub(super) unsafe fn find_subslice_avx2(hay: &[u8], start: usize, pat: &[u8]) -> Option<usize> {
    if pat.is_empty() || start + pat.len() > hay.len() {
        return None;
    }
    let first = pat[0];
    let mut i = start;
    while i + pat.len() <= hay.len() {
        let pos = find_byte_avx2(hay, i, first);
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

#[inline(always)]
pub(super) fn find_ascii_ci_scalar(hay: &[u8], start: usize, pat_lower: &[u8]) -> Option<usize> {
    if pat_lower.is_empty() || start + pat_lower.len() > hay.len() {
        return None;
    }
    let first = pat_lower[0];
    let mut i = start;
    while i + pat_lower.len() <= hay.len() {
        let pos = find_byte_scalar(hay, i, first);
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

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
#[inline]
pub(super) unsafe fn find_ascii_ci_avx2(
    hay: &[u8],
    start: usize,
    pat_lower: &[u8],
) -> Option<usize> {
    if pat_lower.is_empty() || start + pat_lower.len() > hay.len() {
        return None;
    }
    let first = pat_lower[0];
    let mut i = start;
    while i + pat_lower.len() <= hay.len() {
        let pos = find_byte_avx2(hay, i, first);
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
