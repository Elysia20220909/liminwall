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
        borderClass: "border-border border-l-2 border-l-[var(--ice-absolute)]",
      };
    case "BLACK_ICE":
      return {
        label: "LEVEL 4 · BLACK ICE",
        badgeClass: "border-input border-l-2 border-l-[var(--ice-black)] bg-card text-[var(--ice-black)]",
        borderClass: "border-border border-l-2 border-l-[var(--ice-black)]",
      };
    case "RED_ICE":
      return {
        label: "LEVEL 3 · RED ICE",
        badgeClass: "border-input border-l-2 border-l-[var(--ice-red)] bg-card text-[var(--ice-red)]",
        borderClass: "border-border border-l-2 border-l-[var(--ice-red)]",
      };
    case "BLUE_ICE":
      return {
        label: "LEVEL 2 · BLUE ICE",
        badgeClass: "border-input border-l-2 border-l-[var(--ice-blue)] bg-card text-[var(--ice-blue)]",
        borderClass: "border-border border-l-2 border-l-[var(--ice-blue)]",
      };
    case "WHITE_ICE":
      return {
        label: "LEVEL 1 · WHITE ICE",
        badgeClass: "border-input border-l-2 border-l-[var(--ice-white)] bg-card text-[var(--ice-white)]",
        borderClass: "border-border border-l-2 border-l-[var(--ice-white)]",
      };
    default:
      return {
        label: "NORMAL",
        badgeClass: "border-input border-l-2 border-l-[var(--tone-green)] bg-card text-[var(--tone-green)]",
        borderClass: "border-border border-l-2 border-l-[var(--tone-green)]",
      };
  }
}

export function rankBadgeClass(rank: string): string {
  switch (rank) {
    case "S":
      return "border-input border-l-2 border-l-[var(--tone-amber)] bg-card text-[var(--tone-amber)]";
    case "A":
      return "border-input border-l-2 border-l-[var(--tone-green)] bg-card text-[var(--tone-green)]";
    case "B":
      return "border-input border-l-2 border-l-[var(--tone-blue)] bg-card text-[var(--tone-blue)]";
    case "C":
      return "border-input border-l-2 border-l-[var(--tone-slate)] bg-card text-[var(--tone-slate)]";
    default:
      return "border-input border-l-2 border-l-[var(--tone-red)] bg-card text-[var(--tone-red)]";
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
