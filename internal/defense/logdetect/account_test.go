package logdetect

import (
	"strconv"
	"testing"
	"time"
)

func TestAccounts(t *testing.T) {
	for _, v := range []string{"artex-sample", "REDTEAM-SAMPLE", `CORP\artex-sample`, `CORP\\REDTEAM-SAMPLE`, "sample@lab.local", "sample@lab.test", "sample@x-1.lab.local", "sample@test.lab", "sample@test.local"} {
		r := web(event("ref", WebFields{AuthAccount: v, JWTAccount: v}))
		if s := hits(r, "art_account"); len(s) != 1 {
			t.Errorf("account %q count=%d", v, len(s))
		}
	}
	for _, p := range []string{"coupon", "crypto", "pay", "acl", "bac", "bact", "ssrf", "gdpr", "csrf", "nosql", "adm", "cim", `CORP\adm`} {
		r := web(event("ref", WebFields{AuthAccount: p + "42"}))
		status(t, r, "art_typed_account_candidate", StatusManualReview)
		status(t, r, "art_account", StatusNotObserved)
	}
	for _, v := range []string{"", "-", "none", "Invalid", "admin", "Bearer", "basic", "digest", "other"} {
		r := web(event("1", WebFields{AuthAccount: v}), event("2", WebFields{AuthAccount: "sample-a", JWTAccount: "sample-b"}))
		if len(r.Signals) > 0 {
			t.Errorf("placeholder %q counted", v)
		}
	}
	for _, v := range []string{"notartex", "sample@lab.local.example", "sample@x.y.lab.test", "xadm42", "acl"} {
		if len(web(event("1", WebFields{AuthAccount: v})).Signals) > 0 {
			t.Errorf("false positive %q", v)
		}
	}
}
func TestEpoch(t *testing.T) {
	for _, d := range []int64{-1, 0, 300, 301} {
		o := event("ref", WebFields{AuthAccount: "artex-" + strconv.FormatInt(start.Unix()-d, 10) + "-x"})
		s := hits(web(o), "art_account_epoch")
		if len(s) != 1 || s[0].Epoch == nil || *s[0].Epoch != start.Unix()-d || s[0].DeltaSeconds == nil || *s[0].DeltaSeconds != d || s[0].NearEvent == nil || *s[0].NearEvent != (d >= 0 && d <= 300) {
			t.Errorf("delta %d: %v", d, s)
		}
	}
	for _, v := range []string{"1767225600000", "91767225600", "17672256001", "17672256001767225600", "1900000000"} {
		if len(hits(web(event("a", WebFields{JWTAccount: "redteam-" + v})), "art_account_epoch")) != 0 {
			t.Error("bad epoch", v)
		}
	}
	o := event("a", WebFields{JWTAccount: "redteam-1800000000"})
	o.Timestamp = time.Time{}
	status(t, web(o), "art_account_epoch", StatusInsufficientData)
	status(t, web(o, event("b", WebFields{JWTAccount: "ordinary-user"})), "art_account_epoch", StatusInsufficientData)
}
