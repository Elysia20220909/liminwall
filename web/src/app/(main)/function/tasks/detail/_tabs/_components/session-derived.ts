import type { useTranslations } from "next-intl";

import type {
  Activity,
  IntentAsset,
  InterceptApprovalRow,
  InterceptExecution,
  Session,
  TaskLLMResolution,
  TaskLLMResolutions,
  TaskNode,
  TokenTotal,
} from "@/lib/types";

import { MAIN_SESSION, mainSessionId, mainSessionKey, PLANNER_SESSION, type SessionStore } from "./session-list-item";
import type { SessionMetaEntry } from "./session-sidebar";

type Translator = ReturnType<typeof useTranslations>;

export function resolveFocusSession(source: InterceptExecution | undefined, t: Translator): Session | undefined {
  if (!source) return undefined;
  if (source.session.startsWith("main:")) {
    const seg = Number(source.session.slice(5));
    return { ...MAIN_SESSION, id: mainSessionId(seg), seg, title: t("title.main", { n: seg + 1 }), live: false };
  }
  if (source.session === "plan") return { ...PLANNER_SESSION, title: t("title.planner"), live: false };
  if (source.session.startsWith("intent:")) {
    const id = source.session.slice(7);
    return {
      id,
      role: "worker",
      intent_id: id,
      title: `Worker #${id}`,
      status: "done",
      live: false,
      last_activity: source.items[0]?.ts ?? "",
    };
  }
  return undefined;
}

export function groupIntentAssets(intentAssets: IntentAsset[]): Map<string, IntentAsset[]> {
  const grouped = new Map<string, IntentAsset[]>();
  for (const asset of intentAssets) {
    const key = String(asset.intent_id);
    const current = grouped.get(key);
    if (current) current.push(asset);
    else grouped.set(key, [asset]);
  }
  return grouped;
}

export function buildSessionMeta(allIntents: TaskNode[]): Map<string, SessionMetaEntry> {
  const map = new Map<string, SessionMetaEntry>();
  for (const node of allIntents) {
    let title = `Intent ${node.id}`;
    let parsedPayload: unknown = node.payload;
    const deleted = node.state === "deleted";
    const deleteReason = node.delete_reason ?? "";
    if (node.payload) {
      try {
        const p = JSON.parse(node.payload);
        parsedPayload = p;
        if (p?.summary) title = String(p.summary);
      } catch {
        title = node.payload.trim() || title;
      }
    }
    const json = { ...node, payload: parsedPayload };
    map.set(node.id, { title, json, deleted, deleteReason });
  }
  return map;
}

export function matchPendingForSession(s: Session, pendingIntercepts: InterceptApprovalRow[]): boolean {
  if (s.inherited || !pendingIntercepts.length) return false;
  if (s.role === "mainagent") return pendingIntercepts.some((r) => r.agent_name === "mainagent");
  if (s.role === "planner") return pendingIntercepts.some((r) => r.agent_name === "planner");
  return pendingIntercepts.some((r) => {
    const m = r.agent_name.match(/·\s*#(\d+)$/);
    return m ? m[1] === s.intent_id : false;
  });
}

export function computeSessionTokens(
  key: string,
  sessionTokens: Record<string, TokenTotal>,
  store: SessionStore,
): TokenTotal {
  const saved = sessionTokens[key];
  const total: TokenTotal = {
    input_tokens: saved?.input_tokens ?? 0,
    output_tokens: saved?.output_tokens ?? 0,
    cache_read_tokens: saved?.cache_read_tokens ?? 0,
    cache_write_tokens: saved?.cache_write_tokens ?? 0,
  };
  const items = store[key]?.items ?? [];
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index];
    if (item.kind === "result") break;
    if (item.kind !== "usage") continue;
    total.input_tokens += item.input_tokens ?? 0;
    total.output_tokens += item.output_tokens ?? 0;
    total.cache_read_tokens += item.cache_read_tokens ?? 0;
    total.cache_write_tokens += item.cache_write_tokens ?? 0;
    break;
  }
  return total;
}

export function computeRunDuration(activity: Activity[], isLive: boolean): number | null {
  let min = Number.POSITIVE_INFINITY;
  let max = 0;
  for (const a of activity) {
    const ts = Date.parse(a.ts);
    if (!Number.isFinite(ts)) continue;
    if (ts < min) min = ts;
    if (ts > max) max = ts;
  }
  if (!Number.isFinite(min) || max === 0) return null;
  const end = isLive ? Date.now() : max;
  return Math.max(0, end - min);
}

export function resolveSessionLLM(
  session: Session,
  llmResolutions: TaskLLMResolutions | null,
): TaskLLMResolution | undefined {
  if (!llmResolutions || session.inherited || session.role === "system") return undefined;
  if (session.role === "mainagent") return llmResolutions.mainagent;
  if (session.role === "planner") return llmResolutions.planner;
  return llmResolutions.worker;
}

export function findLiveMainSeg(
  sending: boolean,
  mainChatRunning: boolean | null,
  mainSegs: { seq: number; created_at: string }[],
  store: SessionStore,
  currentSeg: number,
): number | null {
  if (!(sending || mainChatRunning)) return null;
  let seg = currentSeg;
  let bestTs = -1;
  for (const m of mainSegs) {
    const raw = store[mainSessionKey(m.seq)]?.lastTs;
    const ts = raw ? Date.parse(raw) : -1;
    if (ts > bestTs) {
      bestTs = ts;
      seg = m.seq;
    }
  }
  const items = store[mainSessionKey(seg)]?.items ?? [];
  const last = items[items.length - 1];
  if (last && (last.kind === "result" || (last.kind === "text" && last.is_error))) return null;
  return seg;
}
