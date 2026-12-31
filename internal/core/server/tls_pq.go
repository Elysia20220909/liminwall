package server

import (
	"crypto/tls"
	"fmt"
	"slices"

	"github.com/Elysia20220909/liminwall/internal/core/locale"
)

// IsPostQuantumCurve accepts hybrid and standalone ML-KEM in TLS 1.3.
func IsPostQuantumCurve(id tls.CurveID) bool {
	return id == tls.X25519MLKEM768 || id == tls.SecP256r1MLKEM768 || IsStrictPostQuantumCurve(id)
}

// IsStrictPostQuantumCurve accepts ML-KEM-1024 alone or paired with P-384.
func IsStrictPostQuantumCurve(id tls.CurveID) bool {
	return id == tls.SecP384r1MLKEM1024 || id == tls.MLKEM1024
}

// PostQuantumCurveNames lists the groups accepted by -tls-pq-only.
func PostQuantumCurveNames() []string {
	return append([]string{tls.X25519MLKEM768.String(), tls.SecP256r1MLKEM768.String()}, StrictPostQuantumCurveNames()...)
}

// StrictPostQuantumCurveNames lists the groups accepted by -tls-pq-strict.
func StrictPostQuantumCurveNames() []string {
	return []string{tls.SecP384r1MLKEM1024.String(), tls.MLKEM1024.String()}
}

// EnforcePostQuantumKeyExchange requires TLS 1.3 with ML-KEM on the server.
func EnforcePostQuantumKeyExchange(cfg *tls.Config) {
	if cfg == nil {
		return
	}
	enforceKeyExchangePolicy(cfg, false)
}

// EnforceStrictPostQuantumKeyExchange asks for a new key share when a client
// supports P-384 with ML-KEM-1024 but initially sends only weaker shares.
func EnforceStrictPostQuantumKeyExchange(cfg *tls.Config) {
	if cfg == nil {
		return
	}
	cfg.CurvePreferences = []tls.CurveID{tls.SecP384r1MLKEM1024, tls.MLKEM1024}
	enforceKeyExchangePolicy(cfg, true)
}

func enforceKeyExchangePolicy(cfg *tls.Config, strict bool) {
	allowed := IsPostQuantumCurve
	if strict {
		allowed = IsStrictPostQuantumCurve
	}
	prev := cfg.VerifyConnection
	cfg.VerifyConnection = func(cs tls.ConnectionState) error {
		if prev != nil {
			if err := prev(cs); err != nil {
				return err
			}
		}
		if cs.Version != tls.VersionTLS13 || !allowed(cs.CurveID) {
			return fmt.Errorf(locale.T("TLS 1.3 で許可された耐量子鍵交換（ML-KEM）を交渉できなかったため接続を拒否しました（version=%s, group=%s）"),
				tls.VersionName(cs.Version), cs.CurveID.String())
		}
		return nil
	}

	// A config returned by GetConfigForClient replaces the original policy.
	// Apply it to a clone so the caller's shared config remains untouched.
	previous := cfg.GetConfigForClient
	if strict && previous == nil {
		return
	}
	cfg.GetConfigForClient = func(hello *tls.ClientHelloInfo) (*tls.Config, error) {
		var selected *tls.Config
		if previous != nil {
			var err error
			selected, err = previous(hello)
			if err != nil {
				return nil, err
			}
		}
		// Go 1.27 omits standalone ML-KEM-1024 from the defaults. Use the
		// strict group list for peers offering it, even in compatibility mode.
		standalone := slices.Contains(hello.SupportedCurves, tls.MLKEM1024)
		if selected == nil {
			if strict || !standalone {
				return nil, nil
			}
			selected = cfg
		}
		clone := selected.Clone()
		if strict || standalone {
			EnforceStrictPostQuantumKeyExchange(clone)
		} else {
			EnforcePostQuantumKeyExchange(clone)
		}
		return clone, nil
	}
}
