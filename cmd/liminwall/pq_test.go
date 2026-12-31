package main

import (
	"bytes"
	"crypto/hpke"
	"encoding/binary"
	"encoding/pem"
	"os"
	"path/filepath"
	"testing"
)

func TestPQCLIArchiveEncryptDecryptAndReleaseSignVerify(t *testing.T) {
	for _, suite := range []string{"mlkem1024-p384", "mlkem1024"} {
		t.Run(suite, func(t *testing.T) { testPQCLIArchive(t, suite) })
	}
	t.Run("release", testPQCLIRelease)
}

func testPQCLIArchive(t *testing.T, suite string) {
	dir := t.TempDir()

	// 1. Archive HPKE keygen -> encrypt -> decrypt roundtrip
	prefix := filepath.Join(dir, "archive")
	if code := runPQ([]string{"keygen", "-suite", suite, "-out", prefix}); code != 0 {
		t.Fatalf("pq keygen exit=%d", code)
	}
	pub, err := os.ReadFile(prefix + ".pub.pem")
	block, _ := pem.Decode(pub)
	if err != nil || block == nil || block.Headers["Suite"] != suite {
		t.Fatalf("missing suite %q in public PEM: %v", suite, err)
	}
	plainIn := filepath.Join(dir, "sample.tar.zst")
	want := bytes.Repeat([]byte("task-archive-payload-"), 4000)
	if err := os.WriteFile(plainIn, want, 0o600); err != nil {
		t.Fatal(err)
	}
	encPath := filepath.Join(dir, "sample.tar.zst.pq")
	if code := runPQ([]string{"encrypt", "-pub", prefix + ".pub.pem", "-in", plainIn, "-out", encPath}); code != 0 {
		t.Fatalf("pq encrypt exit=%d", code)
	}
	decPath := filepath.Join(dir, "restored.tar.zst")
	if code := runPQ([]string{"decrypt", "-key", prefix + ".key.pem", "-in", encPath, "-out", decPath}); code != 0 {
		t.Fatalf("pq decrypt exit=%d", code)
	}
	got, err := os.ReadFile(decPath)
	if err != nil || !bytes.Equal(got, want) {
		t.Fatalf("decrypted content mismatch: err=%v len=%d want=%d", err, len(got), len(want))
	}

	// Tampered encrypted file must fail and leave no output file on disk.
	ct, err := os.ReadFile(encPath)
	if err != nil {
		t.Fatal(err)
	}
	ct[len(ct)-1] ^= 0xFF
	badEnc := filepath.Join(dir, "bad.pq")
	if err := os.WriteFile(badEnc, ct, 0o600); err != nil {
		t.Fatal(err)
	}
	badOut := filepath.Join(dir, "must-not-exist.tar.zst")
	if code := runPQ([]string{"decrypt", "-key", prefix + ".key.pem", "-in", badEnc, "-out", badOut}); code == 0 {
		t.Fatal("pq decrypt accepted tampered ciphertext")
	}
	if _, err := os.Stat(badOut); !os.IsNotExist(err) {
		t.Fatalf("failed pq decrypt left partial output file: %v", err)
	}

	if matches, err := filepath.Glob(filepath.Join(dir, ".liminwall-pq-*")); err != nil || len(matches) != 0 {
		t.Fatalf("temporary files left after failure: %v, %v", matches, err)
	}
}

func TestPQCLIDeprecatedSuite(t *testing.T) {
	dir := t.TempDir()
	prefix := filepath.Join(dir, "new")
	if code := runPQ([]string{"keygen", "-suite", "mlkem768-x25519", "-out", prefix}); code != 1 {
		t.Errorf("legacy keygen exit=%d", code)
	}
	key, err := hpke.MLKEM768X25519().GenerateKey()
	if err != nil {
		t.Fatal(err)
	}
	raw, err := key.Bytes()
	if err != nil {
		t.Fatal(err)
	}
	write := func(name string, data []byte) string {
		t.Helper()
		path := filepath.Join(dir, name)
		if err := os.WriteFile(path, data, 0o600); err != nil {
			t.Fatal(err)
		}
		return path
	}
	headers := map[string]string{"Suite": "mlkem768-x25519"}
	pub := write("old.pub.pem", pem.EncodeToMemory(&pem.Block{Type: "LIMINWALL PQ ARCHIVE PUBLIC KEY", Headers: headers, Bytes: key.PublicKey().Bytes()}))
	priv := write("old.key.pem", pem.EncodeToMemory(&pem.Block{Type: "LIMINWALL PQ ARCHIVE PRIVATE KEY", Headers: headers, Bytes: raw}))
	out := filepath.Join(dir, "new.pq")
	if code := runPQ([]string{"encrypt", "-pub", pub, "-in", write("plain", []byte("test")), "-out", out}); code != 1 {
		t.Errorf("legacy encrypt exit=%d", code)
	}
	for _, path := range []string{prefix + ".pub.pem", prefix + ".key.pem", out} {
		if _, err := os.Stat(path); !os.IsNotExist(err) {
			t.Errorf("unexpected output %s: %v", path, err)
		}
	}

	// Seal a single final chunk without using the disabled CLI encryption path.
	enc, sender, err := hpke.NewSender(key.PublicKey(), hpke.HKDFSHA256(), hpke.AES256GCM(), []byte("liminwall/pqarchive/v1"))
	if err != nil {
		t.Fatal(err)
	}
	header := binary.BigEndian.AppendUint32([]byte("LIMWPQ01\x01\x02"), 4096)
	header = append(binary.BigEndian.AppendUint16(header, uint16(len(enc))), enc...)
	aad := append(binary.BigEndian.AppendUint64(bytes.Clone(header), 0), 1)
	ct, err := sender.Seal(aad, []byte("old data"))
	if err != nil {
		t.Fatal(err)
	}
	stream := append(binary.BigEndian.AppendUint32(header, uint32(len(ct))), 1)
	archive := write("old.pq", append(stream, ct...))
	restored := filepath.Join(dir, "restored")
	if code := runPQ([]string{"decrypt", "-key", priv, "-in", archive, "-out", restored}); code != 0 {
		t.Fatalf("legacy decrypt exit=%d", code)
	}
	if got, err := os.ReadFile(restored); err != nil || string(got) != "old data" {
		t.Fatalf("legacy plaintext mismatch: %v", err)
	}
}

func testPQCLIRelease(t *testing.T) {
	dir := t.TempDir()
	sigPrefix := filepath.Join(dir, "rel")
	if code := runPQ([]string{"sign-keygen", "-out", sigPrefix}); code != 0 {
		t.Fatalf("pq sign-keygen exit=%d", code)
	}
	sumsPath := filepath.Join(dir, "SHA256SUMS")
	if err := os.WriteFile(sumsPath, []byte("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  liminwall.zip\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	sigPath := filepath.Join(dir, "SHA256SUMS.mldsa87.sig")
	if code := runPQ([]string{"sign", "-key", sigPrefix + ".key.pem", "-in", sumsPath, "-out", sigPath}); code != 0 {
		t.Fatalf("pq sign exit=%d", code)
	}
	if code := runPQ([]string{"verify", "-pub", sigPrefix + ".pub.pem", "-in", sumsPath, "-sig", sigPath}); code != 0 {
		t.Fatalf("pq verify exit=%d", code)
	}
}
