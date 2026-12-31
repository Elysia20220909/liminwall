package logdetect

import (
	"slices"
	"testing"
)

func auditRows() []Observation {
	a := event("s", WebFields{})
	a.Web = nil
	a.Audit = &AuditFields{Host: "host", AuditSerial: "1", RecordType: "SYSCALL", Arch: "c000003e", Syscall: "59", UID: ptr(33), AUID: "1000", Success: ptr(true)}
	b := a
	b.Ref = "e"
	b.Audit = &AuditFields{Host: "host", AuditSerial: "1", RecordType: "EXECVE"}
	return []Observation{b, a}
}
func auditResult(obs []Observation) Result { return Analyze(PresetAOFAuditV1, true, false, obs) }
func TestAudit(t *testing.T) {
	for _, pair := range [][2]string{{"c000003e", "59"}, {"c000003e", "322"}, {"40000003", "11"}, {"40000003", "358"}, {"", "execve"}, {"", "execveat"}} {
		obs := auditRows()
		obs[1].Audit.Arch = pair[0]
		obs[1].Audit.Syscall = pair[1]
		r := auditResult(obs)
		for _, id := range []string{"audit_web_exec_www", "audit_user_exec"} {
			s := hits(r, id)
			if len(s) != 1 || !slices.Equal(s[0].EvidenceRefs, []string{"e", "s"}) {
				t.Errorf("%v %s: %v", pair, id, s)
			}
		}
		obs[1].Audit.UID = ptr(65532)
		status(t, auditResult(obs), "audit_web_exec_nonroot", StatusObserved)
	}
}
func TestAuditIsolation(t *testing.T) {
	for name, mutate := range map[string]func([]Observation){
		"host":            func(o []Observation) { o[0].Audit.Host = "other" },
		"serial":          func(o []Observation) { o[0].Audit.AuditSerial = "2" },
		"empty":           func(o []Observation) { o[0].Audit.Host = ""; o[1].Audit.Host = "" },
		"source":          func(o []Observation) { o[0].Source = "other" },
		"known":           func(o []Observation) { o[0].KnownLiminwall = true },
		"unknown":         func(o []Observation) { o[1].Audit.Arch = "unknown" },
		"missing success": func(o []Observation) { o[1].Audit.Success = nil },
	} {
		t.Run(name, func(t *testing.T) {
			obs := auditRows()
			mutate(obs)
			r := auditResult(obs)
			if len(r.Signals) != 0 {
				t.Error("unsupported join")
			}
			status(t, r, "audit_web_exec_www", StatusInsufficientData)
		})
	}
	for _, v := range []string{"-1", "unset", "", "4294967295", "999", "1000x", "4294967296", "+1000"} {
		obs := auditRows()
		obs[1].Audit.AUID = v
		obs[1].Audit.UID = ptr(65532)
		r := auditResult(obs)
		if len(hits(r, "audit_user_exec")) != 0 {
			t.Errorf("auid %q", v)
		}
		status(t, r, "audit_web_exec_nonroot", StatusObserved)
	}
	obs := auditRows()
	obs[1].Audit.Success = ptr(false)
	if len(auditResult(obs).Signals) != 0 {
		t.Error("failed syscall")
	}
	obs = auditRows()
	obs[1].Audit.Arch = "40000003"
	if len(auditResult(obs).Signals) != 0 {
		t.Error("wrong architecture")
	}
}

func TestAuditBlockedByIncompleteOrUnknownSibling(t *testing.T) {
	cleanRoot := func() []Observation {
		rows := auditRows()
		rows[0].Audit.AuditSerial = "100"
		rows[1].Audit.AuditSerial = "100"
		rows[1].Audit.UID = ptr(0)
		rows[1].Audit.AUID = "0"
		return rows
	}
	cases := map[string][]Observation{
		"missing execve": func() []Observation {
			s := auditRows()[1]
			s.Ref = "incomplete-s"
			s.Audit.AuditSerial = "200"
			return append(cleanRoot(), s)
		}(),
		"unknown arch": func() []Observation {
			rows := auditRows()
			rows[0].Ref, rows[1].Ref = "arm-e", "arm-s"
			rows[0].Audit.AuditSerial, rows[1].Audit.AuditSerial = "201", "201"
			rows[1].Audit.Arch = "c00000b7"
			return append(cleanRoot(), rows...)
		}(),
		"missing uid and auid": func() []Observation {
			rows := auditRows()
			rows[0].Ref, rows[1].Ref = "nouid-e", "nouid-s"
			rows[0].Audit.AuditSerial, rows[1].Audit.AuditSerial = "202", "202"
			rows[1].Audit.UID = nil
			rows[1].Audit.AUID = ""
			return append(cleanRoot(), rows...)
		}(),
		"x32 syscall with execve": func() []Observation {
			rows := auditRows()
			rows[0].Ref, rows[1].Ref = "x32-e", "x32-s"
			rows[0].Audit.AuditSerial, rows[1].Audit.AuditSerial = "204", "204"
			rows[1].Audit.Syscall = "1073742344"
			return append(cleanRoot(), rows...)
		}(),
	}
	for name, obs := range cases {
		t.Run(name, func(t *testing.T) {
			r := auditResult(obs)
			for _, id := range []string{"audit_web_exec_www", "audit_web_exec_nonroot", "audit_user_exec"} {
				status(t, r, id, StatusInsufficientData)
			}
		})
	}
	// Missing UID still preserves positive AUID>=1000 evidence while blocking UID rules.
	partial := auditRows()
	partial[0].Ref, partial[1].Ref = "p-e", "p-s"
	partial[0].Audit.AuditSerial, partial[1].Audit.AuditSerial = "203", "203"
	partial[1].Audit.UID = nil
	r := auditResult(append(cleanRoot(), partial...))
	status(t, r, "audit_web_exec_www", StatusInsufficientData)
	status(t, r, "audit_web_exec_nonroot", StatusInsufficientData)
	status(t, r, "audit_user_exec", StatusObserved)
}
