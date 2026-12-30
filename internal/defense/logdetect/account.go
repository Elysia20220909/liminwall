package logdetect

import (
	"regexp"
	"strconv"
	"strings"
)

var (
	labDomain    = regexp.MustCompile(`^[^@\s]+@(?:(?:[a-z0-9-]+\.)?lab\.(?:local|test)|test\.(?:local|lab))$`)
	typedName    = regexp.MustCompile(`^(?:coupon|crypto|pay|acl|bac|bact|ssrf|gdpr|csrf|nosql|adm|cim)[0-9]+`)
	epochPattern = regexp.MustCompile(`(?:^|[^0-9])(1[78][0-9]{8})(?:[^0-9]|$)`)
)

// Only normalized, non-placeholder identities enter the distinct counter.
// Neither the account nor its source field is retained in a signal.
func (a *analysis) accounts(o Observation) []string {
	var names []string
	for _, raw := range []string{o.Web.AuthAccount, o.Web.JWTAccount} {
		name := strings.ToLower(strings.TrimSpace(raw))
		switch name {
		case "", "-", "none", "invalid", "admin", "bearer", "basic", "digest", "other":
			continue
		}
		if len(names) > 0 && names[0] == name {
			continue
		}
		names = append(names, name)
		a.covered("art_account", "art_typed_account_candidate")
		switch {
		case strings.HasPrefix(name, "artex"), strings.HasPrefix(name, "redteam"), labDomain.MatchString(name):
			a.emit(indicator(o, "art_account", StatusObserved))
		case typedName.MatchString(name):
			a.emit(indicator(o, "art_typed_account_candidate", StatusManualReview))
		}
		if o.Timestamp.IsZero() {
			a.blocked("art_account_epoch")
			continue
		}
		a.covered("art_account_epoch")
		if m := epochPattern.FindStringSubmatch(name); m != nil {
			epoch, _ := strconv.ParseInt(m[1], 10, 64)
			delta := o.Timestamp.Unix() - epoch
			near := delta >= 0 && delta <= 300
			s := indicator(o, "art_account_epoch", StatusObserved)
			s.Epoch, s.DeltaSeconds, s.NearEvent = &epoch, &delta, &near
			a.emit(s)
		}
	}
	return names
}
