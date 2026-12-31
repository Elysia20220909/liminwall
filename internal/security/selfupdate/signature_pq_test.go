package selfupdate

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"

	"github.com/cloudflare/circl/sign/mldsa/mldsa87"
)

func TestReleaseSignatureMLDSA87(t *testing.T) {
	prevPQ := releasePQKeys
	t.Cleanup(func() {
		releasePQKeys = prevPQ
	})

	// Generate two ML-DSA-87 keypairs (primary + backup rotation) plus an untrusted key.
	pqPubPEM1, pqPrivPEM1, pqPubB64_1, err := GenerateReleasePQKey()
	if err != nil {
		t.Fatal(err)
	}
	_, pqPrivPEM2, pqPubB64_2, err := GenerateReleasePQKey()
	if err != nil {
		t.Fatal(err)
	}
	_, wrongPQPrivPEM, _, err := GenerateReleasePQKey()
	if err != nil {
		t.Fatal(err)
	}

	releasePQKeys = []string{pqPubB64_1, pqPubB64_2}

	payload := []byte("liminwall-binary-payload-v1")
	sum := sha256.Sum256(payload)
	sums := []byte(hex.EncodeToString(sum[:]) + "  liminwall-1.2.3-linux-amd64.zip\n")

	pqSig1, err := SignReleaseSumsPQ(pqPrivPEM1, sums)
	if err != nil {
		t.Fatalf("SignReleaseSumsPQ(1): %v", err)
	}
	pqSig2, err := SignReleaseSumsPQ(pqPrivPEM2, sums)
	if err != nil {
		t.Fatalf("SignReleaseSumsPQ(2): %v", err)
	}
	wrongPQSig, err := SignReleaseSumsPQ(wrongPQPrivPEM, sums)
	if err != nil {
		t.Fatalf("SignReleaseSumsPQ(wrong): %v", err)
	}

	// Standalone PEM verifier works and rejects tampered payload or signature.
	if err := VerifyReleaseSumsPQWithPEM(pqPubPEM1, sums, pqSig1); err != nil {
		t.Fatalf("VerifyReleaseSumsPQWithPEM valid: %v", err)
	}
	tamperedSums := append([]byte(nil), sums...)
	tamperedSums[0] ^= 0x01
	if err := VerifyReleaseSumsPQWithPEM(pqPubPEM1, tamperedSums, pqSig1); err == nil {
		t.Fatal("VerifyReleaseSumsPQWithPEM accepted 1-bit mutated payload")
	}

	// Both primary and backup PQ keys verify cleanly.
	if err := verifySumsPQ(sums, pqSig1); err != nil {
		t.Fatalf("verifySumsPQ primary: %v", err)
	}
	if err := verifySumsPQ(sums, pqSig2); err != nil {
		t.Fatalf("verifySumsPQ backup: %v", err)
	}

	// Wrong key, wrong context, truncated, or 1-bit flipped PQ signature must fail closed.
	if err := verifySumsPQ(sums, wrongPQSig); err == nil {
		t.Fatal("verifySumsPQ accepted signature from untrusted key")
	}
	rawSig, _ := base64.StdEncoding.DecodeString(pqSig1)
	rawSig[len(rawSig)/2] ^= 0x80
	if err := verifySumsPQ(sums, base64.StdEncoding.EncodeToString(rawSig)); err == nil {
		t.Fatal("verifySumsPQ accepted 1-bit flipped signature")
	}
	if err := verifySumsPQ(sums, base64.StdEncoding.EncodeToString(rawSig[:len(rawSig)-1])); err == nil {
		t.Fatal("verifySumsPQ accepted truncated signature")
	}

	// Signature made with wrong FIPS 204 context must be rejected.
	_, rawPriv, err := mldsa87.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	rawPub, _ := rawPriv.Public().(*mldsa87.PublicKey).MarshalBinary()
	releasePQKeys = append(releasePQKeys, base64.StdEncoding.EncodeToString(rawPub))
	wrongCtxSig := make([]byte, mldsa87.SignatureSize)
	if err := mldsa87.SignTo(rawPriv, sums, []byte("other-context"), true, wrongCtxSig); err != nil {
		t.Fatal(err)
	}
	if err := verifySumsPQ(sums, base64.StdEncoding.EncodeToString(wrongCtxSig)); err == nil {
		t.Fatal("verifySumsPQ accepted signature with mismatched FIPS 204 domain context")
	}

	// E2E fetchSums ML-DSA-87 enforcement tests.
	const base = "https://github.com/Elysia20220909/liminwall/releases/download/v1.2.3/"
	makeClient := func(files map[string]string) *http.Client {
		return &http.Client{Transport: fetchSumsPBTRT(func(req *http.Request) (*http.Response, error) {
			body, ok := files[req.URL.String()]
			code := http.StatusOK
			if !ok {
				code = http.StatusNotFound
			}
			return &http.Response{
				StatusCode: code,
				Body:       io.NopCloser(strings.NewReader(body)),
				Header:     make(http.Header),
			}, nil
		})}
	}

	// 1) Valid ML-DSA-87 -> accepted (including trailing whitespace).
	relPQ := &Release{
		TagName: "v1.2.3",
		Assets: []Asset{
			{Name: sumsAsset, URL: base + sumsAsset},
			{Name: pqSigAsset, URL: base + pqSigAsset},
		},
	}
	got, err := fetchSums(context.Background(), makeClient(map[string]string{
		base + sumsAsset:  string(sums),
		base + pqSigAsset: " " + pqSig1 + "\n",
	}), relPQ)
	if err != nil || got["liminwall-1.2.3-linux-amd64.zip"] != hex.EncodeToString(sum[:]) {
		t.Fatalf("fetchSums ML-DSA-87 valid failed: got=%v err=%v", got, err)
	}

	// 2) MISSING ML-DSA-87 asset -> REJECTED.
	relNoPQ := &Release{
		TagName: "v1.2.3",
		Assets: []Asset{
			{Name: sumsAsset, URL: base + sumsAsset},
		},
	}
	if _, err := fetchSums(context.Background(), makeClient(map[string]string{
		base + sumsAsset: string(sums),
	}), relNoPQ); err == nil {
		t.Fatal("fetchSums accepted release missing ML-DSA-87 signature")
	}

	// 3) INVALID ML-DSA-87 -> REJECTED.
	if _, err := fetchSums(context.Background(), makeClient(map[string]string{
		base + sumsAsset:  string(sums),
		base + pqSigAsset: wrongPQSig,
	}), relPQ); err == nil {
		t.Fatal("fetchSums accepted invalid ML-DSA-87 signature")
	}

	// 4) Empty releasePQKeys -> REJECTED even with a valid signature.
	releasePQKeys = nil
	if _, err := fetchSums(context.Background(), makeClient(map[string]string{
		base + sumsAsset:  string(sums),
		base + pqSigAsset: pqSig1,
	}), relPQ); err == nil {
		t.Fatal("fetchSums accepted release when releasePQKeys is empty")
	}
}

func TestFetchSumsMLDSA87OnlyMandatoryAndNoEd25519Fallback(t *testing.T) {
	prevPQ := releasePQKeys
	t.Cleanup(func() { releasePQKeys = prevPQ })

	_, pqPrivPEM, pqPubB64, err := GenerateReleasePQKey()
	if err != nil {
		t.Fatal(err)
	}
	releasePQKeys = []string{pqPubB64}

	payload := []byte("liminwall-binary-payload-mldsa87-only")
	sum := sha256.Sum256(payload)
	sums := []byte(hex.EncodeToString(sum[:]) + "  liminwall-1.2.3-linux-amd64.zip\n")
	pqSig, err := SignReleaseSumsPQ(pqPrivPEM, sums)
	if err != nil {
		t.Fatal(err)
	}

	const base = "https://github.com/" + Repo + "/releases/download/v1.2.3/"
	makeClient := func(files map[string]string) *http.Client {
		return &http.Client{Transport: fetchSumsPBTRT(func(req *http.Request) (*http.Response, error) {
			body, ok := files[req.URL.String()]
			code := http.StatusOK
			if !ok {
				code = http.StatusNotFound
			}
			return &http.Response{
				StatusCode: code,
				Body:       io.NopCloser(strings.NewReader(body)),
				Header:     make(http.Header),
			}, nil
		})}
	}

	// 1) ML-DSA-87 only (without legacy SHA256SUMS.sig) MUST be accepted.
	relPQOnly := &Release{
		TagName: "v1.2.3",
		Assets: []Asset{
			{Name: sumsAsset, URL: base + sumsAsset},
			{Name: pqSigAsset, URL: base + pqSigAsset},
		},
	}
	got, err := fetchSums(context.Background(), makeClient(map[string]string{
		base + sumsAsset:  string(sums),
		base + pqSigAsset: pqSig,
	}), relPQOnly)
	if err != nil || got["liminwall-1.2.3-linux-amd64.zip"] != hex.EncodeToString(sum[:]) {
		t.Fatalf("fetchSums must accept valid ML-DSA-87 without legacy SHA256SUMS.sig: got=%v err=%v", got, err)
	}

	// 2) Legacy SHA256SUMS.sig only (without SHA256SUMS.mldsa87.sig) MUST be rejected.
	relLegacyOnly := &Release{
		TagName: "v1.2.3",
		Assets: []Asset{
			{Name: sumsAsset, URL: base + sumsAsset},
			{Name: "SHA256SUMS.sig", URL: base + "SHA256SUMS.sig"},
		},
	}
	if _, err := fetchSums(context.Background(), makeClient(map[string]string{
		base + sumsAsset:        string(sums),
		base + "SHA256SUMS.sig": "dummy-legacy-sig",
	}), relLegacyOnly); err == nil {
		t.Fatal("fetchSums accepted legacy SHA256SUMS.sig without SHA256SUMS.mldsa87.sig")
	}

	// 3) Empty releasePQKeys MUST fail closed even if SHA256SUMS.mldsa87.sig is present.
	releasePQKeys = nil
	if _, err := fetchSums(context.Background(), makeClient(map[string]string{
		base + sumsAsset:  string(sums),
		base + pqSigAsset: pqSig,
	}), relPQOnly); err == nil {
		t.Fatal("fetchSums accepted release when releasePQKeys is empty")
	}
}

func TestSelfupdateSourceDeprecatesEd25519(t *testing.T) {
	for _, name := range []string{"signature.go", "stage.go"} {
		data, err := os.ReadFile(name)
		if err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		src := string(data)
		for _, forbidden := range []string{"crypto/ed25519", "SHA256SUMS.sig", "sigAsset", "releaseKeys", "verifySums("} {
			if strings.Contains(src, forbidden) {
				t.Errorf("%s must not contain deprecated Ed25519 artifact/symbol %q", name, forbidden)
			}
		}
	}
}
