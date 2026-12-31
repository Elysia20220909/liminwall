package launcher

import (
	"context"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type slowOrphanBackend struct {
	fakeDockerBackend
	delay    time.Duration
	inFlight atomic.Int32
	maxInFlt atomic.Int32
	failIDs  map[string]bool
	failMu   sync.Mutex
}

func (b *slowOrphanBackend) RemoveContainer(ctx context.Context, id string) error {
	cur := b.inFlight.Add(1)
	for {
		prev := b.maxInFlt.Load()
		if cur <= prev || b.maxInFlt.CompareAndSwap(prev, cur) {
			break
		}
	}
	time.Sleep(b.delay)
	b.inFlight.Add(-1)

	b.failMu.Lock()
	shouldFail := b.failIDs[id]
	b.failMu.Unlock()
	if shouldFail {
		return fmt.Errorf("remove failed for %s", id)
	}
	return b.fakeDockerBackend.RemoveContainer(ctx, id)
}

func TestCleanupOrphansBoundedConcurrency(t *testing.T) {
	svc, _, _, _ := testService(t, 8, "auth-token")
	sb := &slowOrphanBackend{
		fakeDockerBackend: *newFakeDocker(),
		delay:             15 * time.Millisecond,
		failIDs:           map[string]bool{"cid-3": true, "cid-11": true},
	}
	const total = 20
	for i := range total {
		sb.managed = append(sb.managed, ManagedContainer{
			ID:     fmt.Sprintf("cid-%d", i),
			Name:   fmt.Sprintf("liminwall-task-runner-%d", i+1),
			TaskID: fmt.Sprintf("%d", i+1),
		})
	}
	svc.backend = sb

	removed, err := svc.CleanupOrphans(context.Background())
	if err != nil {
		t.Fatalf("CleanupOrphans: %v", err)
	}
	if removed != total-2 {
		t.Fatalf("removed = %d, want %d", removed, total-2)
	}
	maxConc := sb.maxInFlt.Load()
	if maxConc <= 1 {
		t.Fatalf("CleanupOrphans ran serially (maxConcurrency=%d), want bounded parallel (>1 and <=8)", maxConc)
	}
	if maxConc > 8 {
		t.Fatalf("CleanupOrphans exceeded concurrency bound 8 (maxConcurrency=%d)", maxConc)
	}
}

func TestStopTaskReleasesTaskLockAndConcurrentStartStopSafe(t *testing.T) {
	svc, _, _, _ := testService(t, 8, "auth-token")
	for i := 1; i <= 25; i++ {
		id := fmt.Sprintf("%d", i)
		if _, err := svc.StartTask(context.Background(), id); err != nil {
			t.Fatalf("StartTask(%s): %v", id, err)
		}
		if err := svc.StopTask(context.Background(), id); err != nil {
			t.Fatalf("StopTask(%s): %v", id, err)
		}
	}
	svc.mu.Lock()
	leaked := len(svc.taskLocks)
	svc.mu.Unlock()
	if leaked != 0 {
		t.Fatalf("taskLocks leaked %d entries after StopTask, want 0", leaked)
	}

	// Stress concurrent StartTask / StopTask on the same task ID under -race.
	var wg sync.WaitGroup
	for g := range 8 {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			for n := range 15 {
				if (idx+n)%2 == 0 {
					_, _ = svc.StartTask(context.Background(), "99")
				} else {
					_ = svc.StopTask(context.Background(), "99")
				}
			}
		}(g)
	}
	wg.Wait()
	if err := svc.StopTask(context.Background(), "99"); err != nil {
		t.Fatalf("final StopTask(99): %v", err)
	}
	svc.mu.Lock()
	leakedAfter := len(svc.taskLocks)
	svc.mu.Unlock()
	if leakedAfter != 0 {
		t.Fatalf("taskLocks leaked %d entries after concurrent stress + final StopTask", leakedAfter)
	}
}

// TestTaskLockIsKeptWhileSomebodyWaits: the lock of a task may only be thrown away
// once nobody holds it or waits for it. Otherwise the next caller makes itself a new
// one, and a start and a stop of the same task run at once.
func TestTaskLockIsKeptWhileSomebodyWaits(t *testing.T) {
	svc, _, _, _ := testService(t, 8, "auth-token")
	release := svc.acquireTaskLock("7")
	waiter := make(chan func(), 1)
	go func() { waiter <- svc.acquireTaskLock("7") }()
	for deadline := time.Now().Add(5 * time.Second); ; time.Sleep(time.Millisecond) {
		svc.mu.Lock()
		waiting := svc.taskLocks["7"].refs == 2
		svc.mu.Unlock()
		if waiting {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the second caller never got in line")
		}
	}
	release()
	releaseWaiter := <-waiter // it holds the lock now
	defer releaseWaiter()

	svc.mu.Lock()
	next := svc.taskLocks["7"] // what a third caller finds
	svc.mu.Unlock()
	if next == nil || next.mu.TryLock() {
		t.Fatal("a third caller would get in while the second one holds the lock")
	}
}
