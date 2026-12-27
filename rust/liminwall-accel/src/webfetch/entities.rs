//! HTML5 entity & numeric character reference decoder for the streaming webfetch parser.
//!
//! Covers numeric character references (`&#...;`, `&#x...;` including HTML5 Windows-1252
//! replacements for `0x80..=0x9F` and `U+FFFD` for NUL/surrogates/out-of-range), common
//! named entities, and guaranteed-literal bare `&` (including URL query params like
//! `href="/q?a=1&b=2&page=3"`). Any ambiguous or uncommon named reference returns `false`
//! so the caller safely falls back to the HTML5 DOM parser without divergence.

const WIN1252_REPLACEMENT: [u16; 32] = [
    0x20AC, 0x0081, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039,
    0x0152, 0x008D, 0x017D, 0x008F, 0x0090, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014,
    0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x009D, 0x017E, 0x0178,
];

#[inline]
fn lookup_named_entity(name: &[u8]) -> Option<&'static str> {
    match name {
        b"amp" | b"AMP" => Some("&"),
        b"lt" | b"LT" => Some("<"),
        b"gt" | b"GT" => Some(">"),
        b"quot" | b"QUOT" => Some("\""),
        b"apos" => Some("'"),
        b"nbsp" => Some("\u{00A0}"),
        b"copy" | b"COPY" => Some("\u{00A9}"),
        b"reg" | b"REG" => Some("\u{00AE}"),
        b"trade" | b"TRADE" => Some("\u{2122}"),
        b"mdash" => Some("\u{2014}"),
        b"ndash" => Some("\u{2013}"),
        b"hellip" => Some("\u{2026}"),
        b"lsquo" => Some("\u{2018}"),
        b"rsquo" => Some("\u{2019}"),
        b"ldquo" => Some("\u{201C}"),
        b"rdquo" => Some("\u{201D}"),
        b"laquo" => Some("\u{00AB}"),
        b"raquo" => Some("\u{00BB}"),
        b"lsaquo" => Some("\u{2039}"),
        b"rsaquo" => Some("\u{203A}"),
        b"bull" => Some("\u{2022}"),
        b"middot" => Some("\u{00B7}"),
        b"times" => Some("\u{00D7}"),
        b"divide" => Some("\u{00F7}"),
        b"plusmn" => Some("\u{00B1}"),
        b"deg" => Some("\u{00B0}"),
        b"sect" => Some("\u{00A7}"),
        b"para" => Some("\u{00B6}"),
        b"euro" => Some("\u{20AC}"),
        b"pound" => Some("\u{00A3}"),
        b"yen" => Some("\u{00A5}"),
        b"cent" => Some("\u{00A2}"),
        b"rarr" => Some("\u{2192}"),
        b"larr" => Some("\u{2190}"),
        b"uarr" => Some("\u{2191}"),
        b"darr" => Some("\u{2193}"),
        b"harr" => Some("\u{2194}"),
        b"ensp" => Some("\u{2002}"),
        b"emsp" => Some("\u{2003}"),
        b"thinsp" => Some("\u{2009}"),
        b"zwj" => Some("\u{200D}"),
        b"zwnj" => Some("\u{200C}"),
        b"shy" => Some("\u{00AD}"),
        b"frac12" => Some("\u{00BD}"),
        b"frac14" => Some("\u{00BC}"),
        b"frac34" => Some("\u{00BE}"),
        b"ne" => Some("\u{2260}"),
        b"le" => Some("\u{2264}"),
        b"ge" => Some("\u{2265}"),
        b"infin" => Some("\u{221E}"),
        _ => None,
    }
}

#[inline]
fn decode_numeric_ref(body: &[u8]) -> Option<char> {
    if body.len() < 2 || body[0] != b'#' {
        return None;
    }
    let mut val: u32 = 0;
    if body[1] == b'x' || body[1] == b'X' {
        if body.len() < 3 {
            return None;
        }
        for &b in &body[2..] {
            let d = match b {
                b'0'..=b'9' => (b - b'0') as u32,
                b'a'..=b'f' => (b - b'a' + 10) as u32,
                b'A'..=b'F' => (b - b'A' + 10) as u32,
                _ => return None,
            };
            if val <= 0x10FFFF {
                val = (val << 4) | d;
            }
        }
    } else {
        for &b in &body[1..] {
            if !b.is_ascii_digit() {
                return None;
            }
            let d = (b - b'0') as u32;
            if val <= 0x10FFFF {
                val = val.saturating_mul(10).saturating_add(d);
            }
        }
    }
    let cp = if val == 0 || val > 0x10FFFF || (0xD800..=0xDFFF).contains(&val) {
        0xFFFD
    } else if (0x80..=0x9F).contains(&val) {
        WIN1252_REPLACEMENT[(val - 0x80) as usize] as u32
    } else {
        val
    };
    char::from_u32(cp)
}

/// Decodes a single `&...` sequence starting at `src[i]` (where `src[i] == b'&'`).
/// Returns `Some((decoded_bytes, bytes_consumed))`, or `None` if unsupported/ambiguous.
#[inline]
pub(super) fn decode_one_entity<'a>(
    src: &'a [u8],
    i: usize,
    in_attr: bool,
    nl_to_space: bool,
    buf: &'a mut [u8; 4],
) -> Option<(&'a [u8], usize)> {
    let n = src.len();
    if i + 1 >= n {
        return Some((b"&", 1));
    }
    let next = src[i + 1];
    // HTML5 character references only ever start with ASCII alpha or '#'.
    if !next.is_ascii_alphabetic() && next != b'#' {
        return Some((b"&", 1));
    }
    let max_scan = (i + 15).min(n);
    let mut semi_pos = None;
    let mut j = i + 1;
    while j < max_scan {
        if src[j] == b';' {
            semi_pos = Some(j);
            break;
        }
        j += 1;
    }
    if let Some(semi) = semi_pos {
        let body = &src[i + 1..semi];
        if next == b'#' {
            if let Some(ch) = decode_numeric_ref(body) {
                if nl_to_space && ch == '\n' {
                    return Some((b" ", semi + 1 - i));
                }
                let enc = ch.encode_utf8(buf);
                return Some((enc.as_bytes(), semi + 1 - i));
            }
            return None;
        }
        if let Some(decoded) = lookup_named_entity(body) {
            return Some((decoded.as_bytes(), semi + 1 - i));
        }
    }
    // Inside HTML attribute values, HTML5 never consumes a semicolon-less named
    // reference when followed by ASCII alphanumeric or '='. Therefore any
    // `&[A-Za-z][A-Za-z0-9]*=` query parameter is guaranteed literal '&'.
    if in_attr && next.is_ascii_alphabetic() {
        let mut k = i + 1;
        while k < n && src[k].is_ascii_alphanumeric() {
            k += 1;
        }
        if k < n && src[k] == b'=' {
            return Some((b"&", 1));
        }
    }
    None
}

/// Decodes HTML entities from `src` (already CR-normalized) into `out`.
/// Returns `false` if an unsupported or ambiguous `&...` sequence is encountered.
pub(super) fn decode_entities_with_amp(
    src: &[u8],
    out: &mut Vec<u8>,
    nl_to_space: bool,
    in_attr: bool,
) -> bool {
    let n = src.len();
    let mut i = 0usize;
    let mut buf = [0u8; 4];
    while i < n {
        let start = i;
        while i < n && src[i] != b'&' && !(nl_to_space && src[i] == b'\n') {
            i += 1;
        }
        if i > start {
            out.extend_from_slice(&src[start..i]);
        }
        if i >= n {
            break;
        }
        if src[i] == b'\n' {
            out.push(b' ');
            i += 1;
            continue;
        }
        match decode_one_entity(src, i, in_attr, nl_to_space, &mut buf) {
            Some((decoded, consumed)) => {
                out.extend_from_slice(decoded);
                i += consumed;
            }
            None => return false,
        }
    }
    true
}
