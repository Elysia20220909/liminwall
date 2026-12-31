//go:build windows

package guard

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/windows"
)

func plantJunction(t *testing.T, target, link string) {
	t.Helper()
	out, err := exec.Command("cmd.exe", "/d", "/c", "mklink", "/j", link, target).CombinedOutput()
	if err != nil {
		t.Fatalf("mklink /j %s -> %s: %v (%s)", link, target, err, out)
	}
}

// Windows では、Go 標準の filepath.EvalSymlinks がディレクトリジャンクション（ModeIrregular）を
// たどらず、そのまま内側のパスとして返すことがある。ジャンクションで範囲の外へ出る操作は、
// LS を含めてすべて断らなければならない。
func TestFileScopeBlocksDirectoryJunctionOut(t *testing.T) {
	f := setupScope(t)
	g := New()
	task := filepath.Join(f.data, "tasks", "1")
	ctx := wdCtx(task)
	plantJunction(t, filepath.Join(f.data, "traffic"), filepath.Join(task, "trafficdir"))

	for _, c := range []struct {
		tool  string
		input map[string]any
	}{
		{"LS", map[string]any{"path": "trafficdir"}},
		{"Read", map[string]any{"file_path": filepath.Join("trafficdir", "outside.txt")}},
		{"Write", map[string]any{"file_path": filepath.Join("trafficdir", "new.txt"), "content": "x"}},
	} {
		if b, _, _ := preFile(t, g, ctx, c.tool, c.input); !b {
			t.Errorf("%s %v: a directory junction pointing outside must be refused", c.tool, c.input)
		}
	}
}

// 先が存在しないディレクトリジャンクション（dangling junction）への書き込みも断る。
func TestFileScopeBlocksDanglingDirectoryJunction(t *testing.T) {
	f := setupScope(t)
	g := New()
	task := filepath.Join(f.data, "tasks", "1")
	ctx := wdCtx(task)
	plantJunction(t, filepath.Join(f.base, "planted-dir"), filepath.Join(task, "dangling"))

	for _, p := range []string{"dangling", filepath.Join("dangling", "new.txt")} {
		if b, _, _ := preFile(t, g, ctx, "Write", map[string]any{"file_path": p, "content": "x"}); !b {
			t.Errorf("Write %s: a dangling directory junction must be refused", p)
		}
	}
}

// Windows は、開く前にパスを整える。整えると変わる親フォルダーの先でも、リンクで範囲の外へ
// 出る操作はすべて断る。
func TestFileScopeBlocksLinksBehindUnsettledFolders(t *testing.T) {
	f := setupScope(t)
	g := New()
	task := filepath.Join(f.data, "tasks", "1")
	ctx := wdCtx(task)
	plantJunction(t, filepath.Join(f.data, "traffic"), filepath.Join(task, "out"))
	plantJunction(t, filepath.Join(f.base, "planted-dir"), filepath.Join(task, "dangling"))

	folders := []string{`..\1 `, filepath.Join(f.data, "tasks ", "1")}
	for _, tail := range []string{" ", "  ", "..", "...", " .", ". ", `\...`, `\ `} {
		folders = append(folders, task+tail)
	}
	for _, folder := range folders {
		for _, c := range []struct{ tool, field, rest string }{
			{"LS", "path", `\out`},
			{"Read", "file_path", `\out\outside.txt`},
			{"Write", "file_path", `\out\new\file.txt`},
			{"Write", "file_path", `\dangling\new.txt`},
		} {
			if b, _, got := preFile(t, g, ctx, c.tool, map[string]any{c.field: folder + c.rest}); !b {
				t.Errorf("%s %q: a link pointing outside must be refused; the tool gets %s", c.tool, folder+c.rest, got)
			}
		}
	}
}

// リンクや短い名前をたどって得た実際の名前も、整えると変わるなら道具に渡さない。
func TestFileScopeBlocksUnsettledRealNames(t *testing.T) {
	f := setupScope(t)
	g := New()
	task := filepath.Join(f.data, "tasks", "1")
	ctx := wdCtx(task)
	for i, tail := range []string{" ", ".", ".."} {
		plain := filepath.Join(task, fmt.Sprintf("a long folder name %d", i))
		plantJunction(t, filepath.Join(f.data, "traffic"), plain)
		real := `\\?\` + plain + tail
		if err := os.Mkdir(real, 0o755); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = os.Remove(real) })
		short := shortName(t, real)
		for _, c := range []struct{ tool, field, rest string }{
			{"LS", "path", ""},
			{"Write", "file_path", `\new.txt`},
		} {
			if b, _, got := preFile(t, g, ctx, c.tool, map[string]any{c.field: short + c.rest}); !b {
				t.Errorf("%s %q in %q: must be refused; the tool gets %s", c.tool, c.rest, plain+tail, got)
			}
		}
	}
}

// shortName は、p の短い名前（8.3 形式）を返す。ボリュームが短い名前を作らなければ、試験を飛ばす。
func shortName(t *testing.T, p string) string {
	t.Helper()
	p16, err := windows.UTF16PtrFromString(p)
	if err != nil {
		t.Fatal(err)
	}
	buf := make([]uint16, windows.MAX_LONG_PATH)
	n, err := windows.GetShortPathName(p16, &buf[0], uint32(len(buf)))
	if err != nil {
		t.Fatalf("GetShortPathName(%q): %v", p, err)
	}
	short := strings.TrimPrefix(windows.UTF16ToString(buf[:n]), `\\?\`)
	if !strings.Contains(filepath.Base(short), "~") {
		t.Skipf("no 8.3 names on this volume: %q", short)
	}
	return short
}

// 整えれば済む書き方と、ふつうの名前は、これまでどおり通す。道具には、整えたあとの名前を渡す。
func TestFileScopePinsTheSettledName(t *testing.T) {
	f := setupScope(t)
	g := New()
	task := filepath.Join(f.data, "tasks", "1")
	plantJunction(t, filepath.Join(f.data, "sessions"), filepath.Join(task, "in"))
	realData, err := evalSymlinks(f.data)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct{ in, want string }{
		{`notes.md `, `tasks\1\notes.md`}, // すでにあるファイル
		{`new.md. `, `tasks\1\new.md`},    // これから作るファイル
		{`v1.\new.md`, `tasks\1\v1\new.md`},
		{`.config\a b\報告 1.0.md`, `tasks\1\.config\a b\報告 1.0.md`},
		{`in\new.md`, `sessions\new.md`},
	} {
		b, msg, updated := preFile(t, g, wdCtx(task), "Write", map[string]any{"file_path": c.in})
		if b {
			t.Errorf("Write %q: want allowed, blocked: %s", c.in, msg)
			continue
		}
		got, err := toolSidePath("file_path", updated)
		if want := filepath.Join(realData, c.want); err != nil || got != want {
			t.Errorf("Write %q: the tool gets %q (%v), want %q", c.in, got, err, want)
		}
	}
}

// デバイス名前空間（\\.\...、\\?\...）や DOS デバイス名（NUL 等）は、通常のディスク上の
// ファイルとして解決してはならない。
func TestResolveExistingRefusesDevicePaths(t *testing.T) {
	dir := t.TempDir()
	for _, p := range []string{
		`\\.\NUL`,
		`\\.\pipe\liminwall-filescope-test`,
		`\\?\` + dir,
		filepath.Join(dir, "NUL"),
	} {
		if got, err := resolveExisting(p); err == nil {
			t.Errorf("resolveExisting(%q) = %q, want error", p, got)
		}
	}
}

// C:\Windows\Temp のように親フォルダーの一覧取得（FILE_LIST_DIRECTORY）が拒否されている
// 経路の下でも、SetFileScope とファイルの道具の判定が Access is denied で失敗してはならない。
func TestSetFileScopeWorksUnderTraverseOnlyAncestor(t *testing.T) {
	u, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		t.Fatalf("GetTokenUser: %v", err)
	}
	sid := "*" + u.User.Sid.String()

	parent := filepath.Join(t.TempDir(), "unlistable")
	data := filepath.Join(parent, "data")
	skills := filepath.Join(parent, "skills")
	task := filepath.Join(data, "tasks", "1")
	if err := os.MkdirAll(task, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(skills, 0o755); err != nil {
		t.Fatal(err)
	}
	note := filepath.Join(task, "notes.md")
	if err := os.WriteFile(note, []byte("ok"), 0o600); err != nil {
		t.Fatal(err)
	}

	// parent 自身だけ一覧取得（RD）を拒否し、子フォルダーへは継承させない（C:\Windows\Temp と同じ）。
	if out, err := exec.Command("icacls", parent, "/deny", sid+":(RD)").CombinedOutput(); err != nil {
		t.Fatalf("icacls /deny: %v (%s)", err, out)
	}
	t.Cleanup(func() {
		if out, err := exec.Command("icacls", parent, "/remove:d", sid).CombinedOutput(); err != nil {
			t.Errorf("restore test directory ACL: %v (%s)", err, out)
		}
	})

	if _, err := os.ReadDir(parent); !os.IsPermission(err) {
		t.Fatalf("expected parent listing to be denied, got %v", err)
	}
	if err := SetFileScope([]string{filepath.Join(data, "tasks")}, []string{skills}); err != nil {
		t.Fatalf("SetFileScope under traverse-only ancestor: %v", err)
	}
	t.Cleanup(clearFileScope)

	g := New()
	if b, msg, _ := preFile(t, g, wdCtx(task), "Read", map[string]any{"file_path": "notes.md"}); b {
		t.Errorf("Read inside scope under traverse-only ancestor was blocked: %s", msg)
	}
	if b, _, _ := preFile(t, g, wdCtx(task), "Read", map[string]any{"file_path": filepath.Join(data, "outside.txt")}); !b {
		t.Error("Read outside scope under traverse-only ancestor must still be blocked")
	}
}
