package intercept

import (
	"strconv"
	"strings"
)

func normalizeJudgeConfig(c JudgeConfig) JudgeConfig {
	if strings.TrimSpace(c.Prompt) == "" {
		c.Prompt = DefaultJudgePrompt
	}
	if c.TimeoutSeconds <= 0 {
		c.TimeoutSeconds = defaultJudgeTimeoutSecs
	}
	switch strings.TrimSpace(c.FailAction) {
	case "allow", "ask", "deny":
		c.FailAction = strings.TrimSpace(c.FailAction)
	default:
		c.FailAction = defaultJudgeFailAction
	}
	if c.AskTimeoutSeconds <= 0 {
		c.AskTimeoutSeconds = defaultJudgeAskTimeoutSecs
	}
	switch strings.TrimSpace(c.AskTimeoutAction) {
	case "allow", "deny":
		c.AskTimeoutAction = strings.TrimSpace(c.AskTimeoutAction)
	default:
		c.AskTimeoutAction = defaultJudgeAskTimeoutAction
	}
	return c
}

// judgeCacheEntry is one state of the judge configuration cache. An empty cache is an entry that is
// not loaded, allocated each time the cache is dropped, so a load can tell that it was dropped.
type judgeCacheEntry struct {
	cfg    JudgeConfig
	loaded bool
}

// dropJudgeConfig empties the cache. The next call reads the database again, and the result of a
// load that has already begun is not kept.
func (i *Interceptor) dropJudgeConfig() { i.judgeCfg.Store(&judgeCacheEntry{}) }

// judgeConfig returns the resolved LLM fallback judge configuration, served from memory once every
// setting has been read and until SetJudgeConfig or Invalidate drops it.
//
// Loading takes no lock: a slow read delays only the call that makes it. The result is kept only if
// the cache has not changed since before the first read, so it cannot replace a newer save.
func (i *Interceptor) judgeConfig() JudgeConfig {
	seen := i.judgeCfg.Load()
	if seen != nil && seen.loaded {
		return seen.cfg
	}
	cfg, complete := i.loadJudgeConfigFromDB()
	if complete {
		i.judgeCfg.CompareAndSwap(seen, &judgeCacheEntry{cfg: cfg, loaded: true})
	}
	return cfg
}

// loadJudgeConfigFromDB reads the judge settings. Each one that is unset, invalid or unreadable
// gets its default. complete is false if any could not be read: the result then serves the current
// call only, because the default may be weaker than what is stored.
func (i *Interceptor) loadJudgeConfigFromDB() (cfg JudgeConfig, complete bool) {
	if i.db == nil {
		return normalizeJudgeConfig(JudgeConfig{}), true
	}
	complete = true
	text := func(key string) string {
		v, _, err := i.db.GetSetting(key)
		if err != nil {
			complete = false
		}
		return v
	}
	number := func(key string) int {
		n, err := strconv.Atoi(strings.TrimSpace(text(key)))
		if err != nil {
			return 0 // Atoi returns the nearest int when the value is out of range
		}
		return n
	}
	enabled := text(settingJudgeEnabled)
	cfg = normalizeJudgeConfig(JudgeConfig{
		Enabled:           enabled == "true" || enabled == "1",
		ProfileID:         int64(number(settingJudgeProfileID)),
		Prompt:            text(settingJudgePrompt),
		TimeoutSeconds:    number(settingJudgeTimeoutSecs),
		FailAction:        text(settingJudgeFailAction),
		AskTimeoutSeconds: number(settingJudgeAskTimeoutSecs),
		AskTimeoutAction:  text(settingJudgeAskTimeoutAction),
	})
	return cfg, complete
}
