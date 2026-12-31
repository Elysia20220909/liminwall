package pqarchive

import (
	"bytes"
	"crypto/rand"
	"io"
	"testing"
)

func BenchmarkPQArchiveEncryptDecrypt4M(b *testing.B) {
	for _, suite := range []Suite{SuiteMLKEM1024P384, SuiteMLKEM1024} {
		b.Run(suite.String(), func(b *testing.B) { benchmarkPQArchive(b, suite) })
	}
}

func benchmarkPQArchive(b *testing.B, suite Suite) {
	pub, priv, err := GenerateKey(suite)
	if err != nil {
		b.Fatal(err)
	}
	const size = 4 << 20
	plain := make([]byte, size)
	if _, err := rand.Read(plain); err != nil {
		b.Fatal(err)
	}
	var ctBuf bytes.Buffer
	ctBuf.Grow(size + 65536)
	if err := EncryptStream(&ctBuf, bytes.NewReader(plain), pub, DefaultChunkSize); err != nil {
		b.Fatal(err)
	}
	ct := ctBuf.Bytes()

	b.Run("encrypt_4M", func(b *testing.B) {
		b.SetBytes(size)
		b.ReportAllocs()
		for b.Loop() {
			if err := EncryptStream(io.Discard, bytes.NewReader(plain), pub, DefaultChunkSize); err != nil {
				b.Fatal(err)
			}
		}
	})

	b.Run("decrypt_4M", func(b *testing.B) {
		b.SetBytes(size)
		b.ReportAllocs()
		for b.Loop() {
			if err := DecryptStream(io.Discard, bytes.NewReader(ct), priv); err != nil {
				b.Fatal(err)
			}
		}
	})
}
