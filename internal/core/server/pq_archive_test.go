package server

import (
	"bytes"
	"crypto/hpke"
	"encoding/pem"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/Elysia20220909/liminwall/internal/security/pqarchive"
)

func TestResolveArchivePQPublicKeyAndStreamEncrypt(t *testing.T) {
	for _, suite := range []pqarchive.Suite{pqarchive.SuiteMLKEM1024P384, pqarchive.SuiteMLKEM1024} {
		t.Run(suite.String(), func(t *testing.T) { testArchivePQStream(t, suite) })
	}
}

func testArchivePQStream(t *testing.T, suite pqarchive.Suite) {
	pub, priv, err := pqarchive.GenerateKey(suite)
	if err != nil {
		t.Fatal(err)
	}
	pubPEM, err := pqarchive.MarshalPublicKeyPEM(pub)
	if err != nil {
		t.Fatal(err)
	}

	// 1. Inline PEM from request body
	got, err := resolveArchivePQPublicKey(string(pubPEM))
	if err != nil || got.Suite != suite {
		t.Fatalf("inline PEM: got=%v err=%v", got, err)
	}

	// 2. File path via LIMINWALL_ARCHIVE_PQ_PUBKEY env var
	pubFile := filepath.Join(t.TempDir(), "recipient.pub.pem")
	if err := os.WriteFile(pubFile, pubPEM, 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv(archivePQPubKeyVar, pubFile)
	got, err = resolveArchivePQPublicKey("")
	if err != nil || got.Suite != suite {
		t.Fatalf("env file PEM: got=%v err=%v", got, err)
	}

	// 3. Round-trip stream encrypt -> offline decrypt
	plain := []byte("cold-task-archive-stream-payload")
	var enc bytes.Buffer
	if err := pqarchive.EncryptStream(&enc, bytes.NewReader(plain), got, 0); err != nil {
		t.Fatal(err)
	}
	var dec bytes.Buffer
	if err := pqarchive.DecryptStream(&dec, bytes.NewReader(enc.Bytes()), priv); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(dec.Bytes(), plain) {
		t.Fatalf("decrypted mismatch: got %q want %q", dec.Bytes(), plain)
	}

	// 4. Reject invalid PEM
	if _, err := resolveArchivePQPublicKey("not-a-pem"); err == nil {
		t.Fatal("accepted invalid PEM")
	}
}

func legacyArchivePublicPEM(t *testing.T) []byte {
	t.Helper()
	key, err := hpke.MLKEM768X25519().GenerateKey()
	if err != nil {
		t.Fatal(err)
	}
	return pem.EncodeToMemory(&pem.Block{
		Type: "LIMINWALL PQ ARCHIVE PUBLIC KEY", Headers: map[string]string{"Suite": "mlkem768-x25519"}, Bytes: key.PublicKey().Bytes(),
	})
}

func TestResolveArchivePQRejectsDeprecatedSuite(t *testing.T) {
	data := string(legacyArchivePublicPEM(t))
	t.Setenv(archivePQPubKeyVar, data)
	for _, req := range []string{data, ""} {
		if pub, err := resolveArchivePQPublicKey(req); pub != nil || !errors.Is(err, pqarchive.ErrDeprecatedSuite) {
			t.Errorf("legacy archive public key: %v", err)
		}
	}
}
