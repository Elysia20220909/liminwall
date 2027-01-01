package traffic

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"github.com/Elysia20220909/liminwall/internal/containment/containment"
	mproxy "github.com/lqqyt2423/go-mitmproxy/proxy"
	"log"
	_ "modernc.org/sqlite"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const indexSchema = `
CREATE TABLE IF NOT EXISTS exchanges (
  id           TEXT PRIMARY KEY,
  ts           INTEGER,
  host         TEXT,
  method       TEXT,
  url_template TEXT,
  url          TEXT,
  status       INTEGER,
  content_type TEXT,
  req_len      INTEGER,
  resp_len     INTEGER,
  path         TEXT
);
CREATE INDEX IF NOT EXISTS idx_ex_host ON exchanges(host);
CREATE INDEX IF NOT EXISTS idx_ex_host_ts_id ON exchanges(host, ts DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_ex_tmpl ON exchanges(host, url_template);
CREATE INDEX IF NOT EXISTS idx_ex_ts   ON exchanges(ts);
CREATE INDEX IF NOT EXISTS idx_ex_status ON exchanges(status);
CREATE INDEX IF NOT EXISTS idx_ex_resp   ON exchanges(resp_len);

CREATE TABLE IF NOT EXISTS exchange_bodies (
  id        TEXT PRIMARY KEY,
  req_head  TEXT NOT NULL DEFAULT '',
  req_body  BLOB,
  req_blob  TEXT,
  resp_head TEXT NOT NULL DEFAULT '',
  resp_body BLOB,
  resp_blob TEXT
);

CREATE TABLE IF NOT EXISTS blob_refs (
  hash        TEXT NOT NULL,
  exchange_id TEXT NOT NULL,
  PRIMARY KEY (hash, exchange_id)
);
CREATE INDEX IF NOT EXISTS idx_blob_refs_ex ON blob_refs(exchange_id);

CREATE TABLE IF NOT EXISTS fts_pending (
  rowid INTEGER PRIMARY KEY
);
`

// ftsSchema is applied separately from indexSchema: a driver build without FTS5
// must degrade to "no full-text search" rather than take the whole recorder down.
// trigram (not the default unicode61) is required for two reasons this subsystem
// depends on: it matches arbitrary substrings — "ssw0r" finds "P@ssw0rd" — and it
// handles CJK, which unicode61 does not tokenize. Contentless (content=”) keeps
// only the index, since the text itself lives in exchange_bodies; contentless_delete
// lets rows be deleted without replaying the original text back in.
const ftsSchema = `CREATE VIRTUAL TABLE IF NOT EXISTS ex_fts USING fts5(
  content, tokenize='trigram', content='', contentless_delete=1
);`

const (
	// maxInlineBody is the cutoff between a body stored inline (SQLite column) and
	// one spilled to the content-addressed blob store.
	maxInlineBody = 256 * 1024
	// blobPreview is how much of a spilled body stays inline so readers can tell
	// what it is (JSON shape, SQL dump header, ZIP magic) without fetching it.
	blobPreview = 8 * 1024
	// maxIndexBody caps a single body's contribution to the full-text index. Text
	// is indexed in full below this; binary never reaches the index at all.
	maxIndexBody = 4 * 1024 * 1024
	// minTrigram is the shortest term the trigram tokenizer can match; shorter
	// queries fall back to metadata LIKE.
	minTrigram = 3
	// maxBlobRead caps one traffic_blob read so paging through a large body never
	// floods the agent's context.
	maxBlobRead = 8 * 1024
	// autoVacuumIncremental is SQLite's numeric value for auto_vacuum=incremental.
	autoVacuumIncremental = 2
	// reclaimChunkPages bounds how much index space one locked step returns to the
	// filesystem (pages are 4KiB, so ~32MB). Reclamation holds the write lock, and
	// record() runs before go-mitmproxy replies to the client, so an unbounded
	// pass would stall the very requests being recorded.
	reclaimChunkPages = 8192
	// reclaimMergePages bounds the full-text merge done alongside each chunk.
	// Deleting from a contentless_delete index only writes tombstones; merging is
	// what discards them, and left undone the index grows on every deletion.
	reclaimMergePages = 256
	// reclaimMergeSteps bounds how many merges one reclamation performs. fts5
	// offers no way to ask whether an index has settled — its special INSERT
	// registers a row change of its own, so change counting cannot tell a real
	// merge from a no-op — so the budget is simply spent down, and whatever is
	// left over falls to the next deletion.
	reclaimMergeSteps = 16
	// reclaimMaxSteps backstops the loop. Both merging and incremental_vacuum are
	// documented to stop making progress eventually, but a reclamation that cannot
	// converge must give up rather than spin holding the write lock.
	reclaimMaxSteps = 512
	// reclaimBudget caps one background reclamation. Deleting a busy host can free
	// gigabytes, and the next deletion resumes wherever this one stopped.
	reclaimBudget = 5 * time.Minute
)

// TrafficSearchDescription is persisted into the tool catalog for new and
// upgraded installations. Keep it in the traffic package so the runtime tool
// and the catalog migration cannot drift apart.
const TrafficSearchDescription = "查询记录代理已抓取的目标流量（必须指定 host；支持裸主机、主机:端口或完整 URL，可再按 URL 子串或正文关键词过滤）。指定端口时只返回该服务的流量，避免同一 IP 的不同端口串包。body_contains 会在已抓取的请求/响应头与正文中做全文搜索，支持任意子串和中文（至少 3 个字符）。仅返回极轻量索引(id/method/url/status/resp_len)，不含响应内容；结果非空后必须用 traffic_get 逐条核实请求/响应，再把确实支持当前漏洞的 ID 交给 bind_finding_traffic。默认只返回 3 条、每页最多 10 条；结果多时用 page 翻页。"

// Traffic runs the recording proxy and owns the file tree + index.
type Traffic struct {
	clients     sync.Map
	containment *containment.Policy
	taskGate    func(int64, string, string) error
	dir         string
	addr        string
	db          *sql.DB
	wmu         sync.Mutex // serializes record() vs DeleteHost (incl. blob GC)
	seq         atomic.Int64
	proxy       *mproxy.Proxy
	// fts reports whether the full-text index is available. False on a driver
	// build without FTS5: recording and metadata search still work, body search
	// degrades to unsupported rather than erroring.
	fts bool
	// reaping tracks background reclamation of legacy trees and index space, so
	// shutdown and tests can wait for it instead of racing it.
	reaping sync.WaitGroup
	// incrementalVacuum reports whether the index can return freed pages to the
	// filesystem on its own. False on a database created before this was the
	// default: PRAGMA incremental_vacuum is a silent no-op there, so deletions
	// reclaim nothing until an explicit full compaction converts the file.
	incrementalVacuum bool
	// reclaiming keeps a single background reclamation in flight. Concurrent ones
	// would only contend for wmu, never finish sooner.
	reclaiming atomic.Bool
	// closed is shut by Close so a reclamation abandons its remaining budget
	// instead of holding shutdown open for minutes. Nil on the zero value, which
	// stopping() treats as "not closing".
	closed    chan struct{}
	closeOnce sync.Once
	// pass is the set of hosts whose MITM interception failed for a proxy/protocol
	// reason; connections to them are tunneled transparently (fail-open) so the
	// request still reaches the target — unrecorded — instead of being killed.
	pass sync.Map // hostname(string) -> struct{}
	// connectGate judges the hosts a task's traffic may reach, and proxyKey signs the per-task
	// proxy credential that says which task a request belongs to (connect_gate.go).
	connectGate func(taskID int64, host string) error
	proxyKey    []byte
	sandbox     *net.IPNet // the command runner's network (RFC 0004); nil without a runner
	// checked holds, per client connection (its remote address), the target authorize last
	// checked for a task's request on it, for the dials that request did not name (pinDial).
	checked sync.Map // string -> *checkedTarget
	// upstream holds the global egress proxy and block state as one immutable
	// snapshot (nil = dial targets directly). Storing both together avoids any
	// window between BlockUpstreamProxy and SetUpstreamProxy where a concurrent
	// dial sees neither a proxy nor a block (RFC 0006). Both intercepted and
	// transparent-passthrough paths honor it (go-mitmproxy's getUpstreamConn).
	upstream       atomic.Pointer[upstreamState]
	writeConn      *sql.Conn
	stmtExchange   *sql.Stmt
	stmtBody       *sql.Stmt
	stmtBlobRef    *sql.Stmt
	stmtFTS        *sql.Stmt
	stmtFTSPending *sql.Stmt
	ftsDirty       atomic.Bool
	recQ           *recordQueue
	// blobReadMu keeps gcBlobs, which holds it exclusively, away from an export that
	// copies blobs and from writeBlob moving one into its bucket. Taken after wmu.
	blobReadMu    sync.RWMutex
	pinMu         sync.Mutex
	inflightBlobs map[string]int
}

type upstreamState struct {
	url     *url.URL
	blocked bool
}

func (t *Traffic) upstreamForDial() (*url.URL, error) {
	st := t.upstream.Load()
	if st == nil {
		return nil, nil
	}
	if st.blocked {
		return nil, errUpstreamBlocked
	}
	return st.url, nil
}

func (t *Traffic) upstreamURL() *url.URL {
	if st := t.upstream.Load(); st != nil {
		return st.url
	}
	return nil
}

// Open initializes the traffic tree, blob store and SQLite index under dir.
func Open(dir, addr string) (*Traffic, error) {
	for _, d := range []string{dir, filepath.Join(dir, "_index"), filepath.Join(dir, "_blobs"), filepath.Join(dir, "_ca")} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return nil, err
		}
	}
	// busy_timeout is a per-connection setting, so it belongs in the DSN rather
	// than in a one-off Exec: the pool opens connections on demand, and an Exec
	// only configures whichever one happened to serve it — leaving every other
	// connection to fail instantly the moment a writer holds the database.
	// The driver splits the DSN at the first '?', so a data directory containing
	// one would silently name a different file; that path falls back to a bare
	// DSN, where initIndex still applies the pragmas to its own connection.
	index := filepath.Join(dir, "_index", "index.sqlite")
	dsn := index
	if !strings.ContainsRune(index, '?') {
		dsn = "file:" + index + "?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=synchronous(NORMAL)"
	}
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	t := &Traffic{
		dir:           dir,
		addr:          addr,
		db:            db,
		closed:        make(chan struct{}),
		proxyKey:      make([]byte, 32),
		recQ:          newRecordQueue(),
		inflightBlobs: make(map[string]int),
	}
	if _, err := rand.Read(t.proxyKey); err != nil {
		db.Close()
		return nil, err
	}
	if err := t.initIndex(); err != nil {
		db.Close()
		return nil, err
	}

	p, err := mproxy.NewProxy(&mproxy.Options{
		Addr:        addr,
		SslInsecure: true,
		CaRootPath:  filepath.Join(dir, "_ca"),
	})
	if err != nil {
		t.closeWriterConnLocked()
		db.Close()
		return nil, err
	}
	// Upstream selection. By default (no global egress proxy set) targets are
	// dialed DIRECTLY: go-mitmproxy's own default upstream uses
	// http.ProxyFromEnvironment, so an HTTP_PROXY/HTTPS_PROXY in the environment
	// (a VPN/system proxy) would make it forward target requests through that
	// external proxy — which can't reach the target → 502. Returning nil forces
	// a direct dial. When a global egress proxy IS configured (SetUpstreamProxy),
	// every captured request — intercepted AND transparently tunneled — is
	// forwarded through it instead, so no host leaks the real source IP.
	// go-mitmproxy asks this right before each dial, so with a runner it is also where the dial is
	// held to the address authorize checked (pinDial); a refusal there fails the dial.
	p.SetUpstreamProxy(func(req *http.Request) (*url.URL, error) {
		if err := t.pinDial(req); err != nil {
			log.Printf("[traffic] 记录代理：不予连接 %s：%v", req.Host, err)
			return nil, err
		}
		return t.upstreamForDial()
	})
	// Fail-open: MITM every host by default, EXCEPT ones a prior request proved we
	// can't intercept without breaking (see maybePassthrough). Those are tunneled
	// transparently so the request still reaches the target instead of being killed.
	p.SetShouldInterceptRule(func(req *http.Request) bool {
		_, tunnel := t.pass.Load(hostOnly(req.Host))
		return !tunnel
	})
	p.SetAuthProxy(t.authorize)
	p.AddAddon(&sink{t: t})
	t.proxy = p
	t.removeUnfinishedBlobs()
	go t.recordWriterLoop()
	return t, nil
}

// initIndex applies the schema on a single pinned connection. Pinning is what
// makes auto_vacuum reliable: it can only be set while the database still holds
// no tables, and only the VACUUM that follows writes it into the file header —
// two steps a pooled *sql.DB is free to route to different connections, which
// would silently drop the setting.
//
// auto_vacuum=incremental is what lets a deletion hand freed pages back to the
// filesystem. Without it SQLite merely chains them onto its freelist, so the
// index file never shrinks no matter how much traffic is deleted — and since
// every body below maxInlineBody lives in that file, plus a trigram index
// roughly twice the size of the text it covers, a capture-heavy install ends up
// holding gigabytes for traffic it no longer has. On a database that already has
// tables the pragma is a documented no-op, so installs created before this keep
// auto_vacuum=0 until a full compaction converts the file; incrementalVacuum
// records that so reclaim can say so instead of pretending to reclaim.
func (t *Traffic) initIndex() error {
	ctx := context.Background()
	conn, err := t.db.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	// Re-applied rather than left to the DSN so the bare-DSN fallback in Open is
	// still correct: journal_mode persists in the file header, which is what every
	// later connection reads.
	for _, p := range []string{`PRAGMA journal_mode=WAL`, `PRAGMA synchronous=NORMAL`, `PRAGMA busy_timeout=5000`} {
		if _, err := conn.ExecContext(ctx, p); err != nil {
			return err
		}
	}
	var tables int
	if err := conn.QueryRowContext(ctx, `SELECT count(*) FROM sqlite_master WHERE type='table'`).Scan(&tables); err != nil {
		return err
	}
	if tables == 0 {
		for _, p := range []string{`PRAGMA auto_vacuum=incremental`, `VACUUM`} {
			if _, err := conn.ExecContext(ctx, p); err != nil {
				return err
			}
		}
	}
	var mode int
	if err := conn.QueryRowContext(ctx, `PRAGMA auto_vacuum`).Scan(&mode); err != nil {
		return err
	}
	t.incrementalVacuum = mode == autoVacuumIncremental
	if !t.incrementalVacuum {
		log.Printf("[traffic] 索引库未启用增量回收（auto_vacuum=%d）：删除流量不会缩小 index.sqlite，需要执行一次存储压缩来转换", mode)
	}
	if _, err := conn.ExecContext(ctx, indexSchema); err != nil {
		return err
	}
	if _, err := conn.ExecContext(ctx, ftsSchema); err != nil {
		log.Printf("[traffic] 全文索引不可用，正文搜索将被禁用（元数据搜索不受影响）：%v", err)
	} else {
		t.fts = true
		t.ftsDirty.Store(true)
	}
	if err := t.ensureWriterLocked(ctx); err != nil {
		log.Printf("[traffic] 写入连接初始化失败（将延迟重试）：%v", err)
	}
	return nil
}

// ensureWriterLocked opens the dedicated writer connection and prepares the
// insert statements directly on it, avoiding per-record tx.Stmt() + Close().
// Callers must hold wmu (or be in Open before the Traffic is published).
func (t *Traffic) ensureWriterLocked(ctx context.Context) error {
	if t.writeConn != nil {
		return nil
	}
	conn, err := t.db.Conn(ctx)
	if err != nil {
		return err
	}
	for _, p := range []string{`PRAGMA busy_timeout=5000`, `PRAGMA synchronous=NORMAL`, `PRAGMA temp_store=MEMORY`, `PRAGMA cache_size=-16384`} {
		if _, err := conn.ExecContext(ctx, p); err != nil {
			_ = conn.Close()
			return err
		}
	}
	var stEx, stBody, stRef, stFTS, stFTSPending *sql.Stmt
	cleanup := func() {
		for _, st := range []*sql.Stmt{stFTSPending, stFTS, stRef, stBody, stEx} {
			if st != nil {
				_ = st.Close()
			}
		}
		_ = conn.Close()
	}
	if stEx, err = conn.PrepareContext(ctx, `INSERT OR REPLACE INTO exchanges(id,ts,host,method,url_template,url,status,content_type,req_len,resp_len,path)
VALUES(?,?,?,?,?,?,?,?,?,?,'')`); err != nil {
		cleanup()
		return err
	}
	if stBody, err = conn.PrepareContext(ctx, `INSERT OR REPLACE INTO exchange_bodies(id,req_head,req_body,req_blob,resp_head,resp_body,resp_blob)
VALUES(?,?,?,?,?,?,?)`); err != nil {
		cleanup()
		return err
	}
	if stRef, err = conn.PrepareContext(ctx, `INSERT OR IGNORE INTO blob_refs(hash,exchange_id) VALUES(?,?)`); err != nil {
		cleanup()
		return err
	}
	if t.fts {
		if stFTS, err = conn.PrepareContext(ctx, `INSERT INTO ex_fts(rowid,content) VALUES(?,?)`); err != nil {
			cleanup()
			return err
		}
		if stFTSPending, err = conn.PrepareContext(ctx, `INSERT OR REPLACE INTO fts_pending(rowid) VALUES(?)`); err != nil {
			cleanup()
			return err
		}
	}
	t.writeConn = conn
	t.stmtExchange = stEx
	t.stmtBody = stBody
	t.stmtBlobRef = stRef
	t.stmtFTS = stFTS
	t.stmtFTSPending = stFTSPending
	return nil
}

// closeWriterConnLocked releases the pinned writer connection and its prepared
// statements. Callers must hold wmu (or be in Open before the Traffic is published).
func (t *Traffic) closeWriterConnLocked() {
	for _, st := range []*sql.Stmt{t.stmtFTSPending, t.stmtFTS, t.stmtBlobRef, t.stmtBody, t.stmtExchange} {
		if st != nil {
			_ = st.Close()
		}
	}
	t.stmtExchange, t.stmtBody, t.stmtBlobRef, t.stmtFTS, t.stmtFTSPending = nil, nil, nil, nil, nil
	if t.writeConn != nil {
		_ = t.writeConn.Close()
		t.writeConn = nil
	}
}

// hostOnly strips an optional :port, so passthrough keys match whether the host
// arrives as "example.com:443" (CONNECT) or "example.com" (request URL).
func hostOnly(hostport string) string {
	if h, _, err := net.SplitHostPort(hostport); err == nil {
		return h
	}
	return hostport
}

// ProxyAddr returns the address workers should set as HTTP(S)_PROXY. A bare
// ":port" means "bind all interfaces" (legacy default), so map it to loopback.
func (t *Traffic) ProxyAddr() string {
	if strings.HasPrefix(t.addr, ":") {
		return "http://127.0.0.1" + t.addr
	}
	return "http://" + t.addr
}

// SetUpstreamProxy points every captured request at a global egress proxy
// (http/https/socks5, optional user:pass in the URL). An empty raw string clears
// it, restoring direct dialing. The change is atomic and takes effect on the next
// connection — no restart, no proxy rebuild. go-mitmproxy dials all three schemes
// itself, so socks5 works uniformly here regardless of the target tool.
func (t *Traffic) SetUpstreamProxy(raw string) error {
	if strings.TrimSpace(raw) == "" {
		t.upstream.Store(nil)
		return nil
	}
	u, err := ValidateProxyURL(raw)
	if err != nil {
		return err
	}
	t.upstream.Store(&upstreamState{url: u})
	return nil
}

// errUpstreamBlocked is why a request is not dialed while the egress proxy is blocked.
var errUpstreamBlocked = errors.New("全体の出口プロキシを復号できないため、つなぎません（RFC 0006）")

// BlockUpstreamProxy stops every dial until SetUpstreamProxy is called again. The server
// calls it when a global egress proxy is stored but cannot be used, instead of going direct.
func (t *Traffic) BlockUpstreamProxy() {
	t.upstream.Store(&upstreamState{blocked: true})
}

// ValidateProxyURL parses and checks a proxy URL (http/https/socks5, optional
// user:pass), returning the parsed URL. Exposed so callers can validate a global
// proxy before persisting it even when the traffic proxy itself is disabled.
func ValidateProxyURL(raw string) (*url.URL, error) {
	raw = strings.TrimSpace(raw)
	u, err := url.Parse(raw)
	if err != nil {
		return nil, fmt.Errorf("プロキシアドレス %q の解析: %w", raw, err)
	}
	switch u.Scheme {
	case "http", "https", "socks5":
	case "":
		return nil, fmt.Errorf("プロキシ %q にプロトコルがありません（http://、https://、または socks5:// を使ってください）", raw)
	default:
		return nil, fmt.Errorf("対応していないプロキシプロトコル %q（http、https、または socks5 を使ってください）", u.Scheme)
	}
	if u.Host == "" {
		return nil, fmt.Errorf("プロキシ %q にホストアドレスがありません", raw)
	}
	return u, nil
}

// CACertPath returns the PEM CA cert clients must trust to verify HTTPS through
// the MITM proxy (go-mitmproxy writes it here on first start).
func (t *Traffic) CACertPath() string {
	return filepath.Join(t.dir, "_ca", mitmproxyCACertFilename)
}

// Start runs the proxy (blocking); run in a goroutine.
func (t *Traffic) Start() error { return t.proxy.Start() }

// Close waits for background tree reclamation to finish before closing the
// index, so shutdown never leaves a goroutine unlinking files out from under a
// removed data directory. Index-space reclamation is signalled to stop first:
// it holds a whole minutes-long budget, and finishing it is never worth delaying
// shutdown for — the next deletion resumes it. The same goes for a search that is
// still indexing (syncFTS).
func (t *Traffic) Close() error {
	if t.closed != nil {
		t.closeOnce.Do(func() { close(t.closed) })
	}
	t.closeWriter()
	t.reaping.Wait()
	// One hold for both, or a late record() could open the writer connection again.
	t.wmu.Lock()
	defer t.wmu.Unlock()
	t.closeWriterConnLocked()
	return t.db.Close()
}

// stopping reports whether Close has been called. A nil channel (the zero value)
// is never ready, so this reads as "not closing" without a separate guard.
func (t *Traffic) stopping() bool {
	select {
	case <-t.closed:
		return true
	default:
		return false
	}
}

func (t *Traffic) DB() *sql.DB { return t.db }
