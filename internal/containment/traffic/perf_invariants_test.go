package traffic

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"math/rand/v2"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// TestRecordImmediateVisibilityAcrossAllReaders guards the flush-barrier
// invariant: every reader, exporter, evidence reader, and direct DB() caller
// immediately observes records written by record() with zero loss.
func TestRecordImmediateVisibilityAcrossAllReaders(t *testing.T) {
	tr, _ := openTraffic(t)
	big := bytes.Repeat([]byte("large-payload-line-0123456789abcdef\n"), maxInlineBody/36+50)

	tr.record(newFlow("vis.example.test", "POST", "/api/42", []byte(`{"k":"v"}`), []byte(`{"ok":true}`)))
	tr.record(newFlow("vis.example.test", "GET", "/dump", nil, big, withRespType("text/plain")))

	if cnt, err := tr.Count(); err != nil || cnt != 2 {
		t.Fatalf("Count() = (%d, %v), want (2, nil)", cnt, err)
	}
	hosts, err := tr.Hosts()
	if err != nil || len(hosts) != 1 || hosts[0].Host != "vis.example.test" || hosts[0].Count != 2 {
		t.Fatalf("Hosts() = (%+v, %v), want vis.example.test/2", hosts, err)
	}
	metas, err := tr.Search("vis.example.test", 0, 10)
	if err != nil || len(metas) != 2 {
		t.Fatalf("Search() = (%d rows, %v), want 2", len(metas), err)
	}
	rows, total, err := tr.Page(PageQuery{Host: "vis.example.test", RespMin: -1, RespMax: -1}, 0, 10)
	if err != nil || total != 2 || len(rows) != 2 {
		t.Fatalf("Page() = (%d rows, total=%d, err=%v), want 2/2", len(rows), total, err)
	}
	for _, m := range metas {
		req, resp, err := tr.Get(m.ID)
		if err != nil || req == "" || resp == "" {
			t.Fatalf("Get(%s) failed: err=%v reqLen=%d respLen=%d", m.ID, err, len(req), len(resp))
		}
	}

	// ReadEvidence must stream both inline and spilled bodies intact.
	var seen int
	err = tr.ReadEvidence(context.Background(), []string{metas[0].ID, metas[1].ID}, func(e EvidenceExchange) error {
		seen++
		if _, err := io.ReadAll(e.Request); err != nil {
			return err
		}
		got, err := io.ReadAll(e.Response)
		if err != nil {
			return err
		}
		if int64(len(got)) != e.RespLen {
			return fmt.Errorf("id %s: resp len %d != %d", e.ID, len(got), e.RespLen)
		}
		return nil
	})
	if err != nil || seen != 2 {
		t.Fatalf("ReadEvidence seen=%d err=%v, want 2/nil", seen, err)
	}

	// ExportHosts must include both rows and the spilled blob.
	exportDir := filepath.Join(t.TempDir(), "export")
	exported, err := tr.ExportHosts([]string{"vis.example.test"}, exportDir)
	if err != nil || exported != 2 {
		t.Fatalf("ExportHosts = (%d, %v), want (2, nil)", exported, err)
	}
}

// TestRecordConcurrentSpillAndGCBlobs verifies that in-flight spilled blobs
// written outside wmu are never deleted by a concurrent DeleteHost + gcBlobs.
func TestRecordConcurrentSpillAndGCBlobs(t *testing.T) {
	tr, _ := openTraffic(t)
	var wg sync.WaitGroup

	// Continuously record unique >256KiB bodies to a "keep" host while another
	// goroutine repeatedly records & deletes a "churn" host triggering gcBlobs.
	const keepCount = 16
	wg.Go(func() {
		for i := range keepCount {
			prefix := fmt.Sprintf("keep-unique-blob-%04d:", i)
			body := append([]byte(prefix), bytes.Repeat([]byte("K"), maxInlineBody+512)...)
			tr.record(newFlow("keep.example.test", "GET", fmt.Sprintf("/keep/%d", i), nil, body, withRespType("application/octet-stream")))
		}
	})
	wg.Go(func() {
		for i := range 8 {
			prefix := fmt.Sprintf("churn-blob-%04d:", i)
			body := append([]byte(prefix), bytes.Repeat([]byte("C"), maxInlineBody+512)...)
			tr.record(newFlow("churn.example.test", "GET", fmt.Sprintf("/churn/%d", i), nil, body, withRespType("application/octet-stream")))
			if _, err := tr.DeleteHost("churn.example.test"); err != nil {
				t.Errorf("DeleteHost(churn): %v", err)
			}
		}
	})
	wg.Go(func() {
		for i := range 6 {
			dir := filepath.Join(t.TempDir(), fmt.Sprintf("exp-%d", i))
			if _, err := tr.ExportHosts([]string{"keep.example.test"}, dir); err != nil {
				t.Errorf("ExportHosts(keep): %v", err)
			}
		}
	})
	wg.Wait()

	// Every kept exchange and its spilled blob must remain intact and readable.
	rows, err := tr.Search("keep.example.test", 0, 100)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != keepCount {
		t.Fatalf("keep rows = %d, want %d", len(rows), keepCount)
	}
	ids := make([]string, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	if err := tr.ReadEvidence(context.Background(), ids, func(e EvidenceExchange) error {
		if e.RespHash == "" {
			return fmt.Errorf("exchange %s lost resp blob hash", e.ID)
		}
		got, err := io.ReadAll(e.Response)
		if err != nil {
			return err
		}
		if int64(len(got)) != e.RespLen {
			return fmt.Errorf("exchange %s blob len %d != %d", e.ID, len(got), e.RespLen)
		}
		return nil
	}); err != nil {
		t.Fatalf("in-flight blob lost under concurrent GC: %v", err)
	}
}

// TestPageTotalAccuracyAcrossOffsets guards COUNT(*) OVER() pagination:
// total must stay exact even when page*size >= total (empty page past the end)
// and when the filter matches zero rows.
func TestPageTotalAccuracyAcrossOffsets(t *testing.T) {
	tr, _ := openTraffic(t)
	for i := range 5 {
		tr.record(newFlow("page.example.test", "GET", fmt.Sprintf("/items/%d", i), nil,
			[]byte(fmt.Sprintf(`{"marker":"page-match-%d"}`, i))))
	}
	tr.record(newFlow("other.example.test", "POST", "/other", nil, []byte(`{"other":true}`)))

	q := PageQuery{Host: "page.example.test", RespMin: -1, RespMax: -1}
	cases := []struct {
		name      string
		query     PageQuery
		page      int
		size      int
		wantRows  int
		wantTotal int
	}{
		{"first page", q, 0, 2, 2, 5},
		{"middle page", q, 1, 2, 2, 5},
		{"last partial page", q, 2, 2, 1, 5},
		{"offset equals total", q, 1, 5, 0, 5},
		{"offset exceeds total", q, 3, 2, 0, 5},
		{"far offset", q, 10, 100, 0, 5},
		{"no matches page 0", PageQuery{Host: "missing.test", RespMin: -1, RespMax: -1}, 0, 10, 0, 0},
		{"no matches page 2", PageQuery{Host: "missing.test", RespMin: -1, RespMax: -1}, 2, 10, 0, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rows, total, err := tr.Page(tc.query, tc.page, tc.size)
			if err != nil {
				t.Fatalf("Page error: %v", err)
			}
			if len(rows) != tc.wantRows || total != tc.wantTotal {
				t.Fatalf("Page(%s) = (len=%d, total=%d), want (%d, %d)", tc.name, len(rows), total, tc.wantRows, tc.wantTotal)
			}
		})
	}
	if tr.fts {
		rows, total, err := tr.Page(PageQuery{Body: "page-match-", RespMin: -1, RespMax: -1}, 3, 2)
		if err != nil || len(rows) != 0 || total != 5 {
			t.Fatalf("FTS Page past end = (len=%d, total=%d, err=%v), want (0, 5, nil)", len(rows), total, err)
		}
	}
}

// TestExportHostsInlineSpillAndLegacy verifies the single-query LEFT JOIN
// ExportHosts handles inline rows, spilled blobs, and legacy .http rows.
func TestExportHostsInlineSpillAndLegacy(t *testing.T) {
	tr, dir := openTraffic(t)
	const host = "mix.example.test"
	big := bytes.Repeat([]byte("spill-export-content\n"), maxInlineBody/21+20)
	tr.record(newFlow(host, "POST", "/inline", []byte("req-inline"), []byte("resp-inline")))
	tr.record(newFlow(host, "GET", "/spill", nil, big, withRespType("text/plain")))

	// Add a legacy exchange without an exchange_bodies row.
	legacyRel := filepath.Join(host, "GET", "legacy-1")
	legacyDir := filepath.Join(dir, legacyRel)
	if err := os.MkdirAll(legacyDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacyDir, "request.http"), []byte("GET /old HTTP/1.1\nHost: mix.example.test\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacyDir, "response.http"), []byte("HTTP 200\n\nold-body"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := tr.DB().Exec(`INSERT INTO exchanges(id,ts,host,method,url_template,url,status,content_type,req_len,resp_len,path)
VALUES('legacy-1',1,?,'GET','/old','http://mix.example.test/old',200,'text/plain',0,8,?)`, host, legacyRel); err != nil {
		t.Fatal(err)
	}

	outDir := filepath.Join(t.TempDir(), "archive")
	n, err := tr.ExportHosts([]string{host}, outDir)
	if err != nil || n != 3 {
		t.Fatalf("ExportHosts = (%d, %v), want (3, nil)", n, err)
	}

	// Restore into a fresh Traffic store and verify all 3 exchanges + blob survive.
	tr2, _ := openTraffic(t)
	imported, err := tr2.ImportArchive(outDir)
	if err != nil || imported != 3 {
		t.Fatalf("ImportArchive = (%d, %v), want (3, nil)", imported, err)
	}
	req, resp, err := tr2.Get("legacy-1")
	if err != nil || !strings.Contains(req, "GET /old") || !strings.Contains(resp, "old-body") {
		t.Fatalf("restored legacy Get = (%q, %q, %v)", req, resp, err)
	}
}

// TestAuthorizeAlwaysStripsProxyAuthorizationAndNeverCachesDNS guards both
// security invariants across connect_gate.go and socks.go.
func TestAuthorizeAlwaysStripsProxyAuthorizationAndNeverCachesDNS(t *testing.T) {
	tr := &Traffic{addr: "127.0.0.1:8788", proxyKey: []byte("test-key-32-bytes-0123456789abcd")}
	tr.SetConnectGate(func(int64, string) error { return nil })
	_, sandbox, _ := net.ParseCIDR("172.31.255.0/24")
	tr.SetSandboxNet(sandbox)
	stubServerNetworks(t, func() ([]*net.IPNet, error) { return []*net.IPNet{sandbox}, nil })

	var dnsCalls atomic.Int32
	origLookup := lookupIP
	t.Cleanup(func() { lookupIP = origLookup })
	lookupIP = func(ctx context.Context, host string) ([]net.IPAddr, error) {
		n := dnsCalls.Add(1)
		if n == 1 {
			return []net.IPAddr{{IP: net.IPv4(198, 18, 0, 10)}}, nil
		}
		// Simulate DNS rebinding to loopback on the second resolution.
		return []net.IPAddr{{IP: net.IPv4(127, 0, 0, 1)}}, nil
	}

	u, _ := url.Parse(tr.TaskProxyAddr(9))
	pw, _ := u.User.Password()
	makeReq := func(target, auth string) *http.Request {
		req := httptest.NewRequest(http.MethodGet, target, nil)
		req.RemoteAddr = "172.31.255.10:50000"
		if auth != "" {
			req.Header.Set("Proxy-Authorization", auth)
		}
		return req
	}
	goodReq := makeReq("http://rebind.example.test/", "")
	goodReq.SetBasicAuth(u.User.Username(), pw)
	goodAuth := goodReq.Header.Get("Authorization")

	// First request resolves to 198.18.0.10 -> allowed; Proxy-Authorization stripped.
	req1 := makeReq("http://rebind.example.test/", goodAuth)
	rec1 := httptest.NewRecorder()
	if ok, err := tr.authorize(rec1, req1); !ok || err != nil {
		t.Fatalf("first authorize = (%v, %v), want (true, nil)", ok, err)
	}
	if req1.Header.Get("Proxy-Authorization") != "" {
		t.Fatal("Proxy-Authorization leaked on allowed request")
	}

	// Second immediate request to the SAME host MUST re-resolve DNS (no DNS cache)
	// and therefore catch the rebind to 127.0.0.1!
	req2 := makeReq("http://rebind.example.test/", goodAuth)
	rec2 := httptest.NewRecorder()
	if ok, _ := tr.authorize(rec2, req2); ok || rec2.Code != http.StatusForbidden {
		t.Fatalf("rebound second authorize = (%v, %d), want (false, 403)", ok, rec2.Code)
	}
	if req2.Header.Get("Proxy-Authorization") != "" {
		t.Fatal("Proxy-Authorization leaked on refused request")
	}
	if dnsCalls.Load() != 2 {
		t.Fatalf("DNS lookups = %d, want 2 (DNS must never be cached)", dnsCalls.Load())
	}
}

// TestParseBasicAuthDifferentialPBT verifies parseBasicAuth matches
// net/http.Request.BasicAuth across edge cases and random inputs.
func TestParseBasicAuthDifferentialPBT(t *testing.T) {
	rng := rand.New(rand.NewPCG(9001, 1337))
	prefixes := []string{"Basic ", "basic ", "BASIC ", "BaSiC ", "Basic", "Digest ", "Bearer ", "", " Basic "}
	samples := []string{
		"",
		"Basic ",
		"Basic " + base64.StdEncoding.EncodeToString([]byte("user:pass")),
		"basic " + base64.StdEncoding.EncodeToString([]byte("user:pa:ss:word")),
		"BASIC " + base64.StdEncoding.EncodeToString([]byte(":onlypass")),
		"Basic " + base64.StdEncoding.EncodeToString([]byte("onlyuser:")),
		"Basic " + base64.StdEncoding.EncodeToString([]byte("nocolon")),
		"Basic !!!invalid-base64!!!",
		"Digest username=foo",
	}
	const alpha = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:_-!@#$%^&*() "
	for range 400 {
		prefix := prefixes[rng.IntN(len(prefixes))]
		n := rng.IntN(32)
		raw := make([]byte, n)
		for i := range raw {
			raw[i] = alpha[rng.IntN(len(alpha))]
		}
		if rng.IntN(3) == 0 {
			samples = append(samples, prefix+string(raw))
		} else {
			samples = append(samples, prefix+base64.StdEncoding.EncodeToString(raw))
		}
	}
	for _, h := range samples {
		wantU, wantP, wantOK := (&http.Request{Header: http.Header{"Authorization": {h}}}).BasicAuth()
		gotU, gotP, gotOK := parseBasicAuth(h)
		if gotU != wantU || gotP != wantP || gotOK != wantOK {
			t.Fatalf("parseBasicAuth(%q) = (%q,%q,%v), want (%q,%q,%v)", h, gotU, gotP, gotOK, wantU, wantP, wantOK)
		}
	}
}

// TestInterfaceNetworksCacheTTLAndFailClosed verifies the 1s interfaceNetworks
// TTL cache hits within TTL, refreshes after TTL, and never caches errors or
// empty results (always failing closed).
func TestInterfaceNetworksCacheTTLAndFailClosed(t *testing.T) {
	origAddrs := interfaceAddrs
	origNow := ifNetsNow
	origServerNets := serverNetworks
	t.Cleanup(func() {
		interfaceAddrs = origAddrs
		ifNetsNow = origNow
		serverNetworks = origServerNets
		resetInterfaceNetworksCache()
	})
	serverNetworks = interfaceNetworks
	resetInterfaceNetworksCache()

	_, netA, _ := net.ParseCIDR("10.10.0.0/16")
	_, netB, _ := net.ParseCIDR("10.20.0.0/16")

	now := time.Date(2026, 12, 27, 12, 0, 0, 0, time.UTC)
	var mu sync.Mutex
	var calls atomic.Int32
	var curAddrs []net.Addr = []net.Addr{netA}
	var curErr error

	ifNetsNow = func() time.Time {
		mu.Lock()
		defer mu.Unlock()
		return now
	}
	interfaceAddrs = func() ([]net.Addr, error) {
		calls.Add(1)
		mu.Lock()
		defer mu.Unlock()
		return curAddrs, curErr
	}

	// First call populates cache; second call within 1s hits cache.
	if n, err := serverNetworkOf(net.ParseIP("10.10.1.2")); err != nil || n == nil {
		t.Fatalf("initial serverNetworkOf = (%v, %v), want netA", n, err)
	}
	mu.Lock()
	now = now.Add(500 * time.Millisecond)
	curAddrs = []net.Addr{netA, netB}
	mu.Unlock()
	if n, err := serverNetworkOf(net.ParseIP("10.10.1.2")); err != nil || n == nil {
		t.Fatalf("cached serverNetworkOf = (%v, %v), want netA", n, err)
	}
	if calls.Load() != 1 {
		t.Fatalf("interfaceAddrs called %d times within TTL, want 1", calls.Load())
	}

	// Advance past 1s TTL -> refreshes and picks up netB.
	mu.Lock()
	now = now.Add(600 * time.Millisecond)
	mu.Unlock()
	if n, err := serverNetworkOf(net.ParseIP("10.20.1.2")); err != nil || n == nil {
		t.Fatalf("refreshed serverNetworkOf(10.20.1.2) = (%v, %v), want netB", n, err)
	}
	if calls.Load() != 2 {
		t.Fatalf("interfaceAddrs called %d times after TTL, want 2", calls.Load())
	}

	// After TTL expires, an error MUST fail closed immediately and MUST NOT be cached.
	mu.Lock()
	now = now.Add(2 * time.Second)
	curErr = errors.New("netlink unavailable")
	mu.Unlock()
	if _, err := serverNetworkOf(net.ParseIP("198.18.0.1")); err == nil {
		t.Fatal("expected fail-closed error when interfaceAddrs fails")
	}
	if calls.Load() != 3 {
		t.Fatalf("calls = %d, want 3", calls.Load())
	}
	// Immediate retry (same timestamp) MUST re-probe instead of returning cached error.
	mu.Lock()
	curErr = nil
	curAddrs = nil // empty -> also fail closed and not cached
	mu.Unlock()
	if _, err := serverNetworkOf(net.ParseIP("198.18.0.1")); err == nil {
		t.Fatal("expected fail-closed error when interfaceAddrs returns empty")
	}
	if calls.Load() != 4 {
		t.Fatalf("calls = %d, want 4 (errors must not be cached)", calls.Load())
	}
	// Immediate retry after empty MUST re-probe and recover once interfaces exist.
	mu.Lock()
	curAddrs = []net.Addr{netA}
	mu.Unlock()
	if n, err := serverNetworkOf(net.ParseIP("198.18.0.1")); err != nil || n != nil {
		t.Fatalf("recovered serverNetworkOf(198.18.0.1) = (%v, %v), want (nil, nil)", n, err)
	}
	if calls.Load() != 5 {
		t.Fatalf("calls = %d, want 5 (empty result must not be cached)", calls.Load())
	}
}

// TestRecordDeferredFTSSurvivesRestart verifies that exchanges recorded without
// triggering an FTS search before Close() are durably tracked in fts_pending
// and become searchable immediately after reopening the Traffic store.
func TestRecordDeferredFTSSurvivesRestart(t *testing.T) {
	dir := t.TempDir()
	tr1, err := Open(dir, "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	if !tr1.fts {
		tr1.Close()
		t.Skip("FTS5 unavailable")
	}
	const host = "restart.example.test"
	const spillMarker = "RESTART_SPILL_SECRET_999"
	const binMarker = "RESTART_BIN_SECRET_888"

	tr1.record(newFlow(host, "POST", "/inline", []byte(`{"req":"restart-req-needle"}`), []byte(`{"resp":"中文重启检索"}`)))
	bigText := append(bytes.Repeat([]byte("-- dump line\n"), maxInlineBody/13+500), []byte(spillMarker)...)
	tr1.record(newFlow(host, "GET", "/dump.sql", nil, bigText, withRespType("application/sql")))
	bigBin := append([]byte{0x89, 0x50, 0x4e, 0x47, 0x00}, append(bytes.Repeat([]byte("X"), maxInlineBody), []byte(binMarker)...)...)
	tr1.record(newFlow(host, "GET", "/img.png", nil, bigBin, withRespType("image/png")))

	// Close WITHOUT ever running an FTS query on tr1.
	if err := tr1.Close(); err != nil {
		t.Fatal(err)
	}

	// Reopen and search immediately: deferred FTS rows must materialize losslessly.
	tr2, err := Open(dir, "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer tr2.Close()

	for _, needle := range []string{"restart-req-needle", "中文重启检索", spillMarker} {
		rows, err := tr2.query(host, "", needle, 0, 10)
		if err != nil {
			t.Fatalf("query(%q) after restart: %v", needle, err)
		}
		if len(rows) != 1 {
			t.Fatalf("query(%q) after restart = %d rows, want 1", needle, len(rows))
		}
	}
	if rows, err := tr2.query(host, "", binMarker, 0, 10); err != nil || len(rows) != 0 {
		t.Fatalf("binary body leaked into FTS after restart: rows=%d err=%v", len(rows), err)
	}
}
