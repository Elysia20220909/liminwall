package intercept

import "unicode/utf8"

const (
	acScaledAcceptBit  uint32 = 1 << 31
	acScaledOffsetMask uint32 = 0x7fffffff
)

// buildScaledPureGo builds the Pure-Go pre-scaled transition table (next_state * stride
// with bit 31 marking accepting target states) and the 256-entry root transition table
// without altering the existing uint16 trans slice used by the C/Rust ABI.
func (pf *rulesetPrefilter) buildScaledPureGo() {
	numStates := len(pf.acceptHead)
	stride := uint64(pf.stride)
	if !pf.validAC || numStates == 0 || stride == 0 || len(pf.trans) != numStates*int(stride) {
		return
	}
	// Root state must never accept directly (zero-length patterns live in uncondWords).
	if pf.acceptHead[0] >= 0 {
		return
	}
	if uint64(numStates)*stride >= uint64(acScaledAcceptBit) {
		return
	}
	scaled := make([]uint32, len(pf.trans))
	for i, nextSt := range pf.trans {
		val := uint32(nextSt) * pf.stride
		if pf.acceptHead[nextSt] >= 0 {
			val |= acScaledAcceptBit
		}
		scaled[i] = val
	}
	pf.transScaled = scaled
	for b := 0; b < 256; b++ {
		pf.rootNext[b] = scaled[pf.charClass[b]]
	}
}

func evalACPureGo(hay string, isASCII bool, pf *rulesetPrefilter, outWords []uint64) {
	copy(outWords, pf.uncondWords)
	n := len(hay)
	if n == 0 || len(pf.patterns) == 0 {
		return
	}
	transScaled := pf.transScaled
	if len(transScaled) == 0 {
		evalACPureGoFallback(hay, isASCII, pf, outWords)
		return
	}
	stride := pf.stride
	cc := &pf.charClass
	rootNext := &pf.rootNext
	acceptHead := pf.acceptHead
	acceptNext := pf.acceptNext
	acceptPat := pf.acceptPat
	patterns := pf.patterns

	var st uint32
	i := 0
	for i < n {
		if st == 0 {
			for i < n {
				st = rootNext[hay[i]]
				if st != 0 {
					break
				}
				i++
			}
			if i >= n {
				break
			}
		} else {
			st = transScaled[st+uint32(cc[hay[i]])]
		}
		if int32(st) < 0 {
			st &= acScaledOffsetMask
			ah := acceptHead[st/stride]
			evalACAcceptList(hay, n, i, isASCII, ah, acceptNext, acceptPat, patterns, outWords)
		}
		i++
	}
}

func evalACPureGoFallback(hay string, isASCII bool, pf *rulesetPrefilter, outWords []uint64) {
	n := len(hay)
	stride := pf.stride
	trans := pf.trans
	cc := &pf.charClass
	acceptHead := pf.acceptHead
	acceptNext := pf.acceptNext
	acceptPat := pf.acceptPat
	patterns := pf.patterns

	var st uint32
	for i := 0; i < n; i++ {
		st = uint32(trans[st*stride+uint32(cc[hay[i]])])
		ah := acceptHead[st]
		if ah < 0 {
			continue
		}
		evalACAcceptList(hay, n, i, isASCII, ah, acceptNext, acceptPat, patterns, outWords)
	}
}

func evalACAcceptList(
	hay string, n, i int, isASCII bool,
	ah int32, acceptNext, acceptPat []int32, patterns []acPatternDesc, outWords []uint64,
) {
	for ah >= 0 {
		p := &patterns[acceptPat[ah]]
		ah = acceptNext[ah]
		if (outWords[p.ruleWord] & p.ruleBit) != 0 {
			continue
		}
		if !isASCII || p.flags == 0 {
			outWords[p.ruleWord] |= p.ruleBit
			continue
		}
		abs := i + 1 - int(p.litLen)
		if abs < 0 {
			continue
		}
		if (p.flags&acFlagWordLeft) != 0 && abs > 0 && isASCIIWordByte(hay[abs-1]) {
			continue
		}
		end := i + 1
		if (p.flags&acFlagWordRight) != 0 && end < n && isASCIIWordByte(hay[end]) {
			continue
		}
		if (p.flags & acFlagHasFollow) != 0 {
			if end == n {
				if (p.flags & acFlagFollowEOF) == 0 {
					continue
				}
			} else {
				nxt := hay[end]
				if nxt >= utf8.RuneSelf {
					continue
				}
				var mask uint64
				if nxt < 64 {
					mask = p.followLo
				} else {
					mask = p.followHi
					nxt -= 64
				}
				if (mask>>nxt)&1 == 0 {
					continue
				}
			}
		}
		outWords[p.ruleWord] |= p.ruleBit
	}
}
