package selfupdate

import (
	"encoding/base64"
	"math/rand"
	"testing"
	"testing/quick"

	"github.com/cloudflare/circl/sign/mldsa/mldsa87"
)

// verifySumsPQ ML-DSA-87 signature invariants over arbitrary keyset subsets, payloads,
// 1-byte payload mutations, 1-bit signature flips, wrong keys, bad base64, wrong
// lengths, and empty trusted key list.

func TestVerifySumsMLDSA87Property(t *testing.T) {
	prev := releasePQKeys
	t.Cleanup(func() { releasePQKeys = prev })

	// Pre-generate a deterministic pool of ML-DSA-87 keys so PBT iterations run fast (<1s)
	// while exercising arbitrary subsets, payloads, byte mutations, and bit flips.
	const poolSize = 5
	type pqPair struct {
		pubPEM  []byte
		privPEM []byte
		pubB64  string
	}
	pool := make([]pqPair, poolSize)
	for i := range pool {
		pubPEM, privPEM, pubB64, err := GenerateReleasePQKey()
		if err != nil {
			t.Fatal(err)
		}
		pool[i] = pqPair{pubPEM: pubPEM, privPEM: privPEM, pubB64: pubB64}
	}

	cfg := &quick.Config{
		MaxCount: 100,
		Rand:     rand.New(rand.NewSource(7002)),
	}
	prop := func(seed int64, rawSums []byte, keyCount uint8, signerIdx uint8, mutateIdx uint16, mutateByte byte, bitIdx uint16) bool {
		if len(rawSums) == 0 {
			rawSums = []byte("a")
		}
		r := rand.New(rand.NewSource(seed))
		nKeys := 1 + int(keyCount%(poolSize-1)) // 1..4 keys trusted; pool[poolSize-1] remains untrusted
		perm := r.Perm(poolSize - 1)
		keys := make([]string, nKeys)
		for i := range nKeys {
			keys[i] = pool[perm[i]].pubB64
		}
		releasePQKeys = keys

		chosen := pool[perm[int(signerIdx)%nKeys]]
		sigB64, err := SignReleaseSumsPQ(chosen.privPEM, rawSums)
		if err != nil {
			t.Logf("SignReleaseSumsPQ failed: %v", err)
			return false
		}
		sigRaw, err := base64.StdEncoding.DecodeString(sigB64)
		if err != nil || len(sigRaw) != mldsa87.SignatureSize {
			t.Logf("unexpected signature size: len=%d err=%v", len(sigRaw), err)
			return false
		}

		// 1. Valid signature from any trusted key must pass (including surrounding whitespace).
		if err := verifySumsPQ(rawSums, "  "+sigB64+"\n"); err != nil {
			t.Logf("valid signature rejected: %v", err)
			return false
		}
		if err := VerifyReleaseSumsPQWithPEM(chosen.pubPEM, rawSums, "  "+sigB64+"\n"); err != nil {
			t.Logf("VerifyReleaseSumsPQWithPEM rejected valid signature: %v", err)
			return false
		}

		// 2. Changing any single byte of sums must fail.
		tampered := append([]byte(nil), rawSums...)
		pos := int(mutateIdx) % len(tampered)
		delta := mutateByte
		if delta == 0 {
			delta = 1
		}
		tampered[pos] ^= delta
		if err := verifySumsPQ(tampered, sigB64); err == nil {
			t.Logf("1-byte mutated sums accepted at pos %d", pos)
			return false
		}

		// 3. Flipping any single bit of the ML-DSA-87 signature must fail.
		flipped := append([]byte(nil), sigRaw...)
		bit := int(bitIdx) % (len(flipped) * 8)
		flipped[bit/8] ^= 1 << uint(bit%8)
		if err := verifySumsPQ(rawSums, base64.StdEncoding.EncodeToString(flipped)); err == nil {
			t.Logf("1-bit flipped signature accepted at bit %d", bit)
			return false
		}

		// 4. Signature by an untrusted key must fail.
		otherSig, err := SignReleaseSumsPQ(pool[poolSize-1].privPEM, rawSums)
		if err != nil {
			return false
		}
		if err := verifySumsPQ(rawSums, otherSig); err == nil {
			t.Log("signature by untrusted key accepted")
			return false
		}

		// 5. Non-base64 input must fail.
		if err := verifySumsPQ(rawSums, "%%%invalid-base64%%%"); err == nil {
			t.Log("non-base64 signature accepted")
			return false
		}

		// 6. Valid base64 whose decoded length != mldsa87.SignatureSize must fail.
		badLen := int(mutateIdx) % (mldsa87.SignatureSize + 32)
		if badLen == mldsa87.SignatureSize {
			badLen = mldsa87.SignatureSize - 1
		}
		badBuf := make([]byte, badLen)
		r.Read(badBuf)
		if err := verifySumsPQ(rawSums, base64.StdEncoding.EncodeToString(badBuf)); err == nil {
			t.Logf("wrong-length signature (%d bytes) accepted", badLen)
			return false
		}

		// 7. Empty releasePQKeys must refuse even a valid signature.
		releasePQKeys = nil
		if err := verifySumsPQ(rawSums, sigB64); err == nil {
			t.Log("signature accepted when releasePQKeys is empty")
			return false
		}
		return true
	}
	if err := quick.Check(prop, cfg); err != nil {
		t.Fatal(err)
	}
}
