package selfupdate

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/cloudflare/circl/sign/mldsa/mldsa87"
)

const testSums = "0000000000000000000000000000000000000000000000000000000000000001  liminwall-1.2.3-linux-amd64.zip\n"

// signedRelease は、SHA256SUMS と（pqSig が空でなければ）SHA256SUMS.mldsa87.sig を持つリリースと、
// その中身を返す偽のクライアントを作る。GitHub には接続しない。
func signedRelease(sums, pqSig string) (*Release, *http.Client) {
	const base = "https://github.com/" + Repo + "/releases/download/v1.2.3/"
	files := map[string]string{base + sumsAsset: sums}
	rel := &Release{TagName: "v1.2.3", Assets: []Asset{{Name: sumsAsset, URL: base + sumsAsset}}}
	if pqSig != "" {
		files[base+pqSigAsset] = pqSig
		rel.Assets = append(rel.Assets, Asset{Name: pqSigAsset, URL: base + pqSigAsset})
	}
	client := &http.Client{Transport: rtFunc(func(r *http.Request) (*http.Response, error) {
		body, ok := files[r.URL.String()]
		status := http.StatusOK
		if !ok {
			status = http.StatusNotFound
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body)), Header: make(http.Header)}, nil
	})}
	return rel, client
}

// trustTestKey は、このテストの間だけ、新しく作った ML-DSA-87 鍵を配布物の署名鍵にする。
func trustTestKey(t *testing.T) (pubPEM, privPEM []byte) {
	t.Helper()
	pubPEM, privPEM, pubB64, err := GenerateReleasePQKey()
	if err != nil {
		t.Fatal(err)
	}
	prevPQ := releasePQKeys
	releasePQKeys = []string{pubB64}
	t.Cleanup(func() {
		releasePQKeys = prevPQ
	})
	return pubPEM, privPEM
}

func signTestSums(t *testing.T, privPEM []byte, msg string) string {
	t.Helper()
	sig, err := SignReleaseSumsPQ(privPEM, []byte(msg))
	if err != nil {
		t.Fatal(err)
	}
	return sig
}

func TestFetchSumsAcceptsSignedChecksums(t *testing.T) {
	_, privPEM := trustTestKey(t)
	rel, client := signedRelease(testSums, signTestSums(t, privPEM, testSums)+"\n")
	sums, err := fetchSums(context.Background(), client, rel)
	if err != nil {
		t.Fatalf("a correctly signed SHA256SUMS must be accepted: %v", err)
	}
	if len(sums) != 1 {
		t.Errorf("sums = %v, want the one entry", sums)
	}
}

// 配布元を書き換えられる攻撃者は zip と SHA256SUMS を両方差し替えられる。
// ML-DSA-87 署名が合わないかぎり、どの形でも更新を拒否する。
func TestFetchSumsRejectsUnsignedOrTamperedChecksums(t *testing.T) {
	_, privPEM := trustTestKey(t)
	_, otherPrivPEM, _, err := GenerateReleasePQKey()
	if err != nil {
		t.Fatal(err)
	}
	tampered := strings.Replace(testSums, "1  liminwall", "2  liminwall", 1)

	for name, c := range map[string]struct{ sums, sig string }{
		"no signature asset":       {testSums, ""},
		"checksums changed":        {tampered, signTestSums(t, privPEM, testSums)},
		"signed by another key":    {testSums, signTestSums(t, otherPrivPEM, testSums)},
		"signature is not base64":  {testSums, "not a signature"},
		"signature has wrong size": {testSums, base64.StdEncoding.EncodeToString([]byte("short"))},
	} {
		rel, client := signedRelease(c.sums, c.sig)
		if _, err := fetchSums(context.Background(), client, rel); err == nil {
			t.Errorf("%s: fetchSums accepted the checksums", name)
		}
	}
}

// 鍵を 1 本も埋め込んでいないビルドは、どの配布物も受け入れない（fail-closed）。
func TestFetchSumsRejectsWhenNoKeyIsTrusted(t *testing.T) {
	_, privPEM := trustTestKey(t)
	releasePQKeys = nil
	rel, client := signedRelease(testSums, signTestSums(t, privPEM, testSums))
	if _, err := fetchSums(context.Background(), client, rel); err == nil {
		t.Error("with no trusted PQ key, fetchSums accepted the checksums")
	}
}

// 埋め込んだ ML-DSA-87 公開鍵は、どれも FIPS 204 の公開鍵として読める（RFC 0008）。
func TestEmbeddedReleasePQKeysAreValid(t *testing.T) {
	if len(releasePQKeys) < 2 {
		t.Fatalf("releasePQKeys has %d entries, want at least 2 (primary + backup)", len(releasePQKeys))
	}
	for i, k := range releasePQKeys {
		raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(k))
		if err != nil || len(raw) != mldsa87.PublicKeySize {
			t.Fatalf("releasePQKeys[%d] is not a base64 ML-DSA-87 public key (len=%d, err=%v)", i, len(raw), err)
		}
		var pub mldsa87.PublicKey
		if err := pub.UnmarshalBinary(raw); err != nil {
			t.Fatalf("releasePQKeys[%d] UnmarshalBinary failed: %v", i, err)
		}
	}
}

// Liminwall のリリース署名鍵は派生元の ARTEX 鍵と完全に分離されており、主鍵・予備鍵が重複しないこと。
func TestEmbeddedReleaseKeysAreDedicatedToLiminwall(t *testing.T) {
	legacyPQSHA256 := map[string]bool{
		"9a6b0dd956718ce4fc15db59504c64b22843ff7f3bd02798b38235f65a5f66a0": true,
		"f4f29af1c2d1fd1161f62e09aad2bac704e35a659d16257d1fc2646dc6fd1119": true,
	}

	if len(releasePQKeys) < 2 {
		t.Fatalf("releasePQKeys has %d entries, want at least 2 (primary + backup)", len(releasePQKeys))
	}
	seenPQ := make(map[string]bool, len(releasePQKeys))
	for i, k := range releasePQKeys {
		raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(k))
		if err != nil {
			t.Fatalf("releasePQKeys[%d] decode failed: %v", i, err)
		}
		sum := sha256.Sum256(raw)
		fp := hex.EncodeToString(sum[:])
		if legacyPQSHA256[fp] {
			t.Errorf("releasePQKeys[%d] reuses a legacy ARTEX ML-DSA-87 public key (sha256=%s)", i, fp)
		}
		if seenPQ[fp] {
			t.Errorf("releasePQKeys[%d] duplicates another ML-DSA-87 key (sha256=%s)", i, fp)
		}
		seenPQ[fp] = true
	}
}

// OpenSSL を使わずに、純正 Go ML-DSA-87 の署名・PEM 検証・fetchSums 検証が一貫して通ること。
func TestPureMLDSA87SignatureVerifiesWithoutOpenSSL(t *testing.T) {
	pubPEM, privPEM := trustTestKey(t)
	sig := signTestSums(t, privPEM, testSums)
	if err := VerifyReleaseSumsPQWithPEM(pubPEM, []byte(testSums), sig); err != nil {
		t.Fatalf("VerifyReleaseSumsPQWithPEM failed: %v", err)
	}
	rel, client := signedRelease(testSums, sig)
	if _, err := fetchSums(context.Background(), client, rel); err != nil {
		t.Errorf("fetchSums failed on pure ML-DSA-87 signature: %v", err)
	}
}

// release.yml は下書きまでを作り（公開は署名の後）、main に無いコミットのタグを拒否する。
// sign-release.sh は Ed25519（SHA256SUMS.sig / release.pem）を使わず、ML-DSA-87 のみで署名・公開する。
func TestReleaseWorkflowDraftsAndRequiresMain(t *testing.T) {
	workflow, err := os.ReadFile(filepath.Join("..", "..", "..", ".github", "workflows", "release.yml"))
	if err != nil {
		t.Fatal(err)
	}
	wf := string(workflow)
	for _, needle := range []string{"--draft", `git merge-base --is-ancestor "$GITHUB_SHA" FETCH_HEAD`, pqSigAsset} {
		if !strings.Contains(wf, needle) {
			t.Errorf("release.yml に %q がありません", needle)
		}
	}
	if strings.Contains(wf, "SHA256SUMS.sig") {
		t.Error("release.yml に廃止された SHA256SUMS.sig への参照が残っています")
	}

	script, err := os.ReadFile(filepath.Join("..", "..", "..", "scripts", "release", "sign-release.sh"))
	if err != nil {
		t.Fatal(err)
	}
	sh := string(script)
	for _, required := range []string{pqSigAsset, "--draft=false", "pq sign", "pq verify"} {
		if !strings.Contains(sh, required) {
			t.Errorf("scripts/release/sign-release.sh に必須要素 %q がありません", required)
		}
	}
	for _, forbidden := range []string{"SHA256SUMS.sig", "release.pem", "openssl", "LIMINWALL_RELEASE_KEY", "LIMINWALL_REQUIRE_PQ_SIGN"} {
		if strings.Contains(sh, forbidden) {
			t.Errorf("scripts/release/sign-release.sh に廃止された Ed25519 要素 %q が残っています", forbidden)
		}
	}
}

func TestSignAndVerifyPQAcceptsCurrentAndLegacyPEM(t *testing.T) {
	pubPEM, privPEM, _, err := GenerateReleasePQKey()
	if err != nil {
		t.Fatalf("GenerateReleasePQKey: %v", err)
	}
	if !bytes.Contains(pubPEM, []byte(pemTypeMLDSA87Public)) || !bytes.Contains(privPEM, []byte(pemTypeMLDSA87Private)) {
		t.Fatalf("generated keys must use LIMINWALL ML-DSA-87 PEM headers")
	}

	sums := []byte(testSums)
	sig, err := SignReleaseSumsPQ(privPEM, sums)
	if err != nil {
		t.Fatalf("SignReleaseSumsPQ (current PEM): %v", err)
	}
	if err := VerifyReleaseSumsPQWithPEM(pubPEM, sums, sig); err != nil {
		t.Fatalf("VerifyReleaseSumsPQWithPEM (current PEM): %v", err)
	}

	for _, leg := range []struct {
		name, pub, priv string
	}{
		{"kurogaki", legacyKurogakiPEMTypeMLDSA87Public, legacyKurogakiPEMTypeMLDSA87Private},
		{"artex", legacyPEMTypeMLDSA87Public, legacyPEMTypeMLDSA87Private},
	} {
		legacyPriv := bytes.ReplaceAll(privPEM, []byte(pemTypeMLDSA87Private), []byte(leg.priv))
		legacyPub := bytes.ReplaceAll(pubPEM, []byte(pemTypeMLDSA87Public), []byte(leg.pub))
		legacySig, err := SignReleaseSumsPQ(legacyPriv, sums)
		if err != nil {
			t.Fatalf("SignReleaseSumsPQ (legacy %s PEM): %v", leg.name, err)
		}
		if err := VerifyReleaseSumsPQWithPEM(legacyPub, sums, legacySig); err != nil {
			t.Fatalf("VerifyReleaseSumsPQWithPEM (legacy %s PEM): %v", leg.name, err)
		}
		if err := VerifyReleaseSumsPQWithPEM(pubPEM, sums, legacySig); err != nil {
			t.Fatalf("VerifyReleaseSumsPQWithPEM (cross current pub / legacy %s sig): %v", leg.name, err)
		}
	}

	unknownPriv := bytes.ReplaceAll(privPEM, []byte(pemTypeMLDSA87Private), []byte("UNKNOWN ML-DSA-87 PRIVATE KEY"))
	if _, err := SignReleaseSumsPQ(unknownPriv, sums); err == nil {
		t.Fatal("unknown private PEM header must be rejected")
	}
	unknownPub := bytes.ReplaceAll(pubPEM, []byte(pemTypeMLDSA87Public), []byte("UNKNOWN ML-DSA-87 PUBLIC KEY"))
	if err := VerifyReleaseSumsPQWithPEM(unknownPub, sums, sig); err == nil {
		t.Fatal("unknown public PEM header must be rejected")
	}
}
