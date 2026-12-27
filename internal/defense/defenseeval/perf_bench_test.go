package defenseeval

import (
	"fmt"
	"strings"
	"testing"
)

func BenchmarkEvaluate2000DottedAndNumbers(b *testing.B) {
	rule := `{"version":1,"all":[
		{"field":"http.request.method","op":"eq","value":"POST"},
		{"field":"http.response.status_code","op":"eq","value":200},
		{"field":"trace.sequence_id","op":"eq","value":9007199254740993},
		{"field":"metrics.latency_ratio","op":"eq","value":0.01},
		{"field":"security.policy.action","op":"neq","value":"allow"},
		{"field":"http.request.path","op":"contains","value":"/admin/export"}
	]}`

	var targetBuf, controlBuf strings.Builder
	for i := 0; i < 1000; i++ {
		fmt.Fprintf(&targetBuf, `{"http":{"request":{"method":"POST","path":"/admin/export/%d"},"response":{"status_code":200.0}},"trace":{"sequence_id":9007199254740993},"metrics":{"latency_ratio":10e-3},"security":{"policy":{"action":"block"}}}`+"\n", i)
		fmt.Fprintf(&controlBuf, `{"http":{"request":{"method":"GET","path":"/docs/page/%d"},"response":{"status_code":200}},"trace":{"sequence_id":9007199254740992},"metrics":{"latency_ratio":0.02},"security":{"policy":{"action":"allow"}}}`+"\n", i)
	}
	targetLogs := targetBuf.String()
	controlLogs := controlBuf.String()

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		res, err := Evaluate(rule, targetLogs, controlLogs)
		if err != nil || res.Verdict != "pass" || res.Target.Matched != 1000 || res.Control.Missed != 1000 {
			b.Fatalf("unexpected evaluate result: %+v err=%v", res, err)
		}
	}
}
