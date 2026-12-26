"use client";

import type * as React from "react";

import { type Tone, toneClasses, toneDot } from "@/lib/status";
import type { InterceptPending } from "@/lib/types/intercept";
import { cn } from "@/lib/utils";

export type DecisionRiskLevel = "critical" | "high" | "medium" | "low";
export type DecisionRowStatus = InterceptPending["status"];
export type DecisionSourceKind = NonNullable<InterceptPending["decision_source"]>;

export interface DecisionInboxRowLabels {
  statusPending?: string;
  statusAllowed?: string;
  statusDenied?: string;
  statusTimeout?: string;
  riskCritical?: string;
  riskHigh?: string;
  riskMedium?: string;
  riskLow?: string;
  sourceRule?: string;
  sourceModel?: string;
  sourcePolicy?: string;
  sourceUnknown?: string;
}

export interface DecisionInboxRowProps {
  id: string | number;
  toolName: string;
  targetSummary: string;
  agentName?: string;
  status: DecisionRowStatus;
  risk?: DecisionRiskLevel;
  decisionSource?: DecisionSourceKind;
  elapsedLabel?: string;
  timestamp?: string;
  selected: boolean;
  onSelect: () => void;
  tabIndex?: number;
  onKeyDown?: React.KeyboardEventHandler<HTMLButtonElement>;
  buttonRef?: React.Ref<HTMLButtonElement>;
  labels?: DecisionInboxRowLabels;
  className?: string;
}

export const DECISION_RISK_ACCENT: Record<DecisionRiskLevel, { rail: string; tone: Tone }> = {
  critical: { rail: "border-l-[var(--tone-rose)]", tone: "rose" },
  high: { rail: "border-l-[var(--tone-red)]", tone: "red" },
  medium: { rail: "border-l-[var(--tone-amber)]", tone: "amber" },
  low: { rail: "border-l-[var(--tone-slate)]", tone: "slate" },
};

export const DECISION_STATUS_ACCENT: Record<DecisionRowStatus, { rail: string; tone: Tone }> = {
  pending: { rail: "border-l-[var(--tone-amber)]", tone: "amber" },
  allowed: { rail: "border-l-[var(--tone-green)]", tone: "green" },
  denied: { rail: "border-l-[var(--tone-red)]", tone: "red" },
  timeout: { rail: "border-l-[var(--tone-slate)]", tone: "slate" },
};

const DEFAULT_LABELS: Required<DecisionInboxRowLabels> = {
  statusPending: "Pending",
  statusAllowed: "Allowed",
  statusDenied: "Denied",
  statusTimeout: "Timeout",
  riskCritical: "Critical",
  riskHigh: "High",
  riskMedium: "Medium",
  riskLow: "Low",
  sourceRule: "Rule",
  sourceModel: "Model",
  sourcePolicy: "Policy",
  sourceUnknown: "Unknown",
};

export function decisionAccent(status: DecisionRowStatus, risk?: DecisionRiskLevel) {
  return status === "pending" && risk ? DECISION_RISK_ACCENT[risk] : DECISION_STATUS_ACCENT[status];
}

export function DecisionInboxRow(props: DecisionInboxRowProps) {
  const { id, toolName, targetSummary, agentName, status, risk, decisionSource, elapsedLabel, timestamp } = props;
  const { selected, onSelect, tabIndex = 0, onKeyDown, buttonRef, className } = props;
  const l = { ...DEFAULT_LABELS, ...props.labels };

  const accent = decisionAccent(status, risk);
  const riskText: Record<DecisionRiskLevel, string> = {
    critical: l.riskCritical,
    high: l.riskHigh,
    medium: l.riskMedium,
    low: l.riskLow,
  };
  const statusText: Record<DecisionRowStatus, string> = {
    pending: l.statusPending,
    allowed: l.statusAllowed,
    denied: l.statusDenied,
    timeout: l.statusTimeout,
  };
  const sourceMap: Record<Exclude<DecisionSourceKind, "">, string> = {
    rule: l.sourceRule,
    model: l.sourceModel,
    policy: l.sourcePolicy,
    unknown: l.sourceUnknown,
  };
  const badgeText = status === "pending" && risk ? riskText[risk] : statusText[status];
  const sourceLabel = decisionSource ? sourceMap[decisionSource] : null;

  return (
    <button
      ref={buttonRef}
      type="button"
      role="option"
      aria-selected={selected}
      tabIndex={tabIndex}
      data-slot="decision-inbox-row"
      data-decision-id={String(id)}
      data-status={status}
      data-risk={risk ?? "none"}
      data-selected={selected ? "true" : "false"}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      className={cn(
        "border-border flex w-full flex-col gap-1 border-b border-l-2 px-3 py-2.5 text-left transition-colors duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:ring-2 focus-visible:ring-[var(--accent-brand)] focus-visible:outline-none focus-visible:ring-inset motion-reduce:transition-none",
        accent.rail,
        selected ? "bg-secondary" : "bg-card hover:bg-secondary",
        className,
      )}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">#{id}</span>
          <span className="text-foreground truncate font-mono text-xs font-medium">{toolName}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {status !== "allowed" ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[10px] font-medium tabular-nums",
                toneClasses[accent.tone],
              )}
            >
              <span className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot[accent.tone])} aria-hidden="true" />
              {badgeText}
            </span>
          ) : null}
          {elapsedLabel ? (
            <span className="text-muted-foreground font-mono text-[11px] tabular-nums">{elapsedLabel}</span>
          ) : null}
        </div>
      </div>

      <p className="text-muted-foreground line-clamp-2 w-full font-mono text-xs [overflow-wrap:anywhere]">
        {targetSummary}
      </p>

      {agentName || sourceLabel || timestamp ? (
        <div className="text-muted-foreground flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px]">
          <div className="flex min-w-0 items-center gap-1.5">
            {agentName ? <span className="truncate font-mono">{agentName}</span> : null}
            {sourceLabel ? (
              <span className="border-border bg-card rounded-[4px] border px-1 py-0.5 text-[10px]">{sourceLabel}</span>
            ) : null}
          </div>
          {timestamp ? <span className="font-mono tabular-nums">{timestamp}</span> : null}
        </div>
      ) : null}
    </button>
  );
}
