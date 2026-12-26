"use client";

import { Lock } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { GameNode } from "@/lib/types";

import { rankBadgeClass } from "./game-helpers";

export type GameTone = "slate" | "blue" | "green" | "amber" | "red" | "rose" | "violet";

export const GAME_TONE_BADGE: Record<GameTone, string> = {
  slate: "border-input border-l-2 border-l-[var(--tone-slate)] bg-card text-[var(--tone-slate)]",
  blue: "border-input border-l-2 border-l-[var(--tone-blue)] bg-card text-[var(--tone-blue)]",
  green: "border-input border-l-2 border-l-[var(--tone-green)] bg-card text-[var(--tone-green)]",
  amber: "border-input border-l-2 border-l-[var(--tone-amber)] bg-card text-[var(--tone-amber)]",
  red: "border-input border-l-2 border-l-[var(--tone-red)] bg-card text-[var(--tone-red)]",
  rose: "border-input border-l-2 border-l-[var(--tone-rose)] bg-card text-[var(--tone-rose)]",
  violet: "border-input border-l-2 border-l-[var(--tone-violet)] bg-card text-[var(--tone-violet)]",
};

export function GaugeBar({
  label,
  value,
  barClass,
  hint,
}: {
  label: string;
  value: number;
  barClass: string;
  hint: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted-foreground min-w-0 font-medium [overflow-wrap:anywhere]">{label}</span>
        <span className="shrink-0 font-mono font-semibold tabular-nums">{clamped}%</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        className="bg-secondary h-2 w-full overflow-hidden rounded-[2px]"
      >
        <div className={`h-full transition-[width] duration-[160ms] ${barClass}`} style={{ width: `${clamped}%` }} />
      </div>
      <p className="text-muted-foreground text-[11px]">{hint}</p>
    </div>
  );
}

export function logBadgeTone(severity: string): string {
  switch (severity) {
    case "critical":
      return "border-input border-l-2 border-l-[var(--tone-red)] bg-card text-[var(--tone-red)]";
    case "warn":
      return "border-input border-l-2 border-l-[var(--tone-amber)] bg-card text-[var(--tone-amber)]";
    case "success":
      return "border-input border-l-2 border-l-[var(--tone-green)] bg-card text-[var(--tone-green)]";
    default:
      return "border-border bg-secondary text-muted-foreground";
  }
}

export function nextStageFor(stageID: string): string {
  switch (stageID) {
    case "stage-1":
      return "stage-2";
    case "stage-2":
      return "stage-3";
    case "stage-3":
      return "stage-4";
    case "stage-4":
      return "stage-5";
    default:
      return "";
  }
}

export function decoyButtonClass(deployed: boolean, active: boolean): string {
  if (deployed) return "border-input border-l-2 border-l-[var(--tone-green)] bg-card text-[var(--tone-green)]";
  if (active) return "border-input border-l-2 border-l-[var(--accent-brand)] bg-secondary text-foreground";
  return "border-border bg-card text-muted-foreground hover:text-foreground";
}

export function StageStatusBadge({
  comingSoon,
  bestRank,
  bestScore,
  unlocked,
}: {
  comingSoon: boolean;
  bestRank: string;
  bestScore: number;
  unlocked: boolean;
}) {
  if (comingSoon) {
    return (
      <Badge variant="secondary" className="text-xs">
        Phase 2 予定
      </Badge>
    );
  }
  if (bestRank) {
    return (
      <Badge variant="outline" className={`font-mono tabular-nums ${rankBadgeClass(bestRank)}`}>
        BEST {bestRank} · {bestScore}pt
      </Badge>
    );
  }
  if (!unlocked) {
    return (
      <Badge variant="secondary" className="gap-1 text-xs">
        <Lock className="size-3" />
        未解放
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="text-xs">
      出撃可能
    </Badge>
  );
}

export function NodeStatusBadges({ node }: { node: GameNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Badge variant="outline" className="font-mono text-[10px]">
        {node.kind === "session" ? "SESSION" : "TASK"}
      </Badge>
      {node.status === "eliminated" && (
        <Badge variant="secondary" className="text-[10px]">
          排除済
        </Badge>
      )}
      {node.in_mirror_hall && (
        <Badge variant="outline" className={`font-mono text-[10px] ${GAME_TONE_BADGE.violet}`}>
          MIRROR HALL
        </Badge>
      )}
      {node.blocked_this_turn && (
        <Badge variant="outline" className={`font-mono text-[10px] ${GAME_TONE_BADGE.blue}`}>
          BLUE 遮断
        </Badge>
      )}
      {node.revealed && node.truth === "hostile" && node.status !== "eliminated" && (
        <Badge variant="outline" className={`text-[10px] ${GAME_TONE_BADGE.red}`}>
          侵害源{node.enemy_stage ? ` · ${node.enemy_stage}` : ""}
        </Badge>
      )}
      {node.revealed && node.orphan_shield && node.status !== "eliminated" && (
        <Badge variant="outline" className={`font-mono text-[10px] ${GAME_TONE_BADGE.amber}`}>
          孤児プロセス耐性
        </Badge>
      )}
      {!node.revealed && node.lens_hint && (
        <Badge variant="outline" className={`font-mono text-[10px] ${GAME_TONE_BADGE.blue}`}>
          LENS: 異常帯域
        </Badge>
      )}
      {node.revealed && node.truth === "benign" && (
        <Badge variant="outline" className={`text-[10px] ${GAME_TONE_BADGE.green}`}>
          正常確認済
        </Badge>
      )}
    </div>
  );
}
