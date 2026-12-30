package guard

import (
	"bytes"
	"context"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
	"unsafe"

	"github.com/Elysia20220909/liminwall/internal/containment/intercept"
	"github.com/Elysia20220909/liminwall/internal/core/db"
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

// jsonPaths returns a context for a task, and two paths written the way json.Marshal writes them:
// a file of the task, already in the form the guard would rewrite it to, and one out of scope.
func jsonPaths(t *testing.T) (ctx context.Context, inside, outside string) {
	t.Helper()
	f := setupScope(t)
	task := filepath.Join(f.data, "tasks", "1")
	real, err := evalSymlinks(filepath.Join(task, "notes.md"))
	if err != nil {
		t.Fatal(err)
	}
	in, _ := json.Marshal(real)
	out, _ := json.Marshal(filepath.Join(f.base, "jwt.key"))
	return wdCtx(task), string(in), string(out)
}

// Rules match the text of the input, so a call whose path needs no change must still be passed on
// as json.Marshal writes it. Each text here differs from that in one way.
func TestFileScopePassesOnRewrittenText(t *testing.T) {
	ctx, path, _ := jsonPaths(t)
	for _, tc := range []struct{ name, text, want string }{
		{"space after a colon", `{"content": "x","file_path":PATH}`, `{"content":"x","file_path":PATH}`},
		{"tab after a comma", "{\"content\":\"x\",\t\"file_path\":PATH}", `{"content":"x","file_path":PATH}`},
		{"line feed before the end", "{\"content\":\"x\",\"file_path\":PATH\n}", `{"content":"x","file_path":PATH}`},
		{"carriage return at the end", "{\"content\":\"x\",\"file_path\":PATH}\r", `{"content":"x","file_path":PATH}`},
		{"space at the start", ` {"content":"x","file_path":PATH}`, `{"content":"x","file_path":PATH}`},
		{"space in a nested value", `{"edits":[{"b":1, "a":2}],"file_path":PATH}`, `{"edits":[{"b":1,"a":2}],"file_path":PATH}`},
		{"keys out of order", `{"file_path":PATH,"content":"x"}`, `{"content":"x","file_path":PATH}`},
		{"case variants out of order", `{"content":"x","Content":"y","file_path":PATH}`, `{"Content":"y","content":"x","file_path":PATH}`},
		{"key given twice", `{"content":"x","content":"y","file_path":PATH}`, `{"content":"y","file_path":PATH}`},
		{"escape in a key", `{"c\u006fntent":"x","file_path":PATH}`, `{"content":"x","file_path":PATH}`},
		{"key that is not UTF-8", "{\"file_path\":PATH,\"\xff\":1}", "{\"file_path\":PATH,\"\ufffd\":1}"},
		{"less-than sign", `{"content":"a<b","file_path":PATH}`, `{"content":"a\u003cb","file_path":PATH}`},
		{"greater-than sign", `{"content":"a>b","file_path":PATH}`, `{"content":"a\u003eb","file_path":PATH}`},
		{"ampersand", `{"content":"a&b","file_path":PATH}`, `{"content":"a\u0026b","file_path":PATH}`},
		{"line separator", "{\"content\":\"a\u2028b\",\"file_path\":PATH}", `{"content":"a\u2028b","file_path":PATH}`},
		{"paragraph separator", "{\"content\":\"a\u2029b\",\"file_path\":PATH}", `{"content":"a\u2029b","file_path":PATH}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			text := strings.ReplaceAll(tc.text, "PATH", path)
			out, reason, blocked := checkFileScope(ctx, "Write", []byte(text))
			if blocked {
				t.Fatalf("blocked: %s", reason)
			}
			if got := strings.ReplaceAll(string(out), path, "PATH"); got != tc.want {
				t.Fatalf("passed on %q, want %q", got, tc.want)
			}
		})
	}
}

func TestFileScopeRefusesPathThatIsNotAString(t *testing.T) {
	ctx, path, _ := jsonPaths(t)
	for _, value := range []string{`[PATH]`, `{"x":PATH}`, `7`, `true`} {
		text := strings.ReplaceAll(`{"file_path":`+value+`}`, "PATH", path)
		if _, _, blocked := checkFileScope(ctx, "Read", []byte(text)); !blocked {
			t.Errorf("file_path given as %s was let through", value)
		}
	}
}

// Every call here must be blocked by a rule that decides on how the input is written.
func TestFileScopeRulesDecideOnRewrittenText(t *testing.T) {
	ctx, path, _ := jsonPaths(t)
	rule := func(action string, priority int, matchType, pattern string) db.InterceptRule {
		return db.InterceptRule{
			ID: int64(priority), Name: action, Enabled: true, Priority: priority,
			MatchTarget: "tool_input", MatchType: matchType, Pattern: pattern, Action: action,
		}
	}
	for _, tc := range []struct {
		name, tool, text string
		rules            []db.InterceptRule
	}{
		{
			"deny on an escaped character, regex", "Write",
			`{"content":"<script>","file_path":PATH}`,
			[]db.InterceptRule{rule("deny", 1, "regex", `\\u003cscript`)},
		},
		{
			"deny on an escaped character, string", "Write",
			`{"content":"a && rm -rf b","file_path":PATH}`,
			[]db.InterceptRule{rule("deny", 1, "string", `\u0026\u0026 rm`)},
		},
		{
			"deny on neighbouring arguments of an edit", "MultiEdit",
			`{"edits":[{"old_string": "key", "new_string": "x"}],"file_path":PATH}`,
			[]db.InterceptRule{rule("deny", 1, "regex", `"old_string":"key","new_string"`)},
		},
		{
			"allow that wants the path first", "Write",
			`{"file_path":PATH,"content":"secret"}`,
			[]db.InterceptRule{rule("allow", 2, "regex", `^\{"file_path"`), rule("deny", 1, "string", "secret")},
		},
		{
			"allow that wants a space", "Write",
			`{"content": "secret","file_path":PATH}`,
			[]db.InterceptRule{rule("allow", 2, "string", `"content": `), rule("deny", 1, "string", "secret")},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			g := NewWithInterceptor(intercept.New(newPBTInterceptDB(t, &pbtInterceptStore{rules: tc.rules})))
			text := strings.ReplaceAll(tc.text, "PATH", path)
			if blocked, _, _ := g.Hooks().PreToolUse(ctx, tc.tool, []byte(text)); !blocked {
				t.Fatal("not blocked")
			}
		})
	}
}

// The tool resolves escapes in keys, ignores their case and takes the last match. So a path that was
// judged is not enough: another key that means the same argument must not bring in a second one.
func TestFileScopeRefusesSecondPathKey(t *testing.T) {
	ctx, inside, outside := jsonPaths(t)
	for _, tc := range []struct{ name, text string }{
		{"escaped letter", `{"file_path":IN,"fil\u0065_path":OUT}`},
		{"escaped first letter", `{"file_path":IN,"\u0066ile_path":OUT}`},
		{"escaped underscore", `{"file_path":IN,"file\u005fpath":OUT}`},
		{"escaped capital", `{"file_path":IN,"FIL\u0045_path":OUT}`},
		{"capitals, keys in order", `{"FILE_PATH":OUT,"file_path":IN}`},
		{"dotless i, keys in order", `{"file_path":IN,"fıle_path":OUT}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			text := strings.NewReplacer("IN", inside, "OUT", outside).Replace(tc.text)
			if out, _, blocked := checkFileScope(ctx, "Read", []byte(text)); !blocked {
				used, err := toolSidePath("file_path", out)
				t.Fatalf("let through, and the tool opens %q (%v)", used, err)
			}
		})
	}
}
