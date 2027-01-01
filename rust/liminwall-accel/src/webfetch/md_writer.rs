//! Single-pass Markdown whitespace-collapsing byte writer for streaming HTML parsing.

use super::entities::decode_one_entity;
use super::html_helpers::trim_go_bytes;

/// Streams Markdown bytes while applying exact `collapse_markdown_ws` rules in one pass.
pub(super) struct MdWriter {
    pub(super) buf: Vec<u8>,
    has_out: bool,
    pending_space: bool,
    pending_nl: bool,
}

impl MdWriter {
    #[inline]
    pub(super) fn with_capacity(cap: usize) -> Self {
        Self {
            buf: Vec::with_capacity(cap),
            has_out: false,
            pending_space: false,
            pending_nl: false,
        }
    }

    #[inline(always)]
    pub(super) fn write_nl(&mut self) {
        if self.has_out {
            self.pending_nl = true;
            self.pending_space = false;
        }
    }

    #[inline(always)]
    fn flush_pending(&mut self) {
        if self.pending_nl {
            self.buf.push(b'\n');
            self.pending_nl = false;
        } else if self.pending_space {
            self.buf.push(b' ');
            self.pending_space = false;
        }
    }

    #[inline(always)]
    pub(super) fn write_byte_literal(&mut self, c: u8) {
        self.flush_pending();
        self.buf.push(c);
        self.has_out = true;
    }

    #[inline(always)]
    pub(super) fn write_double_star(&mut self) {
        self.flush_pending();
        self.buf.extend_from_slice(b"**");
        self.has_out = true;
    }

    #[inline(always)]
    pub(super) fn write_heading(&mut self, level: usize) {
        self.write_nl();
        self.flush_pending();
        const HASHES: &[u8; 6] = b"######";
        self.buf.extend_from_slice(&HASHES[..level]);
        self.has_out = true;
        self.pending_space = true;
    }

    #[inline(always)]
    pub(super) fn write_list_item(&mut self) {
        self.write_nl();
        self.flush_pending();
        self.buf.push(b'-');
        self.has_out = true;
        self.pending_space = true;
    }

    #[inline(always)]
    pub(super) fn write_hr(&mut self) {
        self.write_nl();
        self.flush_pending();
        self.buf.extend_from_slice(b"---");
        self.has_out = true;
        self.pending_nl = true;
        self.pending_space = false;
    }

    #[inline(always)]
    pub(super) fn write_pre_fence(&mut self) {
        self.write_nl();
        self.flush_pending();
        self.buf.extend_from_slice(b"```");
        self.has_out = true;
        self.pending_nl = true;
        self.pending_space = false;
    }

    #[inline(never)]
    pub(super) fn write_bytes(&mut self, s: &[u8]) {
        let n = s.len();
        if n == 0 {
            return;
        }
        self.buf.reserve(n + 1);
        let mut w = self.buf.len();
        let src = s.as_ptr();
        let dst = self.buf.as_mut_ptr();
        let mut has_out = self.has_out;
        let mut pending_space = self.pending_space;
        let mut pending_nl = self.pending_nl;
        let mut i = 0usize;
        // SAFETY: Output grows by at most `n + 1` bytes; reserved above.
        unsafe {
            while i < n {
                let c = *src.add(i);
                if c > b' ' {
                    if pending_nl {
                        *dst.add(w) = b'\n';
                        w += 1;
                        pending_nl = false;
                    } else if pending_space {
                        *dst.add(w) = b' ';
                        w += 1;
                        pending_space = false;
                    }
                    has_out = true;
                    *dst.add(w) = c;
                    w += 1;
                    i += 1;
                    while i < n {
                        let c2 = *src.add(i);
                        if c2 <= b' ' {
                            break;
                        }
                        *dst.add(w) = c2;
                        w += 1;
                        i += 1;
                    }
                } else if c == b' ' || c == b'\t' {
                    if has_out && !pending_nl {
                        pending_space = true;
                    }
                    i += 1;
                } else if c == b'\n' {
                    if has_out {
                        pending_nl = true;
                        pending_space = false;
                    }
                    i += 1;
                } else {
                    if pending_nl {
                        *dst.add(w) = b'\n';
                        w += 1;
                        pending_nl = false;
                    } else if pending_space {
                        *dst.add(w) = b' ';
                        w += 1;
                        pending_space = false;
                    }
                    *dst.add(w) = c;
                    w += 1;
                    has_out = true;
                    i += 1;
                }
            }
            self.buf.set_len(w);
        }
        self.has_out = has_out;
        self.pending_space = pending_space;
        self.pending_nl = pending_nl;
    }

    /// Writes a text node with no CR or entities, treating `\n` as space in one tight loop.
    #[inline(never)]
    pub(super) fn write_text_no_decode(&mut self, s: &[u8]) {
        let n = s.len();
        if n == 0 {
            return;
        }
        self.buf.reserve(n + 1);
        let mut w = self.buf.len();
        let src = s.as_ptr();
        let dst = self.buf.as_mut_ptr();
        let mut has_out = self.has_out;
        let mut pending_space = self.pending_space;
        let mut pending_nl = self.pending_nl;
        let mut i = 0usize;
        // SAFETY: Output grows by at most `n + 1` bytes; reserved above.
        unsafe {
            while i < n {
                let c = *src.add(i);
                if c > b' ' {
                    if pending_nl {
                        *dst.add(w) = b'\n';
                        w += 1;
                        pending_nl = false;
                    } else if pending_space {
                        *dst.add(w) = b' ';
                        w += 1;
                        pending_space = false;
                    }
                    has_out = true;
                    *dst.add(w) = c;
                    w += 1;
                    i += 1;
                    while i < n {
                        let c2 = *src.add(i);
                        if c2 <= b' ' {
                            break;
                        }
                        *dst.add(w) = c2;
                        w += 1;
                        i += 1;
                    }
                } else if c == b' ' || c == b'\t' || c == b'\n' {
                    if has_out && !pending_nl {
                        pending_space = true;
                    }
                    i += 1;
                    while i < n {
                        let c2 = *src.add(i);
                        if c2 != b' ' && c2 != b'\t' && c2 != b'\n' {
                            break;
                        }
                        i += 1;
                    }
                } else {
                    if pending_nl {
                        *dst.add(w) = b'\n';
                        w += 1;
                        pending_nl = false;
                    } else if pending_space {
                        *dst.add(w) = b' ';
                        w += 1;
                        pending_space = false;
                    }
                    *dst.add(w) = c;
                    w += 1;
                    has_out = true;
                    i += 1;
                }
            }
            self.buf.set_len(w);
        }
        self.has_out = has_out;
        self.pending_space = pending_space;
        self.pending_nl = pending_nl;
    }

    /// Single-pass text writer that handles both whitespace collapsing and HTML entities
    /// without pre-scanning for `&` or allocating a temporary buffer.
    #[inline(never)]
    pub(super) fn write_text_with_amp(&mut self, s: &[u8]) -> bool {
        let n = s.len();
        if n == 0 {
            return true;
        }
        self.buf.reserve(n + 1);
        let mut w = self.buf.len();
        let src = s.as_ptr();
        let dst = self.buf.as_mut_ptr();
        let mut has_out = self.has_out;
        let mut pending_space = self.pending_space;
        let mut pending_nl = self.pending_nl;
        let mut i = 0usize;
        let mut ebuf = [0u8; 4];
        // SAFETY: Every decoded entity produces <= `consumed` bytes, so total output
        // grows by at most `n + 1` bytes; capacity was reserved above.
        unsafe {
            while i < n {
                let c = *src.add(i);
                if c > b' ' && c != b'&' {
                    if pending_nl {
                        *dst.add(w) = b'\n';
                        w += 1;
                        pending_nl = false;
                    } else if pending_space {
                        *dst.add(w) = b' ';
                        w += 1;
                        pending_space = false;
                    }
                    has_out = true;
                    *dst.add(w) = c;
                    w += 1;
                    i += 1;
                    while i < n {
                        let c2 = *src.add(i);
                        if c2 <= b' ' || c2 == b'&' {
                            break;
                        }
                        *dst.add(w) = c2;
                        w += 1;
                        i += 1;
                    }
                } else if c == b' ' || c == b'\t' || c == b'\n' {
                    if has_out && !pending_nl {
                        pending_space = true;
                    }
                    i += 1;
                    while i < n {
                        let c2 = *src.add(i);
                        if c2 != b' ' && c2 != b'\t' && c2 != b'\n' {
                            break;
                        }
                        i += 1;
                    }
                } else if c == b'&' {
                    match decode_one_entity(s, i, false, true, &mut ebuf) {
                        Some((decoded, consumed)) => {
                            for &dc in decoded {
                                if dc == b' ' || dc == b'\t' {
                                    if has_out && !pending_nl {
                                        pending_space = true;
                                    }
                                } else if dc == b'\n' {
                                    if has_out {
                                        pending_nl = true;
                                        pending_space = false;
                                    }
                                } else {
                                    if pending_nl {
                                        *dst.add(w) = b'\n';
                                        w += 1;
                                        pending_nl = false;
                                    } else if pending_space {
                                        *dst.add(w) = b' ';
                                        w += 1;
                                        pending_space = false;
                                    }
                                    *dst.add(w) = dc;
                                    w += 1;
                                    has_out = true;
                                }
                            }
                            i += consumed;
                        }
                        None => {
                            self.buf.set_len(w);
                            return false;
                        }
                    }
                } else {
                    if pending_nl {
                        *dst.add(w) = b'\n';
                        w += 1;
                        pending_nl = false;
                    } else if pending_space {
                        *dst.add(w) = b' ';
                        w += 1;
                        pending_space = false;
                    }
                    *dst.add(w) = c;
                    w += 1;
                    has_out = true;
                    i += 1;
                }
            }
            self.buf.set_len(w);
        }
        self.has_out = has_out;
        self.pending_space = pending_space;
        self.pending_nl = pending_nl;
        true
    }

    #[inline]
    pub(super) fn finish(self) -> Option<Vec<u8>> {
        let b = self.buf;
        if b.is_empty() {
            return Some(b);
        }
        let first = b[0];
        let last = b[b.len() - 1];
        if first > b' ' && first < 0x80 && last > b' ' && last < 0x80 {
            return Some(b);
        }
        let trimmed = trim_go_bytes(&b)?;
        if trimmed.len() == b.len() {
            Some(b)
        } else {
            Some(trimmed.to_vec())
        }
    }
}
