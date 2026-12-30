package db

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
)

const (
	archiveIOBufferSize        = 256 * 1024
	archiveLLMRecordBatchRows  = 200
	archiveLLMRecordBatchBytes = 2 << 20
)

// GetTaskArchivesByIDs loads multiple task archive metadata rows in one query.
func (d *DB) GetTaskArchivesByIDs(ids []int64) (map[int64]*TaskArchive, error) {
	out := make(map[int64]*TaskArchive, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := d.Query(`SELECT `+taskArchiveCols+` FROM task_archives WHERE id = ANY($1::bigint[])`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		item, err := scanTaskArchive(rows)
		if err != nil {
			return nil, err
		}
		out[item.ID] = item
	}
	return out, rows.Err()
}

// hasArchiveRows reports whether raw is a JSON array with at least one element,
// without decoding the elements.
func hasArchiveRows(raw json.RawMessage) bool {
	dec := json.NewDecoder(bytes.NewReader(raw))
	tok, err := dec.Token()
	return err == nil && tok == json.Delim('[') && dec.More()
}

func hasEffectiveAssetRemap(mapping map[int64]int64) bool {
	for oldID, newID := range mapping {
		if oldID != newID {
			return true
		}
	}
	return false
}

// verifyArchivedDefenseFindingsTx validates every defense row's status/finding_id
// and checks finding ownership against the archived task in one batched query.
func verifyArchivedDefenseFindingsTx(tx *sql.Tx, table string, taskID int64, rows []map[string]any) error {
	if len(rows) == 0 {
		return nil
	}
	seen := make(map[int64]bool, len(rows))
	ids := make([]int64, 0, len(rows))
	for _, row := range rows {
		if table == "finding_investigation_runs" {
			status, _ := row["status"].(string)
			if !investigationRunTerminal(status) {
				return errors.New("archived investigation run is not terminal")
			}
		}
		findingID, ok := jsonInt64(row["finding_id"])
		if !ok || findingID <= 0 {
			return fmt.Errorf("invalid archived defense finding id in %s", table)
		}
		if !seen[findingID] {
			seen[findingID] = true
			ids = append(ids, findingID)
		}
	}
	ownedRows, err := tx.Query(`SELECT id FROM findings WHERE task_id=$1 AND id = ANY($2::bigint[])`, taskID, ids)
	if err != nil {
		return err
	}
	defer ownedRows.Close()
	owned := make(map[int64]bool, len(ids))
	for ownedRows.Next() {
		var id int64
		if err := ownedRows.Scan(&id); err != nil {
			return err
		}
		owned[id] = true
	}
	if err := ownedRows.Err(); err != nil {
		return err
	}
	for _, findingID := range ids {
		if !owned[findingID] {
			return fmt.Errorf("defense record references finding outside archived task: %d", findingID)
		}
	}
	return nil
}

// insertArchiveLLMRecordsChunked restores streamed NDJSON llm_records rows in
// bounded json_populate_recordset batches rather than one round-trip per row.
func insertArchiveLLMRecordsChunked(tx *sql.Tx, reader io.Reader) (int64, error) {
	decoder := json.NewDecoder(reader)
	var (
		statement *sql.Stmt
		buf       bytes.Buffer
		batchRows int
		total     int64
	)
	defer func() {
		if statement != nil {
			_ = statement.Close()
		}
	}()
	flush := func() error {
		if batchRows == 0 {
			return nil
		}
		if statement == nil {
			var err error
			statement, err = tx.Prepare(`INSERT INTO llm_records SELECT * FROM json_populate_recordset(NULL::llm_records,$1::json)`)
			if err != nil {
				return err
			}
		}
		buf.WriteByte(']')
		_, err := statement.Exec(buf.String())
		buf.Reset()
		batchRows = 0
		return err
	}
	for {
		var raw json.RawMessage
		if err := decoder.Decode(&raw); errors.Is(err, io.EOF) {
			break
		} else if err != nil {
			return 0, err
		}
		trimmed := bytes.TrimSpace(raw)
		if len(trimmed) == 0 || trimmed[0] != '{' {
			return 0, errors.New("streamed archive row must be a JSON object")
		}
		if batchRows > 0 && (batchRows >= archiveLLMRecordBatchRows || buf.Len()+len(trimmed)+2 > archiveLLMRecordBatchBytes) {
			if err := flush(); err != nil {
				return 0, err
			}
		}
		if batchRows == 0 {
			buf.WriteByte('[')
		} else {
			buf.WriteByte(',')
		}
		buf.Write(trimmed)
		batchRows++
		total++
	}
	if err := flush(); err != nil {
		return 0, err
	}
	return total, nil
}
