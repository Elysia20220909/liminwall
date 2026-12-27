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

// judgeConfig returns the resolved LLM fallback judge configuration, served from
// the atomic cache once loaded and refreshed on SetJudgeConfig / Invalidate.
func (i *Interceptor) judgeConfig() JudgeConfig {
	if ptr := i.judgeCfg.Load(); ptr != nil {
		return *ptr
	}
	cfg := i.loadJudgeConfigFromDB()
	cached := cfg
	i.judgeCfg.Store(&cached)
	return cfg
}

func (i *Interceptor) loadJudgeConfigFromDB() JudgeConfig {
	if i.db == nil {
		return normalizeJudgeConfig(JudgeConfig{})
	}
	c := JudgeConfig{
		Enabled:           i.db.GetBool(settingJudgeEnabled, false),
		ProfileID:         int64(i.getSettingInt(settingJudgeProfileID, 0)),
		TimeoutSeconds:    i.getSettingInt(settingJudgeTimeoutSecs, defaultJudgeTimeoutSecs),
		FailAction:        i.getSettingChoice(settingJudgeFailAction, defaultJudgeFailAction, "allow", "ask", "deny"),
		AskTimeoutSeconds: i.getSettingInt(settingJudgeAskTimeoutSecs, defaultJudgeAskTimeoutSecs),
		AskTimeoutAction:  i.getSettingChoice(settingJudgeAskTimeoutAction, defaultJudgeAskTimeoutAction, "allow", "deny"),
	}
	if v, ok, _ := i.db.GetSetting(settingJudgePrompt); ok && strings.TrimSpace(v) != "" {
		c.Prompt = v
	} else {
		c.Prompt = DefaultJudgePrompt
	}
	return normalizeJudgeConfig(c)
}

func (i *Interceptor) getSettingInt(key string, def int) int {
	v, ok, err := i.db.GetSetting(key)
	if err != nil || !ok {
		return def
	}
	n, err := strconv.Atoi(strings.TrimSpace(v))
	if err != nil {
		return def
	}
	return n
}

func (i *Interceptor) getSettingChoice(key, def string, allowed ...string) string {
	v, ok, err := i.db.GetSetting(key)
	if err != nil || !ok {
		return def
	}
	v = strings.TrimSpace(v)
	for _, a := range allowed {
		if v == a {
			return v
		}
	}
	return def
}
