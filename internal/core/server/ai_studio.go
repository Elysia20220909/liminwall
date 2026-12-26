package server

import (
	"errors"

	"net"
	"net/http"
	"net/url"
	"regexp"

	"strings"

	"github.com/Elysia20220909/liminwall/internal/ai/agent"
	"github.com/Elysia20220909/liminwall/internal/core/db"
	"github.com/Elysia20220909/liminwall/internal/core/locale"
	"github.com/Elysia20220909/liminwall/internal/security/notify"
)

const (
	defaultAnthropicAPIBase = "https://api.anthropic.com"
	maxBatchItems           = 100
	maxBatchItemChars       = 4000
	maxBatchResponseBytes   = 1 << 20
	maxBatchResultsBytes    = 512 << 10
)

var (
	reSafeBatchID       = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)
	reSafeCustomBatchID = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

	errAIStudioPromptRequired   = locale.T("プロンプトを入力してください")
	errAIStudioTempRange        = locale.T("temperature は 0 から 2 の範囲で指定してください")
	errAIStudioInvalidBaseURL   = locale.T("Base URL は https://（またはローカルテスト用の http://localhost / 127.0.0.1 / [::1]）を指定してください")
	errAIStudioProfileNotFound  = locale.T("指定された LLM プロファイルが見つかりません")
	errAIStudioPGUnavailable    = locale.T("データベースに接続されていないため、プロファイルまたは保存データを取得できません")
	errAIStudioNoAPIKey         = locale.T("実行に使用できる API Key が設定されていません")
	errAIStudioProxyUnreadable  = locale.T("保存済みプロキシ設定を復号できません")
	errAIStudioBatchAnthropic   = locale.T("Message Batches API は anthropic フォーマットのプロファイルでのみ利用できます")
	errAIStudioBatchNoRequests  = locale.T("バッチ化するリクエストが 1 件も生成されませんでした")
	errAIStudioBatchInvalidID   = locale.T("無効なバッチ ID です")
	errAIStudioBatchInvalidSrc  = locale.T("source は findings / logs / custom のいずれかを指定してください")
	errAIStudioResultsCrossHost = locale.T("結果取得 URL のホストが元のエンドポイントと一致しないため中止しました")
	errAIStudioBatchInlineHost  = locale.T("バッチ送信先をリクエスト内で直接指定する場合は https://api.anthropic.com のみ許可されています（プロキシ等は保存済み LLM プロファイルを使用してください）")
)

type aiBatchStore struct {
	order []string
	jobs  map[string]*AIBatchJob
}

// AIBatchJob tracks summary metadata for a submitted Anthropic Message Batch.
// Credentials are never persisted in this struct.
type AIBatchJob struct {
	ID               string         `json:"id"`
	Type             string         `json:"type,omitempty"`
	ProcessingStatus string         `json:"processing_status"`
	CreatedAt        string         `json:"created_at,omitempty"`
	EndedAt          string         `json:"ended_at,omitempty"`
	ExpiresAt        string         `json:"expires_at,omitempty"`
	ResultsURL       string         `json:"results_url,omitempty"`
	RequestCounts    map[string]int `json:"request_counts,omitempty"`
	Source           string         `json:"source"`
	Model            string         `json:"model"`
	ProfileID        *int64         `json:"profile_id,omitempty"`
	BaseURL          string         `json:"base_url"`
	RequestsCount    int            `json:"requests_count"`
}

func (s *Server) batchStoreLocked() *aiBatchStore {
	if s.aiBatches == nil {
		s.aiBatches = &aiBatchStore{jobs: make(map[string]*AIBatchJob)}
	}
	return s.aiBatches
}

func (s *Server) saveAIBatchJob(job *AIBatchJob) {
	if job == nil || job.ID == "" {
		return
	}
	cp := *job
	s.aiBatchMu.Lock()
	defer s.aiBatchMu.Unlock()
	st := s.batchStoreLocked()
	if _, exists := st.jobs[cp.ID]; !exists {
		st.order = append([]string{cp.ID}, st.order...)
		if len(st.order) > 50 {
			evict := st.order[len(st.order)-1]
			st.order = st.order[:len(st.order)-1]
			delete(st.jobs, evict)
		}
	}
	st.jobs[cp.ID] = &cp
}

func (s *Server) getAIBatchJob(id string) (*AIBatchJob, bool) {
	s.aiBatchMu.Lock()
	defer s.aiBatchMu.Unlock()
	st := s.batchStoreLocked()
	j, ok := st.jobs[id]
	if !ok {
		return nil, false
	}
	cp := *j
	return &cp, true
}

func (s *Server) listAIBatchJobs() []AIBatchJob {
	s.aiBatchMu.Lock()
	defer s.aiBatchMu.Unlock()
	st := s.batchStoreLocked()
	out := make([]AIBatchJob, 0, len(st.order))
	for _, id := range st.order {
		if j, ok := st.jobs[id]; ok {
			out = append(out, *j)
		}
	}
	return out
}

type aiStudioEndpointParams struct {
	ProfileID        *int64
	Provider         string
	Model            string
	BaseURL          string
	Proxy            string
	APIKey           string
	ThinkingType     string
	ReasoningEffort  string
	Streaming        *bool
	MaxTokens        int
	SessionHeaderKey string
	RequireKey       bool
}

func (s *Server) resolveAIStudioConfig(p aiStudioEndpointParams) (agent.Config, int, error) {
	rawKey := strings.TrimSpace(p.APIKey)
	if strings.HasPrefix(rawKey, "enc:v1:") {
		return agent.Config{}, 400, errors.New(errLLMKeySealedLooking)
	}

	var stored *db.LLMProfile
	if p.ProfileID != nil {
		if s.m == nil || s.m.pg == nil {
			return agent.Config{}, 503, errors.New(errAIStudioPGUnavailable)
		}
		var err error
		stored, err = s.m.pg.ProfileByID(*p.ProfileID)
		if err != nil {
			return agent.Config{}, 500, err
		}
		if stored == nil {
			return agent.Config{}, 404, errors.New(errAIStudioProfileNotFound)
		}
		if stored.ProxyUnreadable {
			return agent.Config{}, 400, errors.New(errAIStudioProxyUnreadable)
		}
	}

	provider := strings.TrimSpace(p.Provider)
	model := strings.TrimSpace(p.Model)
	baseURL := strings.TrimSpace(p.BaseURL)
	proxy := strings.TrimSpace(p.Proxy)
	thinking := strings.TrimSpace(p.ThinkingType)
	effort := strings.TrimSpace(p.ReasoningEffort)
	sessHdr := strings.TrimSpace(p.SessionHeaderKey)
	maxTokens := p.MaxTokens

	if stored != nil {
		if provider == "" {
			provider = stored.Format
		}
		if model == "" {
			model = stored.Model
		}
		if baseURL == "" {
			baseURL = stored.BaseURL
		}
		if proxy == "" {
			proxy = stored.Proxy
		}
		if thinking == "" {
			thinking = stored.ThinkingType
		}
		if effort == "" {
			effort = stored.ReasoningEffort
		}
		if sessHdr == "" {
			sessHdr = stored.SessionHeaderKey
		}
		if maxTokens <= 0 {
			maxTokens = stored.MaxTokens
		}
	} else if provider == "" && baseURL == "" {
		s.cfgMu.Lock()
		if s.llmCfg.APIKey != "" {
			provider = s.llmCfg.Provider()
			if model == "" {
				model = s.llmCfg.Model
			}
			baseURL = s.llmCfg.BaseURL
			if proxy == "" {
				proxy = s.llmCfg.Proxy
			}
			if sessHdr == "" {
				sessHdr = s.llmCfg.SessionHeaderKey
			}
			if maxTokens <= 0 {
				maxTokens = s.llmCfg.MaxTokens
			}
		}
		s.cfgMu.Unlock()
	}

	if err := validateAIStudioBaseURL(baseURL); err != nil {
		return agent.Config{}, 400, err
	}

	cfg := agent.ConfigFrom(provider, model, baseURL, rawKey, proxy)
	cfg.ThinkingType = thinking
	cfg.ReasoningEffort = effort
	cfg.SessionHeaderKey = sessHdr
	cfg.MaxTokens = maxTokens
	if stored != nil {
		cfg.Stream = stored.Streaming
		cfg.RatePerSecond, cfg.RatePerMinute = stored.RatePerSecond, stored.RatePerMinute
		cfg.ContextWindowK = stored.ContextWindowK
		cfg.MaxTokensField = stored.MaxTokensField
		s.applyProfileRetry(&cfg, stored)
	}
	if p.Streaming != nil {
		cfg.Stream = *p.Streaming
	}

	keyBlocked := false
	if stored != nil && (cfg.APIKey == "" || strings.Contains(cfg.Proxy, notify.MaskedPrefix)) {
		if cfg.APIKey == "" {
			cfg.APIKey, keyBlocked = savedKeyFor(provider, baseURL, stored.Format, stored.BaseURL, stored.APIKey)
		}
		if strings.Contains(cfg.Proxy, notify.MaskedPrefix) {
			resolvedProxy, _, perr := prepareProfileProxySave(stored, cfg.Proxy)
			if perr != nil {
				return agent.Config{}, 400, perr
			}
			cfg.Proxy = resolvedProxy
		}
	}
	if strings.Contains(cfg.Proxy, notify.MaskedPrefix) {
		return agent.Config{}, 400, errProxyMaskedMisplaced
	}
	if cfg.APIKey == "" {
		s.cfgMu.Lock()
		savedProv, savedBase, savedKey := s.llmCfg.Provider(), s.llmCfg.BaseURL, s.llmCfg.APIKey
		s.cfgMu.Unlock()
		var blocked bool
		cfg.APIKey, blocked = savedKeyFor(provider, baseURL, savedProv, savedBase, savedKey)
		keyBlocked = keyBlocked || blocked
	}
	if p.RequireKey && cfg.APIKey == "" {
		if keyBlocked {
			return agent.Config{}, 400, errors.New(errLLMKeyEndpointChanged)
		}
		return agent.Config{}, 400, errors.New(errAIStudioNoAPIKey)
	}
	return cfg, 200, nil
}

func validateAIStudioBaseURL(raw string) error {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme == "" || u.Host == "" || u.User != nil {
		return errors.New(errAIStudioInvalidBaseURL)
	}
	switch strings.ToLower(u.Scheme) {
	case "https":
		return nil
	case "http":
		if isLoopbackHost(u.Hostname()) {
			return nil
		}
		return errors.New(errAIStudioInvalidBaseURL)
	default:
		return errors.New(errAIStudioInvalidBaseURL)
	}
}

func isLoopbackHost(host string) bool {
	h := strings.Trim(strings.ToLower(strings.TrimSpace(host)), "[]")
	if h == "localhost" || h == "127.0.0.1" || h == "::1" {
		return true
	}
	if ip := net.ParseIP(h); ip != nil && ip.IsLoopback() {
		return true
	}
	return false
}

func normalizeAnthropicBatchBase(raw string) string {
	base := strings.TrimSpace(raw)
	if base == "" {
		return defaultAnthropicAPIBase
	}
	base = strings.TrimRight(base, "/")
	for _, suffix := range []string{"/v1/messages/batches", "/v1/messages", "/messages", "/v1"} {
		if strings.HasSuffix(strings.ToLower(base), suffix) {
			base = strings.TrimSuffix(base, base[len(base)-len(suffix):])
			break
		}
	}
	return strings.TrimRight(base, "/")
}

// resolveTrustedBatchEndpoint resolves a Message Batches target *url.URL from trusted
// server/DB configuration or the compile-time Anthropic API constant, rejecting arbitrary
// user-supplied inline hosts so request URLs cannot be steered (CodeQL go/request-forgery).
func (s *Server) resolveTrustedBatchEndpoint(profileID *int64, reqProvider, reqBaseURL, reqProxy, reqKey string) (*url.URL, string, string, int, error) {
	rawKey := strings.TrimSpace(reqKey)
	if strings.HasPrefix(rawKey, "enc:v1:") {
		return nil, "", "", 400, errors.New(errLLMKeySealedLooking)
	}
	trimmedBase := strings.TrimSpace(reqBaseURL)
	inlineBase := ""
	if trimmedBase != "" {
		norm := normalizeAnthropicBatchBase(trimmedBase)
		if !strings.EqualFold(norm, defaultAnthropicAPIBase) {
			return nil, "", "", 400, errors.New(errAIStudioBatchInlineHost)
		}
		inlineBase = defaultAnthropicAPIBase
	}

	var stored *db.LLMProfile
	if profileID != nil {
		if s.m == nil || s.m.pg == nil {
			return nil, "", "", 503, errors.New(errAIStudioPGUnavailable)
		}
		var err error
		stored, err = s.m.pg.ProfileByID(*profileID)
		if err != nil {
			return nil, "", "", 500, err
		}
		if stored == nil {
			return nil, "", "", 404, errors.New(errAIStudioProfileNotFound)
		}
		if stored.ProxyUnreadable {
			return nil, "", "", 400, errors.New(errAIStudioProxyUnreadable)
		}
	}

	var targetBase string
	var apiKey string
	var proxy string

	switch {
	case stored != nil:
		if stored.Format != "" && !strings.EqualFold(stored.Format, "anthropic") {
			return nil, "", "", 400, errors.New(errAIStudioBatchAnthropic)
		}
		targetBase = normalizeAnthropicBatchBase(stored.BaseURL)
		if inlineBase != "" && !strings.EqualFold(inlineBase, targetBase) {
			return nil, "", "", 400, errors.New(errLLMKeyEndpointChanged)
		}
		if rawKey != "" {
			apiKey = rawKey
		} else {
			apiKey = stored.APIKey
		}
		proxy = stored.Proxy
	default:
		if prov := strings.ToLower(strings.TrimSpace(reqProvider)); prov != "" && prov != "anthropic" {
			return nil, "", "", 400, errors.New(errAIStudioBatchAnthropic)
		}
		s.cfgMu.Lock()
		savedProv := s.llmCfg.Provider()
		savedBase := normalizeAnthropicBatchBase(s.llmCfg.BaseURL)
		savedKey := s.llmCfg.APIKey
		savedProxy := s.llmCfg.Proxy
		s.cfgMu.Unlock()

		if inlineBase != "" {
			targetBase = defaultAnthropicAPIBase
			if rawKey != "" {
				apiKey = rawKey
			} else if savedKey != "" && savedProv == "anthropic" && strings.EqualFold(savedBase, defaultAnthropicAPIBase) {
				apiKey = savedKey
			}
		} else if savedProv == "anthropic" && savedKey != "" {
			targetBase = savedBase
			if rawKey != "" {
				apiKey = rawKey
			} else {
				apiKey = savedKey
			}
			proxy = savedProxy
		} else {
			targetBase = defaultAnthropicAPIBase
			apiKey = rawKey
		}
	}

	if strings.TrimSpace(reqProxy) != "" && stored != nil && strings.Contains(reqProxy, notify.MaskedPrefix) {
		resolvedProxy, _, perr := prepareProfileProxySave(stored, reqProxy)
		if perr != nil {
			return nil, "", "", 400, perr
		}
		proxy = resolvedProxy
	} else if strings.TrimSpace(reqProxy) != "" && strings.Contains(reqProxy, notify.MaskedPrefix) {
		return nil, "", "", 400, errProxyMaskedMisplaced
	}

	if apiKey == "" {
		return nil, "", "", 400, errors.New(errAIStudioNoAPIKey)
	}
	if err := validateAIStudioBaseURL(targetBase); err != nil {
		return nil, "", "", 400, err
	}
	u, err := url.Parse(targetBase)
	if err != nil {
		return nil, "", "", 400, err
	}
	return u, apiKey, proxy, 200, nil
}

func sameOriginURL(baseRaw, targetRaw string) bool {
	bu, berr := url.Parse(baseRaw)
	tu, terr := url.Parse(targetRaw)
	if berr != nil || terr != nil || bu.Scheme == "" || bu.Host == "" {
		return false
	}
	return strings.EqualFold(bu.Scheme, tu.Scheme) && strings.EqualFold(bu.Host, tu.Host)
}

type llmPlaygroundReq struct {
	ProfileID        *int64   `json:"profile_id,omitempty"`
	Provider         string   `json:"provider,omitempty"`
	Model            string   `json:"model,omitempty"`
	BaseURL          string   `json:"base_url,omitempty"`
	Proxy            string   `json:"proxy,omitempty"`
	APIKey           string   `json:"api_key,omitempty"`
	System           string   `json:"system,omitempty"`
	Prompt           string   `json:"prompt"`
	MaxTokens        int      `json:"max_tokens,omitempty"`
	Temperature      *float64 `json:"temperature,omitempty"`
	ThinkingType     string   `json:"thinking_type,omitempty"`
	ReasoningEffort  string   `json:"reasoning_effort,omitempty"`
	Streaming        *bool    `json:"streaming,omitempty"`
	SessionHeaderKey string   `json:"session_header_key,omitempty"`
}

// llmPlayground executes a safe, single-turn tool-free prompt against the
// resolved profile or request provider configuration.
func (s *Server) llmPlayground(w http.ResponseWriter, r *http.Request) {
	var req llmPlaygroundReq
	if err := decode(r, &req); err != nil {
		writeDecodeErr(w, err)
		return
	}
	prompt := strings.TrimSpace(req.Prompt)
	if prompt == "" {
		writeErr(w, 400, errAIStudioPromptRequired)
		return
	}
	if req.Temperature != nil && (*req.Temperature < 0 || *req.Temperature > 2) {
		writeErr(w, 400, errAIStudioTempRange)
		return
	}
	cfg, status, err := s.resolveAIStudioConfig(aiStudioEndpointParams{
		ProfileID:        req.ProfileID,
		Provider:         req.Provider,
		Model:            req.Model,
		BaseURL:          req.BaseURL,
		Proxy:            req.Proxy,
		APIKey:           req.APIKey,
		ThinkingType:     req.ThinkingType,
		ReasoningEffort:  req.ReasoningEffort,
		Streaming:        req.Streaming,
		MaxTokens:        req.MaxTokens,
		SessionHeaderKey: req.SessionHeaderKey,
		RequireKey:       true,
	})
	if err != nil {
		writeErr(w, status, err.Error())
		return
	}

	res, runErr := agent.RunPlayground(r.Context(), cfg, req.System, prompt, req.MaxTokens, req.Temperature)
	if runErr != nil {
		var lat int64
		if res != nil {
			lat = res.Latency.Milliseconds()
		}
		writeJSON(w, 200, map[string]any{
			"ok":         false,
			"provider":   cfg.Provider(),
			"model":      cfg.Model,
			"latency_ms": lat,
			"error":      runErr.Error(),
		})
		return
	}

	writeJSON(w, 200, map[string]any{
		"ok":          true,
		"provider":    cfg.Provider(),
		"model":       cfg.Model,
		"text":        res.Text,
		"stop_reason": res.StopReason,
		"latency_ms":  res.Latency.Milliseconds(),
		"usage":       res.Usage,
	})
}
