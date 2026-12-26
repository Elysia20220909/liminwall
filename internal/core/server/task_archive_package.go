package server

import (
	"bytes"

	"encoding/json"
	"errors"
	"fmt"

	"io/fs"
	"log"

	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/Elysia20220909/liminwall/internal/ai/agent"

	"github.com/Elysia20220909/liminwall/internal/core/locale"
)

const (
	archiveDirMode  = 0o700
	archiveFileMode = 0o600
	maxArchiveFiles = 1_000_000
	maxArchiveBytes = int64(1 << 47) // 128 TiB safety ceiling for corrupt headers.
)

// maxArchivePackBytes is the most a new package may carry (#98). It counts the bytes packed: each
// regular file at the size its fstat gives, so a sparse file counts at its apparent size and each
// name of a hard-linked file counts again. In the runner setup (RFC 0004) the runner can write such
// files into the workspace almost without using the disk; packing them past this would take hours,
// and restoring them would write them out for real. The limit covers the whole payload, not only
// the workspace: transcripts, command output, the traffic export, evidence snapshots, the LLM
// records and the manifest all count. Going over it fails the whole archive; the task stays
// unarchived and its moved files are put back. Restore keeps the far larger maxArchiveBytes, so
// packages made before this limit still restore. 64 GiB is a target, not a measurement: far above
// a typical task's payload, and a bound on how long packing and restoring can take.
const maxArchivePackBytes = int64(64 << 30) // 64 GiB

// errArchiveStagedAndOriginalCoexist は、アーカイブパッケージを削除しようと一時ファイルへ移す過程で
// 元のファイルと削除用一時ファイル（.deleting-N）が同時に存在する矛盾状態をユーザーに知らせる。
//
// 呼び出しグラフの判定（ユーザー露出専用）: stageTaskArchivePackageDelete（下の 506 行）→
// deleteTaskArchive（task_archives.go:400）→ バックグラウンドのアーカイブワーカー runOneTaskArchiveJob
// （task_archives.go:102）→ FailTaskArchiveJob が task_archives.error カラムに保存
// （db/task_archives.go:435）→ API が TaskArchive.Error（"error" JSON）で露出 →
// tasks/page.tsx の TaskArchivesPanel が {archive.error} で画面に直接表示する。
// actool・planner のフィードバック経路は 0（頭脳への入力ではない）なので日本語化する。同じ伝播経路の兄弟エラー
// （archiveTask の task_archives.go:120・132・173、validateArchivePath の 421・433）もすでに日本語である。
var errArchiveStagedAndOriginalCoexist = locale.T("アーカイブパッケージの元のファイルと削除用の一時ファイルが同時に存在します")

type archiveFileMove struct {
	Source   string `json:"source"`
	Relative string `json:"relative"`
}

type archiveStageJournal struct {
	ArchiveID int64             `json:"archive_id"`
	TaskID    string            `json:"task_id"`
	Moves     []archiveFileMove `json:"moves"`
}

type archiveRestoreJournal struct {
	ArchiveID int64                 `json:"archive_id"`
	TaskID    int64                 `json:"task_id"`
	Moves     []restoredArchivePath `json:"moves"`
}

type taskArchiveFileStage struct {
	dataDir string
	root    string
	payload string
	journal archiveStageJournal
	done    bool
}

type restoredArchivePath struct {
	Source      string
	Destination string
}

type taskArchiveRestoreFiles struct {
	dataDir   string
	archiveID int64
	taskID    string
	extracted string
	moves     []restoredArchivePath
	// displaced is where whatever sat in the task's workspace was moved aside to, or empty.
	displaced string
	done      bool
}

func writeArchiveJournal(path string, value any) error {
	raw, err := json.Marshal(value)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), filepath.Base(path)+".tmp-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	committed := false
	defer func() {
		if !committed {
			_ = os.Remove(tmpName)
		}
	}()
	if err := tmp.Chmod(archiveFileMode); err != nil {
		_ = tmp.Close()
		return err
	}
	if _, err := tmp.Write(raw); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmpName, path); err != nil {
		return err
	}
	committed = true
	return nil
}

func dirHasNonDirEntries(dir string) (bool, error) {
	found := false
	err := filepath.WalkDir(dir, func(_ string, d fs.DirEntry, walkErr error) error {
		if os.IsNotExist(walkErr) {
			return nil
		}
		if walkErr != nil {
			return walkErr
		}
		if !d.IsDir() {
			found = true
			return fs.SkipAll
		}
		return nil
	})
	return found, err
}

func taskArchiveRoot(dataDir string) string {
	return filepath.Join(dataDir, "archives", "tasks")
}

// taskArchiveDisplacedRoot keeps what sat in an archived task's workspace when the task was restored.
func taskArchiveDisplacedRoot(dataDir string) string {
	return filepath.Join(taskArchiveRoot(dataDir), ".displaced")
}

func taskArchivePath(dataDir string, archiveID int64, taskID string) string {
	return filepath.Join(taskArchiveRoot(dataDir), fmt.Sprintf("task-%s-%d.tar.zst", taskID, archiveID))
}

// taskArchiveDirs are the task's folders an archive carries, and where each sits in the package:
// the workspace and, in the runner setup, the spilled tool output kept outside it (agent.CmdOutDir).
// Packages made before the second existed simply lack it.
func taskArchiveDirs(dataDir, taskID string) []archiveFileMove {
	return []archiveFileMove{
		{Source: filepath.Join(dataDir, "tasks", taskID), Relative: filepath.Join("files", "tasks", taskID)},
		{Source: filepath.Join(agent.CmdOutputRoot(dataDir), "tasks", taskID), Relative: filepath.Join("files", "cmd-output", "tasks", taskID)},
	}
}

func stageTaskArchiveFiles(dataDir string, archiveID int64, taskID string, explorationID int64) (*taskArchiveFileStage, error) {
	root := filepath.Join(taskArchiveRoot(dataDir), ".staging", strconv.FormatInt(archiveID, 10))
	stage := &taskArchiveFileStage{dataDir: dataDir, root: root, payload: filepath.Join(root, "payload")}
	journalPath := filepath.Join(root, "journal.json")
	if raw, err := os.ReadFile(journalPath); err == nil {
		if len(bytes.TrimSpace(raw)) == 0 {
			hasFiles, checkErr := dirHasNonDirEntries(stage.payload)
			if checkErr != nil {
				return nil, checkErr
			}
			if !hasFiles {
				if err := os.RemoveAll(root); err != nil {
					return nil, err
				}
			} else {
				return nil, fmt.Errorf("read task archive staging journal: unexpected empty journal with staged files")
			}
		} else {
			if err := json.Unmarshal(raw, &stage.journal); err != nil {
				return nil, fmt.Errorf("read task archive staging journal: %w", err)
			}
			// The journal is written before the first rename, so its presence does not mean
			// the payload is complete: a previous round may have failed mid-loop with a
			// rollback that itself errored, which leaves the root in place. Replay the moves
			// rather than packaging a payload that is missing transcripts or workspace files.
			if err := os.MkdirAll(filepath.Join(stage.payload, "files"), archiveDirMode); err != nil {
				return nil, err
			}
			if err := stage.applyMoves(); err != nil {
				_ = stage.rollback()
				return nil, err
			}
			return stage, nil
		}
	} else if !os.IsNotExist(err) {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Join(stage.payload, "files"), archiveDirMode); err != nil {
		return nil, err
	}
	stage.journal = archiveStageJournal{ArchiveID: archiveID, TaskID: taskID}
	targets := []archiveFileMove{}
	for _, move := range taskArchiveDirs(dataDir, taskID) {
		if _, err := os.Lstat(move.Source); err == nil {
			targets = append(targets, move)
		} else if !os.IsNotExist(err) {
			return nil, err
		}
	}
	transcriptDir := filepath.Join(dataDir, "transcripts")
	entries, err := os.ReadDir(transcriptDir)
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	prefix := fmt.Sprintf("exp%d-", explorationID)
	for _, entry := range entries {
		name := entry.Name()
		if !strings.HasPrefix(name, prefix) || (!entry.IsDir() && !strings.HasSuffix(name, ".jsonl")) {
			continue
		}
		targets = append(targets, archiveFileMove{
			Source: filepath.Join(transcriptDir, name), Relative: filepath.Join("files", "transcripts", name),
		})
	}
	// Persist the complete plan before the first rename. Recovery can therefore
	// roll back any prefix of the moves after an abrupt process termination.
	stage.journal.Moves = targets
	if err := writeArchiveJournal(journalPath, stage.journal); err != nil {
		_ = stage.rollback()
		return nil, err
	}
	if err := stage.applyMoves(); err != nil {
		_ = stage.rollback()
		return nil, err
	}
	return stage, nil
}

// applyMoves performs the renames recorded in the journal. Entries already sitting
// in the payload are skipped, so an interrupted staging round can be resumed in
// place without moving anything twice.
func (s *taskArchiveFileStage) applyMoves() error {
	for _, move := range s.journal.Moves {
		destination := filepath.Join(s.payload, move.Relative)
		if _, err := os.Lstat(destination); err == nil {
			continue
		} else if !os.IsNotExist(err) {
			return err
		}
		if _, err := os.Lstat(move.Source); err != nil {
			if os.IsNotExist(err) {
				// Neither side exists: the path was removed outside the archive flow
				// after the journal was written. Nothing can be staged for it.
				continue
			}
			return err
		}
		if err := os.MkdirAll(filepath.Dir(destination), archiveDirMode); err != nil {
			return err
		}
		if err := os.Rename(move.Source, destination); err != nil {
			return fmt.Errorf("stage task archive path %s: %w", move.Source, err)
		}
	}
	return nil
}

func (s *taskArchiveFileStage) resolvedDataDir() string {
	if s.dataDir != "" {
		return s.dataDir
	}
	if filepath.Base(filepath.Dir(s.root)) == ".staging" {
		tasksRoot := filepath.Dir(filepath.Dir(s.root))
		archivesRoot := filepath.Dir(tasksRoot)
		if filepath.Base(tasksRoot) == "tasks" && filepath.Base(archivesRoot) == "archives" {
			return filepath.Dir(archivesRoot)
		}
	}
	return ""
}

func (s *taskArchiveFileStage) rollback() error {
	if s == nil || s.done {
		return nil
	}
	dataDir := s.resolvedDataDir()
	workspace := ""
	if dataDir != "" && s.journal.TaskID != "" {
		workspace = filepath.Clean(taskArchiveDirs(dataDir, s.journal.TaskID)[0].Source)
	}
	var errs []error
	for i := len(s.journal.Moves) - 1; i >= 0; i-- {
		move := s.journal.Moves[i]
		staged := filepath.Join(s.payload, move.Relative)
		if _, err := os.Lstat(staged); os.IsNotExist(err) {
			continue
		} else if err != nil {
			errs = append(errs, err)
			continue
		}
		if _, err := os.Lstat(move.Source); err == nil {
			if workspace != "" && filepath.Clean(move.Source) == workspace {
				displaced, moveErr := moveAsideTaskWorkspace(dataDir, move.Source, s.journal.ArchiveID)
				if moveErr != nil {
					errs = append(errs, moveErr)
					continue
				}
				log.Printf("[task-archive] rollback of task %s moved aside recreated workspace: %s", s.journal.TaskID, displaced)
			} else {
				errs = append(errs, fmt.Errorf("archive rollback destination exists: %s", move.Source))
				continue
			}
		} else if !os.IsNotExist(err) {
			errs = append(errs, err)
			continue
		}
		if err := os.MkdirAll(filepath.Dir(move.Source), 0o755); err != nil {
			errs = append(errs, err)
			continue
		}
		if err := os.Rename(staged, move.Source); err != nil {
			errs = append(errs, err)
		}
	}
	if len(errs) == 0 {
		if err := os.RemoveAll(s.root); err != nil {
			errs = append(errs, err)
		}
	}
	s.done = true
	return errors.Join(errs...)
}

func (s *taskArchiveFileStage) commit() error {
	if s == nil || s.done {
		return nil
	}
	s.done = true
	return os.RemoveAll(s.root)
}

func installTaskArchiveFiles(dataDir, extractedDir, taskID string, archiveID int64) (*taskArchiveRestoreFiles, error) {
	stage := &taskArchiveRestoreFiles{dataDir: dataDir, archiveID: archiveID, taskID: taskID, extracted: extractedDir}
	numericTaskID, err := strconv.ParseInt(taskID, 10, 64)
	if err != nil || numericTaskID <= 0 {
		return nil, fmt.Errorf("invalid restore task id %q", taskID)
	}
	sources := []restoredArchivePath{}
	for _, dir := range taskArchiveDirs(dataDir, taskID) {
		packed := filepath.Join(extractedDir, dir.Relative)
		if _, err := os.Lstat(packed); err == nil {
			sources = append(sources, restoredArchivePath{Source: packed, Destination: dir.Source})
		} else if !os.IsNotExist(err) {
			return nil, err
		}
	}
	transcripts := filepath.Join(extractedDir, "files", "transcripts")
	entries, err := os.ReadDir(transcripts)
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}
	for _, entry := range entries {
		sources = append(sources, restoredArchivePath{
			Source: filepath.Join(transcripts, entry.Name()), Destination: filepath.Join(dataDir, "transcripts", entry.Name()),
		})
	}
	// The workspace is the one destination the runner can write; see moveAsideTaskWorkspace.
	workspace := taskArchiveDirs(dataDir, taskID)[0].Source
	workspaceOccupied := false
	for _, move := range sources {
		if _, err := os.Lstat(move.Destination); err == nil {
			if move.Destination == workspace {
				workspaceOccupied = true
				continue
			}
			return nil, fmt.Errorf("restore destination already exists: %s", move.Destination)
		} else if !os.IsNotExist(err) {
			return nil, err
		}
	}
	if workspaceOccupied {
		displaced, err := moveAsideTaskWorkspace(dataDir, workspace, archiveID)
		if err != nil {
			return nil, err
		}
		log.Printf("[task-archive] restore of task %s moved aside what sat in its workspace: %s", taskID, displaced)
		stage.displaced = displaced
	}
	stage.moves = sources
	journal := archiveRestoreJournal{ArchiveID: archiveID, TaskID: numericTaskID, Moves: sources}
	if err := writeArchiveJournal(filepath.Join(extractedDir, "restore-journal.json"), journal); err != nil {
		return nil, err
	}
	for _, move := range sources {
		if err := os.MkdirAll(filepath.Dir(move.Destination), 0o755); err != nil {
			_ = stage.rollback()
			return nil, err
		}
		if err := os.Rename(move.Source, move.Destination); err != nil {
			_ = stage.rollback()
			return nil, err
		}
	}
	return stage, nil
}

// moveAsideTaskWorkspace clears an archived task's workspace before the task is restored.
// In the runner setup, data/tasks is shared by every task (deploy/compose/runner.yml), so a
// command can create another task's workspace while that task sits in an archive (#99).
// Nothing there belongs to the task, since archiving moved its files out. It is moved, not
// deleted, out of the runner's reach so a person can look at it. A symbolic link is moved as a
// link. If the move fails (another file system, say), the restore stops as it did before.
func moveAsideTaskWorkspace(dataDir, workspace string, archiveID int64) (string, error) {
	displacedRoot := taskArchiveDisplacedRoot(dataDir)
	if err := os.MkdirAll(displacedRoot, archiveDirMode); err != nil {
		return "", err
	}
	root, err := os.MkdirTemp(displacedRoot, fmt.Sprintf("%d-", archiveID))
	if err != nil {
		return "", err
	}
	target := filepath.Join(root, "tasks", filepath.Base(workspace))
	if err := os.MkdirAll(filepath.Dir(target), archiveDirMode); err != nil {
		_ = os.Remove(root)
		return "", err
	}
	if err := os.Rename(workspace, target); err != nil {
		// Only the two folders made just above; never anything that was already there.
		_ = os.Remove(filepath.Dir(target))
		_ = os.Remove(root)
		return "", fmt.Errorf("restore destination already exists and could not be moved aside: %s: %w", workspace, err)
	}
	return target, nil
}

func (s *taskArchiveRestoreFiles) resolvedDataDir() string {
	if s.dataDir != "" {
		return s.dataDir
	}
	if filepath.Base(filepath.Dir(s.extracted)) == ".restore" {
		tasksRoot := filepath.Dir(filepath.Dir(s.extracted))
		archivesRoot := filepath.Dir(tasksRoot)
		if filepath.Base(tasksRoot) == "tasks" && filepath.Base(archivesRoot) == "archives" {
			return filepath.Dir(archivesRoot)
		}
	}
	return ""
}

func (s *taskArchiveRestoreFiles) isWorkspaceMove(dataDir string, move restoredArchivePath) bool {
	if dataDir == "" {
		return false
	}
	if s.taskID != "" {
		return filepath.Clean(move.Destination) == filepath.Clean(taskArchiveDirs(dataDir, s.taskID)[0].Source)
	}
	taskID := filepath.Base(move.Destination)
	if taskID == "" || taskID == "." || taskID == string(filepath.Separator) {
		return false
	}
	return filepath.Clean(move.Destination) == filepath.Clean(taskArchiveDirs(dataDir, taskID)[0].Source) &&
		filepath.Clean(move.Source) == filepath.Clean(filepath.Join(s.extracted, "files", "tasks", taskID))
}

func (s *taskArchiveRestoreFiles) rollback() error {
	if s == nil || s.done {
		return nil
	}
	dataDir := s.resolvedDataDir()
	var errs []error
	for i := len(s.moves) - 1; i >= 0; i-- {
		move := s.moves[i]
		if _, err := os.Lstat(move.Destination); os.IsNotExist(err) {
			continue
		} else if err != nil {
			errs = append(errs, err)
			continue
		}
		if _, err := os.Lstat(move.Source); err == nil {
			if s.isWorkspaceMove(dataDir, move) {
				displaced, moveErr := moveAsideTaskWorkspace(dataDir, move.Destination, s.archiveID)
				if moveErr != nil {
					errs = append(errs, moveErr)
					continue
				}
				log.Printf("[task-archive] restore rollback moved aside recreated workspace: %s", displaced)
				continue
			}
			errs = append(errs, fmt.Errorf("restore rollback source exists: %s", move.Source))
			continue
		} else if !os.IsNotExist(err) {
			errs = append(errs, err)
			continue
		}
		if err := os.MkdirAll(filepath.Dir(move.Source), archiveDirMode); err != nil {
			errs = append(errs, err)
			continue
		}
		if err := os.Rename(move.Destination, move.Source); err != nil {
			errs = append(errs, err)
		}
	}
	s.done = true
	return errors.Join(errs...)
}

func (s *taskArchiveRestoreFiles) commit() error {
	if s == nil || s.done {
		return nil
	}
	s.done = true
	return os.RemoveAll(s.extracted)
}
