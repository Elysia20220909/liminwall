// Package closedloop evaluates small transparent rules against separately
// labeled tuning and held-out datasets. It never executes an attack, runs a SIEM
// rule, deploys a change, or treats offline replay as live defensive validation.
package closedloop

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Elysia20220909/liminwall/internal/core/locale"
)

const EngineVersion = "aegis-exact-contains-v1"
const MaxCombinedBytes = 2 << 20
const MaxEvents = 1000
const MaxBranches = 24
const MaxConditions = 12

var ErrInvalid = errors.New(locale.T("Closed-loop の入力が正しくありません"))

// Only fields are searchable; labels and event identities never enter matching.
type Event struct {
	EventID          string                     `json:"event_id"`
	Label            string                     `json:"label"`
	Fields           map[string]json.RawMessage `json:"fields"`
	OccurredAt       string                     `json:"occurred_at,omitempty"`
	BaselineAlertAt  string                     `json:"baseline_alert_at,omitempty"`
	CandidateAlertAt string                     `json:"candidate_alert_at,omitempty"`

	scalars            map[string]string
	contentDigest      string
	occurredTime       time.Time
	baselineAlertTime  time.Time
	candidateAlertTime time.Time
}
type Condition struct {
	Field         string `json:"field"`
	Op            string `json:"op"`
	Value         string `json:"value"`
	CaseSensitive bool   `json:"case_sensitive"`
}
type Branch struct {
	All []Condition `json:"all"`
}
type Rule struct {
	Name string   `json:"name"`
	Any  []Branch `json:"any"`
}
type Input struct {
	Scenario                     string `json:"scenario"`
	FindingID                    int64  `json:"finding_id,string,omitempty"`
	CaseID                       int64  `json:"case_id,string,omitempty"`
	BaselineRule                 Rule   `json:"baseline_rule"`
	CandidateRule                Rule   `json:"candidate_rule"`
	TuningLogs                   string `json:"tuning_logs"`
	EvaluationLogs               string `json:"evaluation_logs"`
	Notes                        string `json:"notes"`
	TimestampProvenanceConfirmed bool   `json:"timestamp_provenance_confirmed"`
}
type Provenance struct {
	SHA256  string `json:"sha256"`
	Events  int    `json:"events"`
	Attacks int    `json:"attacks"`
	Benign  int    `json:"benign"`
}
type Dataset struct {
	Events     []Event
	Provenance Provenance
}
type Counts struct {
	TP            int `json:"tp"`
	FP            int `json:"fp"`
	TN            int `json:"tn"`
	FN            int `json:"fn"`
	UnknownAttack int `json:"unknown_attack"`
	UnknownBenign int `json:"unknown_benign"`
}
type Metrics struct {
	Counts
	Precision         *float64 `json:"precision"`
	Recall            *float64 `json:"recall"`
	FalsePositiveRate *float64 `json:"false_positive_rate"`
	Accuracy          *float64 `json:"accuracy"`
	MTTDSeconds       *float64 `json:"mttd_seconds"`
	TimedDetections   int      `json:"timed_detections"`
}
type Evidence struct {
	EventID       string   `json:"event_id"`
	Label         string   `json:"label"`
	Baseline      string   `json:"baseline"`
	Candidate     string   `json:"candidate"`
	MissingFields []string `json:"missing_fields"`
}
type Comparison struct {
	Baseline  Metrics `json:"baseline"`
	Candidate Metrics `json:"candidate"`
}
type Result struct {
	Engine                   string     `json:"engine"`
	Scope                    string     `json:"scope"`
	Tuning                   Provenance `json:"tuning"`
	Evaluation               Provenance `json:"evaluation"`
	BaselineRuleSHA256       string     `json:"baseline_rule_sha256"`
	CandidateRuleSHA256      string     `json:"candidate_rule_sha256"`
	TuningComparison         Comparison `json:"tuning_comparison"`
	EvaluationComparison     Comparison `json:"evaluation_comparison"`
	Evidence                 []Evidence `json:"evidence"`
	NextValidationPriorities []Priority `json:"next_validation_priorities"`
	Warnings                 []string   `json:"warnings"`
}
type Priority struct {
	Kind     string   `json:"kind"`
	EventIDs []string `json:"event_ids"`
}
type Suggestion struct {
	CandidateRule      Rule        `json:"candidate_rule"`
	Tuning             Provenance  `json:"tuning"`
	AddedConditions    []Condition `json:"added_conditions"`
	UnresolvedEventIDs []string    `json:"unresolved_event_ids"`
	Warnings           []string    `json:"warnings"`
}

func invalid(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalid, fmt.Sprintf(format, args...))
}

// invalidMsg は書式引数のない検証エラー用である。文言が locale.T で決まる実行時の値なので
// invalid の書式文字列の位置に置くと go vet が拒否する。そのため %s 引数で包む。
func invalidMsg(msg string) error {
	return fmt.Errorf("%w: %s", ErrInvalid, msg)
}
func Hash(raw []byte) string    { h := sha256.Sum256(raw); return hex.EncodeToString(h[:]) }
func ruleHash(rule Rule) string { raw, _ := json.Marshal(rule); return Hash(raw) }
func ValidateRule(rule Rule) error {
	if len(rule.Name) == 0 || utf8.RuneCountInString(rule.Name) > 120 {
		return invalidMsg(locale.T("ルール名は1~120文字にしてください"))
	}
	if len(rule.Any) == 0 || len(rule.Any) > MaxBranches {
		return invalid(locale.T("ルールの any は、1~%d個の分岐にしてください"), MaxBranches)
	}
	for _, branch := range rule.Any {
		if len(branch.All) == 0 || len(branch.All) > MaxConditions {
			return invalid(locale.T("all は、1~%d個の条件にしてください"), MaxConditions)
		}
		for _, c := range branch.All {
			if c.Field == "" || len(c.Field) > 128 || strings.TrimSpace(c.Field) != c.Field || reservedField(c.Field) {
				return invalidMsg(locale.T("ルールは fields 内の有効なフィールドのみ参照できます"))
			}
			if c.Op != "equals" && c.Op != "contains" {
				return invalidMsg(locale.T("対応している演算子は equals と contains です"))
			}
			if c.Value == "" || len(c.Value) > 1024 {
				return invalidMsg(locale.T("条件の値は1~1024バイトにしてください"))
			}
		}
	}
	return nil
}

type compiledCondition struct {
	field         string
	expected      string
	isContains    bool
	caseSensitive bool
}
type compiledBranch struct {
	all []compiledCondition
}
type compiledRule struct {
	any []compiledBranch
}

func compileCondition(c Condition) compiledCondition {
	expected := c.Value
	if !c.CaseSensitive {
		expected = strings.ToLower(expected)
	}
	return compiledCondition{field: c.Field, expected: expected, isContains: c.Op == "contains", caseSensitive: c.CaseSensitive}
}
func compileRule(rule Rule) compiledRule {
	branches := make([]compiledBranch, len(rule.Any))
	for i, branch := range rule.Any {
		conds := make([]compiledCondition, len(branch.All))
		for j, c := range branch.All {
			conds[j] = compileCondition(c)
		}
		branches[i] = compiledBranch{all: conds}
	}
	return compiledRule{any: branches}
}
func cloneRule(rule Rule) Rule {
	out := Rule{Name: rule.Name}
	if rule.Any != nil {
		out.Any = make([]Branch, len(rule.Any))
		for i, b := range rule.Any {
			if b.All != nil {
				out.Any[i].All = make([]Condition, len(b.All))
				copy(out.Any[i].All, b.All)
			}
		}
	}
	return out
}
func eventScalar(e Event, field string) (string, bool) {
	if e.scalars != nil {
		v, ok := e.scalars[field]
		return v, ok
	}
	raw, ok := e.Fields[field]
	if !ok {
		return "", false
	}
	v, _ := scalar(raw)
	return v, true
}
func match(e Event, rule Rule) (string, []string) {
	return matchCompiled(e, compileRule(rule), true)
}
func matchCompiled(e Event, rule compiledRule, needMissing bool) (string, []string) {
	unknown := false
	var missing map[string]bool
	for _, branch := range rule.any {
		branchUnknown, branchFalse := false, false
		for _, c := range branch.all {
			value, ok := eventScalar(e, c.field)
			if !ok {
				branchUnknown = true
				if needMissing {
					if missing == nil {
						missing = map[string]bool{}
					}
					missing[c.field] = true
				}
				continue
			}
			if !c.caseSensitive {
				value = toLowerFast(value)
			}
			hit := value == c.expected
			if c.isContains {
				hit = strings.Contains(value, c.expected)
			}
			if !hit {
				branchFalse = true
				if !needMissing {
					break
				}
			}
		}
		if !branchFalse && !branchUnknown {
			if needMissing {
				return "match", []string{}
			}
			return "match", nil
		}
		if !branchFalse && branchUnknown {
			unknown = true
		}
	}
	if unknown {
		if !needMissing {
			return "unknown", nil
		}
		list := make([]string, 0, len(missing))
		for field := range missing {
			list = append(list, field)
		}
		sort.Strings(list)
		return "unknown", list
	}
	if needMissing {
		return "no_match", []string{}
	}
	return "no_match", nil
}
func ratio(n, d int) *float64 {
	if d == 0 {
		return nil
	}
	value := float64(n) / float64(d)
	return &value
}
func detectionDelay(e Event, kind string) (float64, bool) {
	if e.scalars != nil {
		occ := e.occurredTime
		at := e.baselineAlertTime
		if kind == "candidate" {
			at = e.candidateAlertTime
		}
		if !occ.IsZero() && !at.IsZero() {
			return at.Sub(occ).Seconds(), true
		}
		return 0, false
	}
	at := e.BaselineAlertAt
	if kind == "candidate" {
		at = e.CandidateAlertAt
	}
	if e.OccurredAt != "" && at != "" {
		start, _ := time.Parse(time.RFC3339Nano, e.OccurredAt)
		end, _ := time.Parse(time.RFC3339Nano, at)
		return end.Sub(start).Seconds(), true
	}
	return 0, false
}
func recordMetric(out *Metrics, totalDelay *float64, e Event, state, kind string, timestampsConfirmed bool) {
	if e.Label == "attack" {
		switch state {
		case "match":
			out.TP++
		case "no_match":
			out.FN++
		default:
			out.UnknownAttack++
		}
	} else {
		switch state {
		case "match":
			out.FP++
		case "no_match":
			out.TN++
		default:
			out.UnknownBenign++
		}
	}
	if timestampsConfirmed && e.Label == "attack" && state == "match" {
		if delay, ok := detectionDelay(e, kind); ok {
			*totalDelay += delay
			out.TimedDetections++
		}
	}
}
func finalizeMetrics(out *Metrics, totalDelay float64, total int, timestampsConfirmed bool) {
	out.Precision = ratio(out.TP, out.TP+out.FP)
	if out.UnknownAttack == 0 {
		out.Recall = ratio(out.TP, out.TP+out.FN)
	}
	if out.UnknownBenign == 0 {
		out.FalsePositiveRate = ratio(out.FP, out.FP+out.TN)
	}
	if out.UnknownAttack+out.UnknownBenign == 0 {
		out.Accuracy = ratio(out.TP+out.TN, total)
	}
	// Partial timestamp samples must not masquerade as a full MTTD estimate.
	if timestampsConfirmed && out.TP > 0 && out.TimedDetections == out.TP {
		value := totalDelay / float64(out.TP)
		out.MTTDSeconds = &value
	}
}
func compareCompiled(events []Event, baseline, candidate compiledRule, confirmed bool) Comparison {
	var baseM, candM Metrics
	var baseDelay, candDelay float64
	for _, e := range events {
		bState, _ := matchCompiled(e, baseline, false)
		cState, _ := matchCompiled(e, candidate, false)
		recordMetric(&baseM, &baseDelay, e, bState, "baseline", confirmed)
		recordMetric(&candM, &candDelay, e, cState, "candidate", confirmed)
	}
	finalizeMetrics(&baseM, baseDelay, len(events), confirmed)
	finalizeMetrics(&candM, candDelay, len(events), confirmed)
	return Comparison{Baseline: baseM, Candidate: candM}
}
func evaluateHeldOut(events []Event, baseline, candidate compiledRule, confirmed bool) (Comparison, []Evidence, []Priority) {
	var baseM, candM Metrics
	var baseDelay, candDelay float64
	evidence := make([]Evidence, 0, len(events))
	var missingFieldsIDs, missedAttackIDs, falsePositiveIDs []string
	for _, e := range events {
		bState, _ := matchCompiled(e, baseline, false)
		cState, missing := matchCompiled(e, candidate, true)
		recordMetric(&baseM, &baseDelay, e, bState, "baseline", confirmed)
		recordMetric(&candM, &candDelay, e, cState, "candidate", confirmed)
		evidence = append(evidence, Evidence{EventID: e.EventID, Label: e.Label, Baseline: bState, Candidate: cState, MissingFields: missing})
		if cState == "unknown" {
			missingFieldsIDs = append(missingFieldsIDs, e.EventID)
		} else if e.Label == "attack" && cState == "no_match" {
			missedAttackIDs = append(missedAttackIDs, e.EventID)
		} else if e.Label == "benign" && cState == "match" {
			falsePositiveIDs = append(falsePositiveIDs, e.EventID)
		}
	}
	finalizeMetrics(&baseM, baseDelay, len(events), confirmed)
	finalizeMetrics(&candM, candDelay, len(events), confirmed)
	priorities := []Priority{}
	for _, p := range []struct {
		kind string
		ids  []string
	}{{"missing_fields", missingFieldsIDs}, {"missed_attack", missedAttackIDs}, {"false_positive", falsePositiveIDs}} {
		if len(p.ids) > 0 {
			priorities = append(priorities, Priority{Kind: p.kind, EventIDs: p.ids})
		}
	}
	return Comparison{Baseline: baseM, Candidate: candM}, evidence, priorities
}
func Evaluate(in Input) (*Result, error) {
	if strings.TrimSpace(in.Scenario) == "" || utf8.RuneCountInString(in.Scenario) > 200 || utf8.RuneCountInString(in.Notes) > 4000 || in.FindingID < 0 || in.CaseID < 0 {
		return nil, invalidMsg(locale.T("シナリオ(1~200文字)、メモ(4000文字以下)、関連 ID を確認してください"))
	}
	if len(in.TuningLogs)+len(in.EvaluationLogs) > MaxCombinedBytes {
		return nil, invalidMsg(locale.T("2つのデータセットの合計は 2 MiB 以下にしてください"))
	}
	if err := ValidateRule(in.BaselineRule); err != nil {
		return nil, err
	}
	if err := ValidateRule(in.CandidateRule); err != nil {
		return nil, err
	}
	tuning, err := ParseDataset(in.TuningLogs)
	if err != nil {
		return nil, err
	}
	evaluation, err := ParseDataset(in.EvaluationLogs)
	if err != nil {
		return nil, err
	}
	ids := make(map[string]bool, len(tuning.Events))
	contents := make(map[string]bool, len(tuning.Events))
	for _, event := range tuning.Events {
		ids[event.EventID] = true
		contents[contentHash(event)] = true
	}
	for _, event := range evaluation.Events {
		if ids[event.EventID] || contents[contentHash(event)] {
			return nil, invalid(locale.T("改善用と評価用のデータが重なっています: %s"), event.EventID)
		}
	}
	compiledBaseline := compileRule(in.BaselineRule)
	compiledCandidate := compileRule(in.CandidateRule)
	tuningComp := compareCompiled(tuning.Events, compiledBaseline, compiledCandidate, in.TimestampProvenanceConfirmed)
	evalComp, evidence, priorities := evaluateHeldOut(evaluation.Events, compiledBaseline, compiledCandidate, in.TimestampProvenanceConfirmed)
	out := &Result{Engine: EngineVersion, Scope: "offline_labeled_rule_evaluation", Tuning: tuning.Provenance, Evaluation: evaluation.Provenance, BaselineRuleSHA256: ruleHash(in.BaselineRule), CandidateRuleSHA256: ruleHash(in.CandidateRule), TuningComparison: tuningComp, EvaluationComparison: evalComp, Evidence: evidence, NextValidationPriorities: priorities, Warnings: []string{"offline_only", "labels_supplied_by_uploader", "held_out_status_declared_by_uploader", "candidate_requires_independent_live_validation"}}
	if evaluation.Provenance.Attacks == 0 || evaluation.Provenance.Benign == 0 {
		out.Warnings = append(out.Warnings, "evaluation_missing_attack_or_benign_class")
	}
	if !in.TimestampProvenanceConfirmed {
		out.Warnings = append(out.Warnings, "mttd_unverified")
	}
	if in.TimestampProvenanceConfirmed && (out.EvaluationComparison.Baseline.MTTDSeconds == nil || out.EvaluationComparison.Candidate.MTTDSeconds == nil) {
		out.Warnings = append(out.Warnings, "mttd_incomplete_timestamps")
	}
	return out, nil
}

// Suggest consults only the tuning set. It adds exact conditions supported by
// missed attack logs which match no benign tuning event. These can overfit and
// are proposals, never asserted as deployable security controls.
func Suggest(tuningLogs string, baseline Rule) (*Suggestion, error) {
	if err := ValidateRule(baseline); err != nil {
		return nil, err
	}
	tuning, err := ParseDataset(tuningLogs)
	if err != nil {
		return nil, err
	}
	candidate := cloneRule(baseline)
	compiledCandidate := compileRule(candidate)
	out := &Suggestion{CandidateRule: candidate, Tuning: tuning.Provenance, AddedConditions: []Condition{}, UnresolvedEventIDs: []string{}, Warnings: []string{"tuning_only", "exact_value_proposals_can_overfit", "review_candidate_before_held_out_evaluation"}}
	if tuning.Provenance.Benign == 0 {
		out.Warnings = append(out.Warnings, "tuning_has_no_benign_controls")
		for _, event := range tuning.Events {
			state, _ := matchCompiled(event, compiledCandidate, false)
			if event.Label == "attack" && state != "match" {
				out.UnresolvedEventIDs = append(out.UnresolvedEventIDs, event.EventID)
			}
		}
		return out, nil
	}
	controlValues := map[string]map[string]bool{}
	controlPresence := map[string]int{}
	for _, event := range tuning.Events {
		if event.Label != "benign" {
			continue
		}
		for field, value := range event.scalars {
			if controlValues[field] == nil {
				controlValues[field] = map[string]bool{}
			}
			controlValues[field][value] = true
			controlPresence[field]++
		}
	}
	for _, event := range tuning.Events {
		if event.Label != "attack" {
			continue
		}
		state, _ := matchCompiled(event, compiledCandidate, false)
		if state == "match" {
			continue
		}
		if len(out.CandidateRule.Any) >= MaxBranches || len(out.AddedConditions) >= 8 {
			out.UnresolvedEventIDs = append(out.UnresolvedEventIDs, event.EventID)
			continue
		}
		fields := make([]string, 0, len(event.scalars))
		for field := range event.scalars {
			lower := toLowerFast(field)
			if lower == "label" || lower == "event_id" || strings.Contains(lower, "timestamp") || strings.HasSuffix(lower, "_id") || lower == "id" {
				continue
			}
			fields = append(fields, field)
		}
		sort.Strings(fields)
		added := false
		for _, field := range fields {
			value := event.scalars[field]
			if value == "" || len(value) > 1024 {
				continue
			}
			condition := Condition{Field: field, Op: "equals", Value: value, CaseSensitive: true}
			// Constant-time lookup against pre-normalized benign controls replaces
			// an unbounded attack x field x control scan. Missing fields are unsafe.
			safe := controlPresence[field] == tuning.Provenance.Benign && !controlValues[field][value]
			if safe && len(out.CandidateRule.Any) < MaxBranches && len(out.AddedConditions) < 8 {
				out.CandidateRule.Any = append(out.CandidateRule.Any, Branch{All: []Condition{condition}})
				compiledCandidate.any = append(compiledCandidate.any, compiledBranch{all: []compiledCondition{compileCondition(condition)}})
				out.AddedConditions = append(out.AddedConditions, condition)
				added = true
				break
			}
		}
		if !added {
			out.UnresolvedEventIDs = append(out.UnresolvedEventIDs, event.EventID)
		}
	}
	if len(out.AddedConditions) > 0 {
		out.CandidateRule.Name = baseline.Name
		if utf8.RuneCountInString(out.CandidateRule.Name) > 110 {
			out.CandidateRule.Name = string([]rune(out.CandidateRule.Name)[:110])
		}
		out.CandidateRule.Name += " candidate"
	}
	return out, nil
}
