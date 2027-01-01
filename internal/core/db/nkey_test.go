package db

import (
	"fmt"
	"math/rand/v2"
	"regexp"
	"strings"
	"testing"
)

// Reference implementation mirroring the original 4-regexp TemplatePath so
// differential property tests prove 100% output equivalence.
var (
	refReNumeric = regexp.MustCompile(`^\d+$`)
	refReUUID    = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
	refReHex     = regexp.MustCompile(`^[0-9a-fA-F]{16,}$`)
	refReLong    = regexp.MustCompile(`^[A-Za-z0-9_-]{24,}$`)
)

func refTemplatePath(path string) string {
	if path == "" {
		return "/"
	}
	segs := strings.Split(path, "/")
	for i, s := range segs {
		switch {
		case s == "":
			continue
		case refReNumeric.MatchString(s):
			segs[i] = "{id}"
		case refReUUID.MatchString(s):
			segs[i] = "{uuid}"
		case refReHex.MatchString(s):
			segs[i] = "{hex}"
		case refReLong.MatchString(s):
			segs[i] = "{token}"
		}
	}
	return strings.Join(segs, "/")
}

func TestTemplatePathBoundaryCases(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"", "/"},
		{"/", "/"},
		{"//", "//"},
		{"///", "///"},
		{"/api/v1/users", "/api/v1/users"},
		{"/users/0/posts/12345", "/users/{id}/posts/{id}"},
		{"12345", "{id}"},
		{"/a//123///b/", "/a//{id}///b/"},
		// 15 vs 16 hex boundary.
		{"/hex/0123456789abcde", "/hex/0123456789abcde"},
		{"/hex/0123456789abcdef", "/hex/{hex}"},
		{"/hex/0123456789ABCDEF", "/hex/{hex}"},
		// 16 digits must match {id} before {hex}.
		{"/num/1234567890123456", "/num/{id}"},
		// 24 digits must match {id} before {hex} and {token}.
		{"/num/123456789012345678901234", "/num/{id}"},
		// 24 hex chars (with alpha) must match {hex} before {token}.
		{"/hex/0123456789abcdef01234567", "/hex/{hex}"},
		// 23 vs 24 token boundary.
		{"/tok/abcdefghijklmno_1234567", "/tok/abcdefghijklmno_1234567"},
		{"/tok/abcdefghijklmno_12345678", "/tok/{token}"},
		{"/tok/ABCDEFGHIJKLMNO-12345678", "/tok/{token}"},
		// 24 chars with dot/slash-adjacent non-token char stays unchanged.
		{"/tok/abcdefghijklmno.12345678", "/tok/abcdefghijklmno.12345678"},
		// 36-char UUID (lower, upper, mixed) vs malformed 36-char (matches {token} if valid token chars).
		{"/u/550e8400-e29b-41d4-a716-446655440000", "/u/{uuid}"},
		{"/u/550E8400-E29B-41D4-A716-446655440000", "/u/{uuid}"},
		{"/u/550e8400-e29b-41d4-a716-44665544000g", "/u/{token}"},
		{"/u/550e8400_e29b_41d4_a716_446655440000", "/u/{token}"},
		{"/u/550e8400-e29b-41d4-a716-44665544000", "/u/{token}"},
		{"/u/550e8400-e29b-41d4-a716-4466554400000", "/u/{token}"},
		{"/u/550e8400-e29b-41d4-a716-44665544000.", "/u/550e8400-e29b-41d4-a716-44665544000."},
		// UTF-8, non-ASCII digits, newlines, percent-encoding.
		{"/日本語/١٢٣/123", "/日本語/١٢٣/{id}"},
		{"/café/0123456789abcdef/🚀", "/café/{hex}/🚀"},
		{"/123\n/456", "/123\n/{id}"},
		{"/a%2Fb/123", "/a%2Fb/{id}"},
	}
	for _, tc := range cases {
		ref := refTemplatePath(tc.in)
		if ref != tc.want {
			t.Fatalf("test table bug: refTemplatePath(%q)=%q, want %q", tc.in, ref, tc.want)
		}
		if got := TemplatePath(tc.in); got != ref {
			t.Errorf("TemplatePath(%q) = %q, want %q", tc.in, got, ref)
		}
	}
}

func TestTemplatePathDifferentialPBT(t *testing.T) {
	rng := rand.New(rand.NewPCG(20261227, 42))
	const (
		digits     = "0123456789"
		hexChars   = "0123456789abcdefABCDEF"
		tokenChars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-"
		asciiAll   = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-.:~%!$&'()*+,;=@ \t\n"
	)
	utf8Pool := []string{"日本語", "テスト", "١٢٣٤٥", "é", "🚀", "αβγ", "０１２３"}

	randFrom := func(alpha string, n int) string {
		b := make([]byte, n)
		for i := range b {
			b[i] = alpha[rng.IntN(len(alpha))]
		}
		return string(b)
	}
	genSegment := func() string {
		switch rng.IntN(12) {
		case 0:
			return "" // forces consecutive slashes
		case 1:
			return randFrom(digits, 1+rng.IntN(30))
		case 2:
			// Near 15/16 hex boundary.
			return randFrom(hexChars, 14+rng.IntN(12))
		case 3:
			// Valid 36-char UUID.
			return fmt.Sprintf("%s-%s-%s-%s-%s",
				randFrom(hexChars, 8), randFrom(hexChars, 4), randFrom(hexChars, 4),
				randFrom(hexChars, 4), randFrom(hexChars, 12))
		case 4:
			// Near-UUID (single mutation or wrong hyphen placement).
			u := []byte(fmt.Sprintf("%s-%s-%s-%s-%s",
				randFrom(hexChars, 8), randFrom(hexChars, 4), randFrom(hexChars, 4),
				randFrom(hexChars, 4), randFrom(hexChars, 12)))
			u[rng.IntN(len(u))] = asciiAll[rng.IntN(len(asciiAll))]
			return string(u)
		case 5:
			// Near 23/24 token boundary.
			return randFrom(tokenChars, 22+rng.IntN(16))
		case 6:
			return randFrom(asciiAll, 1+rng.IntN(40))
		case 7:
			// Mix UTF-8 and ASCII.
			return randFrom(tokenChars, rng.IntN(25)) + utf8Pool[rng.IntN(len(utf8Pool))] + randFrom(digits, rng.IntN(6))
		case 8:
			return strings.Repeat("0", 15+rng.IntN(12))
		case 9:
			// Trailing newline trap (RE2 $ vs \n).
			return randFrom(digits, 1+rng.IntN(5)) + "\n"
		case 10:
			return randFrom(tokenChars, 1+rng.IntN(10))
		default:
			return utf8Pool[rng.IntN(len(utf8Pool))]
		}
	}

	for i := range 5000 {
		nSegs := rng.IntN(8)
		var b strings.Builder
		if rng.IntN(4) != 0 {
			b.WriteByte('/')
		}
		for j := range nSegs {
			if j > 0 {
				b.WriteByte('/')
			}
			b.WriteString(genSegment())
		}
		if rng.IntN(4) == 0 {
			b.WriteByte('/')
		}
		path := b.String()
		want := refTemplatePath(path)
		got := TemplatePath(path)
		if got != want {
			t.Fatalf("iter %d: TemplatePath(%q) = %q, want %q", i, path, got, want)
		}
	}
}

func TestTemplatePathNoMatchZeroAllocs(t *testing.T) {
	paths := []string{
		"/",
		"//",
		"/api/v1/users/profile",
		"/static/assets/app.bundle.js",
		"/hex/0123456789abcde",
		"/tok/abcdefghijklmno_1234567",
		"/日本語/パス/確認",
	}
	for _, p := range paths {
		allocs := testing.AllocsPerRun(100, func() {
			got := TemplatePath(p)
			if got != p {
				t.Fatalf("TemplatePath(%q) = %q, want unchanged", p, got)
			}
		})
		if allocs != 0 {
			t.Errorf("TemplatePath(%q) allocated %.1f times/op, want 0", p, allocs)
		}
	}
}

var benchTemplateSink string

func BenchmarkTemplatePath(b *testing.B) {
	cases := []struct {
		name string
		path string
	}{
		{"NoMatch", "/api/v1/projects/settings/profile"},
		{"Numeric", "/api/v1/users/123456/orders/987654"},
		{"UUID", "/api/v1/sessions/550e8400-e29b-41d4-a716-446655440000/events"},
		{"HexAndToken", "/blobs/0123456789abcdef01234567/tokens/abcdefghijklmnopqrstuvwxyz012345"},
		{"Mixed", "/v2/orgs/42/items/550e8400-e29b-41d4-a716-446655440000/sha/0123456789abcdef/static"},
	}
	for _, tc := range cases {
		b.Run(tc.name, func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				benchTemplateSink = TemplatePath(tc.path)
			}
		})
		b.Run("Ref_"+tc.name, func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				benchTemplateSink = refTemplatePath(tc.path)
			}
		})
	}
}
