//! Exact single-pass AVX2/SSE2 + Wu-Manber matcher for `guard.reBlocked`:
//! `(?i)\b(403|forbidden|waf|blocked|rate.?limit|429|captcha|denied)\b`
//!
//! 100% mathematically equivalent to Go RE2 `reBlocked.Match(b)` across arbitrary
//! byte slices (including invalid UTF-8 and multi-byte runes inside `rate.?limit`).

#[inline(always)]
const fn is_word_byte(c: u8) -> bool {
    matches!(c, b'0'..=b'9' | b'A'..=b'Z' | b'a'..=b'z' | b'_')
}

#[inline(always)]
fn eq_ignore_ascii_case(a: &[u8], lit_lower: &[u8]) -> bool {
    if a.len() < lit_lower.len() {
        return false;
    }
    let mut i = 0;
    while i < lit_lower.len() {
        if (a[i] | 0x20) != lit_lower[i] {
            return false;
        }
        i += 1;
    }
    true
}

/// Decodes the byte length of one Go-RE2 UTF-8 rune starting at `b[pos]`.
/// Invalid UTF-8 sequences consume exactly 1 byte (decoded as U+FFFD in Go RE2).
#[inline(always)]
fn utf8_rune_len_go(b: &[u8], pos: usize) -> usize {
    let c0 = b[pos];
    if c0 < 0x80 {
        return 1;
    }
    if (0xC2..=0xDF).contains(&c0) {
        if pos + 1 < b.len() && (b[pos + 1] & 0xC0) == 0x80 {
            return 2;
        }
        return 1;
    }
    if (0xE0..=0xEF).contains(&c0) {
        if pos + 2 < b.len() {
            let c1 = b[pos + 1];
            let c2 = b[pos + 2];
            if (c1 & 0xC0) == 0x80 && (c2 & 0xC0) == 0x80 {
                // Reject overlong (< 0x800) and UTF-16 surrogates (0xD800..0xDFFF)
                if (c0 == 0xE0 && c1 < 0xA0) || (c0 == 0xED && c1 >= 0xA0) {
                    return 1;
                }
                return 3;
            }
        }
        return 1;
    }
    if (0xF0..=0xF4).contains(&c0) {
        if pos + 3 < b.len() {
            let c1 = b[pos + 1];
            let c2 = b[pos + 2];
            let c3 = b[pos + 3];
            if (c1 & 0xC0) == 0x80 && (c2 & 0xC0) == 0x80 && (c3 & 0xC0) == 0x80 {
                if (c0 == 0xF0 && c1 < 0x90) || (c0 == 0xF4 && c1 >= 0x90) {
                    return 1;
                }
                return 4;
            }
        }
        return 1;
    }
    1
}

/// Verifies whether `b` has an exact `reBlocked` match starting at `start = end - 2`.
#[inline(always)]
fn verify_at_end(b: &[u8], end: usize) -> bool {
    let start = end - 2;
    if start > 0 && is_word_byte(b[start - 1]) {
        return false;
    }
    let c0 = b[start];
    let c1 = b[start + 1];
    let c2 = b[end];

    let match_end = match c2 | 0x20 {
        b'f' => {
            // "waf"
            if (c0 | 0x20) == b'w' && (c1 | 0x20) == b'a' {
                start + 3
            } else {
                return false;
            }
        }
        b'r' => {
            // "forbidden"
            if (c0 | 0x20) == b'f'
                && (c1 | 0x20) == b'o'
                && start + 9 <= b.len()
                && eq_ignore_ascii_case(&b[start + 3..start + 9], b"bidden")
            {
                start + 9
            } else {
                return false;
            }
        }
        b'o' => {
            // "blocked" (including Unicode SimpleFold 'k' <-> U+212A Kelvin sign K = E2 84 AA)
            if (c0 | 0x20) != b'b'
                || (c1 | 0x20) != b'l'
                || start + 7 > b.len()
                || (b[start + 3] | 0x20) != b'c'
            {
                return false;
            }
            if (b[start + 4] | 0x20) == b'k'
                && (b[start + 5] | 0x20) == b'e'
                && (b[start + 6] | 0x20) == b'd'
            {
                start + 7
            } else if start + 9 <= b.len()
                && b[start + 4] == 0xE2
                && b[start + 5] == 0x84
                && b[start + 6] == 0xAA
                && (b[start + 7] | 0x20) == b'e'
                && (b[start + 8] | 0x20) == b'd'
            {
                start + 9
            } else {
                return false;
            }
        }
        b'p' => {
            // "captcha"
            if (c0 | 0x20) == b'c'
                && (c1 | 0x20) == b'a'
                && start + 7 <= b.len()
                && eq_ignore_ascii_case(&b[start + 3..start + 7], b"tcha")
            {
                start + 7
            } else {
                return false;
            }
        }
        b'n' => {
            // "denied"
            if (c0 | 0x20) == b'd'
                && (c1 | 0x20) == b'e'
                && start + 6 <= b.len()
                && eq_ignore_ascii_case(&b[start + 3..start + 6], b"ied")
            {
                start + 6
            } else {
                return false;
            }
        }
        b't' => {
            // "rate.?limit" (dot matches any single UTF-8 rune except '\n')
            if (c0 | 0x20) != b'r' || (c1 | 0x20) != b'a' || start + 9 > b.len() {
                return false;
            }
            if (b[start + 3] | 0x20) != b'e' {
                return false;
            }
            // Branch 1: zero-char separator ("ratelimit")
            if start + 9 <= b.len()
                && eq_ignore_ascii_case(&b[start + 4..start + 9], b"limit")
                && (start + 9 == b.len() || !is_word_byte(b[start + 9]))
            {
                return true;
            }
            // Branch 2: 1 non-'\n' UTF-8 rune separator ("rate<ch>limit")
            let sep_pos = start + 4;
            if sep_pos < b.len() && b[sep_pos] != b'\n' {
                let rlen = utf8_rune_len_go(b, sep_pos);
                let lim_pos = sep_pos + rlen;
                if lim_pos + 5 <= b.len()
                    && eq_ignore_ascii_case(&b[lim_pos..lim_pos + 5], b"limit")
                    && (lim_pos + 5 == b.len() || !is_word_byte(b[lim_pos + 5]))
                {
                    return true;
                }
            }
            return false;
        }
        _ => {
            // "403" | "429"
            if c0 == b'4' && ((c1 == b'0' && c2 == b'3') || (c1 == b'2' && c2 == b'9')) {
                start + 3
            } else {
                return false;
            }
        }
    };

    match_end == b.len() || !is_word_byte(b[match_end])
}

const BLOCKED_SHIFT: [u8; 256] = {
    let mut t = [3u8; 256];
    let pats: [&[u8; 3]; 8] = [
        b"403", b"429", b"waf", b"for", b"blo", b"rat", b"cap", b"den",
    ];
    let mut p = 0;
    while p < 8 {
        let pat = pats[p];
        let mut j = 0;
        while j < 3 {
            let c = pat[j];
            let shift = (2 - j) as u8;
            if shift < t[c as usize] {
                t[c as usize] = shift;
            }
            if c >= b'a' && c <= b'z' {
                let u = c - (b'a' - b'A');
                if shift < t[u as usize] {
                    t[u as usize] = shift;
                }
            }
            j += 1;
        }
        p += 1;
    }
    t
};

#[inline]
pub fn is_blocked_scalar(b: &[u8]) -> bool {
    let mut end = 2usize;
    while end < b.len() {
        let s = BLOCKED_SHIFT[b[end] as usize] as usize;
        if s > 0 {
            end += s;
            continue;
        }
        if verify_at_end(b, end) {
            return true;
        }
        end += 1;
    }
    false
}

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
const fn build_nibble_luts(bytes: [u8; 8]) -> ([u8; 16], [u8; 16]) {
    let mut lo = [0u8; 16];
    let mut hi = [0u8; 16];
    let mut k = 0;
    while k < 8 {
        let b = bytes[k];
        let bit = 1u8 << k;
        lo[(b & 0x0F) as usize] |= bit;
        hi[(b >> 4) as usize] |= bit;
        k += 1;
    }
    (lo, hi)
}

// 8 exact 3-byte prefixes (all case-folded via `| 0x20`, which leaves ASCII digits unchanged):
//   0: "403", 1: "429", 2: "waf", 3: "for", 4: "blo", 5: "rat", 6: "cap", 7: "den"
#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
const LUT_P0: ([u8; 16], [u8; 16]) =
    build_nibble_luts([b'4', b'4', b'w', b'f', b'b', b'r', b'c', b'd']);
#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
const LUT_P1: ([u8; 16], [u8; 16]) =
    build_nibble_luts([b'0', b'2', b'a', b'o', b'l', b'a', b'a', b'e']);
#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
const LUT_P2: ([u8; 16], [u8; 16]) =
    build_nibble_luts([b'3', b'9', b'f', b'r', b'o', b't', b'p', b'n']);

#[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
#[target_feature(enable = "avx2")]
unsafe fn is_blocked_avx2(b: &[u8]) -> bool {
    #[cfg(target_arch = "x86")]
    use std::arch::x86::*;
    #[cfg(target_arch = "x86_64")]
    use std::arch::x86_64::*;

    // Exact 3-byte vpshufb nibble-LUT filter across all 8 branches:
    // lane bit k is 1 iff (b[end-2]|0x20, b[end-1]|0x20, b[end]|0x20) matches branch k's 3-byte prefix.
    // Non-ASCII bytes have high nibble 8..15 where lut_hi is 0, so they never false-trigger.
    let v_bit5 = _mm256_set1_epi8(0x20);
    let v_0f = _mm256_set1_epi8(0x0F);
    let v_zero = _mm256_setzero_si256();

    let p0_lo = _mm256_broadcastsi128_si256(_mm_loadu_si128(LUT_P0.0.as_ptr() as *const __m128i));
    let p0_hi = _mm256_broadcastsi128_si256(_mm_loadu_si128(LUT_P0.1.as_ptr() as *const __m128i));
    let p1_lo = _mm256_broadcastsi128_si256(_mm_loadu_si128(LUT_P1.0.as_ptr() as *const __m128i));
    let p1_hi = _mm256_broadcastsi128_si256(_mm_loadu_si128(LUT_P1.1.as_ptr() as *const __m128i));
    let p2_lo = _mm256_broadcastsi128_si256(_mm_loadu_si128(LUT_P2.0.as_ptr() as *const __m128i));
    let p2_hi = _mm256_broadcastsi128_si256(_mm_loadu_si128(LUT_P2.1.as_ptr() as *const __m128i));

    let len = b.len();
    let ptr = b.as_ptr();
    let mut end = 2usize;

    while end + 32 <= len {
        // Two-stage exact 3-byte vpshufb nibble-LUT filter:
        // Stage 1 checks the 2-byte prefix (b[end-2], b[end-1]) against
        // {"40","42","wa","fo","bl","ra","ca","de"} — far rarer in English prose/logs
        // than suffix pairs like "or","at","en". Only chunks with a Stage-1 hit load
        // b[end] and intersect with Stage 2 (exact 3-byte prefix match).
        let v0 = _mm256_or_si256(
            _mm256_loadu_si256(ptr.add(end - 2) as *const __m256i),
            v_bit5,
        );
        let v1 = _mm256_or_si256(
            _mm256_loadu_si256(ptr.add(end - 1) as *const __m256i),
            v_bit5,
        );

        let m0 = _mm256_and_si256(
            _mm256_shuffle_epi8(p0_lo, _mm256_and_si256(v0, v_0f)),
            _mm256_shuffle_epi8(p0_hi, _mm256_and_si256(_mm256_srli_epi16(v0, 4), v_0f)),
        );
        let m1 = _mm256_and_si256(
            _mm256_shuffle_epi8(p1_lo, _mm256_and_si256(v1, v_0f)),
            _mm256_shuffle_epi8(p1_hi, _mm256_and_si256(_mm256_srli_epi16(v1, 4), v_0f)),
        );
        let m01 = _mm256_and_si256(m0, m1);

        if _mm256_testz_si256(m01, m01) == 0 {
            let v2 = _mm256_or_si256(_mm256_loadu_si256(ptr.add(end) as *const __m256i), v_bit5);
            let m2 = _mm256_and_si256(
                _mm256_shuffle_epi8(p2_lo, _mm256_and_si256(v2, v_0f)),
                _mm256_shuffle_epi8(p2_hi, _mm256_and_si256(_mm256_srli_epi16(v2, 4), v_0f)),
            );
            let hit = _mm256_and_si256(m01, m2);
            if _mm256_testz_si256(hit, hit) == 0 {
                let eq0 = _mm256_cmpeq_epi8(hit, v_zero);
                let mut mask = !(_mm256_movemask_epi8(eq0) as u32);
                while mask != 0 {
                    let bit = mask.trailing_zeros() as usize;
                    if verify_at_end(b, end + bit) {
                        return true;
                    }
                    mask &= mask - 1;
                }
            }
        }
        end += 32;
    }

    // Scalar tail for remaining < 32 bytes
    while end < len {
        let s = BLOCKED_SHIFT[b[end] as usize] as usize;
        if s > 0 {
            end += s;
            continue;
        }
        if verify_at_end(b, end) {
            return true;
        }
        end += 1;
    }
    false
}

/// Top-level entry point: dispatches to AVX2 2-byte vectorized scan for inputs >= 34 bytes.
#[inline]
pub fn is_blocked(b: &[u8]) -> bool {
    if b.len() < 3 {
        return false;
    }
    #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
    {
        if b.len() >= 34 && std::is_x86_feature_detected!("avx2") {
            // SAFETY: AVX2 availability checked at runtime above.
            return unsafe { is_blocked_avx2(b) };
        }
    }
    is_blocked_scalar(b)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guard_exact_cases() {
        let pos: [&[u8]; 15] = [
            b"403",
            b"HTTP/1.1 403 Forbidden",
            b"429 Too Many Requests",
            b"WAF triggered",
            b"Access DENIED!",
            b"blocked by firewall",
            "bloc\u{212a}ed by firewall".as_bytes(),
            "BLOC\u{212a}ED".as_bytes(),
            b"CAPTCHA required",
            b"ratelimit",
            b"rate-limit",
            b"rate limit",
            b"rate_limit",
            "rateあlimit".as_bytes(),
            b"rate\xfflimit",
        ];
        for s in pos {
            assert!(is_blocked(s), "should match: {:?}", s);
            assert!(is_blocked_scalar(s), "scalar should match: {:?}", s);
        }
        let neg = [
            "",
            "ok",
            "1403",
            "4030",
            "mywaf",
            "waffle",
            "forbidden1",
            "rate\nlimit",
            "rate--limit",
            "unblocked",
            "recaptured",
        ];
        for s in neg {
            assert!(!is_blocked(s.as_bytes()), "should not match: {:?}", s);
            assert!(
                !is_blocked_scalar(s.as_bytes()),
                "scalar should not match: {:?}",
                s
            );
        }
    }

    #[test]
    fn guard_avx2_matches_scalar_on_large_tail_hit() {
        let mut buf = vec![b'x'; 65536];
        assert!(!is_blocked(&buf));
        buf[65500..65510].copy_from_slice(b" 403 error");
        assert!(is_blocked(&buf));
        assert!(is_blocked_scalar(&buf));
    }

    #[test]
    fn guard_avx2_matches_scalar_across_offsets_and_english_logs() {
        let log_base = b"INFO 2026-12-27 request completed for endpoint /api/v1/orders at host local-node: open data format content-length=2048 ok ";
        assert!(!is_blocked(log_base));
        assert!(!is_blocked_scalar(log_base));

        let needles: [&[u8]; 10] = [
            b"403",
            b"429",
            b"WaF",
            b"FoRbIdDeN",
            b"BlOcKeD",
            "bloc\u{212a}ed".as_bytes(),
            b"RaTe-LiMiT",
            b"rate\xe3\x81\x82limit",
            b"CaPtChA",
            b"DeNiEd",
        ];
        for needle in needles {
            for off in 0..70 {
                let mut buf = vec![b' '; 160];
                buf[..log_base.len().min(off)]
                    .copy_from_slice(&log_base[..log_base.len().min(off)]);
                if off > 0 {
                    buf[off - 1] = b' ';
                }
                buf[off..off + needle.len()].copy_from_slice(needle);
                buf[off + needle.len()] = b' ';
                assert_eq!(
                    is_blocked(&buf),
                    is_blocked_scalar(&buf),
                    "mismatch for {:?} at offset {}",
                    needle,
                    off
                );
                assert!(
                    is_blocked(&buf),
                    "expected match for {:?} at {}",
                    needle,
                    off
                );
            }
        }
    }
}
