//! AVX2/SSE2 inline JS endpoint scanner for `internal/ai/webfetch`.

const REL_PATH_OK: [bool; 256] = {
    let mut t = [false; 256];
    let mut i = 0usize;
    while i < 256 {
        let c = i as u8;
        t[i] = matches!(
            c,
            b'A'..=b'Z'
                | b'a'..=b'z'
                | b'0'..=b'9'
                | b'.'
                | b'_'
                | b'~'
                | b'$'
                | b'&'
                | b'\''
                | b'('
                | b')'
                | b'*'
                | b'+'
                | b','
                | b';'
                | b'='
                | b':'
                | b'@'
                | b'%'
                | b'/'
                | b'?'
                | b'#'
                | b'['
                | b']'
                | b'-'
        );
        i += 1;
    }
    t
};

#[inline(always)]
fn is_quote(c: u8) -> bool {
    c == b'"' || c == b'\'' || c == b'`'
}

#[inline(always)]
fn is_re_space(c: u8) -> bool {
    matches!(c, b' ' | b'\t' | b'\n' | b'\r' | 0x0c)
}

pub(super) trait EndpointSink {
    fn push(&mut self, start: u32, len: u32);
    fn is_full(&self) -> bool;
}

struct VecSink<'a> {
    out: &'a mut Vec<(u32, u32)>,
    max: usize,
}

impl EndpointSink for VecSink<'_> {
    #[inline(always)]
    fn push(&mut self, start: u32, len: u32) {
        self.out.push((start, len));
    }

    #[inline(always)]
    fn is_full(&self) -> bool {
        self.out.len() >= self.max
    }
}

struct SliceSink<'a> {
    starts: &'a mut [u32],
    lens: &'a mut [u32],
    count: usize,
    max: usize,
}

impl EndpointSink for SliceSink<'_> {
    #[inline(always)]
    fn push(&mut self, start: u32, len: u32) {
        self.starts[self.count] = start;
        self.lens[self.count] = len;
        self.count += 1;
    }

    #[inline(always)]
    fn is_full(&self) -> bool {
        self.count >= self.max
    }
}

/// Verifies whether `src[qpos]` (known quote) followed by `src[qpos + 1]` (`'h'` or `'/'`)
/// forms an exact `reEndpoint` match. Returns `Some((start, len, next_pos))`.
#[inline(always)]
fn try_match_at(src: &[u8], qpos: usize) -> Option<(u32, u32, usize)> {
    let n = src.len();
    if qpos + 3 >= n {
        return None;
    }
    let p = qpos + 1;
    let c = src[p];
    if c == b'h' {
        if p + 7 < n && src[p + 1] == b't' && src[p + 2] == b't' && src[p + 3] == b'p' {
            let mut k = p + 4;
            if k < n && src[k] == b's' {
                k += 1;
            }
            if k + 3 < n && src[k] == b':' && src[k + 1] == b'/' && src[k + 2] == b'/' {
                k += 3;
                let body_start = k;
                while k < n && !is_quote(src[k]) && !is_re_space(src[k]) {
                    k += 1;
                }
                if k > body_start && k < n && is_quote(src[k]) {
                    return Some((p as u32, (k - p) as u32, k + 1));
                }
            }
        }
        return None;
    }
    if c == b'/' {
        let mut k = p + 1;
        while k < n && REL_PATH_OK[src[k] as usize] {
            k += 1;
        }
        if k < n && is_quote(src[k]) && k - (p + 1) >= 2 {
            return Some((p as u32, (k - p) as u32, k + 1));
        }
        let mut bk = k;
        while bk > p + 3 {
            bk -= 1;
            if src[bk] == b'\'' {
                return Some((p as u32, (bk - p) as u32, bk + 1));
            }
        }
    }
    None
}

#[inline]
fn scan_endpoints_scalar_from<S: EndpointSink>(src: &[u8], mut i: usize, sink: &mut S) {
    let n = src.len();
    while i + 3 < n && !sink.is_full() {
        let c = src[i];
        if is_quote(c) {
            let nxt = src[i + 1];
            if nxt == b'h' || nxt == b'/' {
                if let Some((st, ln, next_i)) = try_match_at(src, i) {
                    sink.push(st, ln);
                    i = next_i;
                    continue;
                }
            }
        }
        i += 1;
    }
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
unsafe fn scan_endpoints_avx2<S: EndpointSink>(src: &[u8], sink: &mut S) {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let n = src.len();
    let ptr = src.as_ptr();
    let v_dq = _mm256_set1_epi8(b'"' as i8);
    let v_sq = _mm256_set1_epi8(b'\'' as i8);
    let v_bt = _mm256_set1_epi8(b'`' as i8);
    let v_h = _mm256_set1_epi8(b'h' as i8);
    let v_sl = _mm256_set1_epi8(b'/' as i8);

    let mut i = 0usize;
    while i + 33 <= n && !sink.is_full() {
        // Fast 64-byte unrolled skip when no quotes exist in either 32-byte chunk.
        while i + 65 <= n {
            let va = _mm256_loadu_si256(ptr.add(i) as *const __m256i);
            let qa = _mm256_or_si256(
                _mm256_cmpeq_epi8(va, v_dq),
                _mm256_or_si256(_mm256_cmpeq_epi8(va, v_sq), _mm256_cmpeq_epi8(va, v_bt)),
            );
            let vb = _mm256_loadu_si256(ptr.add(i + 32) as *const __m256i);
            let qb = _mm256_or_si256(
                _mm256_cmpeq_epi8(vb, v_dq),
                _mm256_or_si256(_mm256_cmpeq_epi8(vb, v_sq), _mm256_cmpeq_epi8(vb, v_bt)),
            );
            let qab = _mm256_or_si256(qa, qb);
            if _mm256_testz_si256(qab, qab) == 0 {
                if _mm256_testz_si256(qa, qa) != 0 {
                    i += 32;
                }
                break;
            }
            i += 64;
        }
        if i + 33 > n {
            break;
        }
        let v0 = _mm256_loadu_si256(ptr.add(i) as *const __m256i);
        let q = _mm256_or_si256(
            _mm256_cmpeq_epi8(v0, v_dq),
            _mm256_or_si256(_mm256_cmpeq_epi8(v0, v_sq), _mm256_cmpeq_epi8(v0, v_bt)),
        );
        if _mm256_testz_si256(q, q) != 0 {
            i += 32;
            continue;
        }
        // Only load v1 when a quote is present in this chunk, then apply 2-byte mask
        // quote(v0) & (v1 == 'h' | v1 == '/') and drain all candidates in one loop.
        let v1 = _mm256_loadu_si256(ptr.add(i + 1) as *const __m256i);
        let nxt = _mm256_or_si256(_mm256_cmpeq_epi8(v1, v_h), _mm256_cmpeq_epi8(v1, v_sl));
        let mut mask = _mm256_movemask_epi8(_mm256_and_si256(q, nxt)) as u32;
        if mask == 0 {
            i += 32;
            continue;
        }
        let mut jumped = false;
        while mask != 0 {
            let bit = mask.trailing_zeros() as usize;
            let qpos = i + bit;
            if let Some((st, ln, next_i)) = try_match_at(src, qpos) {
                sink.push(st, ln);
                if sink.is_full() {
                    return;
                }
                if next_i >= i + 32 {
                    i = next_i;
                    jumped = true;
                    break;
                }
                let shift = next_i - i;
                mask &= !((1u32 << shift) - 1);
                continue;
            }
            mask &= mask - 1;
        }
        if !jumped {
            i += 32;
        }
    }

    if !sink.is_full() {
        scan_endpoints_scalar_from(src, i, sink);
    }
}

#[inline]
pub(super) fn scan_endpoints_vec_scalar(src: &[u8], max_matches: usize, out: &mut Vec<(u32, u32)>) {
    out.clear();
    if max_matches == 0 || src.len() < 4 {
        return;
    }
    let mut sink = VecSink {
        out,
        max: max_matches,
    };
    scan_endpoints_scalar_from(src, 0, &mut sink);
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
pub(super) unsafe fn scan_endpoints_vec_avx2(
    src: &[u8],
    max_matches: usize,
    out: &mut Vec<(u32, u32)>,
) {
    out.clear();
    if max_matches == 0 || src.len() < 4 {
        return;
    }
    let mut sink = VecSink {
        out,
        max: max_matches,
    };
    if src.len() >= 33 {
        scan_endpoints_avx2(src, &mut sink);
    } else {
        scan_endpoints_scalar_from(src, 0, &mut sink);
    }
}

/// Scans `src` for matches identical to Go's `reEndpoint` directly into caller slices
/// without intermediate heap allocation.
pub fn scan_endpoints_slices(src: &[u8], out_starts: &mut [u32], out_lens: &mut [u32]) -> usize {
    let max_matches = out_starts.len().min(out_lens.len());
    if max_matches == 0 || src.len() < 4 {
        return 0;
    }
    let mut sink = SliceSink {
        starts: out_starts,
        lens: out_lens,
        count: 0,
        max: max_matches,
    };
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if src.len() >= 33 && std::is_x86_feature_detected!("avx2") {
            unsafe { scan_endpoints_avx2(src, &mut sink) };
            return sink.count;
        }
    }
    scan_endpoints_scalar_from(src, 0, &mut sink);
    sink.count
}

/// Scans `src` for matches identical to Go's `reEndpoint`:
/// `["'` + "`" + `](https?://[^"'` + "`" + `\s]+|/[A-Za-z0-9._~$&'()*+,;=:@%/?#\[\]-]{2,})["'` + "`" + `]`
pub fn scan_endpoints(src: &[u8], max_matches: usize, out: &mut Vec<(u32, u32)>) {
    out.clear();
    if max_matches == 0 || src.len() < 4 {
        return;
    }
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if src.len() >= 33 && std::is_x86_feature_detected!("avx2") {
            unsafe { scan_endpoints_vec_avx2(src, max_matches, out) };
            return;
        }
    }
    scan_endpoints_vec_scalar(src, max_matches, out);
}
