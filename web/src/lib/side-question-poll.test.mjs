import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createVisibilityPoller } from "../hooks/use-visibility-poll.ts";
import { sideHistoryPoll } from "./side-question-poll.ts";

// Runs the poll of the panel for one minute, like useVisibilityPoll does, and counts the reloads.
function reloadsPerMinute(t, state) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { enabled, intervalMs } = sideHistoryPoll(state);
  let reloads = 0;
  const poller = createVisibilityPoller(() => void reloads++, { intervalMs, immediate: false, doc: null });
  if (enabled) poller.start();
  for (let second = 0; second < 60; second++) t.mock.timers.tick(1000);
  poller.stop();
  return reloads;
}

describe("sideHistoryPoll", () => {
  // A proxy can hold the stream open without passing anything on. The answer then exists only in the history.
  it("still reloads every 10 seconds while the stream looks healthy", (t) => {
    assert.equal(reloadsPerMinute(t, { open: true, streaming: true }), 6);
  });

  it("reloads every 2 seconds without a healthy stream", (t) => {
    assert.equal(reloadsPerMinute(t, { open: true, streaming: false }), 30);
  });

  it("does not reload while the panel is closed", (t) => {
    assert.equal(reloadsPerMinute(t, { open: false, streaming: false }), 0);
  });
});
