/**
 * How an open side-question panel reloads its history. `streaming` means that the event stream of the
 * running question looks healthy. The reloads then only become rarer: a stream can stay connected
 * without delivering anything, and the answer would never appear.
 */
export function sideHistoryPoll({ open, streaming }: { open: boolean; streaming: boolean }) {
  return { enabled: open, intervalMs: streaming ? 10_000 : 2000 };
}
