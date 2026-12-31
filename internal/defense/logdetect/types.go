// Package logdetect evaluates normalized, in-memory evidence. Matches are
// indicators for review and do not establish execution or compromise.
package logdetect

import (
	"errors"
	"time"
)

type Preset string

const (
	PresetNone        = ""
	PresetAOFSplunkV1 = "aof_splunk_v1"
	PresetAOFWebV1    = "aof_web_v1"
	PresetAOFAuditV1  = "aof_audit_v1"
)

func ValidatePreset(p string) error {
	switch p {
	case PresetNone, PresetAOFSplunkV1, PresetAOFWebV1, PresetAOFAuditV1:
		return nil
	}
	return errors.New("unknown log detection preset")
}

const (
	StatusObserved         = "observed"
	StatusSuspicious       = "suspicious"
	StatusNotObserved      = "not_observed"
	StatusInsufficientData = "insufficient_data"
	StatusManualReview     = "manual_review"
)

// Ref must be an opaque evidence reference, never a raw log record.
type Observation struct {
	Ref             string
	Timestamp       time.Time
	Source          string
	Target          string
	SourceIP        string
	SourceAmbiguous bool
	KnownLiminwall  bool
	Web             *WebFields
	Audit           *AuditFields
}

type WebFields struct {
	URI           string
	ExtraURIs     []string
	Queries       []string
	ReqBody       string
	ExtraBodies   []string
	UserAgent     string
	AuthAccount   string
	JWTAccount    string
	ExtraAccounts []string
	ForgeryInputs []string
	UnreadAccount bool
	JWTAlg        string
	ExtraJWTAlgs  []string
	RequestedHost string
	ExtraHosts    []string
	StatusCode    *int
}

// AUID retains the auditd sentinel spelling until validated. Success is nil
// when absent or unparseable, and false for an explicit failure.
type AuditFields struct {
	RecordType  string
	Host        string
	AuditSerial string
	Arch        string
	Syscall     string
	UID         *int
	AUID        string
	Success     *bool
}

// Signal contains only scope identifiers, derived values and evidence refs.
// Count is the distinct cardinality for window rules and the match count otherwise.
type Signal struct {
	RuleID       string   `json:"rule_id"`
	Status       string   `json:"status"`
	Source       string   `json:"source"`
	Target       string   `json:"target"`
	SourceIP     string   `json:"source_ip,omitempty"`
	Count        int      `json:"count"`
	Epoch        *int64   `json:"epoch,omitempty"`
	DeltaSeconds *int64   `json:"delta_seconds,omitempty"`
	NearEvent    *bool    `json:"near_event,omitempty"`
	Summary      string   `json:"summary,omitempty"`
	EvidenceRefs []string `json:"evidence_refs"`
}

type RuleSummary struct {
	RuleID       string   `json:"rule_id"`
	Status       string   `json:"status"`
	Count        int      `json:"count"`
	EvidenceRefs []string `json:"evidence_refs,omitempty"`
}

type Result struct {
	Preset  Preset        `json:"preset"`
	Rules   []RuleSummary `json:"rules"`
	Signals []Signal      `json:"signals"`
}
