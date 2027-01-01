package db

import (
	"database/sql"
	"database/sql/driver"
	"errors"
	"strings"
	"testing"
	"testing/synctest"
)

func TestConfigurePoolDefaults(t *testing.T) {
	d, _ := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		return []string{"ok"}, nil, nil
	})
	configurePool(d.DB)
	if limit := d.DB.Stats().MaxOpenConnections; limit != 0 {
		t.Fatalf("MaxOpenConnections = %d, want 0 (no limit)", limit)
	}
}

// A task archive restore holds the evidence lock on one connection and runs its own statements on
// others, while everyone who waits for that lock occupies a connection as well.
func TestPoolServesEvidenceLockHolderWhileOthersWait(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		released := make(chan struct{})
		d, _ := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
			if strings.Contains(query, "pg_advisory_xact_lock_shared") {
				<-released
			}
			return nil, nil, nil
		})
		configurePool(d.DB)

		err := d.WithEvidenceTx(t.Context(), func(*sql.Tx) error {
			readers := d.Stats().MaxOpenConnections + 1 // enough to use up any limit
			for range readers {
				go d.GetFindingTraffic(t.Context(), 1)
			}
			synctest.Wait()
			restore := make(chan error, 1)
			go func() { restore <- d.UpdateTaskArchiveProgress(1, "restore_files", 55) }()
			synctest.Wait()
			select {
			case err := <-restore:
				return err
			default:
				return errors.New("the lock holder waits for a connection that the readers will not give back")
			}
		})
		close(released)
		if err != nil {
			t.Fatal(err)
		}
	})
}

func TestAssetDSLUsesGINTaskIDContainment(t *testing.T) {
	node, err := ParseDSL("task_id=42 AND domain=example.com")
	if err != nil {
		t.Fatalf("ParseDSL: %v", err)
	}
	where, args, err := buildDSLWhere(node)
	if err != nil {
		t.Fatalf("buildDSLWhere: %v", err)
	}
	if !strings.Contains(where, "task_ids @> ARRAY[$1::bigint]") {
		t.Fatalf("expected GIN containment operator in DSL WHERE, got %q", where)
	}
	if strings.Contains(where, "ANY(task_ids)") {
		t.Fatalf("unexpected non-GIN ANY(task_ids) in DSL WHERE: %q", where)
	}
	if len(args) != 2 || args[0] != int64(42) {
		t.Fatalf("unexpected DSL args: %#v", args)
	}

	d, st := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "SELECT count(*)") {
			return []string{"count"}, [][]driver.Value{{int64(0)}}, nil
		}
		return []string{"id"}, nil, nil
	})
	as := d.Assets()
	if _, err := as.CountDSL("domain=example.com", "domain", 7); err != nil {
		t.Fatalf("CountDSL: %v", err)
	}
	if _, err := as.QueryDSL("domain=example.com", "domain", 7, 10, 0); err != nil {
		t.Fatalf("QueryDSL: %v", err)
	}
	calls := st.snapshot()
	if len(calls) < 2 {
		t.Fatalf("expected >= 2 queries, got %d", len(calls))
	}
	for _, c := range calls {
		if strings.Contains(c.query, "ANY(task_ids)") {
			t.Fatalf("query still uses non-GIN ANY(task_ids): %s", c.query)
		}
		if !strings.Contains(c.query, "task_ids @> ARRAY[") {
			t.Fatalf("query missing GIN @> containment: %s", c.query)
		}
	}
}
