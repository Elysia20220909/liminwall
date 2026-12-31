package pqarchive

import (
	"bytes"
	"crypto/hpke"
	"crypto/rand"
	"encoding/binary"
	"encoding/pem"
	"errors"
	"testing"
)

func TestArchiveSuitePolicy(t *testing.T) {
	for name, want := range map[string]Suite{"": SuiteMLKEM1024P384, "mlkem1024": 3, "mlkem768-x25519": 2} {
		if got, err := ParseSuite(name); err != nil || got != want {
			t.Errorf("ParseSuite(%q) = %v, %v, want %d", name, got, err, want)
		}
	}
	for _, s := range []Suite{SuiteMLKEM1024P384, SuiteMLKEM1024, SuiteMLKEM768X25519, 0, 255} {
		if s.AllowsNewEncryption() != (s == 1 || s == 3) {
			t.Errorf("unexpected encryption policy for %v", s)
		}
	}
	kem, kdf, aead, err := SuiteMLKEM1024.primitives()
	if err != nil || kem.ID() != hpke.MLKEM1024().ID() || kdf.ID() != hpke.HKDFSHA512().ID() || aead.ID() != hpke.AES256GCM().ID() {
		t.Fatalf("wrong ML-KEM-1024 suite: %v", err)
	}
}

func TestDeprecatedSuiteRejectsNewOperations(t *testing.T) {
	key, err := hpke.MLKEM768X25519().GenerateKey()
	if err != nil {
		t.Fatal(err)
	}
	pub := &PublicKey{Suite: SuiteMLKEM768X25519, key: key.PublicKey()}
	data := pem.EncodeToMemory(&pem.Block{Type: pemTypePublic, Headers: map[string]string{"Suite": "mlkem768-x25519"}, Bytes: pub.key.Bytes()})
	if pk, sk, err := GenerateKey(pub.Suite); !errors.Is(err, ErrDeprecatedSuite) || pk != nil || sk != nil {
		t.Errorf("GenerateKey: %v", err)
	}
	if b, err := MarshalPublicKeyPEM(pub); !errors.Is(err, ErrDeprecatedSuite) || b != nil {
		t.Errorf("MarshalPublicKeyPEM: %v", err)
	}
	if pk, err := ParsePublicKeyPEM(data); !errors.Is(err, ErrDeprecatedSuite) || pk != nil {
		t.Errorf("ParsePublicKeyPEM: %v", err)
	}
	var out bytes.Buffer
	if err := EncryptStream(&out, bytes.NewReader(nil), pub, 0); !errors.Is(err, ErrDeprecatedSuite) || out.Len() != 0 {
		t.Errorf("EncryptStream: %v, wrote %d bytes", err, out.Len())
	}
}

func TestRejectMislabeledPublicKey(t *testing.T) {
	pub, _, err := GenerateKey(SuiteMLKEM1024P384)
	if err != nil {
		t.Fatal(err)
	}
	pub.Suite = SuiteMLKEM1024
	if _, err := MarshalPublicKeyPEM(pub); !errors.Is(err, ErrInvalidKey) {
		t.Errorf("MarshalPublicKeyPEM: %v", err)
	}
	var out bytes.Buffer
	if err := EncryptStream(&out, bytes.NewReader(nil), pub, 0); !errors.Is(err, ErrInvalidKey) || out.Len() != 0 {
		t.Errorf("EncryptStream: %v, wrote %d bytes", err, out.Len())
	}
}

func TestInvalidKeyPEM(t *testing.T) {
	for _, suite := range []string{"", "unknown", "mlkem1024"} {
		block := &pem.Block{Type: pemTypePublic, Headers: map[string]string{"Suite": suite}, Bytes: []byte{1}}
		if _, err := ParsePublicKeyPEM(pem.EncodeToMemory(block)); !errors.Is(err, ErrInvalidKey) {
			t.Errorf("public suite %q: %v", suite, err)
		}
		block.Type = pemTypePrivate
		if _, err := ParsePrivateKeyPEM(pem.EncodeToMemory(block)); !errors.Is(err, ErrInvalidKey) {
			t.Errorf("private suite %q: %v", suite, err)
		}
	}
}

func TestDecryptLegacyArchive(t *testing.T) {
	key, err := hpke.MLKEM768X25519().GenerateKey()
	if err != nil {
		t.Fatal(err)
	}
	raw, err := key.Bytes()
	if err != nil {
		t.Fatal(err)
	}
	priv, err := ParsePrivateKeyPEM(pem.EncodeToMemory(&pem.Block{
		Type: "LIMINWALL PQ ARCHIVE PRIVATE KEY", Headers: map[string]string{"Suite": "mlkem768-x25519"}, Bytes: raw,
	}))
	if err != nil {
		t.Fatal(err)
	}
	// Reproduce the v1 writer independently of the current encryption policy.
	for _, magic := range []string{"KUROPQ01", "LIMWPQ01"} {
		t.Run(magic, func(t *testing.T) {
			enc, sender, err := hpke.NewSender(key.PublicKey(), hpke.HKDFSHA256(), hpke.AES256GCM(), []byte("liminwall/pqarchive/v1"))
			if err != nil {
				t.Fatal(err)
			}
			header := binary.BigEndian.AppendUint32([]byte(magic+"\x01\x02"), 4096)
			header = append(binary.BigEndian.AppendUint16(header, uint16(len(enc))), enc...)
			aad := append(binary.BigEndian.AppendUint64(bytes.Clone(header), 0), 1)
			ct, err := sender.Seal(aad, []byte("legacy archive"))
			if err != nil {
				t.Fatal(err)
			}
			stream := append(binary.BigEndian.AppendUint32(header, uint32(len(ct))), 1)
			stream = append(stream, ct...)
			var got bytes.Buffer
			if err := DecryptStream(&got, bytes.NewReader(stream), priv); err != nil || got.String() != "legacy archive" {
				t.Fatalf("legacy decrypt: %v, got %q", err, got.String())
			}
			otherMagic := "LIMWPQ01"
			if magic == "LIMWPQ01" {
				otherMagic = "KUROPQ01"
			}
			copy(stream, otherMagic)
			if err := DecryptStream(&bytes.Buffer{}, bytes.NewReader(stream), priv); !errors.Is(err, ErrDecryptFailed) {
				t.Fatalf("substituted magic: %v", err)
			}
		})
	}
}

func TestEncryptDecryptRoundTripAllSuitesAndSizes(t *testing.T) {
	for _, suite := range []Suite{SuiteMLKEM1024P384, SuiteMLKEM1024} {
		t.Run(suite.String(), func(t *testing.T) {
			pub, priv, err := GenerateKey(suite)
			if err != nil {
				t.Fatalf("GenerateKey: %v", err)
			}
			pubPEM, err := MarshalPublicKeyPEM(pub)
			if err != nil {
				t.Fatalf("MarshalPublicKeyPEM: %v", err)
			}
			privPEM, err := MarshalPrivateKeyPEM(priv)
			if err != nil {
				t.Fatalf("MarshalPrivateKeyPEM: %v", err)
			}
			pub2, err := ParsePublicKeyPEM(pubPEM)
			if err != nil {
				t.Fatalf("ParsePublicKeyPEM: %v", err)
			}
			priv2, err := ParsePrivateKeyPEM(privPEM)
			if err != nil {
				t.Fatalf("ParsePrivateKeyPEM: %v", err)
			}

			// Test empty, small, exact chunk boundary, chunk+1, and multi-chunk payloads.
			const chunk = minChunkSize // 4 KiB
			for _, size := range []int{0, 1, 17, chunk - 1, chunk, chunk + 1, chunk*3 + 123} {
				plain := make([]byte, size)
				if _, err := rand.Read(plain); err != nil {
					t.Fatal(err)
				}
				var ct bytes.Buffer
				if err := EncryptStream(&ct, bytes.NewReader(plain), pub2, chunk); err != nil {
					t.Fatalf("size %d EncryptStream: %v", size, err)
				}
				var got bytes.Buffer
				if err := DecryptStream(&got, bytes.NewReader(ct.Bytes()), priv2); err != nil {
					t.Fatalf("size %d DecryptStream: %v", size, err)
				}
				if !bytes.Equal(got.Bytes(), plain) {
					t.Fatalf("size %d mismatch: got %d bytes", size, got.Len())
				}
			}
		})
	}
}

func TestDecryptRejectsWrongKeyTamperTruncationAndTrailingBytes(t *testing.T) {
	pub, priv, err := GenerateKey(SuiteMLKEM1024P384)
	if err != nil {
		t.Fatal(err)
	}
	_, wrongPriv, err := GenerateKey(SuiteMLKEM1024P384)
	if err != nil {
		t.Fatal(err)
	}
	_, otherSuitePriv, err := GenerateKey(SuiteMLKEM1024)
	if err != nil {
		t.Fatal(err)
	}

	plain := bytes.Repeat([]byte("liminwall-evidence-block-0123456789abcdef"), 500) // > 4 chunks at 4 KiB
	var ctBuf bytes.Buffer
	if err := EncryptStream(&ctBuf, bytes.NewReader(plain), pub, minChunkSize); err != nil {
		t.Fatal(err)
	}
	ct := ctBuf.Bytes()

	// 1. Wrong private key (same suite)
	if err := DecryptStream(&bytes.Buffer{}, bytes.NewReader(ct), wrongPriv); !errors.Is(err, ErrDecryptFailed) {
		t.Fatalf("wrong key: err = %v, want ErrDecryptFailed", err)
	}
	// 2. Wrong suite private key
	if err := DecryptStream(&bytes.Buffer{}, bytes.NewReader(ct), otherSuitePriv); !errors.Is(err, ErrDecryptFailed) {
		t.Fatalf("other suite key: err = %v, want ErrDecryptFailed", err)
	}
	// 3. Bit flip in header, encapsulated key, and ciphertext body
	for _, pos := range []int{0, 8, 9, 12, 20, len(ct) / 2, len(ct) - 1} {
		bad := append([]byte(nil), ct...)
		bad[pos] ^= 0x01
		if err := DecryptStream(&bytes.Buffer{}, bytes.NewReader(bad), priv); err == nil {
			t.Fatalf("bit flip at offset %d was accepted", pos)
		}
	}
	// 4. Truncation before final chunk
	if err := DecryptStream(&bytes.Buffer{}, bytes.NewReader(ct[:len(ct)-1]), priv); err == nil {
		t.Fatal("truncated ciphertext was accepted")
	}
	// 5. Trailing garbage after final chunk
	withExtra := append(append([]byte(nil), ct...), 0x00)
	if err := DecryptStream(&bytes.Buffer{}, bytes.NewReader(withExtra), priv); !errors.Is(err, ErrTrailingData) {
		t.Fatalf("trailing data: err = %v, want ErrTrailingData", err)
	}
}
