package logdetect

import (
	"strconv"
	"strings"
)

type auditKey struct{ source, host, serial string }

type auditGroup struct {
	calls    []Observation
	execRefs []string
}
type auditGroups map[auditKey]*auditGroup

var auditRules = []string{"audit_web_exec_www", "audit_web_exec_nonroot", "audit_user_exec"}

func (g auditGroups) add(a *analysis, o Observation) {
	f := o.Audit
	if o.SourceAmbiguous || !present(o.Source) || !present(f.Host) || !present(f.AuditSerial) {
		a.blocked(auditRules...)
		return
	}
	key := auditKey{o.Source, f.Host, f.AuditSerial}
	if g[key] == nil {
		g[key] = &auditGroup{}
	}
	group := g[key]
	switch strings.ToUpper(strings.TrimSpace(f.RecordType)) {
	case "SYSCALL":
		group.calls = append(group.calls, o)
	case "EXECVE":
		group.execRefs = append(group.execRefs, o.Ref)
	}
}

// Numeric syscall IDs are ABI-specific. An unknown ABI supplies no
// negative evidence either.
func execCall(f *AuditFields) (exec, known bool) {
	call := strings.ToLower(strings.TrimSpace(f.Syscall))
	if call == "execve" || call == "execveat" {
		return true, true
	}
	n, err := strconv.ParseUint(call, 10, 32)
	if err != nil {
		return false, false
	}
	switch strings.ToLower(strings.TrimSpace(f.Arch)) {
	case "c000003e":
		return n == 59 || n == 322, true
	case "40000003":
		return n == 11 || n == 358, true
	}
	return false, false
}

func (g *auditGroup) mayExec() bool {
	if len(g.execRefs) > 0 {
		return true
	}
	for _, o := range g.calls {
		if exec, known := execCall(o.Audit); exec || !known {
			return true
		}
	}
	return false
}

func (g auditGroups) evaluate(a *analysis) {
	for _, group := range g {
		// One audit event has one SYSCALL and may have multiple EXECVE parts.
		// A serial collision makes attribution ambiguous.
		if len(group.calls) != 1 || len(group.execRefs) == 0 {
			if group.mayExec() {
				a.blocked(auditRules...)
			}
			continue
		}
		o := group.calls[0]
		f := o.Audit
		exec, known := execCall(f)
		if !known || !exec || f.Success == nil {
			a.blocked(auditRules...)
			continue
		}
		check := func(id string, match bool) {
			a.covered(id)
			if exec && *f.Success && match {
				s := indicator(o, id, StatusObserved)
				s.EvidenceRefs = append(s.EvidenceRefs, group.execRefs...)
				a.emit(s)
			}
		}
		if f.UID != nil && *f.UID >= 0 && uint64(*f.UID) < 4294967295 {
			check("audit_web_exec_www", *f.UID == 33)
			check("audit_web_exec_nonroot", *f.UID == 65532)
		} else if exec && *f.Success {
			a.blocked("audit_web_exec_www", "audit_web_exec_nonroot")
		}
		rawAUID := strings.ToLower(strings.TrimSpace(f.AUID))
		if auid, err := strconv.ParseUint(rawAUID, 10, 32); err == nil && auid != 4294967295 {
			check("audit_user_exec", auid >= 1000)
		} else if rawAUID == "unset" || rawAUID == "-1" || rawAUID == "4294967295" {
			check("audit_user_exec", false)
		} else if exec && *f.Success {
			a.blocked("audit_user_exec")
		}
	}
}
