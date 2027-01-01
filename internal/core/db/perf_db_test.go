package db

import (
	"bytes"
	"context"
	"database/sql"
	"database/sql/driver"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Elysia20220909/liminwall/internal/security/secretbox"
)

type perfSQLCall struct {
	op    string
	query string
	args  []any
}

type perfSQLResponder func(op, query string, args []any) (cols []string, rows [][]driver.Value, err error)

type perfSQLState struct {
	mu      sync.Mutex
	calls   []perfSQLCall
	handler perfSQLResponder
}

func (s *perfSQLState) record(op, query string, args []driver.NamedValue) []any {
	vals := make([]any, len(args))
	for i, a := range args {
		vals[i] = a.Value
	}
	s.mu.Lock()
	s.calls = append(s.calls, perfSQLCall{op: op, query: query, args: vals})
	s.mu.Unlock()
	return vals
}

func (s *perfSQLState) snapshot() []perfSQLCall {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]perfSQLCall, len(s.calls))
	copy(out, s.calls)
	return out
}

type perfSQLDriver struct{ st *perfSQLState }
type perfSQLConn struct{ st *perfSQLState }
type perfSQLTx struct{ st *perfSQLState }
type perfSQLStmt struct {
	st    *perfSQLState
	query string
}
type perfSQLRows struct {
	cols []string
	rows [][]driver.Value
	idx  int
}

var perfSQLSeq atomic.Int64

func openPerfFakeDB(t *testing.T, handler perfSQLResponder) (*DB, *perfSQLState) {
	t.Helper()
	st := &perfSQLState{handler: handler}
	name := fmt.Sprintf("perf_db_fake_%d", perfSQLSeq.Add(1))
	sql.Register(name, &perfSQLDriver{st: st})
	raw, err := sql.Open(name, "")
	if err != nil {
		t.Fatalf("open fake sql db: %v", err)
	}
	t.Cleanup(func() { _ = raw.Close() })
	return &DB{DB: raw}, st
}

func (d *perfSQLDriver) Open(string) (driver.Conn, error) { return &perfSQLConn{st: d.st}, nil }

func (c *perfSQLConn) Prepare(q string) (driver.Stmt, error) {
	return &perfSQLStmt{st: c.st, query: q}, nil
}
func (c *perfSQLConn) Close() error              { return nil }
func (c *perfSQLConn) Begin() (driver.Tx, error) { return &perfSQLTx{st: c.st}, nil }
func (c *perfSQLConn) BeginTx(context.Context, driver.TxOptions) (driver.Tx, error) {
	return &perfSQLTx{st: c.st}, nil
}
func (c *perfSQLConn) CheckNamedValue(*driver.NamedValue) error { return nil }

func (c *perfSQLConn) ExecContext(_ context.Context, query string, args []driver.NamedValue) (driver.Result, error) {
	vals := c.st.record("exec", query, args)
	if c.st.handler != nil {
		if _, _, err := c.st.handler("exec", query, vals); err != nil {
			return nil, err
		}
	}
	return driver.RowsAffected(1), nil
}

func (c *perfSQLConn) QueryContext(_ context.Context, query string, args []driver.NamedValue) (driver.Rows, error) {
	vals := c.st.record("query", query, args)
	if c.st.handler == nil {
		return &perfSQLRows{}, nil
	}
	cols, rows, err := c.st.handler("query", query, vals)
	if err != nil {
		return nil, err
	}
	return &perfSQLRows{cols: cols, rows: rows}, nil
}

func (t *perfSQLTx) Commit() error   { return nil }
func (t *perfSQLTx) Rollback() error { return nil }

func (s *perfSQLStmt) Close() error                             { return nil }
func (s *perfSQLStmt) NumInput() int                            { return -1 }
func (s *perfSQLStmt) CheckNamedValue(*driver.NamedValue) error { return nil }
func (s *perfSQLStmt) Exec(args []driver.Value) (driver.Result, error) {
	nargs := make([]driver.NamedValue, len(args))
	for i, v := range args {
		nargs[i] = driver.NamedValue{Ordinal: i + 1, Value: v}
	}
	return (&perfSQLConn{st: s.st}).ExecContext(context.Background(), s.query, nargs)
}
func (s *perfSQLStmt) Query(args []driver.Value) (driver.Rows, error) {
	nargs := make([]driver.NamedValue, len(args))
	for i, v := range args {
		nargs[i] = driver.NamedValue{Ordinal: i + 1, Value: v}
	}
	return (&perfSQLConn{st: s.st}).QueryContext(context.Background(), s.query, nargs)
}
func (s *perfSQLStmt) ExecContext(ctx context.Context, args []driver.NamedValue) (driver.Result, error) {
	return (&perfSQLConn{st: s.st}).ExecContext(ctx, s.query, args)
}
func (s *perfSQLStmt) QueryContext(ctx context.Context, args []driver.NamedValue) (driver.Rows, error) {
	return (&perfSQLConn{st: s.st}).QueryContext(ctx, s.query, args)
}

func (r *perfSQLRows) Columns() []string { return r.cols }
func (r *perfSQLRows) Close() error      { return nil }
func (r *perfSQLRows) Next(dest []driver.Value) error {
	if r.idx >= len(r.rows) {
		return io.EOF
	}
	copy(dest, r.rows[r.idx])
	r.idx++
	return nil
}

// --- Goal 3: Schema indexes, GIN array containment, sargability, self-join ---

func TestSchemaAndMigrationsDeclareRequiredIndexes(t *testing.T) {
	if !strings.Contains(schemaSQL, "CREATE INDEX IF NOT EXISTS idx_act_result_created ON activity(created_at) WHERE kind = 'result'") {
		t.Fatal("schema.sql missing idx_act_result_created partial index")
	}
	wantLLMRecIdx := "CREATE INDEX IF NOT EXISTS idx_llm_records_task_ts ON llm_records(task_id, ts DESC) WHERE task_id IS NOT NULL AND task_id <> ''"
	if !strings.Contains(llmRecordsMigrate, wantLLMRecIdx) {
		t.Fatal("llmRecordsMigrate missing idx_llm_records_task_ts")
	}
	if !strings.Contains(llmUsageSchema, "CREATE INDEX IF NOT EXISTS idx_llm_usage_ts") {
		t.Fatal("llmUsageSchema missing idx_llm_usage_ts")
	}
}

func TestNoFilterANYTaskIDsOrSourceTaskIDsInSourceFiles(t *testing.T) {
	files := []string{
		"assets_query.go",
		"task_assets_context.go",
		"task_assets.go",
		"tasks.go",
		"task_archives.go",
		"task_archives_restore.go",
	}
	forbidden := []string{
		"= ANY(task_ids)", "=ANY(task_ids)",
		"= ANY(a.task_ids)", "=ANY(a.task_ids)",
		"= ANY(asset.task_ids)", "=ANY(asset.task_ids)",
		"= ANY(source_task_ids)", "=ANY(source_task_ids)",
	}
	// Not filters: see TestAssetOwnershipChecksLookUpTasksByID.
	ownershipChecks := strings.NewReplacer("t.id=ANY(a.task_ids)", "", "task.id=ANY(asset.task_ids)", "")
	for _, name := range files {
		raw, err := os.ReadFile(name)
		if err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		text := ownershipChecks.Replace(string(raw))
		for _, pat := range forbidden {
			if strings.Contains(text, pat) {
				t.Errorf("%s still contains non-GIN predicate %q", name, pat)
			}
		}
	}
}

// These queries ask for every asset whether another live task owns it. PostgreSQL answers
// task.id=ANY(asset.task_ids) from the primary key of tasks, but has to compare
// asset.task_ids @> ARRAY[task.id] with every task.
func TestAssetOwnershipChecksLookUpTasksByID(t *testing.T) {
	for _, tc := range []struct {
		name, want string
		run        func(*DB) error
	}{
		{"hosts for task deletion", "t.id=ANY(a.task_ids)", func(d *DB) error {
			_, err := d.Assets().HostsForTaskDeletion(1, 2)
			return err
		}},
		{"task deletion", "t.id=ANY(a.task_ids)", func(d *DB) error {
			_, err := d.DeleteTaskCascadePrepared(1, true, false, false, nil)
			return err
		}},
		{"archive metadata", "task.id=ANY(asset.task_ids)", func(d *DB) error {
			tx, err := d.Begin()
			if err != nil {
				return err
			}
			defer tx.Rollback()
			_, _, _, _, err = archiveAssetMetadata(tx, 1, 2, json.RawMessage(`[]`))
			return err
		}},
		{"archive completion", "task.id=ANY(asset.task_ids)", func(d *DB) error {
			return d.CompleteTaskArchive(3, &TaskArchiveSnapshot{
				FormatVersion: TaskArchiveFormatVersion, TaskID: 1, ExplorationID: 2, ExclusiveAssetIDs: []int64{9},
			}, "/tmp/a.tar.zst", "deadbeef", 10, 5)
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
				if strings.Contains(query, "FROM task_archives archive JOIN tasks task") {
					return []string{"task_id", "exp_id", "state"}, [][]driver.Value{{int64(1), int64(2), Archiving}}, nil
				}
				if strings.Contains(query, "SELECT exploration_id FROM tasks") {
					return []string{"exp_id"}, [][]driver.Value{{int64(2)}}, nil
				}
				return nil, nil, nil
			})
			if err := tc.run(d); err != nil {
				t.Fatal(err)
			}
			if !slices.ContainsFunc(st.snapshot(), func(c perfSQLCall) bool { return strings.Contains(c.query, tc.want) }) {
				t.Errorf("no statement checks ownership with %s", tc.want)
			}
		})
	}
}

func TestCommandsActivitySelfJoinAndSargableTaskID(t *testing.T) {
	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "SELECT COUNT(*)") {
			return []string{"c"}, [][]driver.Value{{int64(0)}}, nil
		}
		return []string{"c"}, nil, nil
	})
	if _, err := d.ToolStats(nil, ""); err != nil {
		t.Fatalf("ToolStats: %v", err)
	}
	if _, _, err := d.ListCommands(nil, "", 0, 10); err != nil {
		t.Fatalf("ListCommands: %v", err)
	}
	if _, _, err := d.ListLLMRecords("", "", "77", 0, 10); err != nil {
		t.Fatalf("ListLLMRecords: %v", err)
	}
	if _, err := d.LLMTasks(); err != nil {
		t.Fatalf("LLMTasks: %v", err)
	}
	if _, err := d.DeleteLLMRecords("77"); err != nil {
		t.Fatalf("DeleteLLMRecords: %v", err)
	}
	if _, err := d.TokenByModel("77"); err != nil {
		t.Fatalf("TokenByModel: %v", err)
	}

	var selfJoins int
	for _, c := range st.snapshot() {
		if strings.Contains(c.query, "LEFT JOIN activity r") {
			selfJoins++
			if !strings.Contains(c.query, "r.exploration_id = u.exploration_id") {
				t.Errorf("activity self-join missing exploration_id match: %s", c.query)
			}
		}
		if whereIdx := strings.Index(c.query, "WHERE"); whereIdx >= 0 && strings.Contains(c.query[whereIdx:], "COALESCE(task_id") {
			t.Errorf("non-sargable COALESCE(task_id,...) still emitted in WHERE clause: %s", c.query)
		}
	}
	if selfJoins != 2 {
		t.Fatalf("saw %d activity self-joins, want 2", selfJoins)
	}
}

// --- Goal 4: 5-branch UNION split & single-CTE ListUntestedAssetsWithSources ---

func TestScopeTargetCTEsSplitFiveUnionBranches(t *testing.T) {
	for name, sqlText := range map[string]string{
		"contextCoverageCTE": contextCoverageCTE,
		"scopeTargetCTE":     scopeTargetCTE,
		"covTargetCTE":       covTargetCTE,
	} {
		if strings.Contains(sqlText, "OR (ts.kind='root_domain'") {
			t.Errorf("%s still uses 5-way OR JOIN instead of UNION split", name)
		}
		for _, kind := range []string{"ts.kind='company'", "ts.kind='root_domain'", "ts.kind='subdomain'", "ts.kind IN ('ip','cidr')", "ts.kind='icp'"} {
			if !strings.Contains(sqlText, kind) {
				t.Errorf("%s missing branch %s", name, kind)
			}
		}
		if strings.Count(sqlText, "UNION") < 4 {
			t.Errorf("%s has fewer than 4 UNION separators", name)
		}
	}
	if !strings.Contains(scopeTargetCTE, "try_inet(a.domain)") {
		t.Error("scopeTargetCTE must preserve IP-literal a.domain matching")
	}
	if !strings.Contains(directTaskContextCTE, "deleted_at IS NULL") || !strings.Contains(scopeTargetCTE, "deleted_at IS NULL") {
		t.Error("CTEs must preserve deleted_at IS NULL")
	}
}

func TestListUntestedAssetsWithSourcesRunsSingleCTEQuery(t *testing.T) {
	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		return []string{"id", "type", "label", "total_count"}, [][]driver.Value{
			{int64(10), "subdomain", "a.example.com", int64(42)},
			{int64(11), "subdomain", "b.example.com", int64(42)},
		}, nil
	})
	items, total, err := d.Assets().ListUntestedAssetsWithSources(7, "subdomain", 2, 0)
	if err != nil {
		t.Fatalf("ListUntestedAssetsWithSources: %v", err)
	}
	if len(items) != 2 || total != 42 {
		t.Fatalf("got len=%d total=%d, want 2 and 42", len(items), total)
	}
	calls := st.snapshot()
	if len(calls) != 1 {
		t.Fatalf("expected 1 CTE query using COUNT(*) OVER(), got %d", len(calls))
	}
	if !strings.Contains(calls[0].query, "COUNT(*) OVER()") {
		t.Fatalf("query missing COUNT(*) OVER(): %s", calls[0].query)
	}
}

func TestListUntestedAssetsWithSourcesKeepsTotalPastTheLastPage(t *testing.T) {
	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "COUNT(*) OVER()") {
			return []string{"id", "type", "label", "total_count"}, nil, nil
		}
		return []string{"count"}, [][]driver.Value{{int64(42)}}, nil
	})
	items, total, err := d.Assets().ListUntestedAssetsWithSources(7, "subdomain", 10, 50)
	if err != nil {
		t.Fatalf("ListUntestedAssetsWithSources: %v", err)
	}
	if len(items) != 0 || total != 42 {
		t.Fatalf("got len=%d total=%d, want 0 and 42", len(items), total)
	}
	calls := st.snapshot()
	if count := calls[len(calls)-1]; !slices.Equal(count.args, []any{int64(7), "subdomain"}) {
		t.Fatalf("count query must take only the filter arguments, got %v", count.args)
	}
}

// --- Goal 5: Advisory locks & LOCK TABLE ordering ---

func TestCompanyScopeWritersTakeExclusiveLock(t *testing.T) {
	for name, write := range map[string]func(*DB) error{
		"asset upsert": func(d *DB) error {
			_, err := d.Assets().UpsertRootDomain(UpsertRootDomainReq{Domain: "scope.example"})
			return err
		},
		"task asset scopes": func(d *DB) error {
			_, err := d.Assets().RegisterTaskAssetScopes(1, []ScopeInput{{Kind: "domain", Value: "scope.example"}})
			return err
		},
		"task companies": func(d *DB) error {
			tx, err := d.Begin()
			if err != nil {
				return err
			}
			defer tx.Rollback()
			return insertTaskCompanies(tx, 1, []int64{1})
		},
		"attribution": func(d *DB) error { return d.Companies().RecomputeAttribution() },
	} {
		t.Run(name, func(t *testing.T) {
			afterLock := errors.New("statement after the lock")
			d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
				if strings.Contains(query, "pg_advisory_xact_lock") {
					return nil, nil, nil
				}
				return nil, nil, afterLock
			})
			if err := write(d); !errors.Is(err, afterLock) {
				t.Fatalf("err = %v, want the write to go on after the lock", err)
			}
			lock := st.snapshot()[0]
			if !strings.Contains(lock.query, "pg_advisory_xact_lock($1)") || lock.args[0] != companyScopeMutationLock {
				t.Fatalf("first statement must take the exclusive company scope lock, got: %#v", lock)
			}
		})
	}
}

func TestGetFindingTrafficUsesSharedAdvisoryLock(t *testing.T) {
	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "FROM findings WHERE id=$1") {
			return []string{"ev", "rev"}, [][]driver.Value{{int64(2), int64(1)}}, nil
		}
		return []string{"id", "finding_id", "snapshot_id", "role", "note", "position", "created_at", "snap"}, nil, nil
	})
	got, err := d.GetFindingTraffic(context.Background(), 99)
	if err != nil {
		t.Fatalf("GetFindingTraffic: %v", err)
	}
	if got.Version != 2 {
		t.Fatalf("version = %d, want 2", got.Version)
	}
	calls := st.snapshot()
	if len(calls) == 0 || !strings.Contains(calls[0].query, "pg_advisory_xact_lock_shared") {
		t.Fatalf("GetFindingTraffic must use pg_advisory_xact_lock_shared, got: %#v", calls)
	}
	if calls[0].args[0] != findingEvidenceLockKey {
		t.Fatalf("lock key = %v, want %d", calls[0].args[0], findingEvidenceLockKey)
	}
}

func TestCompleteTaskArchiveDeletesNonAssetTablesBeforeTableLock(t *testing.T) {
	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "FROM task_archives archive JOIN tasks task") {
			return []string{"task_id", "exp_id", "state"}, [][]driver.Value{{int64(5), int64(50), Archiving}}, nil
		}
		if strings.Contains(query, "FROM task_relations relation") {
			return []string{"id"}, nil, nil
		}
		return []string{"ok"}, nil, nil
	})
	snap := &TaskArchiveSnapshot{
		FormatVersion:  TaskArchiveFormatVersion,
		TaskID:         5,
		ExplorationID:  50,
		DataCounts:     map[string]int64{},
		AggregateStats: map[string]any{},
	}
	if err := d.CompleteTaskArchive(1, snap, "/tmp/a.tar.zst", "deadbeef", 10, 5); err != nil {
		t.Fatalf("CompleteTaskArchive: %v", err)
	}
	calls := st.snapshot()
	lockIdx := -1
	for i, c := range calls {
		if strings.Contains(c.query, "LOCK TABLE assets, exploration_anchors") {
			lockIdx = i
			break
		}
	}
	if lockIdx < 0 {
		t.Fatal("LOCK TABLE assets, exploration_anchors not executed")
	}
	preLockTables := []string{"intercept_pending", "llm_records", "llm_usage", "skill_usage", "tool_usage", "side_question_sessions"}
	for _, tbl := range preLockTables {
		foundBefore := false
		for i := 0; i < lockIdx; i++ {
			if strings.Contains(calls[i].query, "DELETE FROM "+tbl) {
				foundBefore = true
				if strings.Contains(calls[i].query, "COALESCE(task_id") {
					t.Errorf("non-sargable COALESCE(task_id) in DELETE FROM %s: %s", tbl, calls[i].query)
				}
				break
			}
		}
		if !foundBefore {
			t.Errorf("DELETE FROM %s did not run before LOCK TABLE (lockIdx=%d)", tbl, lockIdx)
		}
	}
}

func TestDeleteTaskCascadePreparedDeletesLLMRecordsBeforeTableLock(t *testing.T) {
	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "SELECT exploration_id FROM tasks WHERE id=$1 FOR UPDATE") {
			return []string{"exp_id"}, [][]driver.Value{{int64(70)}}, nil
		}
		return []string{"ok"}, nil, nil
	})
	if _, err := d.DeleteTaskCascadePrepared(7, true, true, true, nil); err != nil {
		t.Fatalf("DeleteTaskCascadePrepared: %v", err)
	}
	calls := st.snapshot()
	lockIdx, llmDelIdx := -1, -1
	for i, c := range calls {
		if strings.Contains(c.query, "LOCK TABLE assets, exploration_anchors") {
			lockIdx = i
		}
		if strings.Contains(c.query, "DELETE FROM llm_records") {
			llmDelIdx = i
			if strings.Contains(c.query, "COALESCE(task_id") {
				t.Errorf("non-sargable COALESCE(task_id) in DeleteTaskCascadePrepared: %s", c.query)
			}
		}
	}
	if lockIdx < 0 || llmDelIdx < 0 || llmDelIdx >= lockIdx {
		t.Fatalf("expected DELETE FROM llm_records (%d) before LOCK TABLE (%d)", llmDelIdx, lockIdx)
	}
}

// --- Goal 6: Archive fast paths, buffered writer, batched restore ---

func TestRemapArchiveAssetReferencesNoOpFastPathAndRemap(t *testing.T) {
	// Invalid JSON would fail if fast-path tried to decode; identity mapping must skip decoding!
	raw := map[string]json.RawMessage{
		"exploration_anchors": json.RawMessage(`not-json-if-decoded`),
		"task_asset_links":    json.RawMessage(`not-json-if-decoded`),
		"exploration_nodes":   json.RawMessage(`not-json-if-decoded`),
		"findings":            json.RawMessage(`not-json-if-decoded`),
	}
	got, err := remapArchiveAssetReferences(raw, map[int64]int64{1: 1, 2: 2})
	if err != nil {
		t.Fatalf("identity mapping should skip JSON decode, got err: %v", err)
	}
	// Shallow map copy must protect caller map from mutation.
	got["findings"] = json.RawMessage(`[]`)
	if string(raw["findings"]) == "[]" {
		t.Fatal("mutating returned map mutated caller input map")
	}

	// Non-identity mapping must remap all 4 tables accurately.
	tables := map[string]json.RawMessage{
		"exploration_anchors": json.RawMessage(`[{"node_id":1,"asset_id":10}]`),
		"task_asset_links":    json.RawMessage(`[{"task_id":5,"asset_id":10}]`),
		"exploration_nodes":   json.RawMessage(`[{"id":1,"payload":{"asset_ids":[10,20]}}]`),
		"findings":            json.RawMessage(`[{"id":9,"asset_ids":[10,20]}]`),
	}
	remapped, err := remapArchiveAssetReferences(tables, map[int64]int64{10: 99, 20: 20})
	if err != nil {
		t.Fatalf("remap: %v", err)
	}
	if !strings.Contains(string(remapped["exploration_anchors"]), `"asset_id":99`) ||
		!strings.Contains(string(remapped["task_asset_links"]), `"asset_id":99`) ||
		!strings.Contains(string(remapped["exploration_nodes"]), `[99,20]`) ||
		!strings.Contains(string(remapped["findings"]), `[99,20]`) {
		t.Fatalf("unexpected remapped tables: %v", remapped)
	}
}

func TestHasArchiveRowsLightweightTokenCheck(t *testing.T) {
	cases := []struct {
		raw  string
		want bool
	}{
		{"", false},
		{"   ", false},
		{"null", false},
		{"{}", false},
		{"[]", false},
		{"[  \n\t ]", false},
		{`[{"id":1}]`, true},
		{`[{"id":1},{"id":2}]`, true},
	}
	for _, tc := range cases {
		got := hasArchiveRows(json.RawMessage(tc.raw))
		if got != tc.want {
			t.Errorf("hasArchiveRows(%q) = %v, want %v", tc.raw, got, tc.want)
		}
	}
}

type fakeArchiveRowIter struct {
	items [][]byte
	idx   int
}

func (f *fakeArchiveRowIter) Next() bool {
	if f.idx >= len(f.items) {
		return false
	}
	f.idx++
	return true
}
func (f *fakeArchiveRowIter) Scan(dest ...any) error {
	*(dest[0].(*[]byte)) = f.items[f.idx-1]
	return nil
}
func (f *fakeArchiveRowIter) Err() error { return nil }

type countingWriter struct {
	buf    bytes.Buffer
	writes int
}

func (w *countingWriter) Write(p []byte) (int, error) {
	w.writes++
	return w.buf.Write(p)
}

func TestWriteArchiveRowsBuffersAndFlushes(t *testing.T) {
	items := make([][]byte, 50)
	for i := range items {
		items[i] = []byte(fmt.Sprintf(`{"id":%d}`, i+1))
	}
	cw := &countingWriter{}
	n, err := writeArchiveRows(&fakeArchiveRowIter{items: items}, cw)
	if err != nil {
		t.Fatalf("writeArchiveRows: %v", err)
	}
	if n != 50 {
		t.Fatalf("count = %d, want 50", n)
	}
	if cw.writes > 2 {
		t.Fatalf("expected buffered writes (<=2), got %d individual Write calls", cw.writes)
	}
	lines := strings.Split(strings.TrimSuffix(cw.buf.String(), "\n"), "\n")
	if len(lines) != 50 || lines[0] != `{"id":1}` || lines[49] != `{"id":50}` {
		t.Fatalf("unexpected NDJSON output: len=%d", len(lines))
	}
}

func TestRestoreFindingDefenseTxBatchesOwnershipCheck(t *testing.T) {
	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "SELECT id FROM findings WHERE task_id=$1 AND id = ANY($2::bigint[])") {
			return []string{"id"}, [][]driver.Value{{int64(101)}, {int64(102)}}, nil
		}
		if strings.Contains(query, "SELECT EXISTS(SELECT 1 FROM finding_defense_executions") {
			return []string{"invalid"}, [][]driver.Value{{false}}, nil
		}
		return []string{"ok"}, nil, nil
	})
	tx, err := d.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()

	snap := &TaskArchiveSnapshot{
		TaskID: 5,
		Tables: map[string]json.RawMessage{
			"finding_defense_plans": json.RawMessage(`[{"finding_id":101},{"finding_id":102},{"finding_id":101}]`),
		},
	}
	if err := restoreFindingDefenseTx(tx, snap); err != nil {
		t.Fatalf("restoreFindingDefenseTx: %v", err)
	}
	var ownershipQueries int
	for _, c := range st.snapshot() {
		if strings.Contains(c.query, "FROM findings") {
			ownershipQueries++
			if !strings.Contains(c.query, "ANY($2::bigint[])") {
				t.Fatalf("expected batched ANY($2::bigint[]) ownership check, got: %s", c.query)
			}
		}
	}
	if ownershipQueries != 1 {
		t.Fatalf("expected 1 batched ownership query for 3 rows, got %d", ownershipQueries)
	}

	// Reject unowned finding_id.
	snapBad := &TaskArchiveSnapshot{
		TaskID: 5,
		Tables: map[string]json.RawMessage{
			"finding_defense_plans": json.RawMessage(`[{"finding_id":101},{"finding_id":999}]`),
		},
	}
	if err := restoreFindingDefenseTx(tx, snapBad); err == nil || !strings.Contains(err.Error(), "999") {
		t.Fatalf("expected rejection for unowned finding 999, got %v", err)
	}
}

func TestInsertArchiveJSONSequenceRowsChunksBatches(t *testing.T) {
	d, st := openPerfFakeDB(t, nil)
	tx, err := d.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()

	var buf bytes.Buffer
	for i := 1; i <= 450; i++ {
		fmt.Fprintf(&buf, `{"id":%d,"model":"m"}`+"\n", i)
	}
	count, err := insertArchiveJSONSequenceRows(tx, "llm_records", &buf)
	if err != nil {
		t.Fatalf("insertArchiveJSONSequenceRows: %v", err)
	}
	if count != 450 {
		t.Fatalf("count = %d, want 450", count)
	}
	calls := st.snapshot()
	if len(calls) != 3 { // 200 + 200 + 50
		t.Fatalf("expected 3 chunked batch inserts for 450 rows, got %d", len(calls))
	}
	for i, c := range calls {
		if !strings.Contains(c.query, "json_populate_recordset(NULL::llm_records") {
			t.Fatalf("batch %d did not use json_populate_recordset: %s", i, c.query)
		}
		var rows []map[string]any
		if err := json.Unmarshal([]byte(c.args[0].(string)), &rows); err != nil {
			t.Fatalf("batch %d invalid JSON array: %v", i, err)
		}
		want := 200
		if i == 2 {
			want = 50
		}
		if len(rows) != want {
			t.Fatalf("batch %d len=%d, want %d", i, len(rows), want)
		}
	}

	// Non-object JSON must still be rejected.
	if _, err := insertArchiveJSONSequenceRows(tx, "llm_records", strings.NewReader("[1,2,3]\n")); err == nil {
		t.Fatal("expected error for non-object streamed row")
	}
}

// --- Goal 7: Batching & N+1 elimination in DB layer ---

func TestFindingLineageAvoidsDuplicateRecursiveCTE(t *testing.T) {
	now := time.Now().UTC()
	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "FROM exploration_nodes") {
			return []string{"id", "kind", "payload", "priority", "state", "origin", "owner", "blocked_reason", "delete_reason", "created_at"}, [][]driver.Value{
				{int64(1), "goal", []byte(`{}`), int64(5), "open", "", "", "", "", now},
				{int64(2), "finding", []byte(`{}`), int64(9), "confirmed", "", "", "", "", now},
			}, nil
		}
		return []string{"src_id", "rel", "dst_id"}, [][]driver.Value{{int64(1), "yields", int64(2)}}, nil
	})
	nodes, edges, err := d.Exploration(10).FindingLineage(2)
	if err != nil {
		t.Fatalf("FindingLineage: %v", err)
	}
	if len(nodes) != 2 || len(edges) != 1 {
		t.Fatalf("got nodes=%d edges=%d, want 2 and 1", len(nodes), len(edges))
	}
	calls := st.snapshot()
	if len(calls) != 2 {
		t.Fatalf("expected 2 queries, got %d", len(calls))
	}
	if strings.Contains(calls[1].query, "WITH RECURSIVE") {
		t.Fatalf("2nd query must not repeat recursive CTE: %s", calls[1].query)
	}
	if !strings.Contains(calls[1].query, "src_id = ANY($2::bigint[])") || !strings.Contains(calls[1].query, "dst_id = ANY($2::bigint[])") {
		t.Fatalf("2nd query must filter by collected nodeIDs ANY($2::bigint[]): %s", calls[1].query)
	}
}

func TestListCompaniesBatchesScopesInOneQuery(t *testing.T) {
	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "FROM companies c") {
			return []string{"id", "name", "nkey", "logo", "created_at", "updated_at", "asset_count"}, [][]driver.Value{
				{int64(1), "Acme", "acme", nil, "2026-01-01", "2026-01-01", int64(3)},
				{int64(2), "Beta", "beta", nil, "2026-01-01", "2026-01-01", int64(0)},
			}, nil
		}
		return []string{"id", "company_id", "kind", "domain", "net", "value", "raw", "reason"}, [][]driver.Value{
			{int64(10), int64(1), "domain", "acme.example", "", "", "acme.example", ""},
		}, nil
	})
	list, err := d.Companies().ListCompanies()
	if err != nil {
		t.Fatalf("ListCompanies: %v", err)
	}
	if len(list) != 2 || len(list[0].Scope) != 1 || list[1].Scope == nil || len(list[1].Scope) != 0 {
		t.Fatalf("unexpected companies: %+v", list)
	}
	calls := st.snapshot()
	if len(calls) != 2 {
		t.Fatalf("expected 2 queries (companies + batched scopes), got %d", len(calls))
	}
	if !strings.Contains(calls[1].query, "company_id = ANY($1::bigint[])") {
		t.Fatalf("2nd query must batch with ANY($1::bigint[]): %s", calls[1].query)
	}
}

func TestListMCPBatchesToolsAndGetMCPDecryptsOnlyTargetRow(t *testing.T) {
	box1, err := secretbox.New([]byte("0123456789abcdef0123456789abcdef"), MCPEnvPurpose)
	if err != nil {
		t.Fatal(err)
	}
	box2, err := secretbox.New([]byte("fedcba9876543210fedcba9876543210"), MCPEnvPurpose)
	if err != nil {
		t.Fatal(err)
	}
	helper1 := &DB{}
	helper1.SetMCPEnvBox(box1)
	goodRawStr, err := helper1.sealMCPEnv(1, json.RawMessage(`{"TOKEN":"ok"}`))
	if err != nil {
		t.Fatal(err)
	}
	// Sealed with a different key — would fail to open if decrypted with box1.
	helper2 := &DB{}
	helper2.SetMCPEnvBox(box2)
	foreignRawStr, err := helper2.sealMCPEnv(2, json.RawMessage(`{"SECRET":"other"}`))
	if err != nil {
		t.Fatal(err)
	}
	goodRaw := []byte(goodRawStr)
	foreignRaw := []byte(foreignRawStr)

	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "FROM mcp_servers") && strings.Contains(query, "WHERE id=$1") {
			if args[0] == int64(1) {
				return []string{"id", "name", "transport", "command", "args", "env", "url", "enabled", "insecure"}, [][]driver.Value{
					{int64(1), "browser", "stdio", "npx", []byte(`[]`), goodRaw, "", true, false},
				}, nil
			}
			return []string{"id", "name", "transport", "command", "args", "env", "url", "enabled", "insecure"}, nil, nil
		}
		if strings.Contains(query, "FROM mcp_servers") && strings.Contains(query, "WHERE name=$1") {
			return []string{"id", "name", "transport", "command", "args", "env", "url", "enabled", "insecure"}, [][]driver.Value{
				{int64(1), "browser", "stdio", "npx", []byte(`[]`), goodRaw, "", true, false},
			}, nil
		}
		if strings.Contains(query, "FROM mcp_servers") {
			return []string{"id", "name", "transport", "command", "args", "env", "url", "enabled", "insecure"}, [][]driver.Value{
				{int64(1), "browser", "stdio", "npx", []byte(`[]`), goodRaw, "", true, false},
				{int64(2), "other", "http", "", []byte(`[]`), foreignRaw, "https://example.invalid", true, false},
			}, nil
		}
		return []string{"server_id", "tool_name"}, [][]driver.Value{
			{int64(1), "navigate"},
			{int64(2), "search"},
		}, nil
	})
	d.SetMCPEnvBox(box1)

	all, err := d.ListMCP()
	if err != nil {
		t.Fatalf("ListMCP: %v", err)
	}
	if len(all) != 2 || len(all[0].Tools) != 1 || all[0].Tools[0] != "navigate" || len(all[1].Tools) != 1 || all[1].Tools[0] != "search" {
		t.Fatalf("unexpected ListMCP result: %+v", all)
	}
	if len(st.snapshot()) != 2 {
		t.Fatalf("ListMCP should run 2 queries (servers + batched tools), got %d", len(st.snapshot()))
	}

	// GetMCP(1) must query single row and decrypt only row 1.
	one, err := d.GetMCP(1)
	if err != nil || one == nil || one.ID != 1 || one.EnvUnreadable || !strings.Contains(string(one.Env), "ok") {
		t.Fatalf("GetMCP(1) = %+v, %v", one, err)
	}
	byName, err := d.GetMCPByName("browser")
	if err != nil || byName == nil || byName.Name != "browser" || byName.EnvUnreadable {
		t.Fatalf("GetMCPByName = %+v, %v", byName, err)
	}
}

func TestGetSettingsAndGetTaskArchivesByIDsBatch(t *testing.T) {
	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "FROM settings") {
			return []string{"key", "value"}, [][]driver.Value{
				{"workers", "6"},
				{"notify_enabled", "false"},
			}, nil
		}
		return []string{"id"}, nil, nil
	})
	got, err := d.GetSettings([]string{"workers", "notify_enabled", "missing"})
	if err != nil {
		t.Fatalf("GetSettings: %v", err)
	}
	if got["workers"] != "6" || got["notify_enabled"] != "false" || len(got) != 2 {
		t.Fatalf("GetSettings = %#v", got)
	}
	calls := st.snapshot()
	if len(calls) != 1 || !strings.Contains(calls[0].query, "key = ANY($1::text[])") {
		t.Fatalf("unexpected GetSettings queries: %#v", calls)
	}
}
