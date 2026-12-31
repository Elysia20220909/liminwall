package server

import (
	"context"
	"io"
	"log"
	"os"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/Elysia20220909/liminwall/internal/core/db"
)

// LogLine is one captured backend log entry exposed by the /api/logs endpoints.
type LogLine struct {
	Seq   int64  `json:"seq"`
	DBID  int64  `json:"db_id,omitempty"` // server_logs.id; 0 for pre-persistence entries
	TS    string `json:"ts"`
	Level string `json:"level"` // info | warn | error
	Tag   string `json:"tag"`   // the leading [tag] (pg / planner / activity / …), if any
	Text  string `json:"text"`
}

// dbWriteReq carries a log line to the async DB writer.
type dbWriteReq struct {
	seq  int64
	slot int
	ll   LogLine
}

// logSinkT tees the standard logger into a fixed-length circular buffer and fans
// new lines out to SSE subscribers, so the UI can show a live backend log stream.
// It still passes everything through to stderr (the terminal keeps working).
type logSinkT struct {
	mu           sync.RWMutex
	ring         []LogLine // fixed-length circular buffer of length cap
	head         int       // index of oldest element in ring
	count        int       // number of valid elements (0..cap)
	cap          int
	seq          int64
	nonMonoUntil int64 // >0 while prepended startup history breaks seq monotonicity
	subs         map[chan LogLine]struct{}
	out          io.Writer // passthrough (stderr)

	dbOnce sync.Once
	dbCh   chan dbWriteReq // buffered async channel; nil until SetDB is called
}

var logSink = &logSinkT{cap: 3000, subs: map[chan LogLine]struct{}{}, out: os.Stderr}

// StartLogCapture redirects the standard log package through the in-memory sink
// (still writing to stderr). Call once at startup, as early as possible.
func StartLogCapture() { log.SetOutput(logSink) }

// SetDB wires a postgres DB into the sink once (idempotent). It:
//  1. Restores the last 100 log rows from DB into the ring so the /logs page
//     shows history immediately after restart.
//  2. Starts an async goroutine that persists every subsequent log line to DB.
func (s *logSinkT) SetDB(ctx context.Context, pg *db.DB) {
	if pg == nil {
		return
	}
	s.dbOnce.Do(func() {
		// Wire dbCh before the query below: other goroutines keep logging while it runs.
		ch := make(chan dbWriteReq, 2000)
		s.mu.Lock()
		s.dbCh = ch
		s.mu.Unlock()

		// Restore last 100 rows from DB → prepend to ring as history context.
		if logs, err := pg.RecentLogs(100); err == nil && len(logs) > 0 {
			s.mu.Lock()
			restored := make([]LogLine, 0, len(logs))
			for _, l := range logs {
				s.seq++
				restored = append(restored, LogLine{
					Seq:   s.seq,
					DBID:  l.ID,
					TS:    l.CreatedAt.Format(time.RFC3339),
					Level: l.Level,
					Tag:   l.Tag,
					Text:  l.Text,
				})
			}
			s.prependLocked(restored)
			s.mu.Unlock()
		}

		// Async writer: picks from channel and inserts into server_logs.
		// Uses os.Stderr directly to report errors and avoids recursive log calls.
		go func() {
			for {
				select {
				case req, ok := <-ch:
					if !ok {
						return
					}
					id, err := pg.InsertLog(req.ll.Level, req.ll.Tag, req.ll.Text)
					if err != nil {
						_, _ = os.Stderr.Write([]byte("[logsink] db write: " + err.Error() + "\n"))
						continue
					}
					// Stamp DBID back into the ring entry in O(1) via its slot index.
					s.stampDBID(req.seq, req.slot, id)
				case <-ctx.Done():
					return
				}
			}
		}()
	})
}

func (s *logSinkT) ensureRingLocked() {
	if s.cap <= 0 {
		s.cap = 3000
	}
	if len(s.ring) != s.cap {
		s.ring = make([]LogLine, s.cap)
		s.head = 0
		s.count = 0
	}
}

func (s *logSinkT) atLocked(i int) LogLine {
	return s.ring[(s.head+i)%s.cap]
}

func (s *logSinkT) isMonotonicLocked() bool {
	return s.nonMonoUntil == 0 || s.seq >= s.nonMonoUntil
}

// prependLocked puts as many of the newest restored lines as still fit in front of
// the ring. Lines already in it keep their slot: queued DB writes refer to it.
func (s *logSinkT) prependLocked(restored []LogLine) {
	s.ensureRingLocked()
	if free := s.cap - s.count; len(restored) > free {
		restored = restored[len(restored)-free:]
	}
	if len(restored) == 0 {
		return
	}
	hadExisting := s.count > 0
	s.head = (s.head - len(restored) + s.cap) % s.cap
	for i, l := range restored {
		s.ring[(s.head+i)%s.cap] = l
	}
	s.count += len(restored)
	if hadExisting {
		s.nonMonoUntil = s.seq + int64(s.cap)
	}
}

func (s *logSinkT) stampDBID(seq int64, slot int, dbID int64) {
	s.mu.Lock()
	if slot >= 0 && slot < len(s.ring) && s.ring[slot].Seq == seq {
		s.ring[slot].DBID = dbID
	}
	s.mu.Unlock()
}

// Write implements io.Writer for the log package: one call per log.Printf line.
func (s *logSinkT) Write(p []byte) (int, error) {
	_, _ = s.out.Write(p) // keep the terminal output
	line := strings.TrimRight(string(p), "\n")
	if strings.TrimSpace(line) != "" {
		s.add(parseLog(line))
	}
	return len(p), nil
}

func (s *logSinkT) add(l LogLine) (int64, int) {
	s.mu.Lock()
	s.ensureRingLocked()
	s.seq++
	l.Seq = s.seq
	var slot int
	if s.count < s.cap {
		slot = (s.head + s.count) % s.cap
		s.count++
	} else {
		slot = s.head
		s.head = (s.head + 1) % s.cap
	}
	s.ring[slot] = l
	ch := s.dbCh
	var subs []chan LogLine
	if len(s.subs) > 0 {
		subs = make([]chan LogLine, 0, len(s.subs))
		for sub := range s.subs {
			subs = append(subs, sub)
		}
	}
	s.mu.Unlock()

	// Async DB write (non-blocking; drops if channel is full under extreme load).
	if ch != nil {
		select {
		case ch <- dbWriteReq{seq: l.Seq, slot: slot, ll: l}:
		default:
		}
	}

	for _, sub := range subs {
		select {
		case sub <- l:
		default:
		}
	}
	return l.Seq, slot
}

// recent returns ring lines with Seq > since (capped to limit), and the latest seq.
func (s *logSinkT) recent(since int64, limit int) (lines []LogLine, cursor int64) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	cursor = s.seq
	if s.count == 0 || since >= s.seq {
		return nil, cursor
	}
	if limit <= 0 || limit > s.cap {
		limit = s.cap
	}
	if s.isMonotonicLocked() {
		first := 0
		if since > 0 {
			first = sort.Search(s.count, func(i int) bool {
				return s.atLocked(i).Seq > since
			})
		}
		avail := s.count - first
		if avail <= 0 {
			return nil, cursor
		}
		if avail > limit {
			first += avail - limit
			avail = limit
		}
		lines = make([]LogLine, avail)
		startIdx := (s.head + first) % s.cap
		firstChunk := min(avail, s.cap-startIdx)
		copy(lines, s.ring[startIdx:startIdx+firstChunk])
		if firstChunk < avail {
			copy(lines[firstChunk:], s.ring[:avail-firstChunk])
		}
		return lines, cursor
	}
	for i := 0; i < s.count; i++ {
		if l := s.atLocked(i); l.Seq > since {
			lines = append(lines, l)
		}
	}
	if len(lines) > limit {
		lines = lines[len(lines)-limit:]
	}
	return lines, cursor
}

// subscribe returns a channel of new lines and the function that ends the
// subscription. The channel is never closed: add sends outside the lock and may
// still hold it after the subscription ended.
func (s *logSinkT) subscribe() (<-chan LogLine, func()) {
	ch := make(chan LogLine, 256)
	s.mu.Lock()
	s.subs[ch] = struct{}{}
	s.mu.Unlock()
	return ch, func() {
		s.mu.Lock()
		delete(s.subs, ch)
		s.mu.Unlock()
	}
}

// parseLog pulls a level + [tag] out of a standard-logger line; the timestamp is
// the capture time (RFC3339).
func parseLog(line string) LogLine {
	msg := line
	// strip the "2006/01/02 15:04:05" LstdFlags prefix if present
	if len(msg) >= 20 && msg[4] == '/' && msg[7] == '/' && msg[10] == ' ' {
		msg = strings.TrimSpace(msg[19:])
	}
	tag := ""
	if strings.HasPrefix(msg, "[") {
		if i := strings.IndexByte(msg, ']'); i > 1 {
			tag = msg[1:i]
		}
	}
	return LogLine{TS: time.Now().Format(time.RFC3339), Level: levelOf(msg), Tag: tag, Text: msg}
}

func levelOf(msg string) string {
	low := strings.ToLower(msg)
	for _, k := range []string{"fatal", "panic", "error", "err:", "失败", "丢弃", "拒绝", "✕", "不可达"} {
		if strings.Contains(low, k) {
			return "error"
		}
	}
	for _, k := range []string{"warn", "disabled", "禁用", "skip", "stopped", "⚠", "重试"} {
		if strings.Contains(low, k) {
			return "warn"
		}
	}
	return "info"
}
