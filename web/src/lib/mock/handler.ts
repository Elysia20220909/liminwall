// Mock ルーター: (method, path) を lib/mock/handlers/* のドメイン別ハンドラへ振り分ける。
// 未一致は安全な既定（[] / {} / {ok:true}）を返し、NEXT_PUBLIC_MOCK=1 のときだけ api.ts の http() から短絡する。

import { handleMockGame } from "./handlers/game";
import { handleMockICE } from "./handlers/ice";
import { routeExploration } from "./handlers/routes_exploration";
import { routeSystem } from "./handlers/routes_system";
import { routeTasks } from "./handlers/routes_tasks";
import { NOT_HANDLED } from "./handlers/state";
import { parseBody } from "./handlers/task_helpers";

const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms));

export async function mockHandle<T>(method: string, rawPath: string, body?: BodyInit | null): Promise<T> {
  await delay(60);
  const url = new URL(rawPath, "http://mock");
  const path = url.pathname;
  const q = url.searchParams;
  const seg = path.split("/").filter(Boolean);
  const m = method.toUpperCase();
  const parsed = parseBody(body);
  return route(m, path, seg, q, parsed) as T;
}

function route(m: string, path: string, seg: string[], q: URLSearchParams, b: Record<string, unknown>): unknown {
  const fromTasks = routeTasks(m, path, seg, q, b);
  if (fromTasks !== NOT_HANDLED) return fromTasks;

  const fromExploration = routeExploration(m, path, seg, q, b);
  if (fromExploration !== NOT_HANDLED) return fromExploration;

  const fromSystem = routeSystem(m, path, seg, q, b);
  if (fromSystem !== NOT_HANDLED) return fromSystem;

  // ── Liminwall ICE (RFC 0009): デモ用の状態付きモック ──
  if (seg[0] === "ice") {
    return handleMockICE(seg, m, b);
  }

  // ── LIMINWALL // CONTAINMENT OPS (RFC 0011): デモ用の隔離シミュレーションモック ──
  if (seg[0] === "game") {
    return handleMockGame(seg, m, b);
  }

  // ── 書き込みのフォールバック: 成功するが保存しない ──
  if (["POST", "PUT", "PATCH", "DELETE"].includes(m)) return { ok: true };

  // ── 読み取りのフォールバック: 集合らしきものは []、それ以外は {} ──
  return /(\/(tasks|profiles|conversations|rules|history|projects|tokens|agents|servers|skills|tools|findings|intents)s?$)|s$/.test(
    path,
  )
    ? []
    : {};
}
