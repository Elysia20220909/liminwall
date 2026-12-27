package db

import (
	"net"
	"strconv"
	"strings"

	"golang.org/x/net/publicsuffix"
)

// 归一化自然键 (nkey)：移植自旧 graph/id.go，去掉 StableID 哈希（PG 用 BIGSERIAL 主键 +
// UNIQUE(type, nkey) 去重）。子资产的 nkey 内嵌父资产的 int64 id，把层级编码进键。

func DomainKey(fqdn string) string {
	return strings.TrimSuffix(strings.ToLower(strings.TrimSpace(fqdn)), ".")
}

// RootDomain returns the registrable domain (eTLD+1) for a host and whether the
// host itself IS that apex (§3.1). Edge cases (§3.1 边界处理): an IP literal or a
// host publicsuffix can't classify (localhost / internal / non-ICANN TLD) is
// returned unchanged as its own root with isApex=true — best-effort, never treated
// as a subdomain.
func RootDomain(host string) (root string, isApex bool) {
	h := DomainKey(host)
	if h == "" || net.ParseIP(h) != nil {
		return h, true
	}
	etld1, err := publicsuffix.EffectiveTLDPlusOne(h)
	if err != nil || etld1 == "" {
		return h, true
	}
	return etld1, h == etld1
}

func isASCIIHex(b byte) bool {
	return (b >= '0' && b <= '9') || (b >= 'a' && b <= 'f') || (b >= 'A' && b <= 'F')
}

func isASCIIUUID(s string) bool {
	if len(s) != 36 || s[8] != '-' || s[13] != '-' || s[18] != '-' || s[23] != '-' {
		return false
	}
	for i := 0; i < 36; i++ {
		if i == 8 || i == 13 || i == 18 || i == 23 {
			continue
		}
		if !isASCIIHex(s[i]) {
			return false
		}
	}
	return true
}

// classifyPathSegment returns the placeholder for s, or "" if s is kept verbatim.
// Matches the exact precedence of the original regexp checks:
// numeric -> uuid -> hex (>=16) -> long token (>=24).
func classifyPathSegment(s string) string {
	n := len(s)
	if n == 0 {
		return ""
	}
	if n == 36 && isASCIIUUID(s) {
		return "{uuid}"
	}
	allDigit := true
	allHex := n >= 16
	allToken := n >= 24
	for i := 0; i < n; i++ {
		b := s[i]
		if b >= '0' && b <= '9' {
			continue
		}
		allDigit = false
		if !allHex && !allToken {
			return ""
		}
		if (b >= 'a' && b <= 'f') || (b >= 'A' && b <= 'F') {
			continue
		}
		allHex = false
		if !allToken {
			return ""
		}
		if (b >= 'g' && b <= 'z') || (b >= 'G' && b <= 'Z') || b == '_' || b == '-' {
			continue
		}
		return ""
	}
	if allDigit {
		return "{id}"
	}
	if allHex {
		return "{hex}"
	}
	if allToken {
		return "{token}"
	}
	return ""
}

// TemplatePath collapses high-cardinality path segments into placeholders so the
// graph is not flooded by instances: /user/123 -> /user/{id}.
func TemplatePath(path string) string {
	if path == "" {
		return "/"
	}
	var b strings.Builder
	changed := false
	copied := 0
	for i := 0; i < len(path); {
		slash := strings.IndexByte(path[i:], '/')
		end := len(path)
		if slash >= 0 {
			end = i + slash
		}
		if repl := classifyPathSegment(path[i:end]); repl != "" {
			if !changed {
				b.Grow(len(path))
				changed = true
			}
			b.WriteString(path[copied:i])
			b.WriteString(repl)
			copied = end
		}
		if slash < 0 {
			break
		}
		i = end + 1
	}
	if !changed {
		return path
	}
	b.WriteString(path[copied:])
	return b.String()
}

func defaultPort(scheme, p string) int {
	if p != "" {
		if n, err := strconv.Atoi(p); err == nil {
			return n
		}
	}
	switch scheme {
	case "https":
		return 443
	case "http":
		return 80
	default:
		return 0
	}
}
