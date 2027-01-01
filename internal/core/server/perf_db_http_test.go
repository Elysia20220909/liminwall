package server

import (
	"bytes"
	"context"
	"database/sql"
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Elysia20220909/liminwall/internal/containment/ice"
	"github.com/Elysia20220909/liminwall/internal/core/db"
	"github.com/Elysia20220909/liminwall/internal/security/secretbox"
	"github.com/golang-jwt/jwt/v5"
)

type srvPerfSQLCall struct {
	op    string
	query string
	args  []any
}

type srvPerfResponder func(op, query string, args []any) ([]string, [][]driver.Value, error)

type srvPerfSQLState struct {
	mu      sync.Mutex
	calls   []srvPerfSQLCall
	handler srvPerfResponder
}

func (s *srvPerfSQLState) record(op, query string, args []driver.NamedValue) []any {
	vals := make([]any, len(args))
	for i, a := range args {
		vals[i] = a.Value
	}
	s.mu.Lock()
	s.calls = append(s.calls, srvPerfSQLCall{op: op, query: query, args: vals})
	s.mu.Unlock()
	return vals
}

func (s *srvPerfSQLState) snapshot() []srvPerfSQLCall {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]srvPerfSQLCall, len(s.calls))
	copy(out, s.calls)
	return out
}

type srvPerfDriver struct{ st *srvPerfSQLState }
type srvPerfConn struct{ st *srvPerfSQLState }
type srvPerfTx struct{}
type srvPerfRows struct {
	cols []string
	rows [][]driver.Value
	idx  int
}

var srvPerfSeq atomic.Int64

func openSrvPerfDB(t testing.TB, handler srvPerfResponder) (*db.DB, *srvPerfSQLState) {
	t.Helper()
	st := &srvPerfSQLState{handler: handler}
	name := fmt.Sprintf("srv_perf_fake_%d", srvPerfSeq.Add(1))
	sql.Register(name, &srvPerfDriver{st: st})
	raw, err := sql.Open(name, "")
	if err != nil {
		t.Fatalf("open fake db: %v", err)
	}
	t.Cleanup(func() { _ = raw.Close() })
	return &db.DB{DB: raw}, st
}

func (d *srvPerfDriver) Open(string) (driver.Conn, error) { return &srvPerfConn{st: d.st}, nil }
func (c *srvPerfConn) Prepare(string) (driver.Stmt, error) {
	return nil, fmt.Errorf("prepare not implemented")
}
func (c *srvPerfConn) Close() error              { return nil }
func (c *srvPerfConn) Begin() (driver.Tx, error) { return &srvPerfTx{}, nil }
func (c *srvPerfConn) BeginTx(context.Context, driver.TxOptions) (driver.Tx, error) {
	return &srvPerfTx{}, nil
}
func (c *srvPerfConn) CheckNamedValue(*driver.NamedValue) error { return nil }
func (c *srvPerfConn) ExecContext(_ context.Context, query string, args []driver.NamedValue) (driver.Result, error) {
	vals := c.st.record("exec", query, args)
	if c.st.handler != nil {
		if _, _, err := c.st.handler("exec", query, vals); err != nil {
			return nil, err
		}
	}
	return driver.RowsAffected(1), nil
}
func (c *srvPerfConn) QueryContext(_ context.Context, query string, args []driver.NamedValue) (driver.Rows, error) {
	vals := c.st.record("query", query, args)
	if c.st.handler == nil {
		return &srvPerfRows{}, nil
	}
	cols, rows, err := c.st.handler("query", query, vals)
	if err != nil {
		return nil, err
	}
	return &srvPerfRows{cols: cols, rows: rows}, nil
}
func (*srvPerfTx) Commit() error         { return nil }
func (*srvPerfTx) Rollback() error       { return nil }
func (r *srvPerfRows) Columns() []string { return r.cols }
func (r *srvPerfRows) Close() error      { return nil }
func (r *srvPerfRows) Next(dest []driver.Value) error {
	if r.idx >= len(r.rows) {
		return io.EOF
	}
	copy(dest, r.rows[r.idx])
	r.idx++
	return nil
}

// --- Goal 1: Auth HKDF session key caching & strict security invariants ---

func TestAuthSessionKeyCachePreservesSecurityInvariants(t *testing.T) {
	masterKey := []byte("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	var mu sync.Mutex
	storedHash := "$argon2id$v=19$m=65536,t=3,p=1$salt$hash-v1"
	pg, st := openSrvPerfDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "FROM settings WHERE key=$1") && len(args) == 1 {
			key, _ := args[0].(string)
			mu.Lock()
			h := storedHash
			mu.Unlock()
			if key == authPassKey {
				return []string{"value"}, [][]driver.Value{{h}}, nil
			}
		}
		return []string{"value"}, nil, nil
	})

	iceEngine := ice.New(t.TempDir(), nil)
	s := &Server{
		m:      &Manager{pg: pg},
		jwtKey: masterKey,
		ice:    iceEngine,
	}

	// 1. Cached sessionSigningKey matches standalone HKDF derivation byte-for-byte.
	wantSub := sessionSigningKey(masterKey)
	gotSub1 := s.sessionSigningKey()
	gotSub2 := s.sessionSigningKey()
	if !bytes.Equal(gotSub1, wantSub) || !bytes.Equal(gotSub2, wantSub) {
		t.Fatal("cached sessionSigningKey drifted from HKDF-SHA3-512 derivation")
	}
	if passwordFingerprintWithKey(gotSub1, storedHash) != passwordFingerprint(masterKey, storedHash) {
		t.Fatal("passwordFingerprintWithKey mismatch")
	}

	// 2. Normal v2 HKDF-signed token verifies cleanly.
	tok, err := signSessionJWT(masterKey, storedHash)
	if err != nil {
		t.Fatalf("signSessionJWT: %v", err)
	}
	reqWithTok := func(token string) *http.Request {
		r := httptest.NewRequest(http.MethodGet, "/api/tasks", nil)
		r.Header.Set("Authorization", "Bearer "+token)
		return r
	}
	claims, code, _ := s.verifySessionRequest(reqWithTok(tok))
	if code != 0 || claims == nil {
		t.Fatalf("valid v2 token rejected: code=%d", code)
	}

	// 3. External reset-password.sh immediate revocation: changing auth.password_hash in DB
	// MUST invalidate the existing token on the very next request (authPassKey is NEVER cached).
	mu.Lock()
	storedHash = "$argon2id$v=19$m=65536,t=3,p=1$salt$hash-after-reset-script"
	mu.Unlock()
	if _, code, _ := s.verifySessionRequest(reqWithTok(tok)); code != http.StatusUnauthorized {
		t.Fatalf("external password reset did not immediately revoke token: code=%d", code)
	}
	// Confirm DB was queried on both requests.
	var passQueries int
	for _, c := range st.snapshot() {
		if strings.Contains(c.query, "FROM settings WHERE key=$1") && len(c.args) == 1 && c.args[0] == authPassKey {
			passQueries++
		}
	}
	if passQueries < 2 {
		t.Fatalf("expected authPassKey DB lookup on every request, got %d", passQueries)
	}

	// 4. RED ICE revocation immediately rejects revoked JTI.
	mu.Lock()
	curHash := storedHash
	mu.Unlock()
	tok2, err := signSessionJWT(masterKey, curHash)
	if err != nil {
		t.Fatal(err)
	}
	claims2, code, _ := s.verifySessionRequest(reqWithTok(tok2))
	if code != 0 || claims2 == nil || claims2.ID == "" {
		t.Fatalf("tok2 rejected before ICE revoke: code=%d", code)
	}
	if _, err := iceEngine.RevokeSession(claims2.ID, "test revoke", "unit", claims2.ExpiresAt.Time); err != nil {
		t.Fatalf("RevokeSession: %v", err)
	}
	if _, code, _ := s.verifySessionRequest(reqWithTok(tok2)); code != http.StatusUnauthorized {
		t.Fatalf("RED ICE revoked token was not rejected immediately: code=%d", code)
	}

	// 5. Legacy HS256 & raw-master HS512 dual-verify compatibility.
	now := time.Now()
	hs256Tok, err := jwt.NewWithClaims(jwt.SigningMethodHS256, sessionClaims{
		PasswordFingerprint: passwordFingerprintLegacy(masterKey, curHash),
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "Liminwall",
			ExpiresAt: jwt.NewNumericDate(now.Add(time.Hour)),
			IssuedAt:  jwt.NewNumericDate(now),
		},
	}).SignedString(masterKey)
	if err != nil {
		t.Fatal(err)
	}
	if _, code, _ := s.verifySessionRequest(reqWithTok(hs256Tok)); code != 0 {
		t.Fatalf("legacy HS256 token rejected: code=%d", code)
	}
	rawHS512Tok, err := jwt.NewWithClaims(jwt.SigningMethodHS512, sessionClaims{
		PasswordFingerprint: passwordFingerprintRawV2(masterKey, curHash),
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "Liminwall",
			ExpiresAt: jwt.NewNumericDate(now.Add(time.Hour)),
			IssuedAt:  jwt.NewNumericDate(now),
		},
	}).SignedString(masterKey)
	if err != nil {
		t.Fatal(err)
	}
	if _, code, _ := s.verifySessionRequest(reqWithTok(rawHS512Tok)); code != 0 {
		t.Fatalf("legacy raw HS512 token rejected: code=%d", code)
	}

	// 6. Updating s.jwtKey in tests transparently re-derives the cached session key.
	otherKey := []byte("zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz")
	s.jwtKey = otherKey
	if !bytes.Equal(s.sessionSigningKey(), sessionSigningKey(otherKey)) {
		t.Fatal("cached session key did not update when s.jwtKey changed")
	}
}

func BenchmarkVerifySessionRequest(b *testing.B) {
	masterKey := []byte("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	hash := "$argon2id$v=19$m=65536,t=3,p=1$salt$bench-hash"
	pg, _ := openSrvPerfDB(b, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if len(args) == 1 && args[0] == authPassKey {
			return []string{"value"}, [][]driver.Value{{hash}}, nil
		}
		return []string{"value"}, nil, nil
	})
	s := &Server{m: &Manager{pg: pg}, jwtKey: masterKey}
	_ = s.sessionSigningKey()
	tok, err := signSessionJWT(masterKey, hash)
	if err != nil {
		b.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodGet, "/api/tasks", nil)
	req.Header.Set("Authorization", "Bearer "+tok)
	b.ReportAllocs()
	b.ResetTimer()
	for b.Loop() {
		if _, code, _ := s.verifySessionRequest(req); code != 0 {
			b.Fatalf("verify failed: %d", code)
		}
	}
}

// --- Goal 6: Archive packing direct manifest.json + buffered writer & batch ordering ---

func TestWriteTaskArchivePackageStreamsManifestWithoutDiskWrite(t *testing.T) {
	dir := t.TempDir()
	payloadDir := filepath.Join(dir, "payload")
	if err := os.MkdirAll(filepath.Join(payloadDir, "workspace"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(payloadDir, "workspace", "note.txt"), []byte("hello archive"), 0o644); err != nil {
		t.Fatal(err)
	}
	// Pre-existing stale manifest.json in payloadDir must not be double-packed.
	staleManifest := filepath.Join(payloadDir, "manifest.json")
	if err := os.WriteFile(staleManifest, []byte(`{"stale":true}`), 0o644); err != nil {
		t.Fatal(err)
	}
	outPath := filepath.Join(dir, "pkg.tar.zst")
	snap := &db.TaskArchiveSnapshot{
		FormatVersion:  db.TaskArchiveFormatVersion,
		CreatedAt:      time.Now().UTC(),
		TaskID:         42,
		ExplorationID:  420,
		Tables:         map[string]json.RawMessage{"tasks": json.RawMessage(`[{"id":42}]`)},
		DataCounts:     map[string]int64{"tasks": 1},
		AggregateStats: map[string]any{},
	}
	origSize, compSize, sha, err := writeTaskArchivePackageWithin(outPath, payloadDir, snap, 10<<20)
	if err != nil {
		t.Fatalf("writeTaskArchivePackageWithin: %v", err)
	}
	if origSize <= 0 || compSize <= 0 || len(sha) != 64 {
		t.Fatalf("unexpected sizes/sha: orig=%d comp=%d sha=%q", origSize, compSize, sha)
	}
	// Stale manifest.json on disk must NOT have been overwritten (manifest streamed directly from memory).
	onDisk, err := os.ReadFile(staleManifest)
	if err != nil || string(onDisk) != `{"stale":true}` {
		t.Fatalf("manifest.json on disk was touched: %q, %v", string(onDisk), err)
	}

	// Round-trip extract verifies checksum, single manifest.json, and content match.
	extracted := filepath.Join(dir, "extracted")
	if err := extractTaskArchivePackage(outPath, sha, extracted); err != nil {
		t.Fatalf("extractTaskArchivePackage: %v", err)
	}
	var gotSnap db.TaskArchiveSnapshot
	rawManifest, err := os.ReadFile(filepath.Join(extracted, "manifest.json"))
	if err != nil {
		t.Fatalf("read extracted manifest: %v", err)
	}
	if err := json.Unmarshal(rawManifest, &gotSnap); err != nil || gotSnap.TaskID != 42 {
		t.Fatalf("extracted manifest mismatch: %+v, %v", gotSnap, err)
	}
	// Corrupt SHA must still be rejected.
	if err := extractTaskArchivePackage(outPath, strings.Repeat("0", 64), filepath.Join(dir, "bad")); err == nil {
		t.Fatal("corrupt SHA-256 was not rejected")
	}
}

func TestOrderColdTaskArchiveBatchUsesSingleQuery(t *testing.T) {
	now := time.Now().UTC()
	pg, st := openSrvPerfDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		cols := []string{
			"id", "task_id", "state", "phase", "progress", "error", "warnings", "format_version",
			"archive_path", "sha256", "original_size", "compressed_size", "task_name", "task_description",
			"task_goal", "original_status", "category_id_snapshot", "category_name_snapshot",
			"source_task_ids", "remaining_timeout_seconds", "data_counts", "aggregate_stats",
			"archived_at", "requested_at", "created_at", "updated_at",
		}
		row := func(id, taskID int64, sources string) []driver.Value {
			return []driver.Value{
				id, taskID, db.ArchiveReady, "ready", int64(100), "", []byte("[]"), int64(3),
				"", "", int64(0), int64(0), "", "", "", "done", nil, "",
				sources, int64(0), []byte("{}"), []byte("{}"), now, now, now, now,
			}
		}
		return cols, [][]driver.Value{
			row(10, 100, `[]`),
			row(20, 200, `[100]`),
		}, nil
	})
	s := &Server{m: &Manager{pg: pg}}

	// Restore: source (10) must come before dependent (20).
	gotRestore := s.orderColdTaskArchiveBatch([]int64{20, 10}, true)
	if len(gotRestore) != 2 || gotRestore[0] != 10 || gotRestore[1] != 20 {
		t.Fatalf("restore order = %v, want [10 20]", gotRestore)
	}
	// Delete: dependent (20) must come before source (10).
	gotDelete := s.orderColdTaskArchiveBatch([]int64{10, 20}, false)
	if len(gotDelete) != 2 || gotDelete[0] != 20 || gotDelete[1] != 10 {
		t.Fatalf("delete order = %v, want [20 10]", gotDelete)
	}
	calls := st.snapshot()
	if len(calls) != 2 {
		t.Fatalf("expected 1 batched query per call (2 total), got %d", len(calls))
	}
	if !strings.Contains(calls[0].query, "id = ANY($1::bigint[])") {
		t.Fatalf("expected batched ANY($1::bigint[]) query, got: %s", calls[0].query)
	}
}

// --- Goal 7: mutatingInvalidator scope, tokenStats single scan, settings batch, MCP minimal decrypt ---

func TestShouldInvalidateTaskMetricsScopedToTaskPaths(t *testing.T) {
	shouldInvalidate := []string{
		"/api/tasks",
		"/api/tasks/12",
		"/api/tasks/12/control",
		"/api/tasks/12/goals",
		"/api/tasks/12/archive",
		"/api/task-archives/5/restore",
		"/api/task-categories/1",
		"/api/exploration/findings/9",
		"/api/exploration/findings/9/deepen",
		"/api/exploration/main-session/new",
		"/api/findings/1",
		"/api/active",
	}
	for _, p := range shouldInvalidate {
		if !shouldInvalidateTaskMetrics(p) {
			t.Errorf("shouldInvalidateTaskMetrics(%q) = false, want true", p)
		}
	}
	shouldKeepWarm := []string{
		"/api/chat",
		"/api/chat/upload",
		"/api/conversations",
		"/api/conversations/1/messages",
		"/api/game/runs",
		"/api/game/runs/abc/action",
		"/api/settings",
		"/api/settings/web-search/test",
		"/api/skills",
		"/api/skills/foo/meta",
		"/api/mcp",
		"/api/mcp/1/refresh",
		"/api/tools/bash",
		"/api/agents/worker/config",
		"/api/notify/channels",
		"/api/auth/login",
		"/api/workspace/write",
		"/api/intercept/rules",
		"/api/llm/profiles",
	}
	for _, p := range shouldKeepWarm {
		if shouldInvalidateTaskMetrics(p) {
			t.Errorf("shouldInvalidateTaskMetrics(%q) = true, want false", p)
		}
	}
}

func TestTokenStatsSumsWorkerTotalsWithoutExtraTokenTotalScan(t *testing.T) {
	var activityQueries int
	pg, st := openSrvPerfDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "pg_current_snapshot") {
			return []string{"snap"}, [][]driver.Value{{"100:100:"}}, nil
		}
		if strings.Contains(query, "GROUP BY worker") {
			activityQueries++
			return []string{"worker", "in", "out", "cr", "cw"}, [][]driver.Value{
				{"", int64(10), int64(5), int64(2), int64(1)}, // worker IS NULL row
				{"planner", int64(100), int64(40), int64(20), int64(10)},
				{"work#1", int64(300), int64(80), int64(50), int64(25)},
			}, nil
		}
		if strings.Contains(query, "GROUP BY session_key") {
			activityQueries++
			return []string{"session", "in", "out", "cr", "cw"}, nil, nil
		}
		t.Errorf("unexpected extra query (TokenTotal should not be called): %s", query)
		return nil, nil, nil
	})
	tk := makeFakeTask(1, 55, "running", 0)
	tk.Store = pg.Exploration(55)
	m := &Manager{pg: pg, tasks: map[string]*Task{"1": tk}, active: "1"}
	s := &Server{m: m, pollEpoch: "test"}

	rec := httptest.NewRecorder()
	s.tokenStats(rec, httptest.NewRequest(http.MethodGet, "/api/exploration/tokens?task=1", nil))
	if rec.Code != 200 {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Total TokenTotalDTO `json:"total"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.Total.InputTokens != 410 || body.Total.OutputTokens != 125 || body.Total.CacheReadTokens != 72 || body.Total.CacheWriteTokens != 36 {
		t.Fatalf("unexpected summed total: %+v", body.Total)
	}
	if activityQueries != 2 {
		t.Fatalf("expected 2 activity queries (by worker + by session), got %d (total=%d)", activityQueries, len(st.snapshot()))
	}
}

func TestSettingsPayloadUsesSingleBatchedGetSettingsQuery(t *testing.T) {
	pg, st := openSrvPerfDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "FROM settings WHERE key = ANY($1::text[])") {
			return []string{"key", "value"}, [][]driver.Value{
				{settingPythonInterp, " /usr/bin/python3 "},
				{settingConcurrencyOn, "true"},
				{settingConcurrencyLimit, "8"},
				{settingAgentTrafficBinding, "true"},
				{settingWorkers, "6"},
				{settingLLMPoolOn, "true"},
				{settingLLMPoolBindFallback, "1"},
				{settingConstraintsInjectPlanner, "false"},
				{settingNoaCompaction, "true"},
				{settingNotifyEnabled, "false"},
				{settingNotifyPublicBaseURL, "https://app.example"},
				{settingNotifyDigestMinutes, "15"},
			}, nil
		}
		t.Errorf("unexpected per-key settings query: %s", query)
		return nil, nil, nil
	})
	s := &Server{m: &Manager{pg: pg}}
	got := s.settingsPayload()
	if got["python_interpreter"] != "/usr/bin/python3" ||
		got["task_concurrency_enabled"] != true ||
		got["task_concurrency_limit"] != 8 ||
		got["agent_traffic_binding"] != true ||
		got["workers"] != 6 ||
		got["llm_pool_enabled"] != true ||
		got["llm_pool_bind_fallback"] != true ||
		got["constraints_inject_planner"] != false ||
		got["constraints_inject_worker"] != true || // default true when unset
		got["noa_compaction"] != true ||
		got["notify_enabled"] != false ||
		got["notify_public_base_url"] != "https://app.example" ||
		got["notify_digest_interval_min"] != 15 {
		t.Fatalf("unexpected settings payload: %#v", got)
	}
	if len(st.snapshot()) != 1 {
		t.Fatalf("expected 1 batched GetSettings query, got %d", len(st.snapshot()))
	}
}

func TestMCPHandlersAndBrowserProxyUseSingleRowLookup(t *testing.T) {
	box, err := secretbox.New([]byte("0123456789abcdef0123456789abcdef"), db.MCPEnvPurpose)
	if err != nil {
		t.Fatal(err)
	}
	pg, st := openSrvPerfDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "FROM mcp_servers") && !strings.Contains(query, "WHERE") {
			t.Errorf("full-table ListMCP called instead of single-row GetMCP/GetMCPByName: %s", query)
		}
		if strings.Contains(query, "FROM mcp_servers WHERE id=$1") {
			return []string{"id", "name", "transport", "command", "args", "env", "url", "enabled", "insecure"}, [][]driver.Value{
				{int64(7), "srv7", "http", "", []byte(`[]`), []byte(`{}`), "https://mcp.example", false, false},
			}, nil
		}
		if strings.Contains(query, "FROM mcp_servers WHERE name=$1") {
			return []string{"id", "name", "transport", "command", "args", "env", "url", "enabled", "insecure"}, [][]driver.Value{
				{int64(1), browserMCPName, "stdio", "npx", []byte(`[]`), []byte(`{}`), "", true, false},
			}, nil
		}
		return []string{"id"}, nil, nil
	})
	pg.SetMCPEnvBox(box)
	m := &Manager{pg: pg}
	s := &Server{m: m}

	// pgSaveMCP update path must call GetMCP(id), not ListMCP().
	saveReq := httptest.NewRequest(http.MethodPost, "/api/mcp", strings.NewReader(`{"id":7,"name":"srv7","transport":"http","url":"https://mcp.example","enabled":false,"env":{}}`))
	saveRec := httptest.NewRecorder()
	s.pgSaveMCP(saveRec, saveReq)
	if saveRec.Code != 200 {
		t.Fatalf("pgSaveMCP status=%d body=%s", saveRec.Code, saveRec.Body.String())
	}

	// pgRefreshMCP must call GetMCP(id), not ListMCP().
	refReq := httptest.NewRequest(http.MethodPost, "/api/mcp/7/refresh", nil)
	refReq.SetPathValue("id", "7")
	refRec := httptest.NewRecorder()
	s.pgRefreshMCP(refRec, refReq)
	if refRec.Code != 409 { // disabled server → 409 after GetMCP(7)
		t.Fatalf("pgRefreshMCP status=%d body=%s", refRec.Code, refRec.Body.String())
	}

	// syncBrowserMCPProxy must call GetMCPByName("browser"), not ListMCP().
	m.syncBrowserMCPProxy()

	var sawByID, sawByName int
	for _, c := range st.snapshot() {
		if strings.Contains(c.query, "FROM mcp_servers WHERE id=$1") {
			sawByID++
		}
		if strings.Contains(c.query, "FROM mcp_servers WHERE name=$1") {
			sawByName++
		}
	}
	if sawByID != 2 || sawByName != 1 {
		t.Fatalf("expected 2 GetMCP(id) and 1 GetMCPByName calls, got id=%d name=%d", sawByID, sawByName)
	}
}
