package server

import (
	"context"
	"database/sql/driver"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/Elysia20220909/liminwall/internal/ai/agent"
)

// The loops run on synctest's clock here: waiting costs no real time, and how often a worker polls
// in a stretch of time does not depend on the machine.

// startIdleTask starts the real loops of a task that never has an intent to claim. polls counts how
// often its workers look for one. Without a planner the planner loop starts no round.
func startIdleTask(t *testing.T) (s *Server, task *Task, polls *atomic.Int64) {
	t.Helper()
	polls = new(atomic.Int64)
	pg, _ := openSrvPerfDB(t, func(_, query string, _ []any) ([]string, [][]driver.Value, error) {
		if strings.Contains(query, "kind='intent' AND state='open'") {
			polls.Add(1)
		}
		return nil, nil, nil
	})
	task = &Task{ID: "42", Status: "running", Store: pg.Exploration(1), notify: make(chan struct{}, 1)}
	m := &Manager{pg: pg, tasks: map[string]*Task{task.ID: task}}
	e := NewEngine(m)
	e.SetAuthoritativeAgentResolver(func(*Task) (*agent.Planner, *agent.Worker) { return nil, &agent.Worker{} })
	e.Run(context.Background(), task)
	t.Cleanup(func() { e.StopTask(task.ID) })
	synctest.Wait()
	return &Server{m: m, engine: e}, task, polls
}

// pollsWithin lets d pass and returns how many polls happened in it.
func pollsWithin(d time.Duration, polls *atomic.Int64) int64 {
	before := polls.Load()
	time.Sleep(d)
	synctest.Wait()
	return polls.Load() - before
}

// startWorkerLoop runs a single worker loop. resolve stands in for the agent resolver and gets the
// number of the call; calls counts them.
func startWorkerLoop(t *testing.T, e *Engine, task *Task, resolve func(call int64) *agent.Worker) (calls *atomic.Int64) {
	t.Helper()
	calls = new(atomic.Int64)
	ctx, cancel := context.WithCancel(context.Background())
	e.SetAuthoritativeAgentResolver(func(*Task) (*agent.Planner, *agent.Worker) {
		call := calls.Add(1)
		if call == 1000 {
			cancel() // a loop that never waits would stop the clock and hang the test
		}
		return nil, resolve(call)
	})
	var loop sync.WaitGroup
	loop.Go(func() { e.workerLoop(ctx, task, "work#1") })
	t.Cleanup(func() {
		cancel()
		loop.Wait()
	})
	synctest.Wait()
	return calls
}

func newLoopTask() (*Engine, *Task) {
	task := &Task{ID: "42", Status: "running", notify: make(chan struct{}, 1)}
	return NewEngine(&Manager{tasks: map[string]*Task{task.ID: task}}), task
}

// A delete is refused while an agent of the task has not returned. The task keeps running then, so
// all of its workers have to keep claiming intents.
func TestRefusedDeleteKeepsWorkersRunning(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s, task, polls := startIdleTask(t)
		want := pollsWithin(8*time.Second, polls)
		if want == 0 {
			t.Fatal("setup: the workers never polled")
		}

		if !s.engine.beginTaskOperation(task.ID) { // the agent that does not return in time
			t.Fatal("setup: task operation refused")
		}
		req := httptest.NewRequest(http.MethodDelete, "/api/tasks/42", strings.NewReader("{}"))
		req.SetPathValue("id", task.ID)
		rec := httptest.NewRecorder()
		s.pgDeleteTask(rec, req)
		if rec.Code != http.StatusConflict {
			t.Fatalf("setup: delete answered %d, want 409", rec.Code)
		}
		synctest.Wait()

		if got := pollsWithin(8*time.Second, polls); got != want {
			t.Fatalf("workers polled %d times in 8s after the refused delete, want %d as before it", got, want)
		}
	})
}

func TestAbortDeleteWakesWorkersAtOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s, task, polls := startIdleTask(t)
		s.engine.BeginDelete(task.ID)
		time.Sleep(time.Minute) // every timer a worker could still be waiting on has fired
		synctest.Wait()

		before := polls.Load()
		s.engine.AbortDelete(task.ID, false)
		synctest.Wait() // no time passes
		if polls.Load() == before {
			t.Fatal("no worker polled at the moment the delete was called off")
		}
	})
}

// StopTask joins the task's goroutines, so a worker that stayed on the delete barrier would make it
// deadlock and fail the test.
func TestCommittedDeleteEndsWaitingWorkers(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		s, task, polls := startIdleTask(t)
		s.engine.BeginDelete(task.ID)
		time.Sleep(time.Minute)
		synctest.Wait()

		s.engine.StopTask(task.ID)
		if got := pollsWithin(time.Minute, polls); got != 0 {
			t.Fatalf("workers polled %d times after the task was deleted", got)
		}
	})
}

// The barrier can go up after a worker has passed the gate. StopTask raises it without a pause, so
// the barrier alone has to make the refused worker wait.
func TestWorkerRefusedByDeleteBarrierDoesNotSpin(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e, task := newLoopTask()
		calls := startWorkerLoop(t, e, task, func(int64) *agent.Worker {
			e.deleting.Store(task.ID, true)
			return &agent.Worker{}
		})
		time.Sleep(time.Minute)
		synctest.Wait()
		if got := calls.Load(); got != 1 {
			t.Fatalf("worker went round %d times in a minute while the delete barrier was up, want 1", got)
		}
	})
}

func TestWorkerRefusedByDeleteBarrierContinuesAfterAbort(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e, task := newLoopTask()
		calls := startWorkerLoop(t, e, task, func(call int64) *agent.Worker {
			if call > 1 {
				return nil
			}
			e.BeginDelete(task.ID)
			return &agent.Worker{}
		})
		e.AbortDelete(task.ID, false)
		synctest.Wait()
		if got := calls.Load(); got != 2 {
			t.Fatalf("worker asked for its agent %d times, want 2: it did not come back after the delete was called off", got)
		}
	})
}

// The resolver also has no worker while the database cannot be read. Nothing announces the
// recovery, so the loop has to ask again by itself.
func TestWorkerLoopAsksAgainWithoutWorker(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e, task := newLoopTask()
		calls := startWorkerLoop(t, e, task, func(int64) *agent.Worker { return nil })
		time.Sleep(15 * time.Second)
		synctest.Wait()
		if got := calls.Load(); got != 11 {
			t.Fatalf("worker loop asked %d times in 15s, want 11: at once and then every 1.5s", got)
		}
	})
}

func TestWorkerLoopWaitsWhileTaskSettles(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e, task := newLoopTask()
		e.markSettling(task.ID)
		calls := startWorkerLoop(t, e, task, func(int64) *agent.Worker { return nil })
		time.Sleep(time.Minute)
		synctest.Wait()
		if got := calls.Load(); got != 0 {
			t.Fatalf("worker loop asked for its agent %d times while the task was settling", got)
		}
	})
}

func TestWorkerLoopContinuesWhenSettledTaskIsRevived(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		e, task := newLoopTask()
		e.markSettling(task.ID)
		calls := startWorkerLoop(t, e, task, func(int64) *agent.Worker { return nil })
		// admitTask does the same for a task that ran into its deadline.
		e.resetTimeoutRevival(task.ID)
		e.Resume(task)
		synctest.Wait()
		if got := calls.Load(); got != 1 {
			t.Fatalf("worker loop asked for its agent %d times at the revival, want 1", got)
		}
	})
}

// The planner asks for its agent only after the gate, so the calls show whether a round got through.
func TestGatedTaskStartsNoPlanningRound(t *testing.T) {
	for _, tc := range []struct {
		name string
		gate func(*Engine, *Task)
		want int64
	}{
		{"running", func(*Engine, *Task) {}, 1},
		{"deleting", func(e *Engine, task *Task) { e.deleting.Store(task.ID, true) }, 0},
		{"paused", func(e *Engine, task *Task) { e.Pause(task.ID, agent.AbortPausedByUser) }, 0},
		{"settling", func(e *Engine, task *Task) { e.markSettling(task.ID) }, 0},
		{"over", func(_ *Engine, task *Task) {
			task.updateLifecycle(func(s *taskLifecycleState) { s.Status = "done" })
		}, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				e, task := newLoopTask()
				tc.gate(e, task)
				var calls atomic.Int64
				e.SetAuthoritativeAgentResolver(func(*Task) (*agent.Planner, *agent.Worker) {
					calls.Add(1)
					return nil, nil
				})
				go e.plannerLoop(t.Context(), task)
				task.Notify()
				time.Sleep(time.Minute) // longer than the debounce, shorter than the heartbeat
				synctest.Wait()
				if got := calls.Load(); got != tc.want {
					t.Fatalf("planner asked for its agent %d times, want %d", got, tc.want)
				}
			})
		})
	}
}
