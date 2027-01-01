package server

import (
	"archive/tar"
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"math"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	pgdb "github.com/Elysia20220909/liminwall/internal/core/db"
	"github.com/Elysia20220909/liminwall/internal/core/locale"
	"github.com/klauspost/compress/zstd"
)

// recoverTaskArchiveRestoreStages resolves file installs left by an interrupted
// restore. If PostgreSQL committed, installed files are authoritative and only
// the extraction directory is stale. Otherwise all completed renames are moved
// back so the persistent restore job can retry from a clean destination.
func recoverTaskArchiveRestoreStages(dataDir string, pg *pgdb.DB) error {
	parent := filepath.Join(taskArchiveRoot(dataDir), ".restore")
	entries, err := os.ReadDir(parent)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	var errs []error
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		root := filepath.Join(parent, entry.Name())
		raw, err := os.ReadFile(filepath.Join(root, "restore-journal.json"))
		if os.IsNotExist(err) || (err == nil && len(bytes.TrimSpace(raw)) == 0) {
			// Extraction was interrupted before any destination rename.
			if err := os.RemoveAll(root); err != nil {
				errs = append(errs, err)
			}
			continue
		}
		if err != nil {
			errs = append(errs, err)
			continue
		}
		var journal archiveRestoreJournal
		if err := json.Unmarshal(raw, &journal); err != nil {
			errs = append(errs, err)
			continue
		}
		restored, err := pg.IsTaskArchiveRestored(journal.ArchiveID)
		if errors.Is(err, pgdb.ErrTaskArchiveNotFound) && journal.TaskID > 0 {
			task, taskErr := pg.GetTask(journal.TaskID)
			if taskErr != nil {
				errs = append(errs, taskErr)
				continue
			}
			restored = task != nil
			err = nil
		}
		if err != nil {
			errs = append(errs, err)
			continue
		}
		if restored {
			if err := os.RemoveAll(root); err != nil {
				errs = append(errs, err)
			}
			continue
		}
		taskID := ""
		if journal.TaskID > 0 {
			taskID = strconv.FormatInt(journal.TaskID, 10)
		}
		stage := &taskArchiveRestoreFiles{dataDir: dataDir, archiveID: journal.ArchiveID, taskID: taskID, extracted: root, moves: journal.Moves}
		if err := stage.rollback(); err != nil {
			errs = append(errs, err)
			continue
		}
		if err := os.RemoveAll(root); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

// recoverTaskArchiveStages resolves file renames left by an interrupted archive.
// A committed cold task already has a verified package, so stale staging can be
// discarded; otherwise files are moved back before the persistent job retries.
func recoverTaskArchiveStages(dataDir string, pg *pgdb.DB) error {
	parent := filepath.Join(taskArchiveRoot(dataDir), ".staging")
	entries, err := os.ReadDir(parent)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	var errs []error
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		root := filepath.Join(parent, entry.Name())
		raw, err := os.ReadFile(filepath.Join(root, "journal.json"))
		if os.IsNotExist(err) {
			// Either staging died between creating the directory tree and writing the
			// journal — no rename had run, so payload holds nothing — or commit/rollback
			// failed part-way through removing the root, in which case payload only holds
			// copies already inside the package. Without a journal there is nothing to
			// roll back, and reporting an error here keeps the archive worker from ever
			// starting, so discard the directory instead.
			if err := os.RemoveAll(root); err != nil {
				errs = append(errs, err)
			}
			continue
		}
		if err != nil {
			errs = append(errs, err)
			continue
		}
		if len(bytes.TrimSpace(raw)) == 0 {
			hasFiles, checkErr := dirHasNonDirEntries(filepath.Join(root, "payload"))
			if checkErr != nil {
				errs = append(errs, checkErr)
				continue
			}
			if !hasFiles {
				if err := os.RemoveAll(root); err != nil {
					errs = append(errs, err)
				}
				continue
			}
		}
		var journal archiveStageJournal
		if err := json.Unmarshal(raw, &journal); err != nil {
			errs = append(errs, err)
			continue
		}
		archive, getErr := pg.GetTaskArchive(journal.ArchiveID)
		if getErr != nil {
			errs = append(errs, getErr)
			continue
		}
		if archive != nil && archive.State == pgdb.ArchiveReady {
			if err := os.RemoveAll(root); err != nil {
				errs = append(errs, err)
			}
			continue
		}
		stage := &taskArchiveFileStage{dataDir: dataDir, root: root, payload: filepath.Join(root, "payload"), journal: journal}
		if err := stage.rollback(); err != nil {
			errs = append(errs, err)
		}
		if archive != nil && archive.ArchivePath != "" {
			_ = os.Remove(archive.ArchivePath)
		}
	}
	return errors.Join(errs...)
}

func recoverTaskArchiveDeletePackages(dataDir string, pg *pgdb.DB) error {
	root := taskArchiveRoot(dataDir)
	entries, err := os.ReadDir(root)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	var errs []error
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		marker := strings.LastIndex(name, ".deleting-")
		if marker < 0 {
			continue
		}
		archiveID, err := strconv.ParseInt(name[marker+len(".deleting-"):], 10, 64)
		if err != nil || archiveID <= 0 {
			continue
		}
		staged := filepath.Join(root, name)
		original := filepath.Join(root, name[:marker])
		archive, err := pg.GetTaskArchive(archiveID)
		if err != nil {
			errs = append(errs, err)
			continue
		}
		if archive == nil {
			if err := os.Remove(staged); err != nil && !os.IsNotExist(err) {
				errs = append(errs, err)
			}
			continue
		}
		if archive.State == pgdb.DeleteQueued || archive.State == pgdb.Deleting || archive.State == pgdb.DeleteFailed {
			// The idempotent delete worker consumes the staged path directly.
			continue
		}
		if _, err := os.Lstat(original); err == nil {
			errs = append(errs, fmt.Errorf("archive delete recovery destination exists: %s", original))
			continue
		} else if !os.IsNotExist(err) {
			errs = append(errs, err)
			continue
		}
		if err := os.Rename(staged, original); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

func stageTaskArchivePackageDelete(archivePath string, archiveID int64) (string, bool, error) {
	staged := archivePath + fmt.Sprintf(".deleting-%d", archiveID)
	if _, err := os.Lstat(staged); err == nil {
		if _, originalErr := os.Lstat(archivePath); originalErr == nil {
			return staged, false, errors.New(errArchiveStagedAndOriginalCoexist)
		} else if !os.IsNotExist(originalErr) {
			return staged, false, originalErr
		}
		return staged, true, nil
	} else if !os.IsNotExist(err) {
		return staged, false, err
	}
	if err := os.Rename(archivePath, staged); err == nil {
		return staged, true, nil
	} else if !os.IsNotExist(err) {
		return staged, false, err
	}
	return staged, false, nil
}

func writeTaskArchivePackage(path, payloadDir string, snapshot *pgdb.TaskArchiveSnapshot) (originalSize, compressedSize int64, checksum string, err error) {
	return writeTaskArchivePackageWithin(path, payloadDir, snapshot, maxArchivePackBytes)
}

const archiveIOBufferSize = 256 * 1024

// writeTaskArchivePackageWithin is writeTaskArchivePackage with the byte limit given, so that tests
// can drive the real path with a small one. Production always passes maxArchivePackBytes.
func writeTaskArchivePackageWithin(path, payloadDir string, snapshot *pgdb.TaskArchiveSnapshot, maxBytes int64) (originalSize, compressedSize int64, checksum string, err error) {
	if snapshot == nil {
		return 0, 0, "", errors.New("nil task archive snapshot")
	}
	if err = os.MkdirAll(filepath.Dir(path), archiveDirMode); err != nil {
		return 0, 0, "", err
	}
	var manifestBuf bytes.Buffer
	if err := json.NewEncoder(&manifestBuf).Encode(snapshot); err != nil {
		return 0, 0, "", err
	}
	temporary := path + ".partial"
	_ = os.Remove(temporary)
	file, err := os.OpenFile(temporary, os.O_CREATE|os.O_EXCL|os.O_WRONLY, archiveFileMode)
	if err != nil {
		return 0, 0, "", err
	}
	committed := false
	defer func() {
		_ = file.Close()
		if !committed {
			_ = os.Remove(temporary)
		}
	}()
	hasher := sha256.New()
	bufferedFile := bufio.NewWriterSize(file, archiveIOBufferSize)
	multi := io.MultiWriter(bufferedFile, hasher)
	encoder, err := zstd.NewWriter(multi,
		// SpeedDefault (zstd level 3) is ~8x faster to pack than level 10 (SpeedBestCompression)
		// on realistic task archives (JSONL transcripts + HTML + binary) for ~2% larger output,
		// while producing standard zstd frames fully compatible with existing archives.
		zstd.WithEncoderLevel(zstd.SpeedDefault),
		zstd.WithEncoderCRC(true),
	)
	if err != nil {
		return 0, 0, "", err
	}
	tarWriter := tar.NewWriter(encoder)
	packer := &archivePacker{tw: tarWriter, maxName: archiveNameLimit(path), maxBytes: maxBytes}
	if err := packer.addManifest(manifestBuf.Bytes(), snapshot.CreatedAt); err != nil {
		_ = tarWriter.Close()
		_ = encoder.Close()
		return 0, 0, "", err
	}
	walkErr := packArchiveTree(packer, payloadDir) // task_archive_walk_*.go
	packer.logSkipped()
	originalSize = packer.size
	if walkErr != nil {
		_ = tarWriter.Close()
		_ = encoder.Close()
		return 0, 0, "", walkErr
	}
	if err := tarWriter.Close(); err != nil {
		_ = encoder.Close()
		return 0, 0, "", err
	}
	if err := encoder.Close(); err != nil {
		return 0, 0, "", err
	}
	if err := bufferedFile.Flush(); err != nil {
		return 0, 0, "", err
	}
	if err := file.Sync(); err != nil {
		return 0, 0, "", err
	}
	if err := file.Close(); err != nil {
		return 0, 0, "", err
	}
	stat, err := os.Stat(temporary)
	if err != nil {
		return 0, 0, "", err
	}
	compressedSize = stat.Size()
	checksum = hex.EncodeToString(hasher.Sum(nil))
	if err := os.Rename(temporary, path); err != nil {
		return 0, 0, "", err
	}
	if err := os.Chmod(path, archiveFileMode); err != nil {
		return 0, 0, "", err
	}
	committed = true
	return originalSize, compressedSize, checksum, nil
}

// archiveNameLimit is the longest packed path restore can extract. Restore joins it to a folder
// .restore/<job>-<random> beside the package (task_archives.go), and Linux refuses paths of
// PATH_MAX (4096) bytes or more. The walk itself, by descriptors, is not bound by that.
func archiveNameLimit(archivePath string) int {
	restoreDir := filepath.Join(filepath.Dir(archivePath), ".restore", fmt.Sprintf("%d-%d", int64(math.MaxInt64), uint64(math.MaxUint32)))
	return 4095 - len(restoreDir) - 1
}

// archivePacker writes the payload's directories and regular files into the package. The walk
// (packArchiveTree) decides what an entry is from the opened file, never from the listing: in the
// runner setup (RFC 0004) a process left inside the moved workspace can swap a listed entry for
// a link or a named pipe at any time.
type archivePacker struct {
	tw       *tar.Writer
	maxName  int   // archiveNameLimit
	maxBytes int64 // maxArchivePackBytes; zero admits empty entries only
	size     int64
	entries  int // packed, as restore counts them
	listed   int // every entry the walk looked at, skipped ones included
	// skipped holds the first few skipped names, for one log line (logSkipped).
	skipped         []string
	skippedCount    int
	manifestWritten bool
}

// list counts an entry the walk looks at, whatever becomes of it. The runner can fill folders
// with entries that are skipped, or rename one folder in again and again, so the walk's own work
// needs the bound that packing gets from admit.
func (p *archivePacker) list() error {
	p.listed++
	if p.listed > maxArchiveFiles {
		return errors.New("task archive workspace has more entries than an archive can hold")
	}
	return nil
}

// admit refuses an entry that restore would refuse (extractTaskArchivePackage), so that a
// package that cannot be restored is never committed: the originals are deleted after it. It also
// refuses bytes past maxBytes (#98), before any of the entry is read.
func (p *archivePacker) admit(name string, size int64) error {
	p.entries++
	if p.entries > maxArchiveFiles || size < 0 {
		return errors.New("task archive exceeds extraction safety limits")
	}
	// Compared with what is left rather than as a sum: a sparse file can claim a size near the
	// int64 maximum, and the sum would wrap around below the limit.
	if limit := min(p.maxBytes, maxArchiveBytes); size > limit-p.size {
		return fmt.Errorf(locale.T("タスクのアーカイブは、詰める内容の合計が上限（%g GiB）を超えるため、作りませんでした。合計には、作業用フォルダーのほか、会話の記録、コマンドの出力、記録した通信、証跡、LLM の記録も入ります（疎なファイルとハードリンクは見かけの大きさで数えます）。大きいものを減らしてから、もう一度お試しください。上限を超えたときに詰めていた項目: %.120s"), float64(limit)/(1<<30), name)
	}
	if len(name) > p.maxName {
		return fmt.Errorf("task archive path too long to restore (%d bytes): %.120s", len(name), name)
	}
	return nil
}

func (p *archivePacker) addDir(name string, info fs.FileInfo) error {
	if err := p.admit(name, 0); err != nil {
		return err
	}
	header, err := tar.FileInfoHeader(info, "")
	if err != nil {
		return err
	}
	header.Name = name
	return p.tw.WriteHeader(header)
}

// addManifest streams manifest.json directly from memory into the tar stream so
// packing avoids writing, syncing, and re-reading manifest.json on disk.
func (p *archivePacker) addManifest(data []byte, modTime time.Time) error {
	if err := p.list(); err != nil {
		return err
	}
	size := int64(len(data))
	if err := p.admit("manifest.json", size); err != nil {
		return err
	}
	if modTime.IsZero() {
		modTime = time.Now().UTC()
	}
	header := &tar.Header{
		Name:     "manifest.json",
		Mode:     int64(archiveFileMode),
		Size:     size,
		Typeflag: tar.TypeReg,
		ModTime:  modTime,
	}
	if err := p.tw.WriteHeader(header); err != nil {
		return err
	}
	if _, err := p.tw.Write(data); err != nil {
		return err
	}
	p.size += size
	p.manifestWritten = true
	return nil
}

// addFile packs the opened regular file at the size info (its fstat) gives.
func (p *archivePacker) addFile(name string, input *os.File, info fs.FileInfo) error {
	if name == "manifest.json" && p.manifestWritten {
		return nil
	}
	if err := p.admit(name, info.Size()); err != nil {
		return err
	}
	header, err := tar.FileInfoHeader(info, "")
	if err != nil {
		return err
	}
	header.Name = name
	if err := p.tw.WriteHeader(header); err != nil {
		return err
	}
	if _, err := io.CopyN(p.tw, input, info.Size()); err != nil {
		return err
	}
	p.size += info.Size()
	return nil
}

// skip notes an entry the package cannot hold. 归档格式端到端只支持普通文件与目录（解包端对
// 其它类型直接报错），无法还原符号链接与特殊文件（命名管道等）。跳过而非整包失败：不读取
// 链接目标，也不写入其条目。
func (p *archivePacker) skip(name string) {
	p.skippedCount++
	if len(p.skipped) < 10 {
		p.skipped = append(p.skipped, name)
	}
}

// logSkipped writes one line for the skipped entries, which the runner can make plentiful.
func (p *archivePacker) logSkipped() {
	if len(p.skipped) > 0 {
		log.Printf("[task-archive] 跳过符号链接或特殊文件（归档不支持，不影响其它文件）：%s 等，共 %d 个", strings.Join(p.skipped, "、"), p.skippedCount)
	}
}

func extractTaskArchivePackage(path, expectedSHA, destination string) error {
	return extractTaskArchivePackageWithin(path, expectedSHA, destination, maxArchiveBytes)
}

func validateArchiveEntryPath(name string) (string, error) {
	if name == "" || strings.ContainsAny(name, "\x00\\") {
		return "", fmt.Errorf("unsafe task archive path %q", name)
	}
	clean := filepath.Clean(filepath.FromSlash(name))
	if clean == "." || !filepath.IsLocal(clean) {
		return "", fmt.Errorf("unsafe task archive path %q", name)
	}
	segments := strings.Split(filepath.ToSlash(clean), "/")
	for i, seg := range segments {
		if seg == "" || seg == "." || seg == ".." || isWindowsReservedDeviceName(seg) {
			return "", fmt.Errorf("unsafe task archive path %q", name)
		}
		if i == 0 && len(seg) >= 2 && ((seg[0] >= 'a' && seg[0] <= 'z') || (seg[0] >= 'A' && seg[0] <= 'Z')) && seg[1] == ':' {
			return "", fmt.Errorf("unsafe task archive path %q", name)
		}
	}
	return clean, nil
}

// isWindowsReservedDeviceName reports whether a path segment is a Windows reserved
// device name (CON, PRN, AUX, NUL, CONIN$, CONOUT$, COM1..COM9, LPT1..LPT9) with or
// without an extension, case-insensitively. Enforced on every OS for portability.
func isWindowsReservedDeviceName(seg string) bool {
	base := strings.TrimRight(seg, ". ")
	if base == "" {
		return true
	}
	if dot := strings.IndexByte(base, '.'); dot >= 0 {
		base = base[:dot]
	}
	base = strings.TrimRight(base, " ")
	upper := strings.ToUpper(base)
	switch upper {
	case "CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$":
		return true
	}
	if len(upper) == 4 && (strings.HasPrefix(upper, "COM") || strings.HasPrefix(upper, "LPT")) {
		d := upper[3]
		if d >= '1' && d <= '9' {
			return true
		}
	}
	return false
}

func extractTaskArchivePackageWithin(path, expectedSHA, destination string, maxBytes int64) error {
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer file.Close()
	if expectedSHA != "" {
		hasher := sha256.New()
		if _, err := io.Copy(hasher, file); err != nil {
			return err
		}
		if hex.EncodeToString(hasher.Sum(nil)) != strings.ToLower(expectedSHA) {
			return errors.New("task archive checksum mismatch")
		}
		if _, err := file.Seek(0, io.SeekStart); err != nil {
			return err
		}
	}
	decoder, err := zstd.NewReader(file)
	if err != nil {
		return err
	}
	defer decoder.Close()
	tarReader := tar.NewReader(decoder)
	if err := os.MkdirAll(destination, archiveDirMode); err != nil {
		return err
	}
	var entries int
	var total int64
	for {
		header, err := tarReader.Next()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return err
		}
		entries++
		if entries > maxArchiveFiles || header.Size < 0 || header.Size > maxBytes-total {
			return errors.New("task archive exceeds extraction safety limits")
		}
		total += header.Size
		clean, err := validateArchiveEntryPath(header.Name)
		if err != nil {
			return err
		}
		target := filepath.Join(destination, clean)
		if relative, err := filepath.Rel(destination, target); err != nil || !filepath.IsLocal(relative) {
			return fmt.Errorf("unsafe task archive target %q", header.Name)
		}
		switch header.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(target, archiveDirMode); err != nil {
				return err
			}
		case tar.TypeReg, tar.TypeRegA:
			if err := os.MkdirAll(filepath.Dir(target), archiveDirMode); err != nil {
				return err
			}
			output, err := os.OpenFile(target, os.O_CREATE|os.O_EXCL|os.O_WRONLY, fs.FileMode(header.Mode)&0o777)
			if err != nil {
				return err
			}
			_, copyErr := io.CopyN(output, io.LimitReader(tarReader, header.Size), header.Size)
			closeErr := output.Close()
			if err := errors.Join(copyErr, closeErr); err != nil {
				return err
			}
		default:
			return fmt.Errorf("unsupported task archive entry type %d", header.Typeflag)
		}
	}
	return nil
}
