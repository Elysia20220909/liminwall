//! HTML tag classification table and single-pass tag-end / attribute-span scanners.

#[repr(u8)]
#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum TagKind {
    Other = 0,
    H1,
    H2,
    H3,
    H4,
    H5,
    H6,
    Title,
    P,
    Div,
    Section,
    Article,
    Header,
    Footer,
    Main,
    Ul,
    Ol,
    Li,
    Table,
    Thead,
    Tbody,
    Tfoot,
    Tr,
    Td,
    Th,
    Caption,
    Colgroup,
    Col,
    Blockquote,
    Pre,
    Br,
    Hr,
    Strong,
    B,
    Em,
    I,
    Code,
    A,
    Img,
    Form,
    Input,
    Textarea,
    Select,
    Meta,
    Link,
    Script,
    Style,
    Noscript,
    Svg,
    Template,
    Area,
    Base,
    Embed,
    Param,
    Source,
    Track,
    Wbr,
}

pub(super) const TF_VOID: u8 = 1 << 0;
pub(super) const TF_TABLE_STRUCT: u8 = 1 << 1;
pub(super) const TF_BLOCK: u8 = 1 << 2;
pub(super) const TF_SKIP: u8 = 1 << 3;

pub(super) const TAG_PROPS: [u8; 64] = {
    let mut t = [0u8; 64];
    t[TagKind::H1 as usize] = TF_BLOCK;
    t[TagKind::H2 as usize] = TF_BLOCK;
    t[TagKind::H3 as usize] = TF_BLOCK;
    t[TagKind::H4 as usize] = TF_BLOCK;
    t[TagKind::H5 as usize] = TF_BLOCK;
    t[TagKind::H6 as usize] = TF_BLOCK;
    t[TagKind::Title as usize] = TF_BLOCK;
    t[TagKind::P as usize] = TF_BLOCK;
    t[TagKind::Div as usize] = TF_BLOCK;
    t[TagKind::Section as usize] = TF_BLOCK;
    t[TagKind::Article as usize] = TF_BLOCK;
    t[TagKind::Header as usize] = TF_BLOCK;
    t[TagKind::Footer as usize] = TF_BLOCK;
    t[TagKind::Main as usize] = TF_BLOCK;
    t[TagKind::Ul as usize] = TF_BLOCK;
    t[TagKind::Ol as usize] = TF_BLOCK;
    t[TagKind::Li as usize] = TF_BLOCK;
    t[TagKind::Table as usize] = TF_TABLE_STRUCT | TF_BLOCK;
    t[TagKind::Thead as usize] = TF_TABLE_STRUCT;
    t[TagKind::Tbody as usize] = TF_TABLE_STRUCT;
    t[TagKind::Tfoot as usize] = TF_TABLE_STRUCT;
    t[TagKind::Tr as usize] = TF_TABLE_STRUCT | TF_BLOCK;
    t[TagKind::Td as usize] = TF_TABLE_STRUCT | TF_BLOCK;
    t[TagKind::Th as usize] = TF_TABLE_STRUCT | TF_BLOCK;
    t[TagKind::Caption as usize] = TF_TABLE_STRUCT;
    t[TagKind::Colgroup as usize] = TF_TABLE_STRUCT;
    t[TagKind::Col as usize] = TF_VOID | TF_TABLE_STRUCT;
    t[TagKind::Blockquote as usize] = TF_BLOCK;
    t[TagKind::Pre as usize] = TF_BLOCK;
    t[TagKind::Br as usize] = TF_VOID;
    t[TagKind::Hr as usize] = TF_VOID | TF_BLOCK;
    t[TagKind::Img as usize] = TF_VOID;
    t[TagKind::Form as usize] = TF_BLOCK;
    t[TagKind::Input as usize] = TF_VOID;
    t[TagKind::Meta as usize] = TF_VOID;
    t[TagKind::Link as usize] = TF_VOID;
    t[TagKind::Noscript as usize] = TF_SKIP;
    t[TagKind::Svg as usize] = TF_SKIP;
    t[TagKind::Template as usize] = TF_SKIP;
    t[TagKind::Area as usize] = TF_VOID;
    t[TagKind::Base as usize] = TF_VOID;
    t[TagKind::Embed as usize] = TF_VOID;
    t[TagKind::Param as usize] = TF_VOID;
    t[TagKind::Source as usize] = TF_VOID;
    t[TagKind::Track as usize] = TF_VOID;
    t[TagKind::Wbr as usize] = TF_VOID;
    t
};

#[inline(always)]
pub(super) fn classify_tag(tag: &[u8]) -> TagKind {
    match tag.len() {
        1 => match tag[0] {
            b'a' => TagKind::A,
            b'p' => TagKind::P,
            b'b' => TagKind::B,
            b'i' => TagKind::I,
            _ => TagKind::Other,
        },
        2 => match tag {
            b"br" => TagKind::Br,
            b"hr" => TagKind::Hr,
            b"li" => TagKind::Li,
            b"em" => TagKind::Em,
            b"tr" => TagKind::Tr,
            b"td" => TagKind::Td,
            b"th" => TagKind::Th,
            b"ul" => TagKind::Ul,
            b"ol" => TagKind::Ol,
            b"h1" => TagKind::H1,
            b"h2" => TagKind::H2,
            b"h3" => TagKind::H3,
            b"h4" => TagKind::H4,
            b"h5" => TagKind::H5,
            b"h6" => TagKind::H6,
            _ => TagKind::Other,
        },
        3 => match tag {
            b"div" => TagKind::Div,
            b"img" => TagKind::Img,
            b"pre" => TagKind::Pre,
            b"svg" => TagKind::Svg,
            b"col" => TagKind::Col,
            b"wbr" => TagKind::Wbr,
            _ => TagKind::Other,
        },
        4 => match tag {
            b"form" => TagKind::Form,
            b"meta" => TagKind::Meta,
            b"link" => TagKind::Link,
            b"code" => TagKind::Code,
            b"main" => TagKind::Main,
            b"area" => TagKind::Area,
            b"base" => TagKind::Base,
            _ => TagKind::Other,
        },
        5 => match tag {
            b"input" => TagKind::Input,
            b"title" => TagKind::Title,
            b"style" => TagKind::Style,
            b"table" => TagKind::Table,
            b"thead" => TagKind::Thead,
            b"tbody" => TagKind::Tbody,
            b"tfoot" => TagKind::Tfoot,
            b"embed" => TagKind::Embed,
            b"param" => TagKind::Param,
            b"track" => TagKind::Track,
            _ => TagKind::Other,
        },
        6 => match tag {
            b"script" => TagKind::Script,
            b"strong" => TagKind::Strong,
            b"select" => TagKind::Select,
            b"header" => TagKind::Header,
            b"footer" => TagKind::Footer,
            b"source" => TagKind::Source,
            _ => TagKind::Other,
        },
        7 => match tag {
            b"section" => TagKind::Section,
            b"article" => TagKind::Article,
            b"caption" => TagKind::Caption,
            _ => TagKind::Other,
        },
        8 => match tag {
            b"textarea" => TagKind::Textarea,
            b"noscript" => TagKind::Noscript,
            b"template" => TagKind::Template,
            b"colgroup" => TagKind::Colgroup,
            _ => TagKind::Other,
        },
        10 => {
            if tag == b"blockquote" {
                TagKind::Blockquote
            } else {
                TagKind::Other
            }
        }
        _ => TagKind::Other,
    }
}

#[derive(Clone, Copy)]
pub(super) struct RawAttrSpan {
    pub(super) start: u32,
    pub(super) end: u32,
}

impl RawAttrSpan {
    pub(super) const NONE: Self = Self {
        start: u32::MAX,
        end: u32::MAX,
    };

    #[inline(always)]
    pub(super) const fn is_found(self) -> bool {
        self.start != u32::MAX
    }
}

const ATTR_NAME_STOP: [bool; 256] = {
    let mut t = [false; 256];
    t[b' ' as usize] = true;
    t[b'\t' as usize] = true;
    t[b'\n' as usize] = true;
    t[b'\r' as usize] = true;
    t[b'\x0c' as usize] = true;
    t[b'=' as usize] = true;
    t[b'/' as usize] = true;
    t[b'>' as usize] = true;
    t[b'<' as usize] = true;
    t[b'"' as usize] = true;
    t[b'\'' as usize] = true;
    t
};

/// Fast validation-only tag-end scanner for tags whose attributes are not consumed
/// (e.g. `<div class="row">`, `<section id="s1">`). Returns `(gt, self_close)` in registers.
#[inline(never)]
pub(super) fn find_tag_end_only(src: &[u8], mut i: usize) -> Option<(usize, bool)> {
    let n = src.len();
    let ptr = src.as_ptr();
    // SAFETY: Every `*ptr.add(idx)` below is strictly preceded by an `idx < n` check.
    unsafe {
        while i < n {
            while i < n && (*ptr.add(i)).is_ascii_whitespace() {
                i += 1;
            }
            if i >= n {
                return None;
            }
            let c = *ptr.add(i);
            if c == b'>' {
                return Some((i, false));
            }
            if c == b'/' {
                if i + 1 >= n || *ptr.add(i + 1) != b'>' {
                    return None;
                }
                return Some((i + 1, true));
            }
            if c == b'=' || c == b'"' || c == b'\'' || c == b'<' {
                return None;
            }
            i += 1;
            while i < n && !ATTR_NAME_STOP[*ptr.add(i) as usize] {
                i += 1;
            }
            if i >= n {
                return None;
            }
            while i < n && (*ptr.add(i)).is_ascii_whitespace() {
                i += 1;
            }
            if i >= n {
                return None;
            }
            let c = *ptr.add(i);
            if c == b'=' {
                i += 1;
                while i < n && (*ptr.add(i)).is_ascii_whitespace() {
                    i += 1;
                }
                if i >= n {
                    return None;
                }
                let c = *ptr.add(i);
                if c == b'"' || c == b'\'' {
                    let q = c;
                    i += 1;
                    while i < n && *ptr.add(i) != q {
                        i += 1;
                    }
                    if i >= n {
                        return None;
                    }
                    i += 1;
                    if i >= n {
                        return None;
                    }
                    let next = *ptr.add(i);
                    if next != b'>'
                        && !next.is_ascii_whitespace()
                        && !(next == b'/' && i + 1 < n && *ptr.add(i + 1) == b'>')
                    {
                        return None;
                    }
                } else if c == b'>' || c == b'<' || c == b'=' || c == b'/' {
                    return None;
                } else {
                    i += 1;
                    while i < n && !ATTR_NAME_STOP[*ptr.add(i) as usize] {
                        i += 1;
                    }
                    if i >= n {
                        return None;
                    }
                    let next = *ptr.add(i);
                    if next == b'"' || next == b'\'' || next == b'=' || next == b'/' || next == b'<'
                    {
                        return None;
                    }
                }
            } else if c == b'"' || c == b'\'' || c == b'<' {
                return None;
            } else if c == b'/' && (i + 1 >= n || *ptr.add(i + 1) != b'>') {
                return None;
            }
        }
    }
    None
}

/// Single-pass tag-end validator and first-occurrence attribute span extractor.
/// Writes captured raw spans into `out` and returns `(gt, self_close)` in registers.
#[inline(never)]
pub(super) fn find_tag_end_and_attrs(
    src: &[u8],
    mut i: usize,
    k1: &[u8],
    k2: &[u8],
    k3: &[u8],
    out: &mut [RawAttrSpan; 3],
) -> Option<(usize, bool)> {
    let n = src.len();
    let ptr = src.as_ptr();
    *out = [RawAttrSpan::NONE; 3];
    // SAFETY: Every `*ptr.add(idx)` below is strictly preceded by an `idx < n` check.
    unsafe {
        while i < n {
            while i < n && (*ptr.add(i)).is_ascii_whitespace() {
                i += 1;
            }
            if i >= n {
                return None;
            }
            let c = *ptr.add(i);
            if c == b'>' {
                return Some((i, false));
            }
            if c == b'/' {
                if i + 1 >= n || *ptr.add(i + 1) != b'>' {
                    return None;
                }
                return Some((i + 1, true));
            }
            if c == b'=' || c == b'"' || c == b'\'' || c == b'<' {
                return None;
            }

            let ks = i;
            i += 1;
            while i < n && !ATTR_NAME_STOP[*ptr.add(i) as usize] {
                i += 1;
            }
            if i >= n {
                return None;
            }
            let ke = i;

            while i < n && (*ptr.add(i)).is_ascii_whitespace() {
                i += 1;
            }
            if i >= n {
                return None;
            }

            let mut vs = ke;
            let mut ve = ke;
            let c = *ptr.add(i);
            if c == b'=' {
                i += 1;
                while i < n && (*ptr.add(i)).is_ascii_whitespace() {
                    i += 1;
                }
                if i >= n {
                    return None;
                }
                let c = *ptr.add(i);
                if c == b'"' || c == b'\'' {
                    let q = c;
                    i += 1;
                    vs = i;
                    while i < n && *ptr.add(i) != q {
                        i += 1;
                    }
                    if i >= n {
                        return None;
                    }
                    ve = i;
                    i += 1;
                    if i >= n {
                        return None;
                    }
                    let next = *ptr.add(i);
                    if next != b'>'
                        && !next.is_ascii_whitespace()
                        && !(next == b'/' && i + 1 < n && *ptr.add(i + 1) == b'>')
                    {
                        return None;
                    }
                } else if c == b'>' || c == b'<' || c == b'=' || c == b'/' {
                    return None;
                } else {
                    vs = i;
                    i += 1;
                    while i < n && !ATTR_NAME_STOP[*ptr.add(i) as usize] {
                        i += 1;
                    }
                    if i >= n {
                        return None;
                    }
                    ve = i;
                    let next = *ptr.add(i);
                    if next == b'"' || next == b'\'' || next == b'=' || next == b'/' || next == b'<'
                    {
                        return None;
                    }
                }
            } else if c == b'"' || c == b'\'' || c == b'<' {
                return None;
            } else if c == b'/' && (i + 1 >= n || *ptr.add(i + 1) != b'>') {
                return None;
            }

            let key = &src[ks..ke];
            if !out[0].is_found() && key.len() == k1.len() && key.eq_ignore_ascii_case(k1) {
                out[0] = RawAttrSpan {
                    start: vs as u32,
                    end: ve as u32,
                };
            } else if !k2.is_empty()
                && !out[1].is_found()
                && key.len() == k2.len()
                && key.eq_ignore_ascii_case(k2)
            {
                out[1] = RawAttrSpan {
                    start: vs as u32,
                    end: ve as u32,
                };
            } else if !k3.is_empty()
                && !out[2].is_found()
                && key.len() == k3.len()
                && key.eq_ignore_ascii_case(k3)
            {
                out[2] = RawAttrSpan {
                    start: vs as u32,
                    end: ve as u32,
                };
            }
        }
    }
    None
}
