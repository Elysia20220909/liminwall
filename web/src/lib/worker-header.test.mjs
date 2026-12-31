import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { updateGroupedSteps } from "./transcript-groups.ts";
import { updateWorkerHeader } from "./worker-header.ts";

const step = (seq) => ({ seq, worker: "work#7", ts: "2026-12-06T00:00:00Z", kind: "tool_use", summary: `step ${seq}` });

// SessionsTab builds its session objects anew whenever the worker list changes.
const worker = (changes) => ({
  id: "7",
  role: "worker",
  title: "work#7",
  status: "running",
  live: true,
  last_activity: "2026-12-06T00:00:00Z",
  intent_id: "7",
  ...changes,
});

describe("updateWorkerHeader", () => {
  it("keeps live appends on the incremental path of updateGroupedSteps", () => {
    let items = [step(1), step(2)];
    let header = updateWorkerHeader(null, worker(), "Inspect auth endpoints", items);
    let snapshot = updateGroupedSteps(null, [header, ...items], false);
    const settled = snapshot.groups;

    for (let seq = 3; seq <= 20; seq++) {
      items = [...items, step(seq)];
      header = updateWorkerHeader(header, worker(), "Inspect auth endpoints", items);
      snapshot = updateGroupedSteps(snapshot, [header, ...items], false);
    }

    // A full rebuild would replace every group, and with it every memoized row.
    for (const [index, group] of settled.entries()) assert.equal(snapshot.groups[index], group);
  });

  it("shows a new title, time, worker name or origin", () => {
    const items = [step(1)];
    const header = updateWorkerHeader(null, worker(), "Inspect auth endpoints", items);
    assert.deepEqual(
      { ...header },
      {
        seq: -1,
        worker: "work#7",
        ts: "2026-12-06T00:00:00Z",
        kind: "intent",
        summary: "Inspect auth endpoints",
        source_task_id: undefined,
        inherited: undefined,
      },
    );

    const change = (session, title, rows) => updateWorkerHeader(header, worker(session), title ?? header.summary, rows);
    assert.equal(change({}, "Inspect login", items).summary, "Inspect login");
    assert.equal(change({ last_activity: "2026-12-06T00:05:00Z" }, null, items).ts, "2026-12-06T00:05:00Z");
    assert.equal(change({}, null, []).worker, "7");
    assert.equal(change({ source_task_id: "3" }, null, items).source_task_id, "3");
    assert.equal(change({ inherited: true }, null, items).inherited, true);
  });

  it("exists only for workers", () => {
    const header = updateWorkerHeader(null, worker(), "Inspect auth endpoints", [step(1)]);
    for (const role of ["mainagent", "planner", "system"])
      assert.equal(updateWorkerHeader(header, worker({ role }), "Main", [step(1)]), null);
  });
});
