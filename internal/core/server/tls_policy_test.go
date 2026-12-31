package server

import (
	"crypto/tls"
	"errors"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// narrowsKeyExchange reports the first setting in src that would take the hybrid post-quantum
// key exchange away: a hand-picked list of groups, or the GODEBUG switches that turn ML-KEM off.
func narrowsKeyExchange(src string) string {
	for _, banned := range []string{"CurvePreferences", "tlsmlkem", "tlssecpmlkem", "tlskex", "tlsdemote256ecc"} {
		if strings.Contains(src, banned) {
			return banned
		}
	}
	return ""
}

// Only the strict server policy can select groups. Keep checking GODEBUG
// settings even there, and check every other declaration in the same file.
func checkTLSFile(t *testing.T, path, src string) string {
	t.Helper()
	if filepath.ToSlash(path) == "internal/core/server/tls_pq.go" {
		fset := token.NewFileSet()
		file, err := parser.ParseFile(fset, path, src, parser.SkipObjectResolution)
		if err != nil {
			t.Fatal(err)
		}
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if ok && fn.Recv == nil && fn.Name.Name == "EnforceStrictPostQuantumKeyExchange" && fn.Body != nil {
				start, end := fset.PositionFor(fn.Body.Pos(), false).Offset, fset.PositionFor(fn.Body.End(), false).Offset
				src = src[:start] + strings.ReplaceAll(src[start:end], "CurvePreferences", "") + src[end:]
				break
			}
		}
	}
	return narrowsKeyExchange(src)
}

// liminwall から外へ出る TLS は、Go の既定の鍵交換をそのまま使う。既定には耐量子とのハイブリッド
// （X25519MLKEM768）が入っている。候補を手で絞ると、それを黙って失う。
func TestNoCodeNarrowsTheTLSKeyExchange(t *testing.T) {
	for _, setting := range []string{"tlsmlkem", "tlssecpmlkem", "tlskex", "tlsdemote256ecc"} {
		if got := narrowsKeyExchange("GODEBUG=" + setting + "=0"); got != setting {
			t.Errorf("missed %s", setting)
		}
	}
	if got := narrowsKeyExchange("cfg.CurvePreferences = nil"); got == "" {
		t.Fatal("the check does not recognise a narrowed key exchange")
	}
	const policy = "internal/core/server/tls_pq.go"
	const allowed = "package server\nfunc EnforceStrictPostQuantumKeyExchange() { cfg.CurvePreferences = nil }\n"
	if checkTLSFile(t, policy, allowed) != "" || checkTLSFile(t, "other.go", allowed) == "" ||
		checkTLSFile(t, policy, allowed+"func other() { cfg.CurvePreferences = nil }") == "" {
		t.Fatal("the group exception must apply only inside the strict policy function in tls_pq.go")
	}

	root := filepath.Join("..", "..", "..")
	gomod, err := os.ReadFile(filepath.Join(root, "go.mod"))
	if err != nil {
		t.Fatal(err)
	}
	if got := narrowsKeyExchange(string(gomod)); got != "" {
		t.Errorf("go.mod: %s", got)
	}
	err = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if d.Name() == ".git" {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}
		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		if got := checkTLSFile(t, rel, string(b)); got != "" {
			t.Errorf("%s: %s", path, got)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

// ほかのホストから届く待ち受けを HTTP のまま始めるときは、起動時に知らせる。
func TestWarnPlainHTTPOnlyWhenOtherHostsCanReachIt(t *testing.T) {
	for _, addr := range []string{"127.0.0.1:8787", "localhost:8787", "[::1]:8787"} {
		if w := PlainHTTPWarning(addr); w != "" {
			t.Errorf("%s: unexpected warning %q", addr, w)
		}
	}
	for _, addr := range []string{":8787", "0.0.0.0:8787", "192.0.2.10:8787"} {
		if w := PlainHTTPWarning(addr); !strings.Contains(w, addr) || !strings.Contains(w, "-tls-cert") {
			t.Errorf("%s: warning %q does not name the address and the fix", addr, w)
		}
	}
}

// この Go で TLS をつなぐと、既定で耐量子とのハイブリッドが選ばれる。Go の版を変えて
// この前提が崩れたら、ここで気づく。
func TestDefaultTLSHandshakeIsHybridPostQuantum(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	defer srv.Close()
	cfg := srv.Client().Transport.(*http.Transport).TLSClientConfig.Clone()
	cfg.MinVersion = tls.VersionTLS12 // このリポジトリの多くのクライアントと同じ書き方
	conn, err := tls.Dial("tcp", srv.Listener.Addr().String(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if got := conn.ConnectionState().CurveID; got != tls.X25519MLKEM768 {
		t.Errorf("key exchange = %v, want X25519MLKEM768", got)
	}
}

func TestStrictPostQuantumPolicy(t *testing.T) {
	cfg := &tls.Config{}
	EnforceStrictPostQuantumKeyExchange(cfg)
	if got := StrictPostQuantumCurveNames(); !slices.Equal(got, []string{"SecP384r1MLKEM1024", "MLKEM1024"}) {
		t.Errorf("strict names = %v", got)
	}
	if !slices.Equal(cfg.CurvePreferences, []tls.CurveID{tls.SecP384r1MLKEM1024, tls.MLKEM1024}) {
		t.Errorf("strict preferences = %v", cfg.CurvePreferences)
	}
	for _, id := range []tls.CurveID{tls.MLKEM1024, tls.SecP384r1MLKEM1024, tls.X25519MLKEM768, tls.SecP256r1MLKEM768, tls.X25519, tls.CurveP256, tls.CurveP384, tls.CurveP521, 0, 0xffff} {
		want := id == tls.SecP384r1MLKEM1024 || id == tls.MLKEM1024
		if IsStrictPostQuantumCurve(id) != want {
			t.Errorf("IsStrictPostQuantumCurve(%v), want %v", id, want)
		}
		for _, version := range []uint16{tls.VersionTLS13, tls.VersionTLS12} {
			err := cfg.VerifyConnection(tls.ConnectionState{Version: version, CurveID: id})
			if (err == nil) != (version == tls.VersionTLS13 && want) {
				t.Errorf("%s %v: unexpected result %v", tls.VersionName(version), id, err)
			}
		}
	}
}

func TestStrictPostQuantumPolicyFollowsSelectedConfig(t *testing.T) {
	original := &tls.Config{}
	cfg := &tls.Config{GetConfigForClient: func(*tls.ClientHelloInfo) (*tls.Config, error) {
		return original, nil
	}}
	EnforceStrictPostQuantumKeyExchange(cfg)
	selected, err := cfg.GetConfigForClient(&tls.ClientHelloInfo{})
	if err != nil || selected == nil || selected.VerifyConnection == nil {
		t.Fatalf("strict policy missing from selected configuration: %v", err)
	}
	if selected.VerifyConnection(tls.ConnectionState{Version: tls.VersionTLS13, CurveID: tls.X25519MLKEM768}) == nil {
		t.Error("selected configuration accepted X25519MLKEM768")
	}
	if !slices.Equal(selected.CurvePreferences, cfg.CurvePreferences) || original.VerifyConnection != nil || original.CurvePreferences != nil {
		t.Error("strict groups must be set only on a clone of the selected configuration")
	}
}

func TestHybridPostQuantumPreservesVerifier(t *testing.T) {
	denied := errors.New("existing verifier denied connection")
	for _, enforce := range []func(*tls.Config){EnforcePostQuantumKeyExchange, EnforceStrictPostQuantumKeyExchange} {
		cfg := &tls.Config{VerifyConnection: func(tls.ConnectionState) error { return denied }}
		enforce(cfg)
		if err := cfg.VerifyConnection(tls.ConnectionState{Version: tls.VersionTLS13, CurveID: tls.MLKEM1024}); !errors.Is(err, denied) {
			t.Errorf("lost previous verifier: %v", err)
		}
	}
}

// The compatibility policy accepts hybrid and standalone ML-KEM but rejects classical ECDHE.
func TestHybridPostQuantumCurvesAndStrictEnforcement(t *testing.T) {
	if got := PostQuantumCurveNames(); !slices.Equal(got, []string{"X25519MLKEM768", "SecP256r1MLKEM768", "SecP384r1MLKEM1024", "MLKEM1024"}) {
		t.Errorf("PQ names = %v", got)
	}

	pqCurves := []tls.CurveID{
		tls.X25519MLKEM768,
		tls.SecP256r1MLKEM768,
		tls.SecP384r1MLKEM1024,
		tls.MLKEM1024,
	}
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	// Supply the certificate before installing the policy. StartTLS adds its
	// default certificate only to a clone, after callbacks have been set.
	fixture := httptest.NewTestServer(t, nil)
	fixture.Client()
	srv.TLS = &tls.Config{MinVersion: tls.VersionTLS13, Certificates: fixture.TLS.Certificates}
	EnforcePostQuantumKeyExchange(srv.TLS)
	srv.StartTLS()
	defer srv.Close()

	baseClientCfg := srv.Client().Transport.(*http.Transport).TLSClientConfig
	for _, curve := range pqCurves {
		if !IsPostQuantumCurve(curve) {
			t.Errorf("IsPostQuantumCurve(%v) = false, want true", curve)
		}
		cfg := baseClientCfg.Clone()
		cfg.CurvePreferences = []tls.CurveID{curve}
		conn, err := tls.Dial("tcp", srv.Listener.Addr().String(), cfg)
		if err != nil {
			t.Fatalf("PQ client %v rejected: %v", curve, err)
		}
		got := conn.ConnectionState().CurveID
		conn.Close()
		if got != curve {
			t.Errorf("negotiated curve = %v, want %v", got, curve)
		}
	}

	for _, classical := range []tls.CurveID{tls.X25519, tls.CurveP256, tls.CurveP384, tls.CurveP521} {
		if IsPostQuantumCurve(classical) {
			t.Errorf("IsPostQuantumCurve(%v) = true, want false", classical)
		}
		cfg := baseClientCfg.Clone()
		cfg.CurvePreferences = []tls.CurveID{classical}
		conn, err := tls.Dial("tcp", srv.Listener.Addr().String(), cfg)
		if err == nil {
			// TLS 1.3 clients can finish Dial before the server verifies
			// the connection. Read the alert without sending HTTP data.
			if err := conn.SetReadDeadline(time.Now().Add(5 * time.Second)); err != nil {
				conn.Close()
				t.Fatal(err)
			}
			_, err = conn.Read(make([]byte, 1))
			conn.Close()
		}
		if err == nil || !strings.Contains(err.Error(), "remote error: tls:") {
			t.Errorf("classical-only client %v: expected a TLS rejection, got %v", classical, err)
		}
	}
}
