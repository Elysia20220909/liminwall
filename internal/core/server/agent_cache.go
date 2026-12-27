package server

import (
	"sync"
	"time"

	pgdb "github.com/Elysia20220909/liminwall/internal/core/db"
)

const defaultAgentCacheTTL = 5 * time.Second

type agentCacheEntry struct {
	agent     *pgdb.Agent
	expiresAt time.Time
}

// agentCache caches GetAgentByKey lookups with a short safety TTL and explicit
// immediate invalidation on agent mutations. Its zero value is ready for use.
// A generation counter prevents an in-flight DB read from overwriting a newer
// invalidation with stale data.
type agentCache struct {
	mu      sync.RWMutex
	gen     uint64
	entries map[string]agentCacheEntry
	ttl     time.Duration
	nowFn   func() time.Time
}

func (c *agentCache) now() time.Time {
	if c.nowFn != nil {
		return c.nowFn()
	}
	return time.Now()
}

func (c *agentCache) entryTTL() time.Duration {
	if c.ttl > 0 {
		return c.ttl
	}
	return defaultAgentCacheTTL
}

func (c *agentCache) get(key string, fetch func(string) (*pgdb.Agent, error)) (*pgdb.Agent, error) {
	if key == "" || fetch == nil {
		return nil, nil
	}
	now := c.now()
	c.mu.RLock()
	startGen := c.gen
	if entry, ok := c.entries[key]; ok && now.Before(entry.expiresAt) {
		cloned := cloneAgent(entry.agent)
		c.mu.RUnlock()
		return cloned, nil
	}
	c.mu.RUnlock()

	agentRow, err := fetch(key)
	if err != nil {
		return nil, err
	}
	expiresAt := c.now().Add(c.entryTTL())
	c.mu.Lock()
	if c.gen == startGen {
		if c.entries == nil {
			c.entries = map[string]agentCacheEntry{}
		}
		c.entries[key] = agentCacheEntry{
			agent:     cloneAgent(agentRow),
			expiresAt: expiresAt,
		}
	}
	c.mu.Unlock()
	return cloneAgent(agentRow), nil
}

func (c *agentCache) invalidate(key string) {
	c.mu.Lock()
	c.gen++
	delete(c.entries, key)
	c.mu.Unlock()
}

func (c *agentCache) invalidateAll() {
	c.mu.Lock()
	c.gen++
	c.entries = nil
	c.mu.Unlock()
}

func cloneAgent(a *pgdb.Agent) *pgdb.Agent {
	if a == nil {
		return nil
	}
	cp := *a
	cp.LLMProfileID = cloneInt64Ptr(a.LLMProfileID)
	return &cp
}

// GetAgentByKey returns a cached copy of the agent row for key, falling back to
// PostgreSQL on cache miss or TTL expiry. Errors are never cached.
func (m *Manager) GetAgentByKey(key string) (*pgdb.Agent, error) {
	if m == nil || m.pg == nil || key == "" {
		return nil, nil
	}
	return m.agentCache.get(key, m.pg.GetAgentByKey)
}

// InvalidateAgent drops one agent key from the cache immediately after a write.
func (m *Manager) InvalidateAgent(key string) {
	if m == nil {
		return
	}
	m.agentCache.invalidate(key)
}

// InvalidateAllAgents clears all cached agent rows (e.g., when a profile delete
// may clear agents.llm_profile_id via ON DELETE SET NULL).
func (m *Manager) InvalidateAllAgents() {
	if m == nil {
		return
	}
	m.agentCache.invalidateAll()
}
