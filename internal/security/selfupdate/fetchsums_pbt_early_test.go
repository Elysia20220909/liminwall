package selfupdate

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"strings"
	"testing"
	"testing/quick"

	"github.com/cloudflare/circl/sign/mldsa/mldsa87"
)

// fetchSums must refuse any SHA256SUMS that lacks a valid ML-DSA-87 signature from a
// pinned releasePQKeys entry, including legacy Ed25519-only releases.

type fetchSumsPBTRT func(*http.Request) (*http.Response, error)

func (f fetchSumsPBTRT) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestFetchSumsRejectsUnsignedOrUntrustedProperty(t *testing.T) {
	// Pre-generate one untrusted ML-DSA-87 keypair so each PBT iteration stays fast.
	_, untrustedPrivPEM, _, err := GenerateReleasePQKey()
	if err != nil {
		t.Fatal(err)
	}

	cfg := &quick.Config{
		MaxCount: 150,
		Rand:     rand.New(rand.NewSource(7001)),
	}
	prop := func(seed int64, mode uint8, payload []byte) bool {
		r := rand.New(rand.NewSource(seed))
		sum := sha256.Sum256(payload)
		ver := fmt.Sprintf("%d.%d.%d", r.Intn(20), r.Intn(20), r.Intn(20))
		sums := fmt.Sprintf("%s  liminwall-%s-linux-amd64.zip\n", hex.EncodeToString(sum[:]), ver)

		base := "https://github.com/" + Repo + "/releases/download/v" + ver + "/"
		files := map[string]string{base + sumsAsset: sums}
		rel := &Release{
			TagName: "v" + ver,
			Assets:  []Asset{{Name: sumsAsset, URL: base + sumsAsset}},
		}

		switch mode % 5 {
		case 0:
			// No SHA256SUMS.mldsa87.sig asset at all.
		case 1:
			// Signed by an untrusted ML-DSA-87 key.
			sig, err := SignReleaseSumsPQ(untrustedPrivPEM, []byte(sums))
			if err != nil {
				return false
			}
			files[base+pqSigAsset] = sig
			rel.Assets = append(rel.Assets, Asset{Name: pqSigAsset, URL: base + pqSigAsset})
		case 2:
			// Not valid base64.
			files[base+pqSigAsset] = "!!!not-base64!!!"
			rel.Assets = append(rel.Assets, Asset{Name: pqSigAsset, URL: base + pqSigAsset})
		case 3:
			// Valid base64, wrong length (!= mldsa87.SignatureSize).
			rawLen := r.Intn(mldsa87.SignatureSize - 1)
			buf := make([]byte, rawLen)
			r.Read(buf)
			files[base+pqSigAsset] = base64.StdEncoding.EncodeToString(buf)
			rel.Assets = append(rel.Assets, Asset{Name: pqSigAsset, URL: base + pqSigAsset})
		case 4:
			// Legacy SHA256SUMS.sig only, without SHA256SUMS.mldsa87.sig.
			files[base+"SHA256SUMS.sig"] = base64.StdEncoding.EncodeToString(make([]byte, 64))
			rel.Assets = append(rel.Assets, Asset{Name: "SHA256SUMS.sig", URL: base + "SHA256SUMS.sig"})
		}

		client := &http.Client{Transport: fetchSumsPBTRT(func(req *http.Request) (*http.Response, error) {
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

		if got, err := fetchSums(context.Background(), client, rel); err == nil {
			t.Logf("fetchSums accepted unsigned/untrusted checksums (mode=%d): %v", mode%5, got)
			return false
		}
		return true
	}
	if err := quick.Check(prop, cfg); err != nil {
		t.Fatal(err)
	}
}
