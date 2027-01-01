//go:build !caccel && !rustaccel

package intercept

import "strings"

func foldASCIIUpperDispatch(s string, dst []byte) bool {
	return foldASCIIUpperSWAR(s, dst)
}

func containsAnyLiteralDispatch(hay string, grp *packedLiteralGroup) bool {
	for _, lit := range grp.lits {
		if strings.Contains(hay, lit) {
			return true
		}
	}
	return false
}

func evalACBatchDispatch(hay string, isASCII bool, pf *rulesetPrefilter, outWords []uint64) {
	evalACPureGo(hay, isASCII, pf, outWords)
}
