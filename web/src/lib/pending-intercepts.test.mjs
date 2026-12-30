import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { updatePendingIntercepts } from "./pending-intercepts.ts";

// A poll parses its response anew, so equal rows are never the same objects.
const poll = (rows) => structuredClone(rows);
const waiting = { id: 1, status: "pending", tool: "Bash", session: "main:0" };
const decided = { id: 2, status: "allowed", tool: "Bash", session: "main:0" };

describe("updatePendingIntercepts", () => {
  it("keeps the previous array while the pending requests are unchanged", () => {
    const first = updatePendingIntercepts([], poll([waiting, decided]));
    assert.deepEqual(first, [waiting]);
    assert.equal(updatePendingIntercepts(first, poll([decided, waiting])), first);

    const none = [];
    assert.equal(updatePendingIntercepts(none, poll([decided])), none);
  });

  it("returns the new rows when a request was decided, added or changed", () => {
    const first = updatePendingIntercepts([], poll([waiting]));
    const next = { ...waiting, id: 3 };
    const moved = { ...waiting, session: "plan" };

    assert.deepEqual(updatePendingIntercepts(first, poll([{ ...waiting, status: "denied" }])), []);
    assert.deepEqual(updatePendingIntercepts(first, poll([waiting, next])), [waiting, next]);
    assert.deepEqual(updatePendingIntercepts(first, poll([moved])), [moved]);
  });
});
