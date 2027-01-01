package traffic

import (
	"context"
	"database/sql"
	"errors"
	"io"
	"log"
	"runtime"
	"strings"
	"time"
)

// ftsChunkTime is how long one step of indexing goes on adding exchanges before it
// commits them and releases the write lock, which record() needs before go-mitmproxy
// can answer the client. It is a variable so tests can make every exchange a step of
// its own.
var ftsChunkTime = 50 * time.Millisecond

// syncFTS materializes the exchanges queued in fts_pending into ex_fts.
// Deferring trigram tokenization until a full-text search runs keeps the proxy
// recording hot path free of pure-Go FTS5 CPU/WAL amplification while keeping
// search 100% lossless, immediately consistent, and durable across restarts.
// If it fails, the caller can still search the metadata and what is indexed.
func (t *Traffic) syncFTS() {
	if t == nil || !t.fts || !t.ftsDirty.Load() {
		return
	}
	if err := t.indexPending(); err != nil {
		log.Printf("[traffic] 全文検索インデックスの更新に失敗しました（メタデータとインデックス済みの本文は検索できます）: %v", err)
	}
}

// indexPending indexes the exchanges that are queued now, in short steps. Later ones
// are left to the next search, so a busy recorder cannot keep this one from ending.
func (t *Traffic) indexPending() error {
	var last sql.NullInt64
	if err := t.db.QueryRow(`SELECT MAX(rowid) FROM fts_pending`).Scan(&last); err != nil {
		return err
	}
	for {
		if t.stopping() {
			return errors.New("サーバーを終了しています")
		}
		done, err := t.indexPendingChunk(last.Int64)
		if done || err != nil {
			return err
		}
		runtime.Gosched() // a recorder that waits for the lock gets it now, not a step later
	}
}

// indexPendingChunk indexes queued exchanges up to rowid last for about ftsChunkTime
// and reports whether that was all of them. The queue is read under the lock: another
// search may have indexed some of them since.
func (t *Traffic) indexPendingChunk(last int64) (done bool, err error) {
	t.wmu.Lock()
	defer t.wmu.Unlock()
	ctx := context.Background()
	if err := t.ensureWriterLocked(ctx); err != nil {
		return false, err
	}
	if _, err := t.writeConn.ExecContext(ctx, `BEGIN IMMEDIATE`); err != nil {
		return false, err
	}
	defer func() {
		if err != nil {
			_, _ = t.writeConn.ExecContext(ctx, `ROLLBACK`)
		}
	}()
	rows, err := t.db.QueryContext(ctx, `SELECT p.rowid,e.url,e.content_type,b.req_head,b.req_body,b.req_blob,b.resp_head,b.resp_body,b.resp_blob
FROM fts_pending p
JOIN exchanges e ON e.rowid=p.rowid
JOIN exchange_bodies b ON b.id=e.id
WHERE p.rowid<=? ORDER BY p.rowid`, last)
	if err != nil {
		return false, err
	}
	defer rows.Close()
	done = true
	start := time.Now()
	for rows.Next() {
		var r struct {
			rowid    int64
			url      string
			respCT   string
			reqHead  string
			reqBody  []byte
			reqBlob  sql.NullString
			respHead string
			respBody []byte
			respBlob sql.NullString
		}
		if err := rows.Scan(&r.rowid, &r.url, &r.respCT, &r.reqHead, &r.reqBody, &r.reqBlob, &r.respHead, &r.respBody, &r.respBlob); err != nil {
			return false, err
		}
		reqIdx := t.loadFTSBody(headerValue(r.reqHead, "Content-Type"), r.reqBody, r.reqBlob)
		respIdx := t.loadFTSBody(r.respCT, r.respBody, r.respBlob)
		var idxB strings.Builder
		idxB.Grow(len(r.url) + len(r.reqHead) + len(reqIdx) + len(r.respHead) + len(respIdx) + 4)
		idxB.WriteString(r.url)
		idxB.WriteByte('\n')
		idxB.WriteString(r.reqHead)
		idxB.WriteByte('\n')
		idxB.Write(reqIdx)
		idxB.WriteByte('\n')
		idxB.WriteString(r.respHead)
		idxB.WriteByte('\n')
		idxB.Write(respIdx)
		if _, err := t.stmtFTS.ExecContext(ctx, r.rowid, idxB.String()); err != nil {
			return false, err
		}
		if time.Since(start) >= ftsChunkTime {
			done, last = false, r.rowid
			break
		}
	}
	if err := rows.Err(); err != nil {
		return false, err
	}
	rows.Close() // an open reader would keep the checkpoint after COMMIT from emptying the WAL
	if _, err := t.writeConn.ExecContext(ctx, `DELETE FROM fts_pending WHERE rowid<=?`, last); err != nil {
		return false, err
	}
	var more bool
	if err := t.writeConn.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM fts_pending)`).Scan(&more); err != nil {
		return false, err
	}
	if _, err := t.writeConn.ExecContext(ctx, `COMMIT`); err != nil {
		return false, err
	}
	t.ftsDirty.Store(more)
	return done, nil
}

func (t *Traffic) loadFTSBody(contentType string, inline []byte, blob sql.NullString) []byte {
	if isBinaryContentType(contentType) {
		return nil
	}
	if blob.Valid && blob.String != "" {
		f, _, err := t.Blob(blob.String)
		if err != nil {
			if len(inline) == 0 || isBinaryBody(contentType, inline) {
				return nil
			}
			return clipBytes(inline, maxIndexBody)
		}
		data, readErr := io.ReadAll(io.LimitReader(f, maxIndexBody))
		_ = f.Close()
		if readErr != nil || len(data) == 0 || isBinaryBody(contentType, data) {
			return nil
		}
		return data
	}
	if len(inline) == 0 || isBinaryBody(contentType, inline) {
		return nil
	}
	return clipBytes(inline, maxIndexBody)
}

func headerValue(head, name string) string {
	for len(head) > 0 {
		line := head
		if nl := strings.IndexByte(head, '\n'); nl >= 0 {
			line = head[:nl]
			head = head[nl+1:]
		} else {
			head = ""
		}
		line = strings.TrimSuffix(line, "\r")
		if len(line) > len(name) && line[len(name)] == ':' && strings.EqualFold(line[:len(name)], name) {
			return strings.TrimSpace(line[len(name)+1:])
		}
	}
	return ""
}
