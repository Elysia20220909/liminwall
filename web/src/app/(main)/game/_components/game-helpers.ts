import type { GameActionID, GameICELevel, GameModuleID, GameNode, GameRunState } from "@/lib/types";

export interface ICEVisualMeta {
  label: string;
  badgeClass: string;
  borderClass: string;
}

export function iceAccentMeta(level: GameICELevel): ICEVisualMeta {
  switch (level) {
    case "ABSOLUTE_ICE":
      return {
        label: "LEVEL 5 · ABSOLUTE ICE",
        badgeClass: "border-input border-l-2 border-l-[var(--ice-absolute)] bg-card text-[var(--ice-absolute)]",
        borderClass: "border-[var(--ice-absolute)]",
      };
    case "BLACK_ICE":
      return {
        label: "LEVEL 4 · BLACK ICE",
        badgeClass: "border-input border-l-2 border-l-[var(--ice-black)] bg-card text-[var(--ice-black)]",
        borderClass: "border-[var(--ice-black)]",
      };
    case "RED_ICE":
      return {
        label: "LEVEL 3 · RED ICE",
        badgeClass: "border-input border-l-2 border-l-[var(--ice-red)] bg-card text-[var(--ice-red)]",
        borderClass: "border-[var(--ice-red)]",
      };
    case "BLUE_ICE":
      return {
        label: "LEVEL 2 · BLUE ICE",
        badgeClass: "border-input border-l-2 border-l-[var(--ice-blue)] bg-card text-[var(--ice-blue)]",
        borderClass: "border-[var(--ice-blue)]",
      };
    case "WHITE_ICE":
      return {
        label: "LEVEL 1 · WHITE ICE",
        badgeClass: "border-input border-l-2 border-l-[var(--ice-white)] bg-card text-[var(--ice-white)]",
        borderClass: "border-[var(--ice-white)]",
      };
    default:
      return {
        label: "NORMAL",
        badgeClass: "border-input border-l-2 border-l-[var(--tone-green)] bg-card text-[var(--tone-green)]",
        borderClass: "border-[var(--tone-green)]",
      };
  }
}

export function rankBadgeClass(rank: string): string {
  switch (rank) {
    case "S":
      return "border-amber-700 bg-card text-amber-800 dark:border-amber-400 dark:text-amber-300";
    case "A":
      return "border-emerald-700 bg-card text-emerald-800 dark:border-emerald-400 dark:text-emerald-300";
    case "B":
      return "border-blue-700 bg-card text-blue-800 dark:border-blue-400 dark:text-blue-300";
    case "C":
      return "border-slate-600 bg-card text-slate-700 dark:border-slate-400 dark:text-slate-300";
    default:
      return "border-red-700 bg-card text-red-800 dark:border-red-400 dark:text-red-300";
  }
}

export function formatRatioPct(v?: number | null): string {
  if (v === undefined || v === null || Number.isNaN(v)) return "—";
  return `${Math.round(v * 100)}%`;
}

export function computeInitialInterruptRemainingMs(limitSec: number, remainingMs?: number): number {
  const limitMs = Math.max(0, limitSec) * 1000;
  if (typeof remainingMs === "number" && Number.isFinite(remainingMs)) {
    return Math.max(0, Math.min(limitMs, remainingMs));
  }
  return limitMs;
}

export function actionCost(action: GameActionID, equippedModules?: GameModuleID[]): number {
  switch (action) {
    case "shadow_mirror":
    case "red_ice_revoke":
      return 2;
    case "black_ice_kill":
      return equippedModules?.includes("isolated_task_launcher") ? 1 : 2;
    case "absolute_ice":
      return 0;
    default:
      return 1;
  }
}

export function canRunNodeAction(
  action: GameActionID,
  run: Pick<GameRunState, "status" | "phase" | "ap" | "equipped_modules">,
  node: GameNode | null,
): { ok: boolean; reason?: string } {
  if (run.status !== "active" || run.phase !== "COMMAND") {
    return { ok: false, reason: "指揮フェーズではありません" };
  }
  const cost = actionCost(action, run.equipped_modules);
  if (run.ap < cost) {
    return { ok: false, reason: `AP 不足（必要 ${cost}）` };
  }
  if (!node) {
    return { ok: false, reason: "左マップから対象ノードを選択してください" };
  }
  if (node.status === "eliminated") {
    return { ok: false, reason: "排除済みノードです" };
  }
  if ((action === "shadow_mirror" || action === "red_ice_revoke") && node.kind !== "session") {
    return { ok: false, reason: "セッションノード専用です" };
  }
  if (action === "shadow_mirror" && node.in_mirror_hall) {
    return { ok: false, reason: "すでに Mirror Hall 捕捉中です" };
  }
  if (action === "black_ice_kill" && node.kind !== "task") {
    return { ok: false, reason: "タスクノード専用です" };
  }
  if (action === "blue_ice_block" && node.blocked_this_turn) {
    return { ok: false, reason: "今ターン遮断済みです" };
  }
  return { ok: true };
}
