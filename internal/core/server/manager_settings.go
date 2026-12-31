package server

import (
	"encoding/json"
	"errors"
	actool "github.com/Autumn-27/norma/tool"
	"github.com/Elysia20220909/liminwall/internal/ai/agent"
	"github.com/Elysia20220909/liminwall/internal/containment/torpolicy"
	"github.com/Elysia20220909/liminwall/internal/containment/traffic"
	pgdb "github.com/Elysia20220909/liminwall/internal/core/db"
	"github.com/Elysia20220909/liminwall/internal/core/locale"
	"github.com/Elysia20220909/liminwall/internal/security/notify"
	"github.com/Elysia20220909/liminwall/internal/security/secretbox"
	"log"
	"maps"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// TrafficEnabled reports whether traffic capture is on (default off). When off,
// no proxy/traffic tools/prompt are injected into agents (nothing is recorded).
func (m *Manager) TrafficEnabled() bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.trafficOn || SandboxNet != nil
}

// publishRunnerCA copies the recording proxy's CA certificate — the public half only — to
// <data>/runner-ca, the one directory of the proxy's the runner container is shown. The private
// key stays in traffic/_ca, which the runner never sees.
func publishRunnerCA(dataDir, caCert string) (string, error) {
	pem, err := os.ReadFile(caCert)
	if err != nil {
		return "", err
	}
	out := filepath.Join(dataDir, "runner-ca", "ca-cert.pem")
	if err := os.MkdirAll(filepath.Dir(out), 0o755); err != nil {
		return "", err
	}
	return out, os.WriteFile(out, pem, 0o644)
}

// SetTrafficEnabled persists and applies the traffic-capture toggle. Callers must
// rebuild the agents (applyLLM) afterwards so the new proxy/tools/prompt take hold.
func (m *Manager) SetTrafficEnabled(on bool) error {
	if !on && SandboxNet != nil {
		return errors.New(locale.T("コマンドのランナーを使う構成では、通信の記録を切れません。記録プロキシが、通信を許可ルールで判定する唯一の場所だからです"))
	}
	if err := m.pg.SetBool(settingTrafficCapture, on); err != nil {
		return err
	}
	m.mu.Lock()
	m.trafficOn = on
	m.mu.Unlock()
	// Inject (on) or strip (off) the recording proxy + CA on the browser MCP so
	// Playwright routes through the MITM. Must run after the flag flip above, since
	// ProxyAddr/ProxyCACert honor it. putSettings rebuilds agents next (applyLLM),
	// which re-spawns the MCP with the new args/env.
	m.syncBrowserMCPProxy()
	return nil
}

// LLMRecordEnabled reports whether LLM request/response recording is on
// (默认关；settings.llm_record). The recorder consults this per call, so the
// toggle takes effect immediately without rebuilding agents.
func (m *Manager) LLMRecordEnabled() bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.llmRecOn
}

// SetLLMRecordEnabled persists and applies the LLM-record toggle. Effective at
// once — no applyLLM needed, since the recorder reads the flag on every call.
func (m *Manager) SetLLMRecordEnabled(on bool) error {
	if err := m.pg.SetBool(settingLLMRecord, on); err != nil {
		return err
	}
	m.mu.Lock()
	m.llmRecOn = on
	m.mu.Unlock()
	return nil
}

// NoaCompactionEnabled reports whether the experimental noa context-compression
// mechanism is on (默认关；settings.noa_compaction). Read per agent run via the
// injected resolver, so a toggle takes effect on the next run without rebuild.
func (m *Manager) NoaCompactionEnabled() bool {
	return m.pg.GetBool(settingNoaCompaction, false)
}

// SetNoaCompaction persists the noa toggle. Effective on the next agent run —
// the resolver reads it per run, so no rebuild is needed.
func (m *Manager) SetNoaCompaction(on bool) error {
	return m.pg.SetBool(settingNoaCompaction, on)
}

// LLMPoolEnabled reports whether LLM failover ("轮询") is on (默认关；
// settings.llm_pool_enabled). Read when the provider chain is built (applyLLM),
// so a change requires a rebuild — putSettings does that.
func (m *Manager) LLMPoolEnabled() bool {
	if m.pg == nil {
		return false
	}
	return m.pg.GetBool(settingLLMPoolOn, false)
}

// SetLLMPoolEnabled persists the failover toggle. Callers rebuild agents
// (applyLLM) afterwards so it takes effect.
func (m *Manager) SetLLMPoolEnabled(on bool) error { return m.pg.SetBool(settingLLMPoolOn, on) }

// LLMPoolBindFallback reports whether an agent/task that is BOUND to a specific
// profile still falls back to the chain when that profile fails (默认关：绑定即
// 独占，失败即失败). Only meaningful while LLMPoolEnabled.
func (m *Manager) LLMPoolBindFallback() bool {
	if m.pg == nil {
		return false
	}
	return m.pg.GetBool(settingLLMPoolBindFallback, false)
}

// SetLLMPoolBindFallback persists the bound-profile fallback toggle. Callers
// rebuild agents (applyLLM) afterwards.
func (m *Manager) SetLLMPoolBindFallback(on bool) error {
	return m.pg.SetBool(settingLLMPoolBindFallback, on)
}

// WebSearch returns the current web-search config: whether it is enabled, the
// backend ("ddgs" | "brave-free" | "tavily"), the Brave API key, the Tavily API
// key (each empty unless set), and the dedicated egress proxy (empty = direct).
func (m *Manager) WebSearch() (on bool, backend, braveKey, tavilyKey, proxy string) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	backend = m.webSearchBackend
	if backend == "" {
		backend = defaultWebSearchBackend
	}
	return m.webSearchOn, backend, m.braveKey, m.tavilyKey, m.webSearchProxy
}

// WebSearchOpts returns the config as the agent-package struct the server pushes
// into each agent. Disabled when off, or when a keyed backend is selected without
// its key (so a half-configured backend never silently drops the tool at session build).
func (m *Manager) WebSearchOpts() agent.WebSearchOpts {
	on, backend, braveKey, tavilyKey, proxy := m.WebSearch()
	if on && backend == "brave-free" && strings.TrimSpace(braveKey) == "" {
		on = false
	}
	if on && backend == "tavily" && strings.TrimSpace(tavilyKey) == "" {
		on = false
	}
	m.mu.RLock()
	proxyUnreadable := m.webSearchProxyUnreadable
	m.mu.RUnlock()
	if proxyUnreadable {
		on = false // its proxy does not open: searching directly would go around it
	}
	o := agent.WebSearchOpts{Enabled: on, Backend: backend, BraveKey: braveKey, TavilyKey: tavilyKey, Proxy: proxy}
	if backend == deepSeekWebSearchBackend {
		o.DeepSeekBaseURL, o.DeepSeekAPIKey, o.DeepSeekModel = m.deepSeekSearchCreds()
	}
	// norma は解析できないプロキシを付けずに直接つなぐので、そのときは検索を渡さない（#234）。
	// 保存のときに断る（SetWebSearch）が、以前の版で保存した値がある。
	if proxy != "" && proxyAddrUnusable(proxy) { // as norma gets it: norma does not trim it
		o.Enabled = false
	}
	return o
}

// deepSeekSearchCreds resolves the credentials the "deepseek" search backend
// borrows from the active LLM profile (it has no key of its own). Whether that
// profile can actually drive server-side search — DeepSeek exposes it only on
// the Anthropic-format endpoint — is deliberately NOT validated here: the UI
// states the requirement and the user decides. A profile that can't serve it
// simply fails at search time (or at the settings page's 测试 button), which is
// the same feedback every other backend gives for a bad key.
func (m *Manager) deepSeekSearchCreds() (baseURL, apiKey, model string) {
	p, err := m.pg.ActiveProfile()
	if err != nil || p == nil {
		return "", "", ""
	}
	return p.BaseURL, p.APIKey, p.Model
}

// loadSearchKeys reads the stored web-search API keys into memory. A sealed value
// that does not open — no box yet, or another master key — leaves the key empty and
// marks it unreadable, so the stored ciphertext is never used as a key. server.New
// calls it again once the box is set.
func (m *Manager) loadSearchKeys() {
	brave, braveUnreadable, braveErr := m.pg.GetSecretSetting(settingBraveKey)
	tavily, tavilyUnreadable, tavilyErr := m.pg.GetSecretSetting(settingTavilyKey)
	for _, err := range []error{braveErr, tavilyErr} {
		if err != nil {
			log.Printf(locale.T("[secrets] 検索の API キーの設定を読めませんでした: %v"), err)
		}
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.braveKey, m.braveKeyUnreadable = brave, braveUnreadable
	m.tavilyKey, m.tavilyKeyUnreadable = tavily, tavilyUnreadable
}

// loadProxies reads the stored egress proxies into memory and applies the global one to
// the recording proxy. Global egress proxy (default: direct): when capture is on, it is
// the MITM's upstream so recorded traffic exits through it; when capture is off,
// ProxyAddr hands it to agents directly (bash env / WebFetch). A sealed proxy that does
// not open — no box yet, or another master key — is marked unreadable and blocks instead
// of going direct (RFC 0006). server.New calls it again once the box is set.
func (m *Manager) loadProxies() {
	search, searchUnreadable := m.readProxySetting(settingWebSearchProxy)
	global, globalUnreadable := m.readProxySetting(settingGlobalProxy)
	m.mu.Lock()
	m.webSearchProxy, m.webSearchProxyUnreadable = search, searchUnreadable
	m.globalProxy, m.globalProxyUnreadable = global, globalUnreadable
	m.mu.Unlock()
	m.applyUpstreamProxy()
}

// readProxySetting returns one stored proxy (see proxySettingFrom).
func (m *Manager) readProxySetting(key string) (value string, unreadable bool) {
	return proxySettingFrom(m.pg.GetSecretSetting, key)
}

// proxySettingFrom reads one stored proxy through get. A read error counts as unreadable:
// the proxy may well be set, so going direct is not safe either.
func proxySettingFrom(get func(string) (string, bool, error), key string) (value string, unreadable bool) {
	v, unreadable, err := get(key)
	if err != nil {
		log.Printf(locale.T("[secrets] 出口プロキシの設定（%s）を読めませんでした。そのプロキシは使わず、直接接続もしません: %v"), key, err)
		return "", true
	}
	v = strings.TrimSpace(v)
	if torpolicy.ProxyIsTor(v) {
		// 以前の版で保存された Tor プロキシは使わない（DB の値は消さず、無視して直結）。
		log.Printf("[proxy] 保存済みのプロキシ %s（%s）は Tor を指すため無視します（docs/security/whitehat-policy.md）", key, torpolicy.RedactProxy(v))
		return "", unreadable
	}
	return v, unreadable
}

// applyUpstreamProxy hands the global proxy to the recording proxy, or blocks its way
// out while the stored proxy does not open.
func (m *Manager) applyUpstreamProxy() {
	if m.traffic == nil {
		return
	}
	m.mu.RLock()
	raw, blocked := m.globalProxy, m.globalProxyUnreadable
	m.mu.RUnlock()
	if blocked {
		m.traffic.BlockUpstreamProxy()
		return
	}
	if err := m.traffic.SetUpstreamProxy(raw); err != nil {
		// The error quotes the URL, password included: log only where it points.
		log.Printf("[proxy] 全局代理 %s 无效，已忽略", torpolicy.RedactProxy(raw))
		// Ignored as before RFC 0006: a stored value that does not parse means no proxy.
		// This also lifts the block NewManager starts the recording proxy with.
		_ = m.traffic.SetUpstreamProxy("")
	}
}

// ProxiesUnreadable reports the stored egress proxies that do not open (RFC 0006).
func (m *Manager) ProxiesUnreadable() (webSearch, global bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.webSearchProxyUnreadable, m.globalProxyUnreadable
}

// WebSearchKeysUnreadable reports the stored search keys that do not open (RFC 0006).
// Such a key reads as empty; the settings page asks for it again.
func (m *Manager) WebSearchKeysUnreadable() (brave, tavily bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.braveKeyUnreadable, m.tavilyKeyUnreadable
}

// errWebSearchProxyInvalid refuses a search proxy that cannot be used (#234). It does not
// quote the URL: a password may be in it.
var errWebSearchProxyInvalid = errors.New(locale.T("検索用プロキシの URL が正しくありません。http://、https://、または socks5:// で始まり、ホストを含む URL を入力してください（空にすると直接接続します）"))

// SetWebSearch persists and applies the web-search settings. braveKey, tavilyKey, and
// proxy are each left untouched when nil (so toggling the switch doesn't wipe a saved
// key/proxy; pass a pointer to "" to clear). Callers must rebuild agents (applyLLM)
// afterwards so the settings take effect.
func (m *Manager) SetWebSearch(on bool, backend string, braveKey, tavilyKey, proxy *string) error {
	backend = strings.TrimSpace(backend)
	if backend == "" {
		backend = defaultWebSearchBackend
	}
	// 何も保存する前に検査する（拒否したのに他の設定だけ書き換わる、を避ける）。
	if proxy != nil {
		m.mu.RLock()
		stored, unreadable := m.webSearchProxy, m.webSearchProxyUnreadable
		m.mu.RUnlock()
		resolved, err := resolveProxyUpdate(stored, unreadable, *proxy)
		if err != nil {
			return err
		}
		if torpolicy.ProxyIsTor(resolved) {
			return ErrTorProxy
		}
		proxy = &resolved
	}
	for _, key := range []*string{braveKey, tavilyKey} {
		if key != nil && secretbox.IsSealed(*key) {
			return pgdb.ErrSettingSecretSealed
		}
	}
	// 使えないプロキシを保存すると、検索がそれを付けずに直接つなぐ（#234）。
	if proxy != nil && strings.TrimSpace(*proxy) != "" {
		if _, err := traffic.ValidateProxyURL(*proxy); err != nil {
			return errWebSearchProxyInvalid // not err: it quotes the URL
		}
	}
	if err := m.pg.SetBool(settingWebSearchOn, on); err != nil {
		return err
	}
	if err := m.pg.SetSetting(settingWebSearchBackend, backend); err != nil {
		return err
	}
	m.mu.Lock()
	m.webSearchOn = on
	m.webSearchBackend = backend
	m.mu.Unlock()
	if braveKey != nil {
		if err := m.pg.SetSecretSetting(settingBraveKey, *braveKey); err != nil {
			return err
		}
		m.mu.Lock()
		m.braveKey, m.braveKeyUnreadable = *braveKey, false
		m.mu.Unlock()
	}
	if tavilyKey != nil {
		if err := m.pg.SetSecretSetting(settingTavilyKey, *tavilyKey); err != nil {
			return err
		}
		m.mu.Lock()
		m.tavilyKey, m.tavilyKeyUnreadable = *tavilyKey, false
		m.mu.Unlock()
	}
	if proxy != nil {
		if err := m.pg.SetSecretSetting(settingWebSearchProxy, *proxy); err != nil {
			return err
		}
		m.mu.Lock()
		m.webSearchProxy, m.webSearchProxyUnreadable = *proxy, false
		m.mu.Unlock()
	}
	return nil
}

// browserMCPName is the seeded Playwright MCP whose proxy args + CA env are kept
// in sync with the traffic-capture toggle.
const browserMCPName = "browser"

// syncBrowserMCPProxy reconciles the seeded browser MCP's proxy args + CA env with
// the current traffic-capture state: capture on → route Playwright through the
// recording proxy (--proxy-server) and trust its MITM CA (NODE_EXTRA_CA_CERTS);
// capture off → strip both. Idempotent, and a no-op if the user deleted/renamed the
// MCP. Must be called WITHOUT m.mu held (ProxyAddr/ProxyCACert take the lock).
func (m *Manager) syncBrowserMCPProxy() {
	servers, err := m.pg.ListMCP()
	if err != nil {
		log.Printf("[mcp] browser 代理同步: 读取 MCP 列表失败: %v", err)
		return
	}
	var srv *pgdb.MCPServer
	for _, s := range servers {
		if s.Name == browserMCPName {
			srv = s
			break
		}
	}
	if srv == nil {
		return // user removed/renamed it — leave it alone
	}
	if srv.EnvUnreadable {
		// Rewriting the env would replace the sealed one (RFC 0006). Before the server sets
		// the key every sealed env reads as unreadable; it syncs again once the key is set.
		if m.pg.HasMCPEnvBox() {
			log.Print(locale.T("[mcp] browser MCP の環境変数を復号できないため、キャプチャープロキシの設定を更新しませんでした"))
		}
		return
	}

	proxy := m.ProxyAddr()  // "" when capture off
	cert := m.ProxyCACert() // "" when capture off
	if proxy != "" {
		proxy = browserProxyArg(proxy)
	}

	args := stripProxyArgs(decodeStrSlice(srv.Args))
	env := decodeStrMap(srv.Env)
	delete(env, "NODE_EXTRA_CA_CERTS")
	if proxy != "" {
		args = append(args, "--proxy-server", proxy)
		if cert != "" {
			env["NODE_EXTRA_CA_CERTS"] = cert
		}
	}
	if sameStrSlice(args, decodeStrSlice(srv.Args)) && maps.Equal(env, decodeStrMap(srv.Env)) {
		// Nothing to change. Saving anyway would seal the env anew under this process's
		// key (RFC 0006), also in a server started with a throwaway key for a test.
		return
	}
	srv.Args = encodeJSON(args)
	srv.Env = encodeJSON(env)
	if _, err := m.pg.SaveMCP(srv); err != nil {
		log.Printf("[mcp] browser 代理同步失败: %v", err)
		return
	}
	if proxy != "" {
		log.Printf(locale.T("[mcp] browser MCP キャプチャープロキシの接続: %s (CA %s)"), proxy, cert)
	} else {
		log.Print(locale.T("[mcp] browser MCP キャプチャープロキシの設定を削除"))
	}
}

// browserProxyArg is the --proxy-server value the browser MCP gets for proxy. The MCP's
// args are stored and listed as they are, so the user name and password are left out
// (RFC 0006); Chromium does not take credentials there anyway. An address that cannot
// be used — the unusable one of a global proxy that does not open — becomes one where
// nothing listens: Chromium is not known to refuse an address without a host.
func browserProxyArg(proxy string) string {
	u, err := url.Parse(proxy)
	if err != nil || u.Host == "" {
		return browserProxyUnusable
	}
	u.User = nil
	return u.String()
}

// stripProxyArgs removes any --proxy-server/--proxy-bypass flags (both "--flag val"
// and "--flag=val" forms) so they can be re-added cleanly from current state,
// without mutating the input slice.
func stripProxyArgs(args []string) []string {
	out := make([]string, 0, len(args))
	for i := 0; i < len(args); i++ {
		a := args[i]
		if a == "--proxy-server" || a == "--proxy-bypass" {
			i++ // skip the following value too
			continue
		}
		if strings.HasPrefix(a, "--proxy-server=") || strings.HasPrefix(a, "--proxy-bypass=") {
			continue
		}
		out = append(out, a)
	}
	return out
}

func decodeStrSlice(raw json.RawMessage) []string {
	var out []string
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &out)
	}
	return out
}

func decodeStrMap(raw json.RawMessage) map[string]string {
	out := map[string]string{}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &out)
	}
	return out
}

func encodeJSON(v any) json.RawMessage {
	b, err := json.Marshal(v)
	if err != nil {
		return nil
	}
	return b
}

// HostTools are runtime host-provided tools added to EVERY agent's base list (via
// ToolAugment); the tools table then filters them per-agent binding. Currently the
// traffic tools, gated by the global capture switch: empty when capture is off, so
// no agent gets traffic_search/traffic_get regardless of binding.
func (m *Manager) HostTools() []actool.CoreTool {
	if m.traffic == nil || !m.TrafficEnabled() {
		return nil
	}
	return m.traffic.Tools()
}

func (m *Manager) Assets() *pgdb.AssetStore { return m.assets }

func (m *Manager) PG() *pgdb.DB { return m.pg }

func (m *Manager) Traffic() *traffic.Traffic { return m.traffic }

// ProxyAddr returns the egress proxy address agents route target traffic through:
//   - capture ON  → the recording MITM proxy (which itself exits via the global
//     proxy when one is set); agents also get its CA (see ProxyCACert).
//   - capture OFF → the global egress proxy directly (empty CA — real target
//     certs), or "" when no global proxy is set (direct, no recording).
//
// So the global proxy takes effect in both modes: at the MITM's upstream when
// capturing, in the agent's own bash env / WebFetch when not.
func (m *Manager) ProxyAddr() string {
	if m.traffic != nil && m.TrafficEnabled() {
		return m.traffic.ProxyAddr()
	}
	m.mu.RLock()
	defer m.mu.RUnlock()
	if m.globalProxyUnreadable {
		// The stored global proxy does not open (RFC 0006). "" would mean direct, around the
		// egress the operator set; the agents get an address nothing goes through instead.
		return chatProxyUnusable
	}
	return m.globalProxy
}

// TaskProxyAddr is ProxyAddr for the agents of one task. While traffic capture is on it carries
// the task's proxy credential, so the recording proxy can hold the task to its allow rules.
// With capture off there is no recording proxy to judge anything, and this is plain ProxyAddr.
func (m *Manager) TaskProxyAddr(taskID string) string {
	if id, err := strconv.ParseInt(taskID, 10, 64); err == nil && m.traffic != nil && m.TrafficEnabled() {
		return m.traffic.TaskProxyAddr(id)
	}
	return m.ProxyAddr()
}

// chatProxyUnusable is a proxy address nothing can be fetched through: WebFetch refuses an address
// without a host instead of connecting directly (package webfetch).
const chatProxyUnusable = "http://"

// browserProxyUnusable is chatProxyUnusable for the browser MCP: the discard port on the
// loopback, where normally nothing listens, so the browser's connections fail.
const browserProxyUnusable = "http://127.0.0.1:9"

// ChatProxyAddr is ProxyAddr for the agent of a chat that belongs to no task. With a runner the
// address names the chat, and the recording proxy refuses it: such a chat does not reach the
// outside (RFC 0004, decision 2), with WebFetch and HTTP tools, which run in this process, as
// with commands. Without a runner it is plain ProxyAddr.
func (m *Manager) ChatProxyAddr() string {
	if m.traffic != nil && m.TrafficEnabled() {
		return m.traffic.ChatProxyAddr()
	}
	if SandboxNet != nil {
		// NewManager refuses to start a runner setup without the recording proxy. Should one
		// be missing all the same, the chat gets no way out rather than a direct one.
		return chatProxyUnusable
	}
	return m.ProxyAddr()
}

// ProxyCACert returns the CA cert path agents must trust to verify HTTPS through
// the egress proxy. Non-empty ONLY when traffic capture is on (the MITM re-signs
// certs): the global proxy used directly (capture off) is a plain forwarder that
// preserves real target certs, so no custom CA is needed there. Its emptiness is
// also the worker's "recording off" signal (see workerSystem).
func (m *Manager) ProxyCACert() string {
	if m.traffic == nil || !m.TrafficEnabled() {
		return ""
	}
	if m.runnerCA != "" {
		return m.runnerCA // the same certificate, where the runner can read it too
	}
	return m.traffic.CACertPath()
}

// ErrTorProxy は、出口プロキシに Tor（SOCKS の 9050 / 9150、または .onion のホスト）を
// 指定したときの拒否である。許可された診断は出どころを追える必要があるため、設定では
// 外せない（docs/security/whitehat-policy.md §2-3 / §2-6、package torpolicy）。
var ErrTorProxy = errors.New(locale.T("Tor を経由するプロキシは設定できません。許可された診断は、どこから来た操作かを追跡できる必要があります（ホワイトハット方針）。直結、または通常の出口プロキシを指定してください"))

// GlobalProxy returns the configured global egress proxy URL (empty = direct, unless
// GlobalProxyUnreadable: see UpdateProxy).
func (m *Manager) GlobalProxy() string {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.globalProxy
}

// UpdateProxy is the proxy the update check and download go through. It refuses while the
// stored global proxy does not open, rather than reaching GitHub directly.
func (m *Manager) UpdateProxy() (string, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if m.globalProxyUnreadable {
		return "", errGlobalProxyUnreadable
	}
	return m.globalProxy, nil
}

// SetGlobalProxy validates, persists and applies the global egress proxy
// (http/https/socks5, optional user:pass; empty = direct). It updates the MITM's
// upstream immediately; callers must rebuild agents (applyLLM) afterwards so the
// capture-off path (bash env / WebFetch) picks up the change too.
func (m *Manager) SetGlobalProxy(raw string) error {
	m.mu.RLock()
	stored, unreadable := m.globalProxy, m.globalProxyUnreadable
	m.mu.RUnlock()
	raw, err := resolveProxyUpdate(stored, unreadable, raw)
	if err != nil {
		return err
	}
	if raw != "" {
		// The validation error quotes the URL. A stored password may be in it now, so
		// the error is checked on the masked form, which is what the client sent.
		if _, err := traffic.ValidateProxyURL(raw); err != nil {
			masked := maskProxyURL(raw)
			if _, err := traffic.ValidateProxyURL(masked); err != nil && masked != notify.MaskedPrefix {
				return err
			}
			return errProxyInvalid
		}
		if torpolicy.ProxyIsTor(raw) {
			return ErrTorProxy
		}
	}
	if err := m.pg.SetSecretSetting(settingGlobalProxy, raw); err != nil {
		return err
	}
	m.mu.Lock()
	m.globalProxy, m.globalProxyUnreadable = raw, false
	m.mu.Unlock()
	if m.traffic != nil {
		if err := m.traffic.SetUpstreamProxy(raw); err != nil {
			return errProxyInvalid
		}
	}
	// Keep the browser MCP's egress in sync with the new global proxy too.
	m.syncBrowserMCPProxy()
	return nil
}
