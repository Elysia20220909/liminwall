package logdetect

import (
	"cmp"
	"net/netip"
	"slices"
	"strings"
	"time"
)

const window = 10 * time.Minute

type windowKey struct {
	source, target string
	ip             netip.Addr
}
type windowEvent struct {
	at       time.Time
	ref      string
	accounts []string
	ua       string
}
type windowGroups map[windowKey][]windowEvent

func (g windowGroups) add(a *analysis, o Observation, accounts []string) {
	ua := strings.TrimSpace(o.Web.UserAgent)
	if ua == "-" {
		ua = ""
	}
	ip, ok := sourceAddr(o)
	if !ok || o.SourceAmbiguous || !present(o.Source) || !present(o.Target) || o.Timestamp.IsZero() {
		if len(accounts) > 0 {
			a.blocked("art_multi_account")
		}
		if ua != "" {
			a.blocked("web_ua_rotation")
		}
		return
	}
	if len(accounts) == 0 && ua == "" {
		return
	}
	key := windowKey{o.Source, o.Target, ip}
	g[key] = append(g[key], windowEvent{o.Timestamp.UTC(), o.Ref, accounts, ua})
}

func (g windowGroups) evaluate(a *analysis) {
	for key, events := range g {
		slices.SortStableFunc(events, func(x, y windowEvent) int {
			return cmp.Or(x.at.Compare(y.at), strings.Compare(x.ref, y.ref))
		})
		key.peak(a, events, "art_multi_account", 3, func(e windowEvent) []string { return e.accounts })
		key.peak(a, events, "web_ua_rotation", 51, func(e windowEvent) []string {
			if e.ua == "" {
				return nil
			}
			return []string{e.ua}
		})
	}
}

// Report the earliest peak per key. Process equal timestamps together and
// collect evidence only once, avoiding quadratic copies in dense windows.
func (k windowKey) peak(a *analysis, events []windowEvent, id string, threshold int, values func(windowEvent) []string) {
	counts := map[string]int{}
	left, begin, end, maxCount := 0, 0, 0, 0
	for i, e := range events {
		for e.at.Sub(events[left].at) > window {
			for _, v := range values(events[left]) {
				counts[v]--
				if counts[v] == 0 {
					delete(counts, v)
				}
			}
			left++
		}
		for _, v := range values(e) {
			counts[v]++
		}
		if i+1 < len(events) && events[i+1].at.Equal(e.at) {
			continue
		}
		if len(counts) > maxCount {
			begin, end, maxCount = left, i+1, len(counts)
		}
	}
	if maxCount == 0 {
		return
	}
	a.covered(id)
	if maxCount < threshold {
		return
	}
	s := Signal{RuleID: id, Status: StatusSuspicious, Source: k.source, Target: k.target, SourceIP: k.ip.String(), Count: maxCount}
	if id == "web_ua_rotation" {
		s.Summary = "Shared NAT or proxy traffic can combine multiple clients."
	}
	for _, e := range events[begin:end] {
		if len(values(e)) != 0 {
			s.EvidenceRefs = append(s.EvidenceRefs, e.ref)
		}
	}
	a.emit(s)
}
