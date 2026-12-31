package logdetect

import (
	"reflect"
	"slices"
	"strconv"
	"testing"
	"time"
)

func TestWindows(t *testing.T) {
	var obs []Observation
	for i, v := range []string{"a", "a", "b", "c"} {
		o := event(strconv.Itoa(i), WebFields{AuthAccount: v, JWTAccount: v})
		o.Timestamp = start.Add(time.Duration([]int{0, 1, 2, 601}[i]) * time.Second)
		obs = append(obs, o)
	}
	obs[2].SourceIP = "::ffff:192.0.2.1"
	r := web(obs...)
	s := hits(r, "art_multi_account")
	if len(s) != 1 || s[0].Count != 3 || !slices.Equal(s[0].EvidenceRefs, []string{"1", "2", "3"}) {
		t.Errorf("window=%v", s)
	}
	slices.Reverse(obs)
	if !reflect.DeepEqual(r, web(obs...)) {
		t.Error("order dependent")
	}
	for name, change := range map[string]func(*Observation){
		"late":      func(o *Observation) { o.Timestamp = o.Timestamp.Add(time.Nanosecond) },
		"source":    func(o *Observation) { o.Source = "other" },
		"target":    func(o *Observation) { o.Target = "other" },
		"ip":        func(o *Observation) { o.SourceIP = "192.0.2.2" },
		"ambiguous": func(o *Observation) { o.SourceAmbiguous = true },
		"known":     func(o *Observation) { o.KnownLiminwall = true },
	} {
		copyObs := slices.Clone(obs)
		change(&copyObs[0])
		if len(hits(web(copyObs...), "art_multi_account")) > 0 {
			t.Error(name)
		}
	}
	for _, ip := range []string{"", "invalid"} {
		for i := range obs {
			obs[i].SourceIP = ip
		}
		status(t, web(obs...), "art_multi_account", StatusInsufficientData)
	}
}
func TestUserAgents(t *testing.T) {
	obs := []Observation{event("blank", WebFields{UserAgent: " "}), event("dash", WebFields{UserAgent: "-"}), event("dup", WebFields{UserAgent: "synthetic-0"})}
	for i := range 51 {
		id := strconv.Itoa(i)
		obs = append(obs, event(id, WebFields{UserAgent: "synthetic-" + id}))
	}
	status(t, web(obs[:len(obs)-1]...), "web_ua_rotation", StatusNotObserved)
	s := hits(web(obs...), "web_ua_rotation")
	if len(s) != 1 || s[0].Count != 51 || s[0].Summary == "" {
		t.Errorf("rotation %v", s)
	}
}

func TestWindowBlockedByUnusableSibling(t *testing.T) {
	clean := event("clean", WebFields{AuthAccount: "clean-user", UserAgent: "clean-ua"})
	bad := event("bad-ip", WebFields{AuthAccount: "unusable-user", UserAgent: "unusable-ua"})
	bad.SourceIP = "192.0.2.9:4711"
	r := web(bad, clean)
	status(t, r, "art_multi_account", StatusInsufficientData)
	status(t, r, "web_ua_rotation", StatusInsufficientData)
}
