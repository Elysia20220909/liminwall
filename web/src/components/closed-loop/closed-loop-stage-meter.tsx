"use client";

import type * as React from "react";

import { AlertTriangleIcon, CheckCircle2Icon, CircleDotIcon, CircleIcon, XCircleIcon } from "lucide-react";

import { asArray } from "@/components/closed-loop/shared";
import { type ExecutionLineState, ExecutionStatusLine } from "@/components/instruments";
import type { LiveCycle, LiveCycleObservation } from "@/lib/closedloop-live-api";
import type { RangeCycle } from "@/lib/closedloop-range-api";
import type { DefenseExecution } from "@/lib/security-api";
import { cn } from "@/lib/utils";

export type StageId = "baseline" | "collect" | "candidate" | "rerun" | "compare";
export type StageState = "done" | "active" | "attention" | "error" | "pending";
export type PrimaryCtaKind = "collect" | "candidate" | "rerun" | "compare" | "none";

export interface StageItem {
  id: StageId;
  step: number;
  label: string;
  state: StageState;
}

export interface StageDerivation {
  states: Record<StageId, StageState>;
  nextKey: string;
  primaryCta: PrimaryCtaKind;
}

export const RANGE_ACTIVE_STATUSES = new Set(["queued", "running", "rerunning", "collecting", "deploying"]);

const isLiveExecutionRunning = (execution?: DefenseExecution | null) =>
  execution?.retest.status === "pending" || execution?.retest.status === "running";

export function deriveLiveStages(
  cycle: LiveCycle,
  candidateDirty: boolean,
  baselineObservation: LiveCycleObservation | undefined,
): StageDerivation {
  const baselineRunning = isLiveExecutionRunning(cycle.baseline);
  const rerunRunning = isLiveExecutionRunning(cycle.current);
  const rerunObservation = asArray(cycle.observations).find(
    (item) => cycle.current && item.execution_id === cycle.current.id && item.phase === "rerun",
  );
  const baselineFailed = cycle.baseline.retest.status === "failed" || cycle.baseline.retest.status === "stopped";
  const rerunFailed = cycle.current?.retest.status === "failed" || cycle.current?.retest.status === "stopped";

  if (baselineRunning) {
    return {
      states: { baseline: "active", collect: "pending", candidate: "pending", rerun: "pending", compare: "pending" },
      nextKey: "inProgress",
      primaryCta: "none",
    };
  }

  if (!baselineObservation) {
    return {
      states: {
        baseline: baselineFailed ? "error" : "done",
        collect: baselineFailed ? "attention" : "active",
        candidate: "pending",
        rerun: "pending",
        compare: "pending",
      },
      nextKey: baselineFailed ? "stopped" : "collect",
      primaryCta: "collect",
    };
  }

  const baselineCollectState: StageState = baselineObservation.shadow.complete ? "done" : "attention";

  if (!cycle.candidate_rule || candidateDirty) {
    return {
      states: {
        baseline: baselineFailed ? "attention" : "done",
        collect: baselineCollectState,
        candidate: candidateDirty ? "attention" : "active",
        rerun: "pending",
        compare: "pending",
      },
      nextKey: "candidate",
      primaryCta: "candidate",
    };
  }

  if (!cycle.current) {
    return {
      states: {
        baseline: baselineFailed ? "attention" : "done",
        collect: baselineCollectState,
        candidate: "done",
        rerun: "active",
        compare: "pending",
      },
      nextKey: "rerun",
      primaryCta: "rerun",
    };
  }

  if (rerunRunning) {
    return {
      states: {
        baseline: baselineFailed ? "attention" : "done",
        collect: baselineCollectState,
        candidate: "done",
        rerun: "active",
        compare: "pending",
      },
      nextKey: "inProgress",
      primaryCta: "none",
    };
  }

  if (!rerunObservation) {
    return {
      states: {
        baseline: baselineFailed ? "attention" : "done",
        collect: baselineCollectState,
        candidate: "done",
        rerun: rerunFailed ? "error" : "done",
        compare: rerunFailed ? "attention" : "active",
      },
      nextKey: rerunFailed ? "stopped" : "collect",
      primaryCta: "collect",
    };
  }

  return {
    states: {
      baseline: baselineFailed ? "attention" : "done",
      collect: baselineCollectState,
      candidate: "done",
      rerun: rerunFailed ? "attention" : "done",
      compare: cycle.comparison.comparable ? "done" : "attention",
    },
    nextKey: "compare",
    primaryCta: "compare",
  };
}

export function deriveRangeStages(
  cycle: RangeCycle,
  candidateDirty: boolean,
  baselineReady: boolean,
  chain: boolean,
): StageDerivation {
  const active = RANGE_ACTIVE_STATUSES.has(cycle.status);
  const currentReady = Boolean(
    cycle.current?.evidence &&
      (!chain ||
        (cycle.current.evidence.complete &&
          cycle.comparison.current_metrics?.unknown === 0 &&
          !cycle.current.evidence.metrics?.unknown)),
  );
  const failedStatus = cycle.status === "failed" || cycle.status === "interrupted";

  if (active) {
    if (!cycle.current) {
      if (cycle.status === "deploying") {
        return {
          states: { baseline: "done", collect: "done", candidate: "active", rerun: "pending", compare: "pending" },
          nextKey: "inProgress",
          primaryCta: "none",
        };
      }
      if (cycle.status === "collecting") {
        return {
          states: { baseline: "done", collect: "active", candidate: "pending", rerun: "pending", compare: "pending" },
          nextKey: "inProgress",
          primaryCta: "none",
        };
      }
      return {
        states: { baseline: "active", collect: "pending", candidate: "pending", rerun: "pending", compare: "pending" },
        nextKey: "inProgress",
        primaryCta: "none",
      };
    }
    if (cycle.status === "collecting") {
      return {
        states: { baseline: "done", collect: "done", candidate: "done", rerun: "done", compare: "active" },
        nextKey: "inProgress",
        primaryCta: "none",
      };
    }
    return {
      states: { baseline: "done", collect: "done", candidate: "done", rerun: "active", compare: "pending" },
      nextKey: "inProgress",
      primaryCta: "none",
    };
  }

  if (!cycle.baseline.evidence) {
    return {
      states: {
        baseline: failedStatus || ["failed", "interrupted"].includes(cycle.baseline.status) ? "error" : "done",
        collect: failedStatus ? "pending" : "active",
        candidate: "pending",
        rerun: "pending",
        compare: "pending",
      },
      nextKey: failedStatus ? "failed" : "collect",
      primaryCta: failedStatus ? "none" : "collect",
    };
  }

  if (!baselineReady) {
    return {
      states: {
        baseline: "done",
        collect: "attention",
        candidate: "pending",
        rerun: "pending",
        compare: "pending",
      },
      nextKey: "evidenceGap",
      primaryCta: "collect",
    };
  }

  if (!cycle.candidate_rule || candidateDirty || (cycle.status !== "candidate_ready" && !cycle.current)) {
    let candidateState: StageState = "active";
    if (failedStatus) candidateState = "error";
    else if (candidateDirty) candidateState = "attention";
    return {
      states: {
        baseline: "done",
        collect: "done",
        candidate: candidateState,
        rerun: "pending",
        compare: "pending",
      },
      nextKey: failedStatus ? "failed" : "candidate",
      primaryCta: failedStatus ? "none" : "candidate",
    };
  }

  if (!cycle.current) {
    return {
      states: { baseline: "done", collect: "done", candidate: "done", rerun: "active", compare: "pending" },
      nextKey: "rerun",
      primaryCta: "rerun",
    };
  }

  if (!cycle.current.evidence) {
    const rerunBad = failedStatus || ["failed", "interrupted"].includes(cycle.current.status);
    return {
      states: {
        baseline: "done",
        collect: "done",
        candidate: "done",
        rerun: rerunBad ? "error" : "done",
        compare: rerunBad ? "pending" : "active",
      },
      nextKey: rerunBad ? "failed" : "collect",
      primaryCta: rerunBad ? "none" : "collect",
    };
  }

  if (!currentReady) {
    return {
      states: { baseline: "done", collect: "done", candidate: "done", rerun: "done", compare: "attention" },
      nextKey: "evidenceGap",
      primaryCta: "collect",
    };
  }

  return {
    states: {
      baseline: "done",
      collect: "done",
      candidate: "done",
      rerun: "done",
      compare: cycle.comparison.comparable ? "done" : "attention",
    },
    nextKey: "compare",
    primaryCta: "compare",
  };
}

const STAGE_STYLE: Record<
  StageState,
  {
    rail: string;
    iconColor: string;
    labelColor: string;
    bg: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  done: {
    rail: "border-l-[var(--tone-green)]",
    iconColor: "text-[var(--tone-green)]",
    labelColor: "text-foreground",
    bg: "bg-card",
    Icon: CheckCircle2Icon,
  },
  active: {
    rail: "border-l-[var(--tone-blue)]",
    iconColor: "text-[var(--tone-blue)]",
    labelColor: "text-foreground font-semibold",
    bg: "bg-secondary",
    Icon: CircleDotIcon,
  },
  attention: {
    rail: "border-l-[var(--tone-amber)]",
    iconColor: "text-[var(--tone-amber)]",
    labelColor: "text-foreground font-medium",
    bg: "bg-secondary",
    Icon: AlertTriangleIcon,
  },
  error: {
    rail: "border-l-[var(--tone-red)]",
    iconColor: "text-[var(--tone-red)]",
    labelColor: "text-[var(--tone-red)] font-medium",
    bg: "bg-secondary",
    Icon: XCircleIcon,
  },
  pending: {
    rail: "border-l-transparent",
    iconColor: "text-muted-foreground",
    labelColor: "text-muted-foreground",
    bg: "bg-card",
    Icon: CircleIcon,
  },
};

export interface StageMeterExecutionLine {
  phaseLabel: string;
  state: ExecutionLineState;
  startedAt?: string | null;
  detail?: string;
  onStop?: () => void;
  stopLabel?: string;
  stopDisabled?: boolean;
}

export function ClosedLoopStageMeter({
  stages,
  nextText,
  executionLine,
  className,
}: {
  stages: StageItem[];
  nextText: string;
  executionLine?: StageMeterExecutionLine | null;
  className?: string;
}) {
  return (
    <div className={cn("space-y-2.5", className)}>
      <div className="border-border bg-card overflow-hidden rounded-[8px] border">
        <ol className="divide-border grid grid-cols-2 divide-y sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          {stages.map((stage) => {
            const meta = STAGE_STYLE[stage.state];
            const Icon = meta.Icon;
            return (
              <li
                key={stage.id}
                aria-current={stage.state === "active" ? "step" : undefined}
                className={cn("flex min-w-0 items-center gap-2 border-l-2 px-3 py-2.5", meta.rail, meta.bg)}
              >
                <Icon className={cn("size-3.5 shrink-0", meta.iconColor)} aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-muted-foreground block font-mono text-[10px] leading-none tabular-nums">
                    0{stage.step}
                  </span>
                  <span className={cn("mt-0.5 block truncate text-xs leading-snug", meta.labelColor)}>
                    {stage.label}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="border-border bg-secondary border-t px-3 py-2">
          <p className="text-foreground text-xs leading-relaxed [overflow-wrap:anywhere]">{nextText}</p>
        </div>
      </div>
      {executionLine ? (
        <ExecutionStatusLine
          phaseLabel={executionLine.phaseLabel}
          state={executionLine.state}
          startedAt={executionLine.startedAt}
          detail={executionLine.detail}
          onStop={executionLine.onStop}
          stopLabel={executionLine.stopLabel}
          stopDisabled={executionLine.stopDisabled}
        />
      ) : null}
    </div>
  );
}
