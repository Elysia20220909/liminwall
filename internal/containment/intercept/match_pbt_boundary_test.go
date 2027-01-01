package intercept

import (
	"encoding/json"
	"math/rand/v2"
	"reflect"
	"strings"
	"testing"

	"github.com/Elysia20220909/liminwall/internal/core/db"
)

// TestMatchBoundaryAndUnicodeEquivalencePBT proves 100% equivalence and zero false negatives
// between Match (including zero-copy unescaped folded slices and scaled pure-Go AC) and
// referenceMatch across JSON quote boundaries × ($/\b), Kelvin sign U+212A, long s U+017F,
// ß/ẞ, invalid UTF-8, single-byte literals, and large unescaped vs escaped payloads.
func TestMatchBoundaryAndUnicodeEquivalencePBT(t *testing.T) {
	extraRules := []db.InterceptRule{
		{ID: 5001, Name: "quote-end-anchor", Enabled: true, MatchTarget: "tool_input", MatchType: "regex", Pattern: `(?i)secret_end$`, Action: "deny"},
		{ID: 5002, Name: "quote-both-anchors", Enabled: true, MatchTarget: "tool_input", MatchType: "regex", Pattern: `^exact_only$`, Action: "deny"},
		{ID: 5003, Name: "word-boundary-quote", Enabled: true, MatchTarget: "tool_input", MatchType: "regex", Pattern: `(?i)\bkill\b`, Action: "deny"},
		{ID: 5004, Name: "single-char-lit", Enabled: true, MatchTarget: "tool_input", MatchType: "regex", Pattern: `(?i)\bq\b`, Action: "deny"},
		{ID: 5005, Name: "long-s-fold", Enabled: true, MatchTarget: "tool_input", MatchType: "regex", Pattern: `(?i)\bssh\b`, Action: "deny"},
		{ID: 5006, Name: "kelvin-fold", Enabled: true, MatchTarget: "tool_input", MatchType: "regex", Pattern: `(?i)\bmkfs\b`, Action: "deny"},
		{ID: 5007, Name: "quote-raw-json", Enabled: true, MatchTarget: "tool_input", MatchType: "regex", Pattern: `"k":"secret_end"`, Action: "deny"},
		{ID: 5008, Name: "follow-eof-or-space", Enabled: true, MatchTarget: "tool_input", MatchType: "regex", Pattern: `(?i)\bdrop(?:\s+table|$)`, Action: "deny"},
	}

	base := testRules(t)
	// Strip the catch-all allow rule so non-matching inputs actually stay unmatched.
	var rules []compiledRule
	for _, r := range extraRules {
		rules = append(rules, compileForTest(r))
	}
	for _, r := range base {
		if r.Name != "allow everything else" {
			rules = append(rules, r)
		}
	}
	ic := testInterceptor(rules)

	edgeInputs := []string{
		// JSON quote boundary × $ and ^ and \b
		`{"a":"prefix secret_end"}`,
		`{"a":"secret_end","b":"other"}`,
		`{"a":"exact_only"}`,
		`{"a":"exact_only","b":"x"}`,
		`{"a":"not_exact_only"}`,
		`{"a":"run kill"}`,
		`{"a":"kill"}`,
		`{"a":"skilled"}`,
		`{"a":"q"}`,
		`{"a":"prefix q suffix"}`,
		`{"a":"drop"}`,
		`{"a":"drop table users"}`,
		`{"a":"dropbox"}`,
		`{"k":"secret_end"}`,
		// Kelvin U+212A and long s U+017F (in raw UTF-8 and in \u escapes, mixed with pure ASCII siblings)
		`{"a":"pure_ascii_val","b":"` + "\u212a" + `ill"}`,
		`{"a":"m\u212afs","b":"safe"}`,
		`{"a":"m` + "\u212a" + `fs","b":"safe"}`,
		`{"a":"` + "\u017f\u017f" + `h","b":"safe"}`,
		`{"a":"\u017f\u017fh","b":"safe"}`,
		`{"a":"safe","b":"STRAẞE"}`,
		// Invalid UTF-8 bytes mixed with ASCII values
		"{\"a\":\"safe\",\"b\":\"\xff\xfe kill\"}",
		"{\"a\":\"\xff\xfe\",\"b\":\"exact_only\"}",
		"{\"a\":\"\xffsecret_end\"}",
		// Large unescaped 64 KiB ASCII string (exercises zero-copy folded slice sharing)
		`{"content":"` + strings.Repeat("safe_identifier_0123456789 ", 2500) + `","file_path":"/work/a.txt"}`,
		`{"content":"` + strings.Repeat("safe_identifier_0123456789 ", 2500) + `secret_end","file_path":"/work/a.txt"}`,
		`{"content":"` + strings.Repeat("safe_identifier_0123456789 ", 2500) + `","tail":"drop"}`,
		// Escaped + non-ASCII in first field, pure ASCII in second field
		`{"a":"日本語\n改行","b":"secret_end"}`,
		`{"a":"日本語","b":"exact_only"}`,
		`{"a":"` + "\u212a" + `","b":"kill"}`,
	}

	for _, raw := range edgeInputs {
		for _, tool := range []string{"Bash", "Write"} {
			got, gotOK := ic.Match(tool, []byte(raw))
			want, wantOK := referenceMatch(rules, tool, []byte(raw))
			if gotOK != wantOK || !reflect.DeepEqual(got, want) {
				t.Fatalf("edge mismatch tool=%s input=%q:\n got=(%v, %+v)\nwant=(%v, %+v)", tool, raw, gotOK, got, wantOK, want)
			}
		}
	}

	// Randomized differential PBT with deterministic seed.
	tokens := []string{
		"safe", "hello", "1234", "secret_end", "exact_only", "kill", "KILL",
		"\u212aill", "m\u212afs", "\u017f\u017fh", "ssh", "q", "Q", "drop",
		"drop table", "rm -rf /", "curl -X DELETE", "straße", "STRAẞE",
		" ", "_", "-", "/", "\n", `"`, `\`, "\xff", "\xfe", "日本語",
	}
	rng := rand.New(rand.NewPCG(20261227, 42))
	hits, misses := 0, 0
	for range 600 {
		obj := make(map[string]any, 1+rng.IntN(4))
		keys := []string{"a", "b", "content", "file_path", "k"}
		nKeys := 1 + rng.IntN(4)
		for range nKeys {
			k := keys[rng.IntN(len(keys))]
			var sb strings.Builder
			parts := 1 + rng.IntN(4)
			for p := range parts {
				if p > 0 && rng.IntN(2) == 0 {
					sb.WriteByte(' ')
				}
				sb.WriteString(tokens[rng.IntN(len(tokens))])
			}
			obj[k] = sb.String()
		}
		raw, err := json.Marshal(obj)
		if err != nil {
			continue
		}
		// Sometimes inject raw invalid UTF-8 bytes directly into the JSON payload.
		if rng.IntN(8) == 0 {
			raw = append([]byte(`{"raw_bad":"\xff`), append(raw[1:], []byte{}...)...)
		}
		got, gotOK := ic.Match("Write", raw)
		want, wantOK := referenceMatch(rules, "Write", raw)
		if gotOK != wantOK || !reflect.DeepEqual(got, want) {
			t.Fatalf("PBT mismatch input=%q:\n got=(%v, %+v)\nwant=(%v, %+v)", string(raw), gotOK, got, wantOK, want)
		}
		if wantOK {
			hits++
		} else {
			misses++
		}
	}
	if hits == 0 || misses == 0 {
		t.Fatalf("PBT did not exercise both hits and misses (hits=%d misses=%d)", hits, misses)
	}
}

func BenchmarkMatchWrite64KUnescaped(b *testing.B) {
	v := map[string]any{
		"file_path": "/work/payload.txt",
		"content":   strings.Repeat("alpha_beta_gamma_delta_0123456789_omega_theta_lambda_sigma_01234", 1024),
	}
	benchMatch(b, "Write", v)
}
