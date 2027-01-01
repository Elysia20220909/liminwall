package pqarchive

import (
	"bytes"
	"testing"
)

type writeCountingBuffer struct {
	bytes.Buffer
	writes int
}

func (b *writeCountingBuffer) Write(p []byte) (int, error) {
	b.writes++
	return b.Buffer.Write(p)
}

func TestEncryptStreamWritesOneFramePerChunk(t *testing.T) {
	pub, priv, err := GenerateKey(SuiteMLKEM768X25519)
	if err != nil {
		t.Fatalf("GenerateKey: %v", err)
	}
	const chunkSize = minChunkSize                                         // 4 KiB
	plain := bytes.Repeat([]byte("liminwall-pq-frame-check-0123456"), 512) // 16 KiB = 4 chunks

	var dst writeCountingBuffer
	if err := EncryptStream(&dst, bytes.NewReader(plain), pub, chunkSize); err != nil {
		t.Fatalf("EncryptStream: %v", err)
	}
	// Expect 1 write for stream header + 1 combined frame write per chunk (4 chunks = 5 writes total).
	if dst.writes != 5 {
		t.Fatalf("EncryptStream issued %d dst.Write calls, want 5 (1 header + 4 framed chunks)", dst.writes)
	}

	var dec bytes.Buffer
	if err := DecryptStream(&dec, bytes.NewReader(dst.Bytes()), priv); err != nil {
		t.Fatalf("DecryptStream: %v", err)
	}
	if !bytes.Equal(dec.Bytes(), plain) {
		t.Fatal("round-trip plaintext mismatch")
	}
}
