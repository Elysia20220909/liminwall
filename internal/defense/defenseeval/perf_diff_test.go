package defenseeval

import (
	"encoding/json"
	"fmt"
	"math/big"
	"reflect"
	"strings"
	"testing"
)

// referenceCanonicalNumber is the original pure-big.Int implementation kept
// strictly for differential verification against the optimized implementation.
func referenceCanonicalNumber(value json.Number) string {
	raw := string(value)
	sign := ""
	if strings.HasPrefix(raw, "-") {
		sign = "-"
		raw = raw[1:]
	}
	exponent := new(big.Int)
	if i := strings.IndexAny(raw, "eE"); i >= 0 {
		exponent.SetString(raw[i+1:], 10)
		raw = raw[:i]
	}
	if i := strings.IndexByte(raw, '.'); i >= 0 {
		exponent.Sub(exponent, big.NewInt(int64(len(raw)-i-1)))
		raw = raw[:i] + raw[i+1:]
	}
	raw = strings.TrimLeft(raw, "0")
	if raw == "" {
		return "0"
	}
	trimmed := strings.TrimRight(raw, "0")
	exponent.Add(exponent, big.NewInt(int64(len(raw)-len(trimmed))))
	return sign + trimmed + "e" + exponent.String()
}

func TestCanonicalNumberDifferential(t *testing.T) {
	numbers := []string{
		"0", "-0", "0.0", "-0.000", "0e10", "-0.0e999999999999999999999",
		"1", "1.0", "1.000", "10e-1", "0.1e+1", "100e-2", "-10.0", "-1e1",
		"0.01", "10e-3", "0.01000000000000001",
		"9007199254740992", "9007199254740993", "9007199254740994", "-9007199254740993",
		strings.Repeat("9", 100),
		strings.Repeat("9", 99) + "8",
		"1" + strings.Repeat("0", 120),
		"1e14", "1e15", "1e-14", "1e-15",
		"1e99999999999999", "1e999999999999999", "1e9999999999999999",
		"1e-99999999999999", "1e-999999999999999", "1e+00000000000000001",
		"1e999999999999999999999", "10e999999999999999999998", "2e999999999999999999999",
		"123.456000e-3", "-0.00012300e+7",
	}
	for _, n := range numbers {
		got := canonicalNumber(json.Number(n))
		want := referenceCanonicalNumber(json.Number(n))
		if got != want {
			t.Fatalf("canonicalNumber(%q) = %q, want %q", n, got, want)
		}
	}
}

func TestEvaluateDifferentialDottedMissingAndPrecision(t *testing.T) {
	rule := `{"version":1,"all":[
		{"field":"a.b.c","op":"eq","value":9007199254740993},
		{"field":"a.b.c","op":"neq","value":9007199254740992},
		{"field":"plain","op":"eq","value":true},
		{"field":"http.path","op":"contains","value":"/secret"},
		{"field":"ratio","op":"eq","value":0.01},
		{"field":"huge","op":"eq","value":1e999999999999999999999}
	]}`

	target := strings.Join([]string{
		`{"a":{"b":{"c":9007199254740993}},"plain":true,"http":{"path":"/api/secret/1"},"ratio":10e-3,"huge":10e999999999999999999998}`,
		`{"a.b.c":9007199254740993,"a":{"b":{"c":0}},"plain":true,"http.path":"/secret","ratio":0.0100,"huge":1e999999999999999999999}`,
	}, "\n")
	control := strings.Join([]string{
		`{"a":{"b":{"c":9007199254740992}},"plain":true,"http":{"path":"/api/secret/1"},"ratio":10e-3,"huge":1e999999999999999999999}`,
		`{"a":{"b":{"c":9007199254740993}},"plain":false,"http":{"path":"/docs"},"ratio":0.02,"huge":2e999999999999999999999}`,
	}, "\n")

	got, err := Evaluate(rule, target, control)
	if err != nil {
		t.Fatal(err)
	}
	if got.Verdict != "pass" || got.Target != (DatasetSummary{Total: 2, Matched: 2}) || got.Control != (DatasetSummary{Total: 2, Missed: 2}) {
		t.Fatalf("unexpected pass result: %+v", got)
	}

	// Verify duplicate missing field deduplication and literal null precedence.
	inconclusiveTarget := `{"a.b.c":null,"a":{"b":{"c":9007199254740993}},"http":{"path":"/secret"},"ratio":0.01,"huge":1e999999999999999999999}`
	got2, err := Evaluate(rule, inconclusiveTarget, control)
	if err != nil {
		t.Fatal(err)
	}
	wantMissing := []string{"a.b.c", "plain"}
	if got2.Verdict != "inconclusive" || !reflect.DeepEqual(got2.Evaluations[0].MissingFields, wantMissing) {
		t.Fatalf("unexpected missing fields: verdict=%s missing=%v want=%v", got2.Verdict, got2.Evaluations[0].MissingFields, wantMissing)
	}

	// Verify 2000-event batch matches exact counts.
	var tBuf, cBuf strings.Builder
	for i := 0; i < 1000; i++ {
		fmt.Fprintf(&tBuf, `{"a":{"b":{"c":9007199254740993}},"plain":true,"http":{"path":"/secret/%d"},"ratio":10e-3,"huge":10e999999999999999999998}`+"\n", i)
		fmt.Fprintf(&cBuf, `{"a":{"b":{"c":9007199254740992}},"plain":true,"http":{"path":"/secret/%d"},"ratio":10e-3,"huge":10e999999999999999999998}`+"\n", i)
	}
	got3, err := Evaluate(rule, tBuf.String(), cBuf.String())
	if err != nil || got3.Verdict != "pass" || got3.Target.Matched != 1000 || got3.Control.Missed != 1000 {
		t.Fatalf("2000-event batch failed: %+v err=%v", got3, err)
	}
}
