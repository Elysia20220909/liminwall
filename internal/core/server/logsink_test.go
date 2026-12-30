package server

import (
	"database/sql/driver"
	"fmt"
	"io"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

func newTestLogSink(capacity int) *logSinkT {
	return &logSinkT{cap: capacity, subs: map[chan LogLine]struct{}{}, out: io.Discard}
}

func logTexts(lines []LogLine) []string {
	texts := make([]string, 0, len(lines))
	for _, l := range lines {
		texts = append(texts, l.Text)
	}
	return texts
}

// The scheduler and the MCP discovery already run when SetDB reads the history back, so lines
// arrive during that query. They have to reach server_logs like any later line.
func TestLogSinkSavesLinesLoggedDuringRestore(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		sink := newTestLogSink(16)
		var saved []string
		pg, _ := openSrvPerfDB(t, func(_, query string, args []any) ([]string, [][]driver.Value, error) {
			switch {
			case strings.Contains(query, "INSERT INTO server_logs"):
				saved = append(saved, args[2].(string))
				return []string{"id"}, [][]driver.Value{{int64(1)}}, nil
			case strings.Contains(query, "FROM server_logs"):
				_, _ = sink.Write([]byte("[mcp] during restore\n"))
			}
			return nil, nil, nil
		})
		sink.SetDB(t.Context(), pg)
		synctest.Wait()
		if want := []string{"[mcp] during restore"}; !slices.Equal(saved, want) {
			t.Fatalf("server_logs received %q, want %q", saved, want)
		}
	})
}

// History goes in front of the lines that are already in the ring. The database ids of those lines
// arrive only afterwards and still have to land on the right line.
func TestLogSinkRestoreKeepsOrderAndIDs(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		sink := newTestLogSink(16)
		sink.add(LogLine{Text: "before SetDB"})
		nextID := int64(100)
		pg, _ := openSrvPerfDB(t, func(_, query string, _ []any) ([]string, [][]driver.Value, error) {
			switch {
			case strings.Contains(query, "INSERT INTO server_logs"):
				nextID++
				return []string{"id"}, [][]driver.Value{{nextID}}, nil
			case strings.Contains(query, "FROM server_logs"):
				sink.add(LogLine{Text: "during restore"})
				return []string{"id", "created_at", "level", "tag", "text"}, [][]driver.Value{ // newest first
					{int64(2), time.Now(), "info", "", "history 2"},
					{int64(1), time.Now(), "info", "", "history 1"},
				}, nil
			}
			return nil, nil, nil
		})
		sink.SetDB(t.Context(), pg)
		sink.add(LogLine{Text: "after restore"})
		synctest.Wait()

		var got []string
		lines, _ := sink.recent(0, 0)
		for _, l := range lines {
			got = append(got, fmt.Sprintf("%s=%d", l.Text, l.DBID))
		}
		want := []string{"history 1=1", "history 2=2", "before SetDB=0", "during restore=101", "after restore=102"}
		if !slices.Equal(got, want) {
			t.Fatalf("ring after the restore (text=db id)\n got %q\nwant %q", got, want)
		}
	})
}

// The ring keeps the newest lines: history fills only the room that is left, and the next line
// continues after the existing ones. Every fill level is compared with a plain slice.
func TestLogSinkPrependKeepsNewestLines(t *testing.T) {
	const capacity = 4
	for existing := range 2*capacity + 1 {
		for history := range 2*capacity + 1 {
			sink := newTestLogSink(capacity)
			var lines, restored []LogLine
			for i := range existing {
				lines = append(lines, LogLine{Text: fmt.Sprintf("line %d", i)})
				sink.add(lines[i])
			}
			for i := range history {
				restored = append(restored, LogLine{Seq: sink.seq + int64(i) + 1, Text: fmt.Sprintf("history %d", i)})
			}
			next := LogLine{Text: "next"}

			sink.mu.Lock()
			sink.seq += int64(history)
			sink.prependLocked(slices.Clone(restored))
			sink.mu.Unlock()
			sink.add(next)

			want := logTexts(slices.Concat(restored, lines, []LogLine{next}))
			want = want[max(0, len(want)-capacity):]
			recent, _ := sink.recent(0, 0)
			if got := logTexts(recent); !slices.Equal(got, want) {
				t.Fatalf("%d lines, then %d of history, then one more line:\n got %q\nwant %q", existing, history, got, want)
			}
		}
	}
}

// add copies the subscriber list, releases the lock and only then sends. If the log page closes in
// between, a closed channel would make that send panic inside log.Printf.
func TestLogSinkUnsubscribeLeavesChannelOpen(t *testing.T) {
	ch, unsubscribe := newTestLogSink(4).subscribe()
	unsubscribe()
	select {
	case _, open := <-ch:
		if !open {
			t.Fatal("unsubscribe closed a channel that add may still be sending on")
		}
	default:
	}
}
