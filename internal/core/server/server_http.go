package server

import (
	"context"
	"encoding/json"
	"github.com/Elysia20220909/liminwall/internal/ai/agent"
	"github.com/Elysia20220909/liminwall/internal/containment/ice"
	"github.com/Elysia20220909/liminwall/internal/core/db"
	"github.com/Elysia20220909/liminwall/internal/core/locale"
	"github.com/Elysia20220909/liminwall/internal/security/secretbox"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

func New(ctx context.Context, m *Manager, skillDir string, dataDir string, keyDir string) *Server {
	key, keyCreated, err := loadOrCreateJWTKey(keyDir, dataDir)
	if err != nil {
		log.Fatalf("[auth] JWT key: %v", err)
	}
	setupToken, setupTokenFromEnv, err := newSetupToken(os.Getenv)
	if err != nil {
		log.Fatalf("[auth] setup token: %v", err)
	}
	// LLM の API キーとプロキシは、マスターキーから用途ごとに導いた鍵で暗号化して保存する（RFC 0006）。
	// 最初に設定を読む前に入れる。
	profileKeys, err := secretbox.New(key, db.ProfileKeyPurpose)
	if err != nil {
		log.Fatalf("[auth] secrets key: %v", err)
	}
	profileProxies, err := secretbox.New(key, db.ProfileProxyPurpose)
	if err != nil {
		log.Fatalf("[auth] secrets key: %v", err)
	}
	if m != nil && m.pg != nil {
		m.pg.SetProfileKeyBox(profileKeys)
		m.pg.SetProfileProxyBox(profileProxies)
	}
	s := &Server{m: m, engine: NewEngine(m), ctx: ctx, skillDir: skillDir, keyDir: keyDir, jwtKey: key, jwtKeyCreated: keyCreated, chatBusy: map[string]bool{},
		setupToken: setupToken, setupTokenFromEnv: setupTokenFromEnv,
		chatCancel: map[string]context.CancelCauseFunc{}, triggerQ: map[string][]triggeredRun{},
		triggerActive: map[string]int{}, triggerCfg: map[string]triggerBehavior{},
		profChatAgents: map[int64]*agent.ChatAgent{},
		provByProfile:  map[int64]*provEntry{}, llmHealth: newLLMHealthRegistry(m.pg),
		taskAgents: map[string]*taskAgentBundle{}, archiveWake: make(chan struct{}, 1),
		pollEpoch: newPollEpoch(), ice: ice.New(keyDir, nil)}
	_ = s.sessionSigningKey() // pre-derive immutable HKDF-SHA3-512 session signing key once
	s.ice.SetLiminal(ice.NewLiminal(key))
	s.ice.SetOnLockdown(s.haltAllTasksForLockdown)
	if s.ice.IsLockedDown() {
		log.Print(locale.T("[ice] 起動時に LEVEL 5 ABSOLUTE ICE 緊急封鎖を検出しました。管理者の復旧承認（liminwall ice recover -confirm または /api/ice/recover）まで全操作を遮断します"))
	}
	s.startRunnerLockdownResync(ctx)
	s.startRunnerObserver(ctx)
	s.initTaskLauncher()
	s.initSideQuestions()
	if m != nil {
		m.SetMetricsInvalidator(s.taskMetrics.InvalidateAll)
	}
	// 検索の API キーと通知チャネルの設定も、用途ごとの鍵で暗号化して保存する（RFC 0006）。
	s.unlockStoredSecrets()
	// 熔断阈值/冷却是失败路径上的热参数，启动时把全局重试策略推给 Registry 一次；
	// 之后每次保存策略再推一次（saveLLMRetryPolicy）。
	s.applyRetryPolicy()
	// Every task uses a stable task router. An empty explicit chain is resolved by
	// that router through Agent bindings and then the global provider, so adding a
	// first chain to a running task takes effect on its very next LLM call.
	s.engine.SetAuthoritativeAgentResolver(func(t *Task) (*agent.Planner, *agent.Worker) {
		if !s.taskRuntimeAvailable(t, "planner", "worker") {
			return nil, nil
		}
		b := s.agentsForTask(t)
		return b.pl, b.wk
	})
	// Global readiness (Ready()/llm_configured): a global active LLM provider is
	// installed. Task-level runnability is separate (ReadyFor → the resolver above).
	s.engine.SetReadiness(func() bool {
		s.cfgMu.Lock()
		defer s.cfgMu.Unlock()
		return s.llmOn
	})
	// Wire DB-stored prompt templates into the agents (新版方案 §3.3 / §5a). With no
	// override row, agents keep their built-in defaults — behavior is unchanged.
	if m.pg != nil {
		if _, err := m.pg.RecoverInvestigationRuns(ctx); err != nil {
			log.Printf("[investigation] recover: %v", err)
		}
		if _, err := m.pg.RecoverDefensiveCaseRuns(ctx); err != nil {
			log.Printf("[defensive] recover: %v", err)
		}
		agent.PromptOverride = func(key string) (string, bool) {
			a, err := m.pg.GetAgentByKey(key)
			if err != nil || a == nil {
				return "", false
			}
			t, err := m.pg.CurrentPrompt(a.ID)
			if err != nil || t == "" {
				return "", false
			}
			return t, true
		}
		// Wire DB-stored wrap-up (settlement) prompts. Empty column → built-in default.
		agent.WrapupOverride = func(key string) (string, bool) {
			a, err := m.pg.GetAgentByKey(key)
			if err != nil || a == nil || a.WrapupPrompt == "" {
				return "", false
			}
			return a.WrapupPrompt, true
		}
		// Wire DB-stored wrap-up turn budgets. 0 / missing → built-in per-agent default.
		agent.WrapupMaxTurnsOverride = func(key string) (int, bool) {
			a, err := m.pg.GetAgentByKey(key)
			if err != nil || a == nil || a.WrapupMaxTurns <= 0 {
				return 0, false
			}
			return a.WrapupMaxTurns, true
		}
		// Wire DB-stored TASK-TIMEOUT wrap-up prompt/turns (worker/planner). Empty/0 → default.
		agent.WrapupTaskTimeoutOverride = func(key string) (string, bool) {
			a, err := m.pg.GetAgentByKey(key)
			if err != nil || a == nil || a.TaskTimeoutWrapupPrompt == "" {
				return "", false
			}
			return a.TaskTimeoutWrapupPrompt, true
		}
		agent.WrapupTaskTimeoutTurnsOverride = func(key string) (int, bool) {
			a, err := m.pg.GetAgentByKey(key)
			if err != nil || a == nil || a.TaskTimeoutWrapupMaxTurns <= 0 {
				return 0, false
			}
			return a.TaskTimeoutWrapupMaxTurns, true
		}
		// RFC 0004 の 3d：ランナーを使う構成でだけ、タスクのブラウザー MCP に認証情報を渡す。
		var taskBrowser func(int64) (string, string, string)
		if SandboxNet != nil {
			taskBrowser = func(taskID int64) (string, string, string) {
				id := strconv.FormatInt(taskID, 10)
				return m.TaskProxyAddr(id), m.dir, filepath.Join(m.dir, "tasks", id)
			}
		}
		wireAgentAugment(m.pg, s.skillDir, s.hostTools, taskBrowser) // 可见 skills/MCP + 流量/编排 host 工具装配进 agent 工具集
		domainReg := buildDomainReg(m.Assets())
		wireTools(m.pg, domainReg) // 内置工具表：按 agent 过滤 + 覆盖描述/schema + 注入默认值
		seedPrompts(m.pg)          // 内置 agent 默认提示词正文播种进 agent_prompts(仅空时)
		s.seedOrchestrationTools() // P2 跨任务编排工具 seed 进 tools 表(可按 agent 绑定)
		if err := s.seedFindingRetester(); err != nil {
			log.Printf("[retester] seed: %v", err)
		}
		go s.evidenceStore().RunGC(s.ctx)
		s.seedPythonInterpreter()     // 自定义脚本工具:开机检测 python 解释器入库(仅空时)
		go newScheduler(s).Run(s.ctx) // P3 触发器调度(定时/finding/目标事件),仅自定义 agent
		// 漏洞 IM 推送投递引擎。与 Scheduler 并列但独立：推送的实时性要求(3s)
		// 与触发器的业务节奏不同，且两者失败互不牵连——推送卡住不该影响 agent 触发。
		// 統合テストは stepRealtime・stepDigest を直接呼び出して分配を決定的に
		// 検証するので、この環境変数でバックグラウンドループだけを切れる（未設定が既定）。
		if os.Getenv(notifyBackgroundDisabledEnv) == "" {
			go newNotifier(s).Run(s.ctx)
		} else {
			// 中核機能（脆弱性の IM 通知送信）を切る分岐なので、起動ログを残す。この変数は
			// 統合テスト専用なので、運用でオンならミスや環境の引き継ぎを疑う手がかりになる。
			log.Printf(locale.T("[notify] バックグラウンドの通知送信ループが %s でオフになりました(テスト専用) — 脆弱性の IM 通知は送信されません"), notifyBackgroundDisabledEnv)
		}
		// Fill the tool cache for any enabled MCP that has none yet (notably the
		// seeded browser MCP on first run). Async so it never blocks startup.
		go s.discoverEmptyMCPsOnStartup()
		logSink.SetDB(ctx, m.pg) // restore last 100 log rows and enable async persistence
	}
	// precedence: persisted DB config > env.
	if cfg, ok := s.loadLLMConfig(); ok {
		if err := s.applyLLM(cfg); err != nil {
			log.Printf("[engine] saved LLM config init failed — engine idle: %v", err)
		} else {
			log.Printf("[engine] LLM configured from DB: %s / %s", cfg.Provider(), cfg.Model)
		}
	} else if cfg, ok := agent.FromEnv(); ok {
		if err := s.applyLLM(cfg); err != nil {
			log.Printf("[engine] env provider init failed — engine idle: %v", err)
		} else {
			log.Printf("[engine] LLM configured from env: %s / %s", cfg.Provider(), cfg.Model)
		}
	} else {
		log.Printf("[engine] no LLM provider configured — engine idle until set via /api/llm or env")
	}
	m.SetOnForbidden(s.quarantineTask)
	s.restoreTaskRuntimes()
	go s.reconcileConcurrency()
	s.startTaskArchiveWorker()
	s.wireInterceptReviewer() // LLM 兜底审批:未命中拦截规则的命令交给模型判定
	return s
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	out := map[string]any{"ok": true, "service": "liminwall", "version": BuildVersion}
	if s.ice != nil && s.ice.IsLockedDown() {
		out["ice_lockdown"] = true
	}
	writeJSON(w, 200, out)
}

func (s *Server) stats(w http.ResponseWriter, r *http.Request) {
	out := map[string]any{}
	out["engine_mode"] = "idle"              // spec enum; overridden below when a task is active
	out["llm_configured"] = s.engine.Ready() // is an LLM provider installed at all
	if tr := s.m.Traffic(); tr != nil {
		c, _ := tr.Count()
		out["traffic"] = c
		out["traffic_enabled"] = true
	}
	if counts, err := s.m.Assets().CountsByType(); err == nil {
		total := 0
		for _, n := range counts {
			total += n
		}
		out["assets"] = total
		out["asset_counts"] = counts
	}

	// resolve the task: explicit ?task=<id> binds to that task (so a detail view
	// never silently follows a globally-changed active task); empty = active.
	taskParam := r.URL.Query().Get("task")
	t := s.m.ResolveTask(taskParam)
	if t == nil {
		if taskParam != "" && taskParam != "active" {
			writeErr(w, 404, "task not found")
			return
		}
		writeJSON(w, 200, out) // no task selected: only global fields
		return
	}
	out["llm_configured"] = s.engine.ReadyFor(t)

	st, inFlight, goalsTotal, goalsMet, statsErr := t.Store.StatsWithCounts()
	if statsErr == nil {
		out["exploration"] = st
	} else {
		out["exploration"] = map[string]int(nil)
	}

	last := s.engine.LastActivity(t.ID)
	paused := s.engine.IsPaused(t.ID)
	activeCalls := s.engine.ActiveLLMCalls(t.ID)
	running := s.engine.ReadyFor(t) && s.engine.Started(t.ID) && !paused
	// A live event-driven engine with no work is healthy idle. Only a persisted
	// running intent without any corresponding LLM call can be considered stalled.
	stalled := running && activeCalls == 0 && inFlight > 0 && last > 0 && time.Now().Unix()-last > 120

	// engine_mode follows the spec enum (exploring|paused|stalled|idle).
	engineMode := "idle"
	switch {
	case paused:
		engineMode = "paused"
	case stalled:
		engineMode = "stalled"
	case running && activeCalls > 0:
		engineMode = "exploring"
	}
	out["engine_mode"] = engineMode

	out["active_task"] = map[string]any{
		"id": t.ID, "description": t.Description, "goal": t.Goal,
		"running":       running,
		"paused":        paused,
		"engine_mode":   engineMode,
		"in_flight":     inFlight,
		"llm_in_flight": activeCalls,
		"last_activity": last,
		"stalled":       stalled,
		"goals_total":   goalsTotal,
		"goals_met":     goalsMet,
	}
	writeJSON(w, 200, out)
}

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
		headers := "Content-Type"
		if isEventStreamPath(r.URL.Path) {
			headers += ", Authorization, Last-Event-ID"
		}
		w.Header().Set("Access-Control-Allow-Headers", headers)
		if r.Method == http.MethodOptions {
			w.WriteHeader(204)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func isEventStreamPath(path string) bool {
	switch path {
	case "/api/logs/stream", "/api/update/stream", "/api/exploration/activity/stream":
		return true
	}
	if tail, ok := strings.CutPrefix(path, "/api/side-questions/"); ok {
		id, events := strings.CutSuffix(tail, "/events")
		return events && id != "" && !strings.Contains(id, "/")
	}
	return false
}

var jsonBufPool = sync.Pool{
	New: func() any {
		b := make([]byte, 0, 4096)
		return &b
	},
}

// writeJSON sends v as JSON through the standard encoder, which escapes <, >
// and & inside strings.
func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

// writeFindingDTOsJSON sends a findings list through the pooled fast encoder
// (appendFindingDTOsJSON). The bytes match what writeJSON sends for the same
// list; poll_etag_fast_test.go checks this. Only the findings list handlers
// call it. It stays out of writeJSON on purpose: a []FindingDTO branch there
// made CodeQL treat every value given to writeJSON as reaching w.Write, and it
// reported go/reflected-xss in pollETagWriter.Write.
func writeFindingDTOsJSON(w http.ResponseWriter, code int, items []FindingDTO) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	bp := jsonBufPool.Get().(*[]byte)
	buf := appendFindingDTOsJSON((*bp)[:0], items)
	_, _ = w.Write(buf)
	if cap(buf) <= 8<<20 {
		*bp = buf[:0]
		jsonBufPool.Put(bp)
	}
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]any{"error": msg})
}

func atoiDefault(s string, d int) int {
	if n, err := strconv.Atoi(s); err == nil {
		return n
	}
	return d
}
