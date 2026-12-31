package traffic

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestFailedOpenClosesTheIndex: the caller goes on without a traffic store, so
// nothing else could close the index any more.
func TestFailedOpenClosesTheIndex(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "_ca"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "_ca", "mitmproxy-ca.pem"), []byte("damaged"), 0o600); err != nil {
		t.Fatal(err)
	}
	if tr, err := Open(dir, "127.0.0.1:0"); err == nil {
		tr.Close()
		t.Fatal("Open accepted a damaged CA file")
	}
	// SQLite removes the write-ahead log when the last connection closes.
	if _, err := os.Stat(filepath.Join(dir, "_index", "index.sqlite-wal")); !os.IsNotExist(err) {
		t.Fatalf("the index is still open after Open failed (stat of its write-ahead log: %v)", err)
	}
}

// TestOpenRemovesOnlyUnfinishedBlobs: a crash in the middle of a write leaves an
// unfinished file behind. Open removes that, and nothing it did not write itself.
func TestOpenRemovesOnlyUnfinishedBlobs(t *testing.T) {
	tr, dir := openTraffic(t)
	body, hash := spilledBody("unfinished")
	write := writeBlobData
	t.Cleanup(func() { writeBlobData = write })
	var unfinished string
	writeBlobData = func(f *os.File, b []byte) (int, error) {
		unfinished = f.Name()
		return write(f, b)
	}
	tr.record(newFlow("crash.example.test", "GET", "/", nil, body, withRespType("text/plain")))
	if err := tr.Close(); err != nil {
		t.Fatal(err)
	}
	tmp, name := filepath.Split(unfinished)
	random, ok := strings.CutSuffix(strings.TrimPrefix(name, hash+"."), ".part")
	if !ok {
		t.Fatalf("the body was written straight to its final place, %s", unfinished)
	}

	files := map[string]bool{ // path -> survives; one that ends in a slash is a directory
		unfinished: false,
		filepath.Join(dir, "_blobs", "sha256", hash[:2], hash+".bin"): true, // the finished one
		filepath.Join(dir, "_blobs", "sha256", hash[:2], name):        true, // the same name elsewhere
		tmp + "notes.txt":                         true,
		tmp + hash + ".bin":                       true,
		tmp + hash + ".part":                      true,
		tmp + hash + "." + random:                 true,
		tmp + "x" + name:                          true,
		tmp + name + ".bak":                       true,
		tmp + hash[1:] + "." + random + ".part":   true,
		tmp + hash + "." + random[1:] + "A.part/": true,
	}
	for path := range files {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if strings.HasSuffix(path, "/") {
			continue
		}
		if err := os.WriteFile(path, []byte("content"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	reopened, err := Open(dir, "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	for path, survives := range files {
		if _, err := os.Stat(path); (err == nil) != survives {
			t.Errorf("%s: survives=%v, want %v (stat: %v)", path, err == nil, survives, err)
		}
	}
}
