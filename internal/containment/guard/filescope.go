package guard

import (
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
		real, err := resolveExisting(d)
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

	var args map[string]json.RawMessage
	if err := json.Unmarshal(input, &args); err != nil || args == nil {
		return nil, fileScopeReason, true
	}
	// ツールの側の encoding/json は、キーを大文字・小文字を区別せずに当てる（"fıle_path" も
	// file_path になる）。判定していない同じ名前の引数が残れば、ツールはそちらを開くので断る。
	for k := range args {
		if k != spec.field && foldKey(k) == foldKey(spec.field) {
			return nil, fileScopeReason, true
		}
	}
	var p string
	if raw, ok := args[spec.field]; ok {
		if err := json.Unmarshal(raw, &p); err != nil {
			return nil, fileScopeReason, true
		}
	}
	// 相対パスと空のパスは、ツールと同じく作業用フォルダーを起点にする。起点がわからなければ断る。
	if !filepath.IsAbs(p) {
		wd := intercept.WorkingDirFromContext(ctx)
		if wd == "" {
			return nil, fileScopeReason, true
		}
		p = filepath.Join(wd, p)
	}
	real, err := resolveExisting(p)
	if err != nil || !within(real, rw) && (spec.write || !within(real, ro)) {
		return nil, fileScopeReason, true
	}
	// 判定したパスは、JSON の文字列にしてツールへ渡す。UTF-8 として正しくないバイト（リンクの
	// 先の名前に入りうる）は、encoding/json が U+FFFD に置き換えるので、ツールは判定していない
	// 別の名前を開いてしまう（#230）。そのまま渡せないパスは断る。
	if !utf8.ValidString(real) {
		return nil, fileScopeReason, true
	}
	// ランナーが置いた名前付きパイプやデバイスを開くと、サーバーの側のツールが止まる。
	if fi, err := os.Stat(real); err == nil && !fi.Mode().IsRegular() && !fi.IsDir() {
		return nil, fileScopeReason, true
	}
	args[spec.field], _ = json.Marshal(real)
	out, err := json.Marshal(args)
	if err != nil {
		return nil, fileScopeReason, true
	}
	return out, "", false
}

// foldKey は、encoding/json がキーと構造体の欄を当てるときと同じ折りたたみをする
// （unicode.ToUpper(unicode.ToLower(r))。"ı" と "İ" は "I" になる）。
func foldKey(k string) string {
	return strings.Map(func(r rune) rune { return unicode.ToUpper(unicode.ToLower(r)) }, k)
}

// resolveExisting は、p のうち存在する一番深い親までのリンクをたどり、残りを足した
// パスを返す（Write は、まだない親フォルダーも作るため）。先のないリンクは断る。
// それに書き込むと、リンクの先にファイルができてしまうためである。
//
// p は、OS が開くときと同じ形に整えてから判定する。整えた p も、返すパスも、checkSettled を
// 通るものに限る。
func resolveExisting(p string) (string, error) {
	p, err := filepath.Abs(p)
	if err == nil {
		err = checkSettled(p)
	}
	if err != nil {
		return "", err
	}
	rest := ""
	for cur := p; ; {
		real, err := evalSymlinks(cur)
		if err == nil {
			real = filepath.Join(real, rest)
			return real, checkSettled(real)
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

// checkSettled は、p もその親フォルダーも、OS が開く前に整えて変わらないことを確かめる。親だけを
// 開いたときに変わるなら、判定した場所と、道具が開く場所が同じとは言えないので断る。
//
// 整え方は OS に聞き、ここには書き並べない（filepath.Abs は、Windows では GetFullPathName を
// 呼ぶ。ほかの OS では、整えた絶対パスは変わらない）。
func checkSettled(p string) error {
	for {
		if abs, err := filepath.Abs(p); err != nil || abs != p {
			return errors.New("path changes when opened: " + p)
		}
		parent := filepath.Dir(p)
		if parent == p {
			return nil
		}
		p = parent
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
