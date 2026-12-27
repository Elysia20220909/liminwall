package launcher

import (
	"context"
	"log"
	"sync"
	"sync/atomic"
)

const maxOrphanCleanupConcurrency = 8

type taskLockEntry struct {
	mu   sync.Mutex
	refs int
}

// acquireTaskLock serializes StartTask / StopTask for idStr while safely reaping
// the map entry once the last holder/waiter releases it and the task is no longer
// active or reserved.
func (s *Service) acquireTaskLock(idStr string) func() {
	s.mu.Lock()
	entry := s.taskLocks[idStr]
	if entry == nil {
		entry = &taskLockEntry{}
		s.taskLocks[idStr] = entry
	}
	entry.refs++
	s.mu.Unlock()

	entry.mu.Lock()
	return func() {
		entry.mu.Unlock()
		s.mu.Lock()
		entry.refs--
		if entry.refs == 0 && s.taskLocks[idStr] == entry && s.active[idStr] == nil && !s.reserved[idStr] {
			delete(s.taskLocks, idStr)
		}
		s.mu.Unlock()
	}
}

// removeOrphansBounded removes leftover managed containers with bounded
// concurrency (at most maxOrphanCleanupConcurrency in flight at once).
func (s *Service) removeOrphansBounded(ctx context.Context, containers []ManagedContainer) int {
	if len(containers) == 0 {
		return 0
	}
	if len(containers) == 1 {
		c := containers[0]
		if err := s.backend.RemoveContainer(ctx, c.ID); err != nil {
			log.Printf("[launcher] orphan remove warning (%s, task=%s): %v", c.ID, c.TaskID, err)
			return 0
		}
		return 1
	}
	sem := make(chan struct{}, maxOrphanCleanupConcurrency)
	var (
		wg      sync.WaitGroup
		removed atomic.Int64
	)
	for _, c := range containers {
		sem <- struct{}{}
		wg.Add(1)
		go func(mc ManagedContainer) {
			defer wg.Done()
			defer func() { <-sem }()
			if err := s.backend.RemoveContainer(ctx, mc.ID); err != nil {
				log.Printf("[launcher] orphan remove warning (%s, task=%s): %v", mc.ID, mc.TaskID, err)
				return
			}
			removed.Add(1)
		}(c)
	}
	wg.Wait()
	return int(removed.Load())
}
