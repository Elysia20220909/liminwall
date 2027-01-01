package ice

import (
	"context"
	"path"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestICERedAndAbsoluteImmediate0msReflection(t *testing.T) {
	var nowNano atomic.Int64
	base := time.Date(2026, 12, 27, 0, 0, 0, 0, time.UTC)
	nowNano.Store(base.UnixNano())
	clock := func() time.Time { return time.Unix(0, nowNano.Load()).UTC() }

	eng := New("", clock)
	if eng.IsLockedDown() {
		t.Fatal("fresh engine must not be locked down")
	}

	// ABSOLUTE ICE lockdown reflects immediately (0ms) to concurrent readers.
	if err := eng.Lockdown("emergency", "admin"); err != nil {
		t.Fatalf("Lockdown: %v", err)
	}
	if !eng.IsLockedDown() {
		t.Fatal("Lockdown did not reflect immediately")
	}
	if err := eng.Recover("admin", "clear"); err != nil {
		t.Fatalf("Recover: %v", err)
	}
	if eng.IsLockedDown() {
		t.Fatal("Recover did not reflect immediately")
	}

	// RED ICE revocation reflects immediately and expires without requiring a write call.
	if _, err := eng.RevokeSession("jti-fast", "stolen", "admin", base.Add(10*time.Minute)); err != nil {
		t.Fatalf("RevokeSession: %v", err)
	}
	if !eng.IsSessionRevoked("jti-fast") {
		t.Fatal("RevokeSession did not reflect immediately")
	}
	nowNano.Store(base.Add(11 * time.Minute).UnixNano())
	if eng.IsSessionRevoked("jti-fast") {
		t.Fatal("expired revocation still reported revoked")
	}
	// After expiry, AttachSessionStream must allow the jti again cleanly.
	_, cancel := context.WithCancelCause(context.Background())
	defer cancel(nil)
	detach, ok := eng.AttachSessionStream("jti-fast", cancel)
	if !ok {
		t.Fatal("AttachSessionStream rejected expired jti")
	}
	detach()
}

func TestICEAttachStreamVsRevokeSessionConcurrentRace(t *testing.T) {
	eng := New("", nil)
	const workers = 12
	var wg sync.WaitGroup
	for w := range workers {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			jti := "jti-shared"
			if id%3 == 0 {
				jti = "jti-other"
			}
			for i := range 60 {
				ctx, cancel := context.WithCancelCause(context.Background())
				detach, ok := eng.AttachSessionStream(jti, cancel)
				if ok {
					_ = eng.IsSessionRevoked(jti)
					_ = eng.IsLockedDown()
					detach()
				}
				cancel(nil)
				_ = ctx.Err()

				if id == 0 && i == 15 {
					_, _ = eng.RevokeSession("jti-shared", "race test", "admin", time.Now().Add(time.Hour))
				}
				if id == 1 && i%10 == 0 {
					snap := eng.Snapshot()
					if !snap.ChainValid {
						t.Errorf("Snapshot reported invalid chain during concurrent load")
					}
				}
			}
		}(w)
	}
	wg.Wait()

	if !eng.IsSessionRevoked("jti-shared") {
		t.Fatal("jti-shared must remain revoked after race test")
	}
	_, cancel := context.WithCancelCause(context.Background())
	defer cancel(nil)
	if _, ok := eng.AttachSessionStream("jti-shared", cancel); ok {
		t.Fatal("revoked jti-shared re-attached after RevokeSession")
	}
	if snap := eng.Snapshot(); !snap.ChainValid {
		t.Fatal("audit chain invalid after concurrent operations")
	}
}

func referenceMatchDecoyPath(rawPath string) (DecoySpec, bool) {
	if rawPath == "" {
		return DecoySpec{}, false
	}
	if len(rawPath) > maxDecoyPathLen {
		rawPath = rawPath[:maxDecoyPathLen]
	}
	clean := path.Clean(rawPath)
	lower := strings.ToLower(clean)
	for _, spec := range DecoyCatalog() {
		if spec.PrefixMatch {
			trimmed := strings.TrimSuffix(spec.Path, "/")
			if lower == trimmed || strings.HasPrefix(lower, spec.Path) {
				return spec, true
			}
			continue
		}
		if lower == spec.Path {
			return spec, true
		}
	}
	return DecoySpec{}, false
}

func TestMatchDecoyPathAll20CatalogAndEquivalence(t *testing.T) {
	catalog := DecoyCatalog()
	if len(catalog) != 20 {
		t.Fatalf("DecoyCatalog length = %d, want 20", len(catalog))
	}
	var probes []string
	for _, spec := range catalog {
		probes = append(probes, spec.Path, strings.ToUpper(spec.Path))
		if spec.PrefixMatch {
			trimmed := strings.TrimSuffix(spec.Path, "/")
			probes = append(probes, trimmed, strings.ToUpper(trimmed), spec.Path+"room-01/shard", trimmed+"//nested/../room")
		} else {
			probes = append(probes, "/foo/.."+spec.Path, "/"+spec.Path)
		}
	}
	probes = append(probes,
		"", "/", "/api/health", "/api/tasks", "/api/tasks/123", "/api/ice/status",
		"/api/internal/vaulted", "/api/shadowbox", "/.env.example", "/api/debug/keys/extra",
		"/a/.", "/a/..", "/a/./b", "/a/../b", "relative/path",
		"/api/internal/vault/"+strings.Repeat("a", 600),
		"/api/tasks/"+strings.Repeat("b", 600),
		"/API/İCE/bypass",
	)
	for _, p := range probes {
		gotSpec, gotOK := MatchDecoyPath(p)
		wantSpec, wantOK := referenceMatchDecoyPath(p)
		if gotOK != wantOK || gotSpec != wantSpec {
			t.Fatalf("MatchDecoyPath(%q) = (%+v, %v), want (%+v, %v)", p, gotSpec, gotOK, wantSpec, wantOK)
		}
	}
	// Mutating returned DecoyCatalog slice must not corrupt internal tables.
	catalog[0].Path = "/mutated"
	if _, ok := MatchDecoyPath("/.env"); !ok {
		t.Fatal("mutating DecoyCatalog() affected MatchDecoyPath")
	}
}

func TestMatchDecoyPathZeroAllocs(t *testing.T) {
	for _, p := range []string{"/api/tasks/42", "/.env", "/api/ice/bypass", "/api/internal/vault/wing-01"} {
		allocs := testing.AllocsPerRun(200, func() {
			_, _ = MatchDecoyPath(p)
		})
		if allocs != 0 {
			t.Fatalf("MatchDecoyPath(%q) allocated %.2f allocs/op, want 0", p, allocs)
		}
	}
}

func BenchmarkMatchDecoyPath(b *testing.B) {
	cases := []struct {
		name string
		path string
	}{
		{"miss_legit", "/api/tasks/42/activities"},
		{"hit_exact", "/api/ice/bypass"},
		{"hit_prefix", "/api/internal/vault/wing-01/shard-02"},
		{"miss_dirty", "/api//tasks/../health"},
	}
	for _, tc := range cases {
		b.Run(tc.name, func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				_, _ = MatchDecoyPath(tc.path)
			}
		})
	}
}
