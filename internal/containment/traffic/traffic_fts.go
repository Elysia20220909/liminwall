package traffic

import (
	"context"
	"database/sql"
	"io"
	"strings"
)

// syncFTS materializes any exchanges queued in fts_pending into ex_fts.
// Deferring trigram tokenization until a full-text search runs keeps the proxy
// recording hot path free of pure-Go FTS5 CPU/WAL amplification while keeping
// search 100% lossless, immediately consistent, and durable across restarts.
func (t *Traffic) syncFTS() error {
	if t == nil || !t.fts {
		return nil
	}
	t.flush()
	if !t.ftsDirty.Load() {
		return nil
	}
	t.wmu.Lock()
	defer t.wmu.Unlock()
	if !t.ftsDirty.Load() {
		return nil
	}
	ctx := context.Background()
	if err := t.ensureWriterLocked(ctx); err != nil {
		return err
	}
	if t.stmtFTS == nil {
		t.ftsDirty.Store(false)
		return nil
	}
	const chunkLimit = 256
	type pendingFTSRow struct {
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
	batch := make([]pendingFTSRow, 0, chunkLimit)
	for {
		batch = batch[:0]
		rows, err := t.db.QueryContext(ctx, `SELECT p.rowid,e.url,e.content_type,b.req_head,b.req_body,b.req_blob,b.resp_head,b.resp_body,b.resp_blob
FROM fts_pending p
JOIN exchanges e ON e.rowid=p.rowid
JOIN exchange_bodies b ON b.id=e.id
ORDER BY p.rowid LIMIT ?`, chunkLimit)
		if err != nil {
			return err
		}
		for rows.Next() {
			var r pendingFTSRow
			if err := rows.Scan(&r.rowid, &r.url, &r.respCT, &r.reqHead, &r.reqBody, &r.reqBlob, &r.respHead, &r.respBody, &r.respBlob); err != nil {
				rows.Close()
				return err
			}
			batch = append(batch, r)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return err
		}
		rows.Close()
		if len(batch) == 0 {
			if _, err := t.writeConn.ExecContext(ctx, `DELETE FROM fts_pending`); err != nil {
				return err
			}
			t.ftsDirty.Store(false)
			return nil
		}
		if _, err := t.writeConn.ExecContext(ctx, `BEGIN IMMEDIATE`); err != nil {
			return err
		}
		maxRowID := batch[len(batch)-1].rowid
		for i := range batch {
			r := &batch[i]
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
				_, _ = t.writeConn.ExecContext(ctx, `ROLLBACK`)
				return err
			}
		}
		if _, err := t.writeConn.ExecContext(ctx, `DELETE FROM fts_pending WHERE rowid<=?`, maxRowID); err != nil {
			_, _ = t.writeConn.ExecContext(ctx, `ROLLBACK`)
			return err
		}
		if _, err := t.writeConn.ExecContext(ctx, `COMMIT`); err != nil {
			_, _ = t.writeConn.ExecContext(ctx, `ROLLBACK`)
			return err
		}
		if len(batch) < chunkLimit {
			if _, err := t.writeConn.ExecContext(ctx, `DELETE FROM fts_pending`); err != nil {
				return err
			}
			t.ftsDirty.Store(false)
			return nil
		}
	}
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
