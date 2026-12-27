package webfetch

import (
	"encoding/binary"
	"math/bits"
)

const (
	swarLoBits uint64 = 0x0101010101010101
	swarHiBits uint64 = 0x8080808080808080
	swarDQ     uint64 = 0x2222222222222222 // '"'
	swarSQ     uint64 = 0x2727272727272727 // '\''
	swarBT     uint64 = 0x6060606060606060 // '`'
)

// findNextEndpointQuoteSWAR returns the index of the next '"', '\”, or '`' at or after j,
// or len(src) if none exists. Processes 16 bytes per iteration using 8-byte SWAR hasZeroByte.
func findNextEndpointQuoteSWAR(src []byte, j int) int {
	n := len(src)
	for j+16 <= n {
		w0 := binary.LittleEndian.Uint64(src[j:])
		x01 := w0 ^ swarDQ
		x02 := w0 ^ swarSQ
		x03 := w0 ^ swarBT
		m0 := (((x01 - swarLoBits) &^ x01) | ((x02 - swarLoBits) &^ x02) | ((x03 - swarLoBits) &^ x03)) & swarHiBits
		if m0 != 0 {
			return j + bits.TrailingZeros64(m0)>>3
		}
		w1 := binary.LittleEndian.Uint64(src[j+8:])
		x11 := w1 ^ swarDQ
		x12 := w1 ^ swarSQ
		x13 := w1 ^ swarBT
		m1 := (((x11 - swarLoBits) &^ x11) | ((x12 - swarLoBits) &^ x12) | ((x13 - swarLoBits) &^ x13)) & swarHiBits
		if m1 != 0 {
			return j + 8 + bits.TrailingZeros64(m1)>>3
		}
		j += 16
	}
	for j+8 <= n {
		w := binary.LittleEndian.Uint64(src[j:])
		x1 := w ^ swarDQ
		x2 := w ^ swarSQ
		x3 := w ^ swarBT
		m := (((x1 - swarLoBits) &^ x1) | ((x2 - swarLoBits) &^ x2) | ((x3 - swarLoBits) &^ x3)) & swarHiBits
		if m != 0 {
			return j + bits.TrailingZeros64(m)>>3
		}
		j += 8
	}
	for ; j < n; j++ {
		c := src[j]
		if c == '"' || c == '\'' || c == '`' {
			return j
		}
	}
	return n
}

// relPathOK mirrors the exact ASCII character class in reEndpoint:
// [A-Za-z0-9._~$&'()*+,;=:@%/?#\[\]-]
var relPathOK = func() [256]bool {
	var t [256]bool
	for c := 'A'; c <= 'Z'; c++ {
		t[c] = true
	}
	for c := 'a'; c <= 'z'; c++ {
		t[c] = true
	}
	for c := '0'; c <= '9'; c++ {
		t[c] = true
	}
	for _, c := range []byte("._~$&'()*+,;=:@%/?#[]-") {
		t[c] = true
	}
	return t
}()

func isEndpointQuote(c byte) bool {
	return c == '"' || c == '\'' || c == '`'
}

// isReSpace matches Go RE2's \s class: [\t\n\f\r ].
func isReSpace(c byte) bool {
	return c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f'
}

// scanEndpointsGo scans src for non-overlapping matches identical to:
//
//	reEndpoint.FindAllSubmatch(src, maxMatches)
//
// writing capture-group-1 byte offsets and lengths into starts/lens without heap allocation.
func scanEndpointsGo(src []byte, maxMatches int, starts, lens []uint32) int {
	limit := maxMatches
	if len(starts) < limit {
		limit = len(starts)
	}
	if len(lens) < limit {
		limit = len(lens)
	}
	n := len(src)
	if limit <= 0 || n < 4 {
		return 0
	}

	found := 0
	i := 0
	for i+3 < n && found < limit {
		// Seek next opening quote (", ', or `) via 8-byte SWAR.
		qpos := findNextEndpointQuoteSWAR(src, i)
		if qpos+3 >= n {
			break
		}

		p := qpos + 1
		// Branch 1: https?://[^"'`\s]+
		if src[p] == 'h' && p+7 < n && src[p+1] == 't' && src[p+2] == 't' && src[p+3] == 'p' {
			k := p + 4
			if k < n && src[k] == 's' {
				k++
			}
			if k+3 < n && src[k] == ':' && src[k+1] == '/' && src[k+2] == '/' {
				k += 3
				bodyStart := k
				for k < n && !isEndpointQuote(src[k]) && !isReSpace(src[k]) {
					k++
				}
				if k > bodyStart && k < n && isEndpointQuote(src[k]) {
					starts[found] = uint32(p)
					lens[found] = uint32(k - p)
					found++
					i = k + 1
					continue
				}
			}
		}

		// Branch 2: /[A-Za-z0-9._~$&'()*+,;=:@%/?#\[\]-]{2,}
		// Note: '\'' is both in relPathOK and a valid closing quote, so backtrack
		// from the greedy maximum match over '\'' to mirror RE2 semantics exactly.
		if src[p] == '/' {
			k := p + 1
			for k < n && relPathOK[src[k]] {
				k++
			}
			if k < n && isEndpointQuote(src[k]) && k-(p+1) >= 2 {
				starts[found] = uint32(p)
				lens[found] = uint32(k - p)
				found++
				i = k + 1
				continue
			}
			matched := false
			for bk := k; bk > p+3; {
				bk--
				if src[bk] == '\'' {
					starts[found] = uint32(p)
					lens[found] = uint32(bk - p)
					found++
					i = bk + 1
					matched = true
					break
				}
			}
			if matched {
				continue
			}
		}

		i = qpos + 1
	}
	return found
}
