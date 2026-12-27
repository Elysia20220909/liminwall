package securitysource

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Elysia20220909/liminwall/internal/defense/closedloop"
	"github.com/Elysia20220909/liminwall/internal/defense/investigation"
)

func BenchmarkFetchParallelLatency(b *testing.B) {
	q := sourceQuery()
	line := []byte(resultLine(q.Start.Add(time.Second), testCorrelation, "blocked"))
	s := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		time.Sleep(10 * time.Millisecond)
		_, _ = w.Write(line)
	}))
	defer s.Close()
	fp := sha256.Sum256(s.Certificate().Raw)
	c := Config{
		BaseURL:          s.URL,
		Index:            "security",
		AuditSourcetype:  "app:audit",
		AlertSourcetype:  "waf:alert",
		CorrelationField: "liminwall_verification_id",
		ActionField:      "action",
		TLSFingerprint:   hex.EncodeToString(fp[:]),
	}
	auth := Credentials{Username: "reader", Password: "test-only"}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		out, err := Fetch(b.Context(), c, auth, q)
		if err != nil || len(out.Events) != 2 {
			b.Fatalf("fetch failed: err=%v", err)
		}
	}
}

func BenchmarkEvaluateClosedLoopFile4MiB(b *testing.B) {
	q := sourceQuery()
	baseRule, candRule := shadowRules()
	scope := shadowScope(q)
	mapping := investigation.DefaultMapping()
	c := Config{CorrelationField: "liminwall_verification_id"}

	var events []Event
	var fileBuf strings.Builder
	for i := 0; i < 200; i++ {
		raw := fmt.Sprintf(`{"id":"evt-%d","timestamp":%q,"liminwall_verification_id":%q,"target":"juice-shop:3000","path":"/ftp/item-%d.txt","rule_id":"1001001","action":"allowed","status":200,"message":"%s"}`,
			i, q.Start.Add(time.Duration(i+1)*time.Millisecond).Format(time.RFC3339Nano), q.CorrelationID, i, strings.Repeat("x", 64))
		fileBuf.WriteString(raw)
		fileBuf.WriteByte('\n')
		events = append(events, Event{
			ID:            fmt.Sprintf("evt-%d", i),
			Kind:          "audit",
			CorrelationID: q.CorrelationID,
			OccurredAt:    q.Start.Add(time.Duration(i+1) * time.Millisecond),
			Raw:           json.RawMessage(raw),
		})
	}
	// Pad original uploaded raw content near MaxUploadBytes (3.8 MiB) to simulate real large file upload provenance.
	pad := strings.Repeat("A", (3800<<10)-fileBuf.Len())
	fileBuf.WriteString(pad)
	content := fileBuf.String()
	upload := &UploadProvenance{
		CoverageComplete: true,
		Files: []UploadedFileEvidence{{
			Kind:    "audit",
			Name:    "audit-4mb.jsonl",
			SHA256:  closedloop.Hash([]byte(content)),
			Bytes:   len(content),
			Content: content,
			Rows:    200,
		}},
	}
	evidence := &Evidence{
		Complete:    true,
		WindowStart: q.Start,
		WindowEnd:   q.End,
		CollectedAt: time.Now().UTC(),
		Upload:      upload,
		Events:      events,
	}

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		out, err := EvaluateClosedLoopFile(c, q, scope, mapping, baseRule, candRule, evidence)
		if err != nil || len(out.Events) != 200 {
			b.Fatalf("evaluate failed: err=%v len=%d", err, len(out.Events))
		}
	}
}

func BenchmarkFetchClosedLoopRules2000(b *testing.B) {
	q := sourceQuery()
	baseRule, candRule := shadowRules()
	scope := shadowScope(q)
	mapping := investigation.DefaultMapping()

	var body strings.Builder
	for i := 0; i < 2000; i++ {
		body.WriteString(shadowLine(q.Start.Add(time.Duration(i+1)*time.Millisecond), fmt.Sprintf("audit-%d", i), "no_match", "match", nil, i == 1999))
	}
	payload := []byte(body.String())
	s := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		_, _ = w.Write(payload)
	}))
	defer s.Close()
	fp := sha256.Sum256(s.Certificate().Raw)
	c := Config{
		BaseURL:          s.URL,
		Index:            "security",
		AuditSourcetype:  "app:audit",
		AlertSourcetype:  "waf:alert",
		CorrelationField: "liminwall_verification_id",
		ActionField:      "action",
		TLSFingerprint:   hex.EncodeToString(fp[:]),
	}
	auth := Credentials{Username: "reader", Password: "test-only"}

	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		out, err := FetchClosedLoopRules(b.Context(), c, auth, q, scope, mapping, baseRule, candRule)
		if err != nil || len(out.Events) != 2000 {
			b.Fatalf("fetch closed loop failed: err=%v", err)
		}
	}
}
