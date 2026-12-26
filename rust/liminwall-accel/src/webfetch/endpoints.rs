//! AVX2/SSE2 inline JS endpoint scanner + zero-copy single-pass streaming HTML -> Markdown/Recon kernel
//! for `internal/ai/webfetch`.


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

/// Scans `src` for matches identical to Go's `reEndpoint`:
/// `["'` + "`" + `](https?://[^"'` + "`" + `\s]+|/[A-Za-z0-9._~$&'()*+,;=:@%/?#\[\]-]{2,})["'` + "`" + `]`
pub fn scan_endpoints(src: &[u8], max_matches: usize, out: &mut Vec<(u32, u32)>) {
    out.clear();
    if max_matches == 0 || src.len() < 4 {
        return;
    }
    let mut i = 0usize;
    let n = src.len();
    while i + 3 < n && out.len() < max_matches {
        let qpos = find_next_quote(src, i);
        if qpos + 3 >= n {
            break;
        }
        let p = qpos + 1;
        if src[p] == b'h' && p + 7 < n && src[p..].starts_with(b"http") {
            let mut k = p + 4;
            if k < n && src[k] == b's' {
                k += 1;
            }
            if k + 3 < n && &src[k..k + 3] == b"://" {
                k += 3;
                let body_start = k;
                while k < n && !is_quote(src[k]) && !is_re_space(src[k]) {
                    k += 1;
                }
                if k > body_start && k < n && is_quote(src[k]) {
                    out.push((p as u32, (k - p) as u32));
                    i = k + 1;
                    continue;
                }
            }
        }
        if src[p] == b'/' {
            let mut k = p + 1;
            while k < n && REL_PATH_OK[src[k] as usize] {
                k += 1;
            }
            if k < n && is_quote(src[k]) && k - (p + 1) >= 2 {
                out.push((p as u32, (k - p) as u32));
                i = k + 1;
                continue;
            }
            let mut bk = k;
            let mut matched = false;
            while bk > p + 3 {
                bk -= 1;
                if src[bk] == b'\'' {
                    out.push((p as u32, (bk - p) as u32));
                    i = bk + 1;
                    matched = true;
                    break;
                }
            }
            if matched {
                continue;
            }
        }
        i = qpos + 1;
    }
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
unsafe fn find_next_quote_avx2(src: &[u8], start: usize) -> usize {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    let v_dq = _mm256_set1_epi8(b'"' as i8);
    let v_sq = _mm256_set1_epi8(b'\'' as i8);
    let v_bt = _mm256_set1_epi8(b'`' as i8);

    let ptr = src.as_ptr();
    let n = src.len();
    let mut i = start;
    while i + 32 <= n {
        let v = _mm256_loadu_si256(ptr.add(i) as *const __m256i);
        let hit = _mm256_or_si256(
            _mm256_cmpeq_epi8(v, v_dq),
            _mm256_or_si256(_mm256_cmpeq_epi8(v, v_sq), _mm256_cmpeq_epi8(v, v_bt)),
        );
        let mask = _mm256_movemask_epi8(hit) as u32;
        if mask != 0 {
            return i + mask.trailing_zeros() as usize;
        }
        i += 32;
    }
    while i < n {
        if is_quote(src[i]) {
            return i;
        }
        i += 1;
    }
    n
}

#[inline(always)]
fn find_next_quote(src: &[u8], start: usize) -> usize {
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if src.len().saturating_sub(start) >= 32 && std::is_x86_feature_detected!("avx2") {
            return unsafe { find_next_quote_avx2(src, start) };
        }
    }
    let mut i = start;
    while i < src.len() {
        if is_quote(src[i]) {
            return i;
        }
        i += 1;
    }
    src.len()
}
