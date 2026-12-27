import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createVisibilityPoller } from "./use-visibility-poll.ts";

function makeFakeDoc(initial = "visible") {
  const listeners = new Set();
  const doc = {
    visibilityState: initial,
    addEventListener(type, fn) {
      if (type === "visibilitychange") listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === "visibilitychange") listeners.delete(fn);
    },
    setVisibility(next) {
      doc.visibilityState = next;
      for (const fn of [...listeners]) fn();
    },
    listenerCount: () => listeners.size,
  };
  return doc;
}

function makeFakeTimers() {
  let nextId = 1;
  const pending = new Map();
  return {
    setTimeout(fn, ms) {
      const id = nextId++;
      pending.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      pending.delete(id);
    },
    pendingCount: () => pending.size,
    nextDelay: () => {
      const first = pending.values().next().value;
      return first ? first.ms : null;
    },
    flushNext() {
      const first = pending.entries().next().value;
      if (!first) return false;
      const [id, entry] = first;
      pending.delete(id);
      entry.fn();
      return true;
    },
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("createVisibilityPoller", () => {
  it("pauses timer while hidden and immediately syncs once when returning to visible", async () => {
    const doc = makeFakeDoc("visible");
    const timers = makeFakeTimers();
    let calls = 0;

    const poller = createVisibilityPoller(
      async () => {
        calls++;
      },
      { intervalMs: 5000, doc, timers },
    );

    poller.start();
    assert.equal(calls, 1);
    assert.equal(doc.listenerCount(), 1);
    await Promise.resolve();
    assert.equal(timers.pendingCount(), 1);
    assert.equal(timers.nextDelay(), 5000);

    // Hide tab: pending timer must be cleared and no calls occur.
    doc.setVisibility("hidden");
    assert.equal(timers.pendingCount(), 0);
    assert.equal(timers.flushNext(), false);
    assert.equal(calls, 1);

    // Return to visible: immediate single sync, then reschedule.
    doc.setVisibility("visible");
    assert.equal(calls, 2);
    await Promise.resolve();
    assert.equal(timers.pendingCount(), 1);

    // Timer firing runs the next poll.
    timers.flushNext();
    assert.equal(calls, 3);
    await Promise.resolve();

    poller.stop();
    assert.equal(timers.pendingCount(), 0);
    assert.equal(doc.listenerCount(), 0);
  });

  it("defers initial run while starting in a hidden tab until it becomes visible", async () => {
    const doc = makeFakeDoc("hidden");
    const timers = makeFakeTimers();
    let calls = 0;

    const poller = createVisibilityPoller(
      async () => {
        calls++;
      },
      { intervalMs: 3000, doc, timers },
    );

    poller.start();
    assert.equal(calls, 0);
    assert.equal(timers.pendingCount(), 0);

    doc.setVisibility("visible");
    assert.equal(calls, 1);
    await Promise.resolve();
    assert.equal(timers.pendingCount(), 1);

    poller.stop();
  });

  it("prevents overlapping in-flight executions across visibility flips and manual triggers", async () => {
    const doc = makeFakeDoc("visible");
    const timers = makeFakeTimers();
    const first = deferred();
    let calls = 0;

    const poller = createVisibilityPoller(
      () => {
        calls++;
        return first.promise;
      },
      { intervalMs: 2000, doc, timers },
    );

    poller.start();
    assert.equal(calls, 1);

    // Visibility flip + manual trigger while first call is in-flight must not start a second call.
    doc.setVisibility("hidden");
    doc.setVisibility("visible");
    poller.trigger();
    assert.equal(calls, 1);
    assert.equal(timers.pendingCount(), 0);

    // Once the in-flight promise settles, next poll is scheduled.
    first.resolve();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(timers.pendingCount(), 1);
    assert.equal(timers.nextDelay(), 2000);

    poller.stop();
  });

  it("supports initialDelayMs, errorIntervalMs backoff, callback stop (return false), and stale stop guard", async () => {
    const doc = makeFakeDoc("visible");
    const timers = makeFakeTimers();
    const errors = [];
    const activeFlags = [];
    let attempt = 0;

    const poller = createVisibilityPoller(
      async ({ isActive }) => {
        attempt++;
        activeFlags.push(isActive());
        if (attempt === 1) throw new Error("boom");
        if (attempt === 2) return false;
      },
      {
        intervalMs: 3000,
        immediate: false,
        initialDelayMs: 2000,
        errorIntervalMs: 5000,
        onError: (err) => errors.push(err.message),
        doc,
        timers,
      },
    );

    poller.start();
    assert.equal(attempt, 0);
    assert.equal(timers.nextDelay(), 2000);

    // First attempt throws -> errorIntervalMs backoff.
    timers.flushNext();
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(errors, ["boom"]);
    assert.equal(timers.nextDelay(), 5000);

    // Second attempt returns false -> stops rescheduling even across visibility flip.
    timers.flushNext();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(timers.pendingCount(), 0);
    doc.setVisibility("hidden");
    doc.setVisibility("visible");
    assert.equal(attempt, 2);

    // Stale in-flight check when stopped before promise settles.
    const inflight = deferred();
    let staleIsActive = true;
    const poller2 = createVisibilityPoller(
      async ({ isActive }) => {
        await inflight.promise;
        staleIsActive = isActive();
      },
      { intervalMs: 1000, doc, timers },
    );
    poller2.start();
    poller2.stop();
    inflight.resolve();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(staleIsActive, false);
    assert.equal(timers.pendingCount(), 0);
  });
});
