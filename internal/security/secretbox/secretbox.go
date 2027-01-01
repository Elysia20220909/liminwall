// Package secretbox encrypts small secrets before they are stored (RFC 0006, RFC 0008).
//
// One master key yields one independent subkey per purpose, so a value sealed for
// one purpose cannot be opened as another, and no caller encrypts with the master
// key itself. Values are sealed with AES-256-GCM under a fresh random nonce. The
// caller's context is authenticated but not stored: a value sealed for one row
// does not open when it is copied into another.
//
// Stored forms, text and self-describing so a column can hold a legacy plaintext
// value, an enc:v1: value, or an enc:v2: value during migration:
//
//   - enc:v2: (current, RFC 0008): HKDF-SHA3-512 subkey ("liminwall/secretbox/v2/" + purpose) + AES-256-GCM
//     "enc:v2:" + base64url-nopad( nonce[12] || ciphertext || tag[16] )
//   - enc:v1: (legacy, RFC 0006): HKDF-SHA256 subkey ("liminwall/secretbox/v1/" + purpose) + AES-256-GCM
//     "enc:v1:" + base64url-nopad( nonce[12] || ciphertext || tag[16] )
//
// Errors never carry the plaintext, the stored value, or key material.
package secretbox

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"crypto/sha3"
	"encoding/base64"
	"errors"
	"hash"
	"math"
	"strings"
	"unsafe"
)

const (
	// Prefix marks a legacy v1 sealed value (HKDF-SHA256 + AES-256-GCM, RFC 0006).
	// Open continues reading values with this prefix transparently.
	Prefix = "enc:v1:"
	// PrefixV2 marks a v2 sealed value (HKDF-SHA3-512 + AES-256-GCM, RFC 0008).
	// Seal writes values with this prefix by default.
	PrefixV2 = "enc:v2:"
	// MinMasterLen is the shortest master key New accepts.
	MinMasterLen = 32
	// subkeyInfoV1 and subkeyInfoV2 are domain-separated HKDF info prefixes.
	subkeyInfoV1 = "liminwall/secretbox/v1/"
	subkeyInfoV2 = "liminwall/secretbox/v2/"
)

var (
	// ErrNoKey reports a missing or too-short master key, or a nil Box.
	ErrNoKey = errors.New("secretbox: no usable master key")
	// ErrPurpose reports an empty purpose.
	ErrPurpose = errors.New("secretbox: purpose is required")
	// ErrNotSealed reports a value that does not carry a known sealed prefix.
	ErrNotSealed = errors.New("secretbox: value is not sealed")
	// ErrTooLarge reports a plaintext or nonce whose sealed form exceeds integer
	// allocation bounds or the AES-256-GCM single-message limit.
	ErrTooLarge = errors.New("secretbox: plaintext exceeds maximum sealed size")
	// ErrOpen reports a sealed value that does not open: another key, another
	// purpose, another context, or a damaged value. The cases are deliberately
	// not told apart.
	ErrOpen = errors.New("secretbox: sealed value does not open with this key and context")
)

// Box seals and opens values for one purpose.
type Box struct {
	aeadV2 cipher.AEAD // HKDF-SHA3-512 + AES-256-GCM (current write & read)
	aeadV1 cipher.AEAD // HKDF-SHA256 + AES-256-GCM (legacy read)
}

func newGCM(h func() hash.Hash, master []byte, info string) (cipher.AEAD, error) {
	key, err := hkdf.Key(h, master, nil, info, 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

// New derives independent v2 (HKDF-SHA3-512) and legacy v1 (HKDF-SHA256) subkeys
// for purpose from master. Different purposes get unrelated keys; the master key
// is never used directly to encrypt.
func New(master []byte, purpose string) (*Box, error) {
	if len(master) < MinMasterLen {
		return nil, ErrNoKey
	}
	if purpose == "" {
		return nil, ErrPurpose
	}
	aeadV2, err := newGCM(func() hash.Hash { return sha3.New512() }, master, subkeyInfoV2+purpose)
	if err != nil {
		return nil, err
	}
	aeadV1, err := newGCM(sha256.New, master, subkeyInfoV1+purpose)
	if err != nil {
		return nil, err
	}
	return &Box{aeadV2: aeadV2, aeadV1: aeadV1}, nil
}

// IsSealed reports whether stored carries a known sealed prefix (enc:v2: or
// legacy enc:v1:). It does not say whether the value opens.
func IsSealed(stored string) bool {
	return strings.HasPrefix(stored, PrefixV2) || strings.HasPrefix(stored, Prefix)
}

// NeedsReencrypt reports whether stored uses the legacy enc:v1: format and can
// be upgraded to enc:v2: (HKDF-SHA3-512, RFC 0008).
func NeedsReencrypt(stored string) bool { return strings.HasPrefix(stored, Prefix) }

// RFC 5116 / Go crypto/cipher AES-GCM single-message plaintext limit ((1<<36)-32 bytes).
const maxGCMPlaintextBytes int64 = (1 << 36) - 32

func maxSealedRawLenFor(maxInt, prefixLen int) int {
	if maxInt < 0 || prefixLen < 0 || prefixLen > maxInt {
		return -1
	}
	maxEncoded := maxInt - prefixLen
	// Base64 RawURLEncoding outputs (n/3)*4 + (n%3*8+5)/6 bytes; keeping n <= (maxEncoded/4)*3
	// prevents overflow inside both EncodedLen(n) and prefixLen+EncodedLen(n).
	return (maxEncoded / 4) * 3
}

func maxPlaintextLenFor(maxInt, prefixLen, nonceLen, overhead int) int {
	if nonceLen < 0 || overhead < 0 {
		return -1
	}
	maxOut := maxSealedRawLenFor(maxInt, prefixLen)
	if maxOut < nonceLen {
		return -1
	}
	rem := maxOut - nonceLen
	if rem < overhead {
		return -1
	}
	// Compared as int64 because the GCM limit does not fit a 32-bit int.
	return int(min(int64(rem-overhead), maxGCMPlaintextBytes))
}

// Seal encrypts plaintext under the current enc:v2: format (HKDF-SHA3-512 +
// AES-256-GCM). context binds the result to where it is stored (for example a
// table, a column and a row id); Open needs the same bytes.
func (b *Box) Seal(plaintext, context []byte) (string, error) {
	if b == nil || b.aeadV2 == nil {
		return "", ErrNoKey
	}
	nonceLen := b.aeadV2.NonceSize()
	overhead := b.aeadV2.Overhead()
	maxPlain := maxPlaintextLenFor(math.MaxInt, len(PrefixV2), nonceLen, overhead)
	if maxPlain < 0 || len(plaintext) > maxPlain {
		return "", ErrTooLarge
	}
	rawCap := nonceLen + len(plaintext) + overhead
	maxRaw := maxSealedRawLenFor(math.MaxInt, len(PrefixV2))
	if rawCap < nonceLen || rawCap > maxRaw {
		return "", ErrTooLarge
	}
	raw := make([]byte, nonceLen, rawCap)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	return sealPrefixed(b.aeadV2, PrefixV2, raw, raw[:nonceLen], plaintext, context)
}

func sealWithFixedNonce(aead cipher.AEAD, prefix string, nonce, plaintext, context []byte) string {
	overhead := aead.Overhead()
	maxPlain := maxPlaintextLenFor(math.MaxInt, len(prefix), len(nonce), overhead)
	if maxPlain < 0 || len(plaintext) > maxPlain {
		panic(ErrTooLarge)
	}
	rawCap := len(nonce) + len(plaintext) + overhead
	maxRaw := maxSealedRawLenFor(math.MaxInt, len(prefix))
	if rawCap < len(nonce) || rawCap > maxRaw {
		panic(ErrTooLarge)
	}
	raw := make([]byte, len(nonce), rawCap)
	copy(raw, nonce)
	sealed, err := sealPrefixed(aead, prefix, raw, nonce, plaintext, context)
	if err != nil {
		panic(err)
	}
	return sealed
}

// sealWithNonce seals under enc:v2: with a caller-supplied nonce (for known-answer tests).
func (b *Box) sealWithNonce(nonce, plaintext, context []byte) string {
	return sealWithFixedNonce(b.aeadV2, PrefixV2, nonce, plaintext, context)
}

// sealV1WithNonce seals under legacy enc:v1: with a caller-supplied nonce (for
// backward-compatibility and known-answer tests). Production callers always use Seal.
func (b *Box) sealV1WithNonce(nonce, plaintext, context []byte) string {
	return sealWithFixedNonce(b.aeadV1, Prefix, nonce, plaintext, context)
}

func sealPrefixed(aead cipher.AEAD, prefix string, raw, nonce, plaintext, context []byte) (string, error) {
	return sealPrefixedWithLimit(math.MaxInt, aead, prefix, raw, nonce, plaintext, context)
}

func sealPrefixedWithLimit(maxInt int, aead cipher.AEAD, prefix string, raw, nonce, plaintext, context []byte) (string, error) {
	maxOut := maxSealedRawLenFor(maxInt, len(prefix))
	if maxOut < 0 || len(plaintext) > maxOut {
		return "", ErrTooLarge
	}
	out := aead.Seal(raw, nonce, plaintext, context)
	if len(out) > maxOut {
		return "", ErrTooLarge
	}
	maxEncoded := maxInt - len(prefix)
	encodedLen := base64.RawURLEncoding.EncodedLen(len(out))
	if encodedLen < 0 || encodedLen > maxEncoded {
		return "", ErrTooLarge
	}
	dstLen := len(prefix) + encodedLen
	if dstLen < len(prefix) || dstLen > maxEncoded+len(prefix) {
		return "", ErrTooLarge
	}
	dst := make([]byte, dstLen)
	copy(dst, prefix)
	base64.RawURLEncoding.Encode(dst[len(prefix):], out)
	return unsafe.String(unsafe.SliceData(dst), len(dst)), nil
}

// Open decrypts a value made by Seal (enc:v2:) or a legacy enc:v1: value with
// the same purpose and context.
func (b *Box) Open(stored string, context []byte) ([]byte, error) {
	if b == nil || b.aeadV2 == nil || b.aeadV1 == nil {
		return nil, ErrNoKey
	}
	var (
		aead   cipher.AEAD
		prefix string
	)
	switch {
	case strings.HasPrefix(stored, PrefixV2):
		aead, prefix = b.aeadV2, PrefixV2
	case strings.HasPrefix(stored, Prefix):
		aead, prefix = b.aeadV1, Prefix
	default:
		return nil, ErrNotSealed
	}
	// One stored text per value: base64 decoding skips CR and LF, so refuse them
	// here, and decode strictly so that spare bits cannot differ either.
	if strings.ContainsAny(stored, "\r\n") {
		return nil, ErrOpen
	}
	raw, err := base64.RawURLEncoding.Strict().DecodeString(stored[len(prefix):])
	if err != nil || len(raw) < aead.NonceSize()+aead.Overhead() {
		return nil, ErrOpen
	}
	n := aead.NonceSize()
	plain, err := aead.Open(nil, raw[:n], raw[n:], context)
	if err != nil {
		return nil, ErrOpen
	}
	return plain, nil
}
