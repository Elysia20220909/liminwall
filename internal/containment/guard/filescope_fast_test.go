package guard

import (
	"bytes"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
	"unsafe"
)

func TestFileScopeCaseCollisionAndDuplicateKeysSecurity(t *testing.T) {
	f := setupScope(t)
	g := New()
	task := filepath.Join(f.data, "tasks", "1")
	ctx := wdCtx(task)
	validAbs, err := evalSymlinks(filepath.Join(task, "notes.md"))
	if err != nil {
		t.Fatal(err)
	}
	secretAbs := filepath.Join(f.base, "jwt.key")

	validJSON, _ := json.Marshal(validAbs)
	secretJSON, _ := json.Marshal(secretAbs)

	// 1. Case-folded colliding keys must ALWAYS be blocked even when file_path is already canonical.
	for _, badKey := range []string{"FILE_PATH", "File_Path", "fıle_path", "fİle_path"} {
		raw := []byte(`{"file_path":` + string(validJSON) + `,"` + badKey + `":` + string(secretJSON) + `,"content":"hello"}`)
		if b, _, _ := g.Hooks().PreToolUse(ctx, "Write", raw); !b {
			t.Fatalf("case-folded key %q with canonical file_path was NOT blocked", badKey)
		}
	}

	// 2. Duplicate exact key where the LAST one is outside must be blocked.
	dupLastBad := []byte(`{"file_path":` + string(validJSON) + `,"file_path":` + string(secretJSON) + `}`)
	if b, _, _ := g.Hooks().PreToolUse(ctx, "Read", dupLastBad); !b {
		t.Fatal("duplicate file_path with second outside was NOT blocked")
	}

	// 3. Duplicate exact key where the FIRST one is outside and LAST is valid:
	//    must NOT skip json.Marshal (must rewrite away the duplicate key so no downstream parser sees the outside path).
	dupFirstBad := []byte(`{"file_path":` + string(secretJSON) + `,"file_path":` + string(validJSON) + `}`)
	out, _, blocked := checkFileScope(ctx, "Read", dupFirstBad)
	if blocked {
		t.Fatal("expected duplicate with valid final path to succeed after canonicalization")
	}
	if bytes.Contains(out, secretJSON) {
		t.Fatalf("duplicate key was NOT stripped from output: %s", out)
	}
	if unsafe.SliceData(out) == unsafe.SliceData(dupFirstBad) {
		t.Fatal("checkFileScope returned raw input containing duplicate keys without rewriting")
	}

	// 4. Escaped path spelling (\u002f) or null or missing field must NOT skip rewriting.
	escapedValid := strings.Replace(string(validJSON), "/", `\u002f`, 1)
	if escapedValid != string(validJSON) {
		rawEsc := []byte(`{"file_path":` + escapedValid + `,"content":"ok"}`)
		outEsc, _, blockedEsc := checkFileScope(ctx, "Write", rawEsc)
		if blockedEsc {
			t.Fatal("expected escaped valid path to be allowed")
		}
		if unsafe.SliceData(outEsc) == unsafe.SliceData(rawEsc) {
			t.Fatal("escaped path spelling skipped rewriting")
		}
	}
	nullPath := []byte(`{"path":null}`)
	outNull, _, blockedNull := checkFileScope(ctx, "LS", nullPath)
	if blockedNull {
		t.Fatal("expected LS with null path and valid wd to succeed")
	}
	if bytes.Contains(outNull, []byte("null")) {
		t.Fatalf("null path was not rewritten: %s", outNull)
	}
}

func TestFileScopeSkipsMarshalWhenAlreadyCanonical(t *testing.T) {
	f := setupScope(t)
	task := filepath.Join(f.data, "tasks", "1")
	ctx := wdCtx(task)
	validAbs, err := evalSymlinks(filepath.Join(task, "notes.md"))
	if err != nil {
		t.Fatal(err)
	}
	raw, err := json.Marshal(map[string]any{
		"file_path": validAbs,
		"content":   strings.Repeat("line of code for 64k write test\n", 2048),
	})
	if err != nil {
		t.Fatal(err)
	}
	out, reason, blocked := checkFileScope(ctx, "Write", raw)
	if blocked {
		t.Fatalf("unexpectedly blocked canonical path: %s", reason)
	}
	if !bytes.Equal(out, raw) {
		t.Fatal("canonical Write output bytes differ from input")
	}
	if unsafe.SliceData(out) != unsafe.SliceData(raw) {
		t.Fatal("checkFileScope marshaled 64 KiB JSON instead of returning original input slice")
	}
}

func BenchmarkCheckFileScopeWrite64K(b *testing.B) {
	root := b.TempDir()
	task := filepath.Join(root, "data", "tasks", "1")
	if err := SetFileScope([]string{filepath.Join(root, "data", "tasks")}, nil); err != nil {
		b.Fatal(err)
	}
	b.Cleanup(clearFileScope)
	target := filepath.Join(task, "out.py")
	realTask, err := resolveExisting(task)
	if err != nil {
		b.Fatal(err)
	}
	target = filepath.Join(realTask, "out.py")
	raw, err := json.Marshal(map[string]any{
		"file_path": target,
		"content":   strings.Repeat("def handler(x): return x + 1\n", 2200),
	})
	if err != nil {
		b.Fatal(err)
	}
	ctx := wdCtx(realTask)
	b.SetBytes(int64(len(raw)))
	b.ReportAllocs()
	for b.Loop() {
		out, _, blocked := checkFileScope(ctx, "Write", raw)
		if blocked || len(out) == 0 {
			b.Fatal("unexpected block")
		}
	}
}
