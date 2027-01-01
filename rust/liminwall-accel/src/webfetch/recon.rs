//! RECON section accumulator for the zero-DOM streaming HTML parser.

use std::borrow::Cow;
use std::collections::HashSet;
use std::io::Write;

use super::html_helpers::{append_one_line, assemble_recon};

pub(super) struct ReconState<'a> {
    comments_buf: Vec<u8>,
    scripts_buf: Vec<u8>,
    endpoints_buf: Vec<u8>,
    forms_buf: Vec<u8>,
    metas_buf: Vec<u8>,
    links_buf: Vec<u8>,
    // The page chooses these values, so the sets keep std's randomly seeded hash. With a
    // predictable one, a page could make every insert compare against the whole set.
    seen_script: HashSet<Cow<'a, [u8]>>,
    seen_endpoint: HashSet<&'a [u8]>,
    seen_link: HashSet<Cow<'a, [u8]>>,
    unique_link_count: usize,
    pub(super) in_form: bool,
    form_first_input: bool,
}

impl<'a> ReconState<'a> {
    #[inline]
    pub(super) fn new(src_len: usize, enabled: bool) -> Self {
        let seen_link = if enabled {
            let cap = (src_len / 256).clamp(64, 4096);
            HashSet::with_capacity(cap)
        } else {
            HashSet::new()
        };
        let forms_cap = if enabled && src_len >= 16384 {
            (src_len / 8).min(65536)
        } else {
            0
        };
        Self {
            comments_buf: Vec::new(),
            scripts_buf: Vec::new(),
            endpoints_buf: Vec::new(),
            forms_buf: Vec::with_capacity(forms_cap),
            metas_buf: Vec::new(),
            links_buf: Vec::new(),
            seen_script: HashSet::new(),
            seen_endpoint: HashSet::new(),
            seen_link,
            unique_link_count: 0,
            in_form: false,
            form_first_input: true,
        }
    }

    #[inline(never)]
    pub(super) fn record_comment(&mut self, body: &[u8]) -> Option<()> {
        let mark = self.comments_buf.len();
        self.comments_buf.extend_from_slice(b"- ");
        append_one_line(&mut self.comments_buf, body, 300)?;
        if self.comments_buf.len() > mark + 2 {
            self.comments_buf.push(b'\n');
        } else {
            self.comments_buf.truncate(mark);
        }
        Some(())
    }

    #[inline(never)]
    pub(super) fn record_script_src(&mut self, s: Cow<'a, [u8]>) {
        if s.is_empty() {
            return;
        }
        match s {
            Cow::Borrowed(bs) => {
                if self.seen_script.insert(Cow::Borrowed(bs)) {
                    self.scripts_buf.extend_from_slice(b"- ");
                    self.scripts_buf.extend_from_slice(bs);
                    self.scripts_buf.push(b'\n');
                }
            }
            Cow::Owned(ov) => {
                if !self.seen_script.contains(ov.as_slice()) {
                    self.scripts_buf.extend_from_slice(b"- ");
                    self.scripts_buf.extend_from_slice(&ov);
                    self.scripts_buf.push(b'\n');
                    self.seen_script.insert(Cow::Owned(ov));
                }
            }
        }
    }

    #[inline]
    pub(super) fn record_endpoints(&mut self, body: &'a [u8], ep_scratch: &[(u32, u32)]) {
        for &(st, ln) in ep_scratch {
            let ep = &body[st as usize..(st + ln) as usize];
            if self.seen_endpoint.insert(ep) {
                self.endpoints_buf.extend_from_slice(b"- ");
                self.endpoints_buf.extend_from_slice(ep);
                self.endpoints_buf.push(b'\n');
            }
        }
    }

    #[inline]
    pub(super) fn begin_form(
        &mut self,
        self_close: bool,
        method: Option<Cow<'a, [u8]>>,
        action: Option<Cow<'a, [u8]>>,
    ) -> Option<()> {
        if self.in_form || self_close {
            return None;
        }
        self.in_form = true;
        self.form_first_input = true;
        self.forms_buf.extend_from_slice(b"- ");
        match method {
            Some(m) if !m.is_empty() => {
                if !m.is_ascii() {
                    return None;
                }
                for &c in m.as_ref() {
                    self.forms_buf.push(c.to_ascii_uppercase());
                }
            }
            _ => self.forms_buf.extend_from_slice(b"GET"),
        }
        self.forms_buf.push(b' ');
        if let Some(act) = action {
            self.forms_buf.extend_from_slice(&act);
        }
        self.forms_buf.extend_from_slice(" → ".as_bytes());
        Some(())
    }

    #[inline(always)]
    pub(super) fn end_form(&mut self) -> Option<()> {
        if !self.in_form {
            return None;
        }
        self.forms_buf.push(b'\n');
        self.in_form = false;
        Some(())
    }

    #[inline]
    pub(super) fn record_form_control(
        &mut self,
        tag: &[u8],
        name: Option<Cow<'a, [u8]>>,
        typ: Option<Cow<'a, [u8]>>,
        hidden_val: Option<Cow<'a, [u8]>>,
    ) -> Option<()> {
        if !self.form_first_input {
            self.forms_buf.push(b' ');
        }
        self.form_first_input = false;
        if let Some(nm) = name {
            self.forms_buf.extend_from_slice(&nm);
        }
        let eff_typ = typ.filter(|s| !s.is_empty()).unwrap_or(Cow::Borrowed(tag));
        self.forms_buf.push(b'(');
        self.forms_buf.extend_from_slice(&eff_typ);
        if let Some(v) = hidden_val {
            if !v.is_empty() {
                self.forms_buf.push(b'=');
                append_one_line(&mut self.forms_buf, &v, 60)?;
            }
        }
        self.forms_buf.push(b')');
        Some(())
    }

    #[inline(never)]
    pub(super) fn record_meta(&mut self, nm: &[u8], ct: &[u8]) -> Option<()> {
        self.metas_buf.extend_from_slice(b"- ");
        self.metas_buf.extend_from_slice(nm);
        self.metas_buf.push(b'=');
        append_one_line(&mut self.metas_buf, ct, 120)?;
        self.metas_buf.push(b'\n');
        Some(())
    }

    /// Records a link in `seen_link` (single hash insert on the common borrowed path).
    /// When `keep_for_anchor` is true, returns the owned/borrowed href for reuse by `<a>`.
    #[inline]
    pub(super) fn record_link(
        &mut self,
        href: Cow<'a, [u8]>,
        keep_for_anchor: bool,
    ) -> Option<Cow<'a, [u8]>> {
        match href {
            Cow::Borrowed(bs) => {
                if !bs.is_empty() && self.seen_link.insert(Cow::Borrowed(bs)) {
                    self.unique_link_count += 1;
                    if self.unique_link_count <= 100 {
                        self.links_buf.extend_from_slice(b"- ");
                        self.links_buf.extend_from_slice(bs);
                        self.links_buf.push(b'\n');
                    }
                }
                if keep_for_anchor {
                    Some(Cow::Borrowed(bs))
                } else {
                    None
                }
            }
            Cow::Owned(ov) => {
                if !ov.is_empty() {
                    if keep_for_anchor {
                        if !self.seen_link.contains(ov.as_slice()) {
                            self.unique_link_count += 1;
                            if self.unique_link_count <= 100 {
                                self.links_buf.extend_from_slice(b"- ");
                                self.links_buf.extend_from_slice(&ov);
                                self.links_buf.push(b'\n');
                            }
                            self.seen_link.insert(Cow::Owned(ov.clone()));
                        }
                        return Some(Cow::Owned(ov));
                    }
                    if self.unique_link_count < 100 {
                        if !self.seen_link.contains(ov.as_slice()) {
                            self.unique_link_count += 1;
                            self.links_buf.extend_from_slice(b"- ");
                            self.links_buf.extend_from_slice(&ov);
                            self.links_buf.push(b'\n');
                            self.seen_link.insert(Cow::Owned(ov));
                        }
                    } else if self.seen_link.insert(Cow::Owned(ov)) {
                        self.unique_link_count += 1;
                    }
                    None
                } else if keep_for_anchor {
                    Some(Cow::Borrowed(&[]))
                } else {
                    None
                }
            }
        }
    }

    pub(super) fn finish(mut self) -> Vec<u8> {
        if self.unique_link_count > 100 {
            let _ = write!(
                &mut self.links_buf,
                "- … ({} more)\n",
                self.unique_link_count - 100
            );
        }
        assemble_recon(
            &self.comments_buf,
            &self.scripts_buf,
            &self.endpoints_buf,
            &self.forms_buf,
            &self.metas_buf,
            &self.links_buf,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::hash::BuildHasher;

    /// Distinct 16-byte values that a fixed rotate-xor-multiply hash maps to one result:
    /// for any first word, the second word is solved for the same output.
    fn crafted_values(n: u64) -> Vec<[u8; 16]> {
        const K: u64 = 0x517cc1b727220a95;
        let mut inverse = K;
        for _ in 0..6 {
            inverse = inverse.wrapping_mul(2u64.wrapping_sub(K.wrapping_mul(inverse)));
        }
        let seed = 16u64.wrapping_mul(K).rotate_left(5);
        (0..n)
            .map(|first| {
                let second = (seed ^ first).wrapping_mul(K).rotate_left(5) ^ inverse;
                let mut value = [0u8; 16];
                value[..8].copy_from_slice(&first.to_le_bytes());
                value[8..].copy_from_slice(&second.to_le_bytes());
                value
            })
            .collect()
    }

    #[test]
    fn crafted_page_values_do_not_share_a_hash() {
        fn distinct_hashes(hasher: &impl BuildHasher, values: &[[u8; 16]]) -> usize {
            let hashes: HashSet<u64> = values.iter().map(|v| hasher.hash_one(&v[..])).collect();
            hashes.len()
        }
        let state = ReconState::new(0, true);
        let values = crafted_values(1000);
        assert_eq!(distinct_hashes(state.seen_link.hasher(), &values), 1000);
        assert_eq!(distinct_hashes(state.seen_script.hasher(), &values), 1000);
        assert_eq!(distinct_hashes(state.seen_endpoint.hasher(), &values), 1000);
    }
}
