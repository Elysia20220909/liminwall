import type { InterceptApprovalRow } from "./types";

/**
 * The requests that still wait for a decision. Returns `previous` itself while they are unchanged,
 * so that a poll without news does not re-render the task page.
 */
export function updatePendingIntercepts(
  previous: InterceptApprovalRow[],
  rows: InterceptApprovalRow[],
): InterceptApprovalRow[] {
  const pending = rows.filter((row) => row.status === "pending");
  return JSON.stringify(pending) === JSON.stringify(previous) ? previous : pending;
}
