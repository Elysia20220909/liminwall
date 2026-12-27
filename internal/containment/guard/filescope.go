package guard

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"
	"unsafe"

	"github.com/Elysia20220909/liminwall/internal/containment/intercept"
)

// ファイルの道具の範囲（RFC 0004 の 3c）。ランナーを使う構成では、コマンドはランナーで
// 動くが、ファイルの道具はサーバーのプロセスの中で動く。そこで、ファイルの道具が触れる
// 場所を、ランナーに見せている場所と同じ程度に限る。サーバーの秘密（JWT の鍵、CA の
// 秘密鍵、設定ファイル、/proc/self/environ）は、範囲の外になる。
//
// 範囲は起動のときに一度だけ設定する（SetFileScope）。設定しなければ、今までどおり
// どこでも触れる。

// fileTools は、範囲を当てはめるファイルの道具と、パスを持つ引数の名前である。
// 書き込む道具は、読み書きの範囲だけに触れられる。
var fileTools = map[string]struct {
	field string
	write bool
}{
	"Read":      {"file_path", false},
	"Write":     {"file_path", true},
	"Edit":      {"file_path", true},
	"MultiEdit": {"file_path", true},
	"LS":        {"path", false},
	"Glob":      {"path", false},
	"Grep":      {"path", false},
}

var (
	scopeMu        sync.RWMutex
	scopeOn        bool
	scopeReadWrite []string
	scopeReadOnly  []string
)

// SetFileScope は、ファイルの道具が読み書きできる場所（readWrite）と、読むだけの場所
// （readOnly）を設定する。norma がバックグラウンドのコマンドの出力を書く
// os.TempDir()/norma は、読むだけの場所に必ず加える（その出力のパスがモデルに渡るため）。
// まだない場所も指定できる。リンクは、設定のときにたどった先で覚える。
func SetFileScope(readWrite, readOnly []string) error {
	rw, err := resolveRoots(readWrite)
	if err != nil {
		return err
	}
	ro, err := resolveRoots(append(append([]string(nil), readOnly...), filepath.Join(os.TempDir(), "norma")))
	if err != nil {
		return err
	}
	scopeMu.Lock()
	defer scopeMu.Unlock()
	scopeOn, scopeReadWrite, scopeReadOnly = true, rw, ro
	return nil
}

// FileScope は、SetFileScope で設定した範囲を返す（リンクは、設定のときにたどった先）。
// ファイルの道具（filetools）は、判定と同じこの根の中でだけファイルを開く（#201）。
func FileScope() (on bool, readWrite, readOnly []string) {
	scopeMu.RLock()
	defer scopeMu.RUnlock()
	return scopeOn, slices.Clone(scopeReadWrite), slices.Clone(scopeReadOnly)
}

func clearFileScope() {
	scopeMu.Lock()
	defer scopeMu.Unlock()
	scopeOn, scopeReadWrite, scopeReadOnly = false, nil, nil
}

func resolveRoots(dirs []string) ([]string, error) {
	out := make([]string, 0, len(dirs))
	for _, d := range dirs {
		abs, err := filepath.Abs(d)
		if err != nil {
			return nil, err
		}
		real, err := resolveExisting(abs)
		if err != nil {
			return nil, err
		}
		out = append(out, real)
	}
	return out, nil
}

// fileScopeReason は、範囲の外のパスを断る理由である。systemBlockMessage に包まれて
// エージェントへ返るので、torBlockReason と同じく中国語の原文で書く。意味：「ファイルの
// 道具は、タスクの作業用フォルダー・会話の作業用フォルダーと、読むだけの skills などの
// 中でだけ使える。ほかの場所のファイルは、サーバーの秘密を守るため読み書きできない」。
const fileScopeReason = "文件工具只能访问任务工作目录、会话工作目录，以及只读的技能目录等位置；" +
	"为保护平台自身的密钥，其他位置的文件不可读写"

// checkFileScope は、ファイルの道具の呼び出しを範囲で判定する。範囲の中なら、判定した
// 絶対パスに置き換えた入力を返す（判定したパスとツールが開くパスを同じにするため）。
// ファイルの道具でない、または範囲が設定されていなければ、input をそのまま返す。
func checkFileScope(ctx context.Context, tool string, input []byte) ([]byte, string, bool) {
	spec, ok := fileTools[tool]
	if !ok {
		return input, "", false
	}
	scopeMu.RLock()
	on, rw, ro := scopeOn, scopeReadWrite, scopeReadOnly
	scopeMu.RUnlock()
	if !on {
		return input, "", false
	}

	// Fast zero-copy scan of top-level keys on valid JSON objects: avoids unmarshaling and
	// re-marshaling a 64 KiB payload when the path is already canonical with no duplicate or
	// case-colliding keys. Any complex/escaped/duplicate/rewritten case falls back to full
	// encoding/json unmarshal+marshal below.
	if fastRaw, hasField, collided, fastOK := scanTopLevelFieldFast(input, spec.field); collided {
		return nil, fileScopeReason, true
	} else if fastOK && hasField {
		var p string
		if err := json.Unmarshal(fastRaw, &p); err != nil {
			return nil, fileScopeReason, true
		}
		real, ok := resolveAndCheckPath(ctx, spec.write, p, rw, ro)
		if !ok {
			return nil, fileScopeReason, true
		}
		if encodedReal, err := json.Marshal(real); err == nil && bytes.Equal(fastRaw, encodedReal) {
			return input, "", false
		}
	}

	var args map[string]json.RawMessage
	if err := json.Unmarshal(input, &args); err != nil || args == nil {
		return nil, fileScopeReason, true
	}
	// ツールの側の encoding/json は、キーを大文字・小文字を区別せずに当てる（"fıle_path" も
	// file_path になる）。判定していない同じ名前の引数が残れば、ツールはそちらを開くので断る。
	foldedTarget := foldKey(spec.field)
	for k := range args {
		if k != spec.field && foldKey(k) == foldedTarget {
			return nil, fileScopeReason, true
		}
	}
	var p string
	if raw, ok := args[spec.field]; ok {
		if err := json.Unmarshal(raw, &p); err != nil {
			return nil, fileScopeReason, true
		}
	}
	real, ok := resolveAndCheckPath(ctx, spec.write, p, rw, ro)
	if !ok {
		return nil, fileScopeReason, true
	}
	args[spec.field], _ = json.Marshal(real)
	out, err := json.Marshal(args)
	if err != nil {
		return nil, fileScopeReason, true
	}
	return out, "", false
}

func resolveAndCheckPath(ctx context.Context, write bool, p string, rw, ro []string) (string, bool) {
	// 相対パスと空のパスは、ツールと同じく作業用フォルダーを起点にする。起点がわからなければ断る。
	if !filepath.IsAbs(p) {
		wd := intercept.WorkingDirFromContext(ctx)
		if wd == "" {
			return "", false
		}
		p = filepath.Join(wd, p)
	}
	real, err := resolveExisting(filepath.Clean(p))
	if err != nil || !within(real, rw) && (write || !within(real, ro)) {
		return "", false
	}
	// 判定したパスは、JSON の文字列にしてツールへ渡す。UTF-8 として正しくないバイト（リンクの
	// 先の名前に入りうる）は、encoding/json が U+FFFD に置き換えるので、ツールは判定していない
	// 別の名前を開いてしまう（#230）。そのまま渡せないパスは断る。
	if !utf8.ValidString(real) {
		return "", false
	}
	// ランナーが置いた名前付きパイプやデバイスを開くと、サーバーの側のツールが止まる。
	if fi, err := os.Stat(real); err == nil && !fi.Mode().IsRegular() && !fi.IsDir() {
		return "", false
	}
	return real, true
}

// scanTopLevelFieldFast validates input with encoding/json and extracts the raw JSON value
// slice for field without copying large sibling fields (such as 64 KiB Write content).
// It reports collided=true if any unescaped top-level key case-folds to field, and returns
// ok=false (triggering the full json.Unmarshal fallback) on any escaped key, duplicate key,
// non-object JSON, or object with >16 keys.
func scanTopLevelFieldFast(src []byte, field string) (rawVal []byte, hasField, collided, ok bool) {
	if !json.Valid(src) {
		return nil, false, false, false
	}
	n := len(src)
	p := skipJSONWS(src, 0)
	if p >= n || src[p] != '{' {
		return nil, false, false, false
	}
	p = skipJSONWS(src, p+1)
	if p < n && src[p] == '}' {
		return nil, false, false, true
	}

	foldedField := foldKey(field)
	var seenKeys [16]string
	seenCount := 0

	for p < n {
		if src[p] != '"' {
			return nil, false, false, false
		}
		kStart := p + 1
		kEnd, escaped := scanJSONStringEnd(src, p)
		if kEnd < 0 || escaped {
			return nil, false, false, false
		}
		key := unsafe.String(unsafe.SliceData(src[kStart:kEnd]), kEnd-kStart)
		if key != field && foldKey(key) == foldedField {
			return nil, false, true, false
		}
		for i := 0; i < seenCount; i++ {
			if seenKeys[i] == key {
				// Duplicate top-level key: fall back so json.Marshal canonicalizes it.
				return nil, false, false, false
			}
		}
		if seenCount >= len(seenKeys) {
			return nil, false, false, false
		}
		seenKeys[seenCount] = key
		seenCount++

		p = skipJSONWS(src, kEnd+1)
		if p >= n || src[p] != ':' {
			return nil, false, false, false
		}
		vStart := skipJSONWS(src, p+1)
		vEnd := skipJSONValue(src, vStart)
		if vEnd < 0 {
			return nil, false, false, false
		}
		if key == field {
			rawVal = src[vStart:vEnd]
			hasField = true
		}
		p = skipJSONWS(src, vEnd)
		if p >= n {
			return nil, false, false, false
		}
		if src[p] == ',' {
			p = skipJSONWS(src, p+1)
			continue
		}
		if src[p] == '}' {
			return rawVal, hasField, false, true
		}
		return nil, false, false, false
	}
	return nil, false, false, false
}

func skipJSONWS(src []byte, p int) int {
	for p < len(src) {
		switch src[p] {
		case ' ', '\t', '\r', '\n':
			p++
		default:
			return p
		}
	}
	return p
}

// scanJSONStringEnd starts at the opening '"' and returns the index of the closing '"'
// plus whether any '\' escape appeared inside.
func scanJSONStringEnd(src []byte, quotePos int) (endQuote int, escaped bool) {
	p := quotePos + 1
	for p < len(src) {
		rel := bytes.IndexByte(src[p:], '"')
		if rel < 0 {
			return -1, escaped
		}
		q := p + rel
		// Count consecutive backslashes immediately preceding q.
		bs := 0
		for i := q - 1; i >= quotePos+1 && src[i] == '\\'; i-- {
			bs++
		}
		if bs > 0 {
			escaped = true
		}
		if bs&1 == 0 {
			if !escaped && bytes.IndexByte(src[quotePos+1:q], '\\') >= 0 {
				escaped = true
			}
			return q, escaped
		}
		p = q + 1
	}
	return -1, escaped
}

// skipJSONValue advances past one valid JSON value starting at p and returns the end offset.
func skipJSONValue(src []byte, p int) int {
	n := len(src)
	if p >= n {
		return -1
	}
	switch src[p] {
	case '"':
		endQ, _ := scanJSONStringEnd(src, p)
		if endQ < 0 {
			return -1
		}
		return endQ + 1
	case '{', '[':
		depth := 0
		for p < n {
			switch src[p] {
			case '"':
				endQ, _ := scanJSONStringEnd(src, p)
				if endQ < 0 {
					return -1
				}
				p = endQ + 1
				continue
			case '{', '[':
				depth++
			case '}', ']':
				depth--
				if depth == 0 {
					return p + 1
				}
			}
			p++
		}
		return -1
	default:
		for p < n {
			switch src[p] {
			case ',', '}', ']', ' ', '\t', '\r', '\n':
				return p
			}
			p++
		}
		return p
	}
}

// foldKey は、encoding/json がキーと構造体の欄を当てるときと同じ折りたたみをする
// （unicode.ToUpper(unicode.ToLower(r))。"ı" と "İ" は "I" になる）。
func foldKey(k string) string {
	return strings.Map(func(r rune) rune { return unicode.ToUpper(unicode.ToLower(r)) }, k)
}

// resolveExisting は、p のうち存在する一番深い親までのリンクをたどり、残りを足した
// パスを返す（Write は、まだない親フォルダーも作るため）。先のないリンクは断る。
// それに書き込むと、リンクの先にファイルができてしまうためである。
func resolveExisting(p string) (string, error) {
	rest := ""
	for cur := p; ; {
		real, err := evalSymlinks(cur)
		if err == nil {
			return filepath.Join(real, rest), nil
		}
		if !errors.Is(err, fs.ErrNotExist) {
			return "", err
		}
		if _, lerr := os.Lstat(cur); lerr == nil {
			return "", errors.New("dangling symlink: " + cur)
		}
		parent := filepath.Dir(cur)
		if parent == cur {
			return "", err
		}
		rest = filepath.Join(filepath.Base(cur), rest)
		cur = parent
	}
}

// within は、p が roots のどれかの中（またはそのもの）かを返す。文字列の前方一致では
// tasks-evil が tasks に入ってしまうので、filepath.Rel で判定する。
func within(p string, roots []string) bool {
	for _, r := range roots {
		rel, err := filepath.Rel(r, p)
		if err == nil && filepath.IsLocal(rel) {
			return true
		}
	}
	return false
}
