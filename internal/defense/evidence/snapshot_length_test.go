package evidence

import (
	"io/fs"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Elysia20220909/liminwall/internal/core/db"
)

// The length is part of the recorded evidence: a body with the right hash and another length must not be copied.
func TestCopySnapshotsRejectsRecordedLengthMismatch(t *testing.T) {
	store := New(nil, nil, t.TempDir())
	const body = "evidence body"
	hash, err := store.writeBody(strings.NewReader(body), int64(len(body)), "")
	if err != nil {
		t.Fatal(err)
	}
	for _, recorded := range []int64{int64(len(body)) - 1, int64(len(body)) + 1} {
		dest := t.TempDir()
		snapshot := db.TrafficEvidenceSnapshot{ReqHash: hash, ReqLen: recorded, RespHash: hash, RespLen: recorded}
		if err := store.copySnapshots([]db.TrafficEvidenceSnapshot{snapshot}, dest); err == nil {
			t.Errorf("%d bytes recorded as %d were accepted", len(body), recorded)
		}
		err := filepath.WalkDir(dest, func(path string, entry fs.DirEntry, err error) error {
			if err == nil && !entry.IsDir() {
				t.Errorf("refused body left behind: %s", path)
			}
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
	}
}
