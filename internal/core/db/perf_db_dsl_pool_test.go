package db

import (
	"database/sql/driver"
	"strings"
	"testing"
)

func TestConfigurePoolDefaults(t *testing.T) {
	d, _ := openPerfFakeDB(t, func(op, query string, args []any) ([]string, [][]driver.Value, error) {
		return []string{"ok"}, nil, nil
	})
	configurePool(d.DB)
	stats := d.DB.Stats()
	if stats.MaxOpenConnections != defaultMaxOpenConns {
		t.Fatalf("MaxOpenConnections = %d, want %d", stats.MaxOpenConnections, defaultMaxOpenConns)
	}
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
