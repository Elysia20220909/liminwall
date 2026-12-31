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

func isPlaceholderAccount(name string) bool {
	switch name {
	case "", "-", "none", "invalid", "admin", "bearer", "basic", "digest", "other":
		return true
	}
	return false
}

func matchesArtAccount(name string) bool {
	return strings.HasPrefix(name, "artex") || strings.HasPrefix(name, "redteam") || labDomain.MatchString(name)
}

func (a *analysis) classifyAccount(o Observation, name string) {
	short := ""
	if i := strings.LastIndexByte(name, '\\'); i >= 0 && i+1 < len(name) {
		if candidate := name[i+1:]; !isPlaceholderAccount(candidate) {
			short = candidate
		}
	}
	a.covered("art_account", "art_typed_account_candidate")
	switch {
	case matchesArtAccount(name) || (short != "" && matchesArtAccount(short)):
		a.emit(indicator(o, "art_account", StatusObserved))
	case typedName.MatchString(name) || (short != "" && typedName.MatchString(short)):
		a.emit(indicator(o, "art_typed_account_candidate", StatusManualReview))
	}
	if o.Timestamp.IsZero() {
		a.blocked("art_account_epoch")
		return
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

// Only normalized, non-placeholder identities enter the distinct counter.
// Neither the account nor its source field is retained in a signal.
func (a *analysis) accounts(o Observation) []string {
	if o.Web.UnreadAccount {
		a.blocked("art_account", "art_typed_account_candidate", "art_account_epoch", "art_multi_account")
	}
	var names []string
	seen := map[string]bool{}
	for _, raw := range []string{o.Web.AuthAccount, o.Web.JWTAccount} {
		name := strings.ToLower(strings.TrimSpace(raw))
		if isPlaceholderAccount(name) || seen[name] {
			continue
		}
		seen[name] = true
		names = append(names, name)
		a.classifyAccount(o, name)
	}
	for _, raw := range o.Web.ExtraAccounts {
		name := strings.ToLower(strings.TrimSpace(raw))
		if isPlaceholderAccount(name) || seen[name] {
			continue
		}
		seen[name] = true
		a.classifyAccount(o, name)
	}
	return names
}
