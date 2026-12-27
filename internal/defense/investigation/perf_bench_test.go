package investigation

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

func benchScope() Scope {
	return Scope{
		Target:     "juice-shop:3000",
		PathPrefix: "/ftp",
		Start:      time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC),
		End:        time.Date(2026, 1, 1, 2, 0, 0, 0, time.UTC),
	}
}

func makeJSONArrayContent(n int, selectedLimit int) string {
	var b strings.Builder
	b.Grow(n * 180)
	b.WriteString("[\n")
	base := time.Date(2026, 1, 1, 0, 1, 0, 0, time.UTC)
	for i := 0; i < n; i++ {
		if i > 0 {
			b.WriteString(",\n")
		}
		path := fmt.Sprintf("/ftp/file-%d.txt", i%25)
		if i >= selectedLimit {
			path = fmt.Sprintf("/other/file-%d.txt", i%25)
		}
		ts := base.Add(time.Duration(i) * time.Millisecond * 100).Format(time.RFC3339Nano)
		fmt.Fprintf(&b, `  {"timestamp":%q,"id":"evt-%d","target":"http://juice-shop:3000","path":%q,"source_ip":"192.0.2.%d","action":"allowed","status":"200","bytes":"512","response_complete":true}`,
			ts, i, path, (i%200)+1)
	}
	b.WriteString("\n]\n")
	return b.String()
}

func makeJSONLContent(n int, selectedLimit int) string {
	var b strings.Builder
	b.Grow(n * 180)
	base := time.Date(2026, 1, 1, 0, 1, 0, 0, time.UTC)
	for i := 0; i < n; i++ {
		path := fmt.Sprintf("/ftp/file-%d.txt", i%25)
		if i >= selectedLimit {
			path = fmt.Sprintf("/other/file-%d.txt", i%25)
		}
		ts := base.Add(time.Duration(i) * time.Millisecond * 100).Format(time.RFC3339Nano)
		fmt.Fprintf(&b, `{"timestamp":%q,"id":"evt-%d","target":"http://juice-shop:3000","path":%q,"source_ip":"192.0.2.%d","action":"allowed","status":"200","bytes":"512","response_complete":true}`+"\n",
			ts, i, path, (i%200)+1)
	}
	return b.String()
}

func BenchmarkParseFilesJSONArray2000(b *testing.B) {
	content := makeJSONArrayContent(2000, 2000)
	scope := benchScope()
	mapping := DefaultMapping()
	files := []InputFile{{Name: "events.json", Content: content}}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		c, err := ParseFiles(files, scope, mapping, true, false, nil)
		if err != nil || len(c.Events) != 2000 {
			b.Fatalf("unexpected parse result: len=%d err=%v", len(c.Events), err)
		}
	}
}

func BenchmarkParseFilesJSONArray10000(b *testing.B) {
	content := makeJSONArrayContent(10000, 2000)
	scope := benchScope()
	mapping := DefaultMapping()
	files := []InputFile{{Name: "events.json", Content: content}}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		c, err := ParseFiles(files, scope, mapping, true, false, nil)
		if err != nil || len(c.Events) != 2000 || c.Stats.TotalRows != 10000 {
			b.Fatalf("unexpected parse result: len=%d total=%d err=%v", len(c.Events), c.Stats.TotalRows, err)
		}
	}
}

func BenchmarkParseFilesJSONL5000(b *testing.B) {
	content := makeJSONLContent(5000, 2000)
	scope := benchScope()
	mapping := DefaultMapping()
	files := []InputFile{{Name: "events.jsonl", Content: content}}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		c, err := ParseFiles(files, scope, mapping, true, false, nil)
		if err != nil || len(c.Events) != 2000 || c.Stats.TotalRows != 5000 {
			b.Fatalf("unexpected parse result: len=%d total=%d err=%v", len(c.Events), c.Stats.TotalRows, err)
		}
	}
}

func makeDenseCollection(n int, triggerAtEnd bool) Collection {
	base := time.Date(2026, 1, 1, 0, 5, 0, 0, time.UTC)
	events := make([]Event, n)
	for i := 0; i < n; i++ {
		path := "/ftp/same.txt"
		if triggerAtEnd && i == n-1 {
			path = "/ftp/second.txt"
		}
		events[i] = Event{
			Ref:       fmt.Sprintf("file:%06d", i),
			ID:        fmt.Sprintf("evt-%d", i),
			Timestamp: base.Add(time.Duration(i) * 200 * time.Millisecond),
			Target:    "juice-shop:3000",
			Path:      path,
			SourceIP:  "192.0.2.10",
			Session:   "sess-shared",
			FileName:  "access.jsonl",
			Source:    `["access.jsonl","web","sensor","host","idx"]`,
			Line:      i + 1,
		}
	}
	return Collection{
		SourceKind:        "file",
		Scope:             benchScope(),
		Mapping:           DefaultMapping(),
		CoverageConfirmed: true,
		Complete:          true,
		Events:            events,
	}
}

func BenchmarkAnalyzeDenseWindow2000NoMatch(b *testing.B) {
	col := makeDenseCollection(2000, false)
	p := BuildPlan(FindingContext{Name: "information disclosure on /ftp"})
	scope := benchScope()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		a := Analyze(p, scope, col)
		if len(a.Signals) != 0 {
			b.Fatalf("expected 0 signals, got %d", len(a.Signals))
		}
	}
}

func BenchmarkAnalyzeDenseWindow2000LateMatch(b *testing.B) {
	col := makeDenseCollection(2000, true)
	p := BuildPlan(FindingContext{Name: "information disclosure on /ftp"})
	scope := benchScope()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		a := Analyze(p, scope, col)
		if len(a.Signals) != 1 {
			b.Fatalf("expected 1 signal, got %d", len(a.Signals))
		}
	}
}

func BenchmarkBuildPlan(b *testing.B) {
	ctx := FindingContext{Name: "Possible RCE in template handler", VulnClass: "CWE-94", Summary: "Unauthenticated RCE"}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		p := BuildPlan(ctx)
		if p.Family != "code_execution" {
			b.Fatalf("unexpected family %s", p.Family)
		}
	}
}
