"use client";

import { Lock } from "lucide-react";

import { Badge } from "@/components/ui/badge";

import { rankBadgeClass } from "./game-helpers";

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
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-muted-foreground font-medium">{label}</span>
        <span className="font-mono font-semibold tabular-nums">{clamped}%</span>
      </div>
      <div className="bg-secondary h-2 w-full overflow-hidden rounded-[2px]">
        <div className={`h-full transition-all duration-[160ms] ${barClass}`} style={{ width: `${clamped}%` }} />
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
  if (active) return "border-primary bg-secondary text-foreground";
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
      <Badge className={`border font-mono ${rankBadgeClass(bestRank)}`}>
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
