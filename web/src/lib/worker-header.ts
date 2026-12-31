import type { Activity, Session } from "./types";

/**
 * The first transcript row of a worker session: its instruction, with seq -1. Null for other agents.
 *
 * Returns `previous` while nothing the row shows has changed. A new object would make
 * updateGroupedSteps regroup the whole session on every live append (#243).
 */
export function updateWorkerHeader(
  previous: Activity | null,
  session: Session,
  title: string,
  items: readonly Activity[],
): Activity | null {
  if (session.role !== "worker") return null;
  const header: Activity = {
    seq: -1,
    worker: items[0]?.worker ?? session.id,
    ts: session.last_activity || "",
    kind: "intent",
    summary: title,
    source_task_id: session.source_task_id,
    inherited: session.inherited,
  };
  const fields = Object.keys(header) as (keyof Activity)[];
  return previous && fields.every((field) => previous[field] === header[field]) ? previous : header;
}
