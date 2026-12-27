import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSharedRowObserver } from "../../lib/transcript-groups.ts";

describe("createSharedRowObserver", () => {
  it("reuses a single ResizeObserver across many rows and routes updates via WeakMap", () => {
    const instances = [];
    class FakeResizeObserver {
      constructor(cb) {
        this.cb = cb;
        this.observed = new Set();
        this.disconnected = false;
        instances.push(this);
      }
      observe(el) {
        this.observed.add(el);
      }
      unobserve(el) {
        this.observed.delete(el);
      }
      disconnect() {
        this.observed.clear();
        this.disconnected = true;
      }
      emit(entries) {
        this.cb(entries);
      }
    }

    const measured = [];
    const shared = createSharedRowObserver((key, h) => measured.push([key, h]), FakeResizeObserver);

    const makeEl = (height) => ({
      getBoundingClientRect: () => ({ height }),
    });

    const elA = makeEl(42);
    const elB = makeEl(88);
    const unsubA = shared.observe("t1", elA);
    const unsubB = shared.observe("t2", elB);

    // Only one ResizeObserver instance is created regardless of row count.
    assert.equal(instances.length, 1);
    assert.deepEqual(measured, [
      ["t1", 42],
      ["t2", 88],
    ]);

    // Resize updates route to the right row key via borderBoxSize or bounding rect.
    instances[0].emit([
      { target: elA, borderBoxSize: [{ blockSize: 120 }] },
      { target: elB, borderBoxSize: [] },
    ]);
    assert.deepEqual(measured, [
      ["t1", 42],
      ["t2", 88],
      ["t1", 120],
      ["t2", 88],
    ]);

    // Unsubscribing stops observing and removes the WeakMap key.
    unsubA();
    assert.equal(instances[0].observed.has(elA), false);
    instances[0].emit([{ target: elA, borderBoxSize: [{ blockSize: 200 }] }]);
    assert.equal(measured.length, 4);

    // Disconnect tears down the shared observer cleanly.
    unsubB();
    shared.disconnect();
    assert.equal(instances[0].disconnected, true);
  });
});
