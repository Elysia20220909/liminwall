package traffic

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"github.com/Elysia20220909/liminwall/internal/core/db"
	mproxy "github.com/lqqyt2423/go-mitmproxy/proxy"
	"io"
	"log"
	_ "modernc.org/sqlite"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

// sink is the go-mitmproxy addon that records completed exchanges.
type sink struct {
	mproxy.BaseAddon
	t *Traffic
}

func (s *sink) Response(f *mproxy.Flow) {
	if f.Request == nil || f.Response == nil {
		return
	}
	s.t.record(f)
}

// RequestError fires when a request through an established MITM tunnel fails. If
// the failure looks proxy/protocol-caused (h2 quirks, HEAD-with-body, protocol
// errors) — not a plain target-unreachable error — we flag the host for
// transparent passthrough so future requests to it succeed instead of dying.
func (s *sink) RequestError(f *mproxy.Flow, err error) { s.t.maybePassthrough(f, err) }

// maybePassthrough marks a host to be tunneled transparently on the next
// connection, but only for errors the proxy itself caused — a target that is
// simply down/filtered would fail without us too, and must stay MITM'd+recorded.
func (t *Traffic) maybePassthrough(f *mproxy.Flow, err error) {
	if err == nil || f == nil || f.Request == nil || f.Request.URL == nil || !proxyCausedErr(err) {
		return
	}
	host := f.Request.URL.Hostname()
	if host == "" {
		return
	}
	if _, loaded := t.pass.LoadOrStore(host, struct{}{}); !loaded {
		log.Printf("[traffic] 与 %s 的 MITM 出错，改为透传（该 host 后续直连目标、不再记录，但请求照常）：%v", host, err)
	}
}

// proxyCausedErr reports whether err indicates the interception layer (not the
// target) is at fault — HTTP/2 handling, HEAD-with-body, or a protocol violation.
func proxyCausedErr(err error) bool {
	s := strings.ToLower(err.Error())
	for _, p := range []string{"head request", "http2", "http/2", "protocol error", "protocol_error", "malformed"} {
		if strings.Contains(s, p) {
			return true
		}
	}
	return false
}

// record persists one exchange entirely in SQLite: metadata, bodies and the
// full-text index. Nothing is written to a per-request directory — only bodies
// above maxInlineBody spill to the content-addressed blob store.
func formatExchangeID(unixSec, modSeq int64) string {
	var buf [32]byte
	b := strconv.AppendInt(buf[:0], unixSec, 10)
	b = append(b, '-')
	b = append(b,
		byte('0'+modSeq/1000%10),
		byte('0'+modSeq/100%10),
		byte('0'+modSeq/10%10),
		byte('0'+modSeq%10),
	)
	return string(b)
}

const (
	recordQueueMaxItems = 64
	recordQueueMaxBytes = 1 * 1024 * 1024
	recordBatchMaxItems = 64
)

type pendingRecord struct {
	id         string
	ts         int64
	host       string
	method     string
	tmpl       string
	url        string
	status     int
	ct         string
	reqLen     int
	respLen    int
	reqHead    string
	respHead   string
	reqB       storedBody
	respB      storedBody
	approxSize int64
}

type recordQueue struct {
	mu       sync.Mutex
	notEmpty *sync.Cond
	notFull  *sync.Cond
	done     *sync.Cond // doneSeq has moved on, or the writer has exited
	items    []*pendingRecord
	bytes    int64
	enqSeq   uint64
	doneSeq  uint64
	closed   bool
	exited   bool
}

func newRecordQueue() *recordQueue {
	q := &recordQueue{}
	q.notEmpty = sync.NewCond(&q.mu)
	q.notFull = sync.NewCond(&q.mu)
	q.done = sync.NewCond(&q.mu)
	return q
}

func (t *Traffic) pinBlob(hash string) {
	if hash == "" {
		return
	}
	t.pinMu.Lock()
	if t.inflightBlobs == nil {
		t.inflightBlobs = make(map[string]int)
	}
	t.inflightBlobs[hash]++
	t.pinMu.Unlock()
}

func (t *Traffic) unpinBlob(hash string) {
	if hash == "" {
		return
	}
	t.pinMu.Lock()
	t.unpinLocked(hash)
	t.pinMu.Unlock()
}

// unpinLocked takes one pin off hash. Callers must hold pinMu.
func (t *Traffic) unpinLocked(hash string) {
	if n := t.inflightBlobs[hash]; n <= 1 {
		delete(t.inflightBlobs, hash)
	} else {
		t.inflightBlobs[hash] = n - 1
	}
}

func (t *Traffic) unpinBatch(batch []*pendingRecord) {
	hasAny := false
	for _, rec := range batch {
		if rec.reqB.hash != "" || rec.respB.hash != "" {
			hasAny = true
			break
		}
	}
	if !hasAny {
		return
	}
	t.pinMu.Lock()
	for _, rec := range batch {
		for _, h := range [2]string{rec.reqB.hash, rec.respB.hash} {
			if h != "" {
				t.unpinLocked(h)
			}
		}
	}
	t.pinMu.Unlock()
}

// enqueueAndWait hands rec to the writer, which commits exchanges that arrive
// together in one transaction, and waits until it has dealt with rec. It returns
// false, without taking rec, once the writer has been told to stop.
func (t *Traffic) enqueueAndWait(rec *pendingRecord) bool {
	q := t.recQ
	q.mu.Lock()
	defer q.mu.Unlock()
	for !q.closed && (len(q.items) >= recordQueueMaxItems || (len(q.items) > 0 && q.bytes >= recordQueueMaxBytes)) {
		q.notFull.Wait()
	}
	if q.closed {
		return false
	}
	q.items = append(q.items, rec)
	q.bytes += rec.approxSize
	q.enqSeq++
	seq := q.enqSeq
	q.notEmpty.Signal()
	for q.doneSeq < seq {
		q.done.Wait()
	}
	return true
}

func (t *Traffic) closeWriter() {
	if t == nil || t.recQ == nil {
		return
	}
	q := t.recQ
	q.mu.Lock()
	q.closed = true
	q.notEmpty.Broadcast()
	q.notFull.Broadcast()
	for !q.exited {
		q.done.Wait()
	}
	q.mu.Unlock()
}

func (t *Traffic) recordWriterLoop() {
	q := t.recQ
	var batch []*pendingRecord
	for {
		q.mu.Lock()
		for len(q.items) == 0 && !q.closed {
			q.notEmpty.Wait()
		}
		if len(q.items) == 0 && q.closed {
			q.exited = true
			q.done.Broadcast()
			q.mu.Unlock()
			return
		}
		n := len(q.items)
		if n > recordBatchMaxItems {
			n = recordBatchMaxItems
		}
		batch = append(batch[:0], q.items[:n]...)
		var batchBytes int64
		for _, r := range batch {
			batchBytes += r.approxSize
		}
		rem := copy(q.items, q.items[n:])
		clear(q.items[rem:])
		q.items = q.items[:rem]
		q.bytes -= batchBytes
		batchEndSeq := q.doneSeq + uint64(n)
		q.notFull.Broadcast()
		q.mu.Unlock()

		t.commitBatch(batch)
		clear(batch)

		q.mu.Lock()
		q.doneSeq = batchEndSeq
		q.done.Broadcast()
		q.mu.Unlock()
	}
}

// commitBatch stores a batch in one transaction. If that fails, it stores the
// exchanges one at a time: only those that fail on their own are lost, and each of
// them is logged.
func (t *Traffic) commitBatch(batch []*pendingRecord) {
	if len(batch) == 0 {
		return
	}
	t.wmu.Lock()
	defer t.wmu.Unlock()
	defer t.unpinBatch(batch)

	ctx := context.Background()
	err := t.execBatchLocked(ctx, batch)
	if err == nil {
		return
	}
	if len(batch) == 1 {
		log.Printf("[traffic] 记录 %s 失败%v", batch[0].url, err)
		return
	}
	for _, rec := range batch {
		if err := t.execBatchLocked(ctx, []*pendingRecord{rec}); err != nil {
			log.Printf("[traffic] 记录 %s 失败%v", rec.url, err)
		}
	}
}

// execBatchLocked stores the whole batch or none of it. The text of its error is
// the end of commitBatch's log line: the step that failed, and why.
func (t *Traffic) execBatchLocked(ctx context.Context, batch []*pendingRecord) (err error) {
	defer func() {
		if err != nil {
			// Reset the connection in case schema/connection state drifted.
			t.closeWriterConnLocked()
		}
	}()
	if err := t.ensureWriterLocked(ctx); err != nil {
		return fmt.Errorf("（开启事务）：%w", err)
	}
	if _, err := t.writeConn.ExecContext(ctx, `BEGIN IMMEDIATE`); err != nil {
		return fmt.Errorf("（开启事务）：%w", err)
	}
	for _, rec := range batch {
		if err := t.insertRecordLocked(ctx, rec); err != nil {
			_, _ = t.writeConn.ExecContext(ctx, `ROLLBACK`)
			return err
		}
	}
	if _, err := t.writeConn.ExecContext(ctx, `COMMIT`); err != nil {
		_, _ = t.writeConn.ExecContext(ctx, `ROLLBACK`)
		return fmt.Errorf("（提交）：%w", err)
	}
	if t.fts {
		t.ftsDirty.Store(true)
	}
	return nil
}

func (t *Traffic) insertRecordLocked(ctx context.Context, rec *pendingRecord) error {
	res, err := t.stmtExchange.ExecContext(ctx,
		rec.id, rec.ts, rec.host, rec.method, rec.tmpl, rec.url, rec.status, rec.ct, rec.reqLen, rec.respLen)
	if err != nil {
		return fmt.Errorf("（写索引）：%w", err)
	}
	rowid, err := res.LastInsertId()
	if err != nil {
		return fmt.Errorf("（取 rowid）：%w", err)
	}
	if _, err := t.stmtBody.ExecContext(ctx,
		rec.id, rec.reqHead, rec.reqB.inline, nullIfEmpty(rec.reqB.hash),
		rec.respHead, rec.respB.inline, nullIfEmpty(rec.respB.hash)); err != nil {
		return fmt.Errorf("（写正文）：%w", err)
	}
	for _, h := range [2]string{rec.reqB.hash, rec.respB.hash} {
		if h == "" {
			continue
		}
		if _, err := t.stmtBlobRef.ExecContext(ctx, h, rec.id); err != nil {
			return fmt.Errorf("（登记 blob 引用）：%w", err)
		}
	}
	if t.fts && t.stmtFTSPending != nil {
		if _, err := t.stmtFTSPending.ExecContext(ctx, rowid); err != nil {
			return fmt.Errorf("（登记全文索引队列）：%w", err)
		}
	}
	return nil
}

func (t *Traffic) record(f *mproxy.Flow) {
	// All CPU and filesystem work (templating, header formatting, SHA-256 + blob
	// spill with in-flight hash pinning) runs outside wmu.
	host := f.Request.URL.Hostname()
	method := f.Request.Method
	tmpl := db.TemplatePath(f.Request.URL.EscapedPath())
	n := t.seq.Add(1)
	nowUnix := time.Now().Unix()
	id := formatExchangeID(nowUnix, n%10000)

	ct := f.Response.Header.Get("Content-Type")
	url := f.Request.URL.String()

	var reqBldr strings.Builder
	reqBldr.Grow(128)
	reqBldr.WriteString(method)
	reqBldr.WriteByte(' ')
	reqBldr.WriteString(f.Request.URL.RequestURI())
	reqBldr.WriteByte(' ')
	reqBldr.WriteString(f.Request.Proto)
	reqBldr.WriteByte('\n')
	writeRequestHeaderLines(&reqBldr, f.Request)
	reqHead := reqBldr.String()

	var respBldr strings.Builder
	respBldr.Grow(128)
	respBldr.WriteString("HTTP ")
	respBldr.WriteString(strconv.Itoa(f.Response.StatusCode))
	respBldr.WriteByte('\n')
	writeHeaderLines(&respBldr, f.Response.Header, "")
	respHead := respBldr.String()

	reqB := t.spill(f.Request.Body, f.Request.Header.Get("Content-Type"))
	respB := t.spill(f.Response.Body, ct)

	rec := &pendingRecord{
		id:         id,
		ts:         nowUnix,
		host:       host,
		method:     method,
		tmpl:       tmpl,
		url:        url,
		status:     f.Response.StatusCode,
		ct:         ct,
		reqLen:     len(f.Request.Body),
		respLen:    len(f.Response.Body),
		reqHead:    reqHead,
		respHead:   respHead,
		reqB:       reqB,
		respB:      respB,
		approxSize: int64(len(reqHead) + len(respHead) + len(reqB.inline) + len(respB.inline) + len(url) + 256),
	}
	// go-mitmproxy answers the client when this returns, so the exchange must be
	// committed by then: a crash must not lose one the client has seen. Once the
	// writer has stopped, commit it here, for as long as the index is still open.
	if t.recQ == nil || !t.enqueueAndWait(rec) {
		t.commitBatch([]*pendingRecord{rec})
	}
}

// storedBody is one body after the inline/spill decision: inline is what goes in
// the SQLite column (the whole body, or a preview when spilled), and hash names
// the blob when it spilled.
type storedBody struct {
	inline []byte
	hash   string
}

// spill decides where one body lives. Small bodies stay inline. Large ones are
// written to the content-addressed store and keep a readable preview inline so a
// reader can identify them without fetching the blob. Full-text indexing is
// materialized on demand from exchange_bodies + _blobs via fts_pending.
func (t *Traffic) spill(body []byte, contentType string) storedBody {
	if len(body) == 0 {
		return storedBody{}
	}
	if len(body) <= maxInlineBody {
		return storedBody{inline: body}
	}

	sum := sha256.Sum256(body)
	h := hex.EncodeToString(sum[:])
	// Pin before creating the blob file so a concurrent gcBlobs() cannot delete
	// this hash before its blob_refs row commits.
	t.pinBlob(h)
	if err := t.writeBlob(h, body); err != nil {
		t.unpinBlob(h)
		log.Printf("[traffic] 写 blob %s 失败：%v", h, err)
		return storedBody{inline: clipBytes(body, blobPreview)}
	}
	sb := storedBody{hash: h}
	if !isBinaryBody(contentType, body) {
		sb.inline = []byte(truncateUTF8(body, blobPreview))
	} else {
		sb.inline = []byte(binaryTag(contentType, body))
	}
	return sb
}

// binaryTypes are content-type prefixes whose bodies are never worth indexing or
// previewing as text. Anything not listed is treated as text (with a NUL-byte
// check as backstop), so unusual-but-searchable types like application/sql or a
// bare text/* are not silently dropped from the index.
var binaryTypes = []string{
	"image/", "audio/", "video/", "font/",
	"application/octet-stream", "application/zip", "application/gzip",
	"application/x-gzip", "application/x-tar", "application/x-7z-compressed",
	"application/x-rar", "application/pdf", "application/x-msdownload",
	"application/vnd.android.package-archive", "application/java-archive",
	"application/wasm", "application/x-shockwave-flash",
}

// unfinishedBlobRe matches the names writeBlob gives to files it has not finished,
// and nothing else: the hash, the 26 characters of rand.Text, and a suffix.
var unfinishedBlobRe = regexp.MustCompile(`^[0-9a-f]{64}\.[A-Z2-7]{26}\.part$`)

// writeBlobData writes a body to its file. It is a variable so tests can stop halfway.
var writeBlobData = (*os.File).Write

// writeBlob stores body under its hash. The file gets its final name only once it is
// complete, so whoever finds it there can rely on it, even after a crash. Until a
// blob_refs row refers to it, the caller keeps gcBlobs from deleting it, with a pin
// or with wmu.
func (t *Traffic) writeBlob(hash string, body []byte) error {
	// One bucket level (256 buckets) is enough to keep any single directory small;
	// the store only ever holds bodies above maxInlineBody, deduplicated by hash.
	blobPath := filepath.Join(t.dir, "_blobs", "sha256", hash[:2], hash+".bin")
	stored := func() bool {
		st, err := os.Stat(blobPath)
		return err == nil && st.Size() == int64(len(body))
	}
	if stored() {
		return nil
	}
	unfinished := filepath.Join(t.unfinishedBlobDir(), hash+"."+rand.Text()+".part")
	if err := os.MkdirAll(filepath.Dir(unfinished), 0o755); err != nil {
		return err
	}
	f, err := os.OpenFile(unfinished, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return err
	}
	_, err = writeBlobData(f, body)
	if err = errors.Join(err, f.Close()); err != nil {
		_ = os.Remove(unfinished)
		return err
	}
	// gcBlobs removes the buckets it finds empty, so it must stay out until the blob
	// is in its bucket.
	t.blobReadMu.RLock()
	defer t.blobReadMu.RUnlock()
	if err = os.MkdirAll(filepath.Dir(blobPath), 0o755); err == nil {
		err = os.Rename(unfinished, blobPath)
	}
	if err != nil {
		_ = os.Remove(unfinished)
		if stored() { // Windows does not replace a file that somebody is reading
			return nil
		}
	}
	return err
}

func (t *Traffic) unfinishedBlobDir() string { return filepath.Join(t.dir, "_blobs", "tmp") }

// removeUnfinishedBlobs deletes what writeBlob left behind when the process died in
// the middle of it. Only Open may call it, before anything is recorded.
func (t *Traffic) removeUnfinishedBlobs() {
	entries, err := os.ReadDir(t.unfinishedBlobDir())
	if err != nil {
		return // usually: nothing has been spilled yet
	}
	for _, e := range entries {
		if !e.Type().IsRegular() || !unfinishedBlobRe.MatchString(e.Name()) {
			continue
		}
		if err := os.Remove(filepath.Join(t.unfinishedBlobDir(), e.Name())); err != nil {
			log.Printf("[traffic] 書きかけの blob を削除できませんでした: %v", err)
		}
	}
}

func isBinaryContentType(contentType string) bool {
	ct := strings.TrimSpace(contentType)
	if i := strings.IndexByte(ct, ';'); i >= 0 {
		ct = strings.TrimSpace(ct[:i])
	}
	for _, p := range binaryTypes {
		if len(ct) >= len(p) && strings.EqualFold(ct[:len(p)], p) {
			return true
		}
	}
	return false
}

func isBinaryBody(contentType string, body []byte) bool {
	if isBinaryContentType(contentType) {
		return true
	}
	// Backstop for mislabeled or absent content types: real text does not carry
	// NUL bytes, so a NUL in the head of the body means binary regardless.
	return bytes.IndexByte(clipBytes(body, 512), 0) >= 0
}

// binaryTag describes a spilled binary body in one line, including the leading
// magic bytes so a reader can recognize the format without downloading it.
func binaryTag(contentType string, body []byte) string {
	ct := strings.TrimSpace(contentType)
	if ct == "" {
		ct = "application/octet-stream"
	}
	magic := hex.EncodeToString(clipBytes(body, 4))
	return fmt.Sprintf("[binary %s, %d bytes, magic=%s]", ct, len(body), magic)
}

func clipBytes(b []byte, n int) []byte {
	if len(b) <= n {
		return b
	}
	return b[:n]
}

// truncateUTF8 cuts b to at most n bytes without splitting a multi-byte rune,
// so a preview never ends in half a CJK character.
func truncateUTF8(b []byte, n int) string {
	if len(b) <= n {
		return string(b)
	}
	b = b[:n]
	// A rune is at most 4 bytes, so backing off 3 bytes always finds the boundary
	// (unless the input was already invalid UTF-8, in which case we keep the cut).
	for i := 0; i < utf8.UTFMax-1 && len(b) > 0; i++ {
		if r, size := utf8.DecodeLastRune(b); r != utf8.RuneError || size != 1 {
			break
		}
		b = b[:len(b)-1]
	}
	return string(b)
}

func nullIfEmpty(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func writeHeaderLines(b *strings.Builder, h map[string][]string, skipKey string) {
	for k, vs := range h {
		if skipKey != "" && k == skipKey {
			continue
		}
		for _, v := range vs {
			b.WriteString(k)
			b.WriteString(": ")
			b.WriteString(v)
			b.WriteByte('\n')
		}
	}
}

func headerLines(h map[string][]string) string {
	var b strings.Builder
	writeHeaderLines(&b, h, "")
	return b.String()
}

// requestHeaderLines restores the HTTP Host header, which net/http stores on
// Request.Host rather than in Header. Keeping it in request.http makes the raw
// capture complete and directly replayable.
func requestHeaderLines(req *mproxy.Request) string {
	var b strings.Builder
	writeRequestHeaderLines(&b, req)
	return b.String()
}

func writeRequestHeaderLines(b *strings.Builder, req *mproxy.Request) {
	host := req.URL.Host
	if raw := req.Raw(); raw != nil && strings.TrimSpace(raw.Host) != "" {
		host = raw.Host
	}
	if host = strings.TrimSpace(host); host != "" {
		b.WriteString("Host: ")
		b.WriteString(host)
		b.WriteByte('\n')
	}
	writeHeaderLines(b, req.Header, "Host")
}

func sanitize(s string) string {
	r := strings.NewReplacer("/", "_", "\\", "_", ":", "_", "?", "_", "*", "_", "\"", "_", "<", "_", ">", "_", "|", "_", "\x00", "_")
	out := strings.ReplaceAll(r.Replace(s), "..", "__")
	if out == "" || out == "_" || out == "." {
		return "root"
	}
	if len(out) > 120 {
		out = out[:120]
	}
	return out
}

var blobHashRe = regexp.MustCompile(`^[0-9a-f]{64}$`)

// Blob opens a spilled body for streaming; the caller must close the file.
// Streaming matters here: the driver exposes no incremental BLOB API, so keeping
// large bodies on disk is what lets them be served without loading them whole.
func (t *Traffic) Blob(hash string) (*os.File, int64, error) {
	p, err := t.blobPath(hash)
	if err != nil {
		return nil, 0, err
	}
	f, err := os.Open(p)
	if err != nil {
		return nil, 0, err
	}
	st, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, 0, err
	}
	return f, st.Size(), nil
}

// BlobRange reads at most length bytes of a blob from offset, and reports the
// blob's total size. Used by the agent tool to page through a large body without
// pulling all of it into the model's context.
func (t *Traffic) BlobRange(hash string, offset, length int64) (data []byte, total int64, err error) {
	f, size, err := t.Blob(hash)
	if err != nil {
		return nil, 0, err
	}
	defer f.Close()
	if offset < 0 {
		offset = 0
	}
	if offset >= size {
		return nil, size, nil
	}
	if length <= 0 || offset+length > size {
		length = size - offset
	}
	buf := make([]byte, length)
	n, err := f.ReadAt(buf, offset)
	if err != nil && !errors.Is(err, io.EOF) {
		return nil, size, err
	}
	return buf[:n], size, nil
}
