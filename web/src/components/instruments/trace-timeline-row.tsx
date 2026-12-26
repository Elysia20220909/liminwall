"use client";

import * as React from "react";

import { ChevronDown, ChevronRight } from "lucide-react";

import { type Tone, toneClasses, toneDot } from "@/lib/status";
import { cn } from "@/lib/utils";

export type TraceRowStatus = "running" | "succeeded" | "failed" | "blocked" | "timeout" | "skipped";

export interface TraceTimelineRowLabels {
  statusRunning?: string;
  statusSucceeded?: string;
  statusFailed?: string;
  statusBlocked?: string;
  statusTimeout?: string;
  statusSkipped?: string;
  expand?: string;
  collapse?: string;
  durationLabel?: string;
  offsetLabel?: string;
}

export interface TraceTimelineRowProps {
  id: string;
  depth?: number;
  phase: string;
  label: string;
  status: TraceRowStatus;
  offsetMs: number;
  durationMs: number | null;
  totalTraceMs: number;
  worker?: string;
  tokenSummary?: string;
  errorSummary?: string;
  expanded: boolean;
  onToggleExpand: () => void;
  selected?: boolean;
  tabIndex?: number;
  onKeyDown?: React.KeyboardEventHandler<HTMLButtonElement>;
  renderDetail?: () => React.ReactNode;
  labels?: TraceTimelineRowLabels;
  className?: string;
}

const DEPTH_INDENT = ["pl-0", "pl-3", "pl-6", "pl-9", "pl-12"] as const;

const STATUS_META: Record<TraceRowStatus, { rail: string; bar: string; tone: Tone; showBadge: boolean }> = {
  running: { rail: "border-l-[var(--tone-blue)]", bar: "bg-[var(--tone-blue)]", tone: "blue", showBadge: true },
  succeeded: { rail: "border-l-transparent", bar: "bg-[var(--tone-green)]", tone: "green", showBadge: false },
  failed: { rail: "border-l-[var(--tone-red)]", bar: "bg-[var(--tone-red)]", tone: "red", showBadge: true },
  blocked: { rail: "border-l-[var(--tone-rose)]", bar: "bg-[var(--tone-rose)]", tone: "rose", showBadge: true },
  timeout: { rail: "border-l-[var(--tone-amber)]", bar: "bg-[var(--tone-amber)]", tone: "amber", showBadge: true },
  skipped: { rail: "border-l-transparent", bar: "bg-[var(--tone-slate)]", tone: "slate", showBadge: false },
};

function clampPct(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
}

function formatMs(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(ms >= 10_000 ? 1 : 2)}s`;
}

function getStatusText(status: TraceRowStatus, labels?: TraceTimelineRowLabels): string {
  const map: Record<TraceRowStatus, string> = {
    running: labels?.statusRunning ?? "Running",
    succeeded: labels?.statusSucceeded ?? "OK",
    failed: labels?.statusFailed ?? "Failed",
    blocked: labels?.statusBlocked ?? "Blocked",
    timeout: labels?.statusTimeout ?? "Timeout",
    skipped: labels?.statusSkipped ?? "Skipped",
  };
  return map[status];
}

export function TraceTimelineRow({
  id,
  depth = 0,
  phase,
  label,
  status,
  offsetMs,
  durationMs,
  totalTraceMs,
  worker,
  tokenSummary,
  errorSummary,
  expanded,
  onToggleExpand,
  selected = false,
  tabIndex = 0,
  onKeyDown,
  renderDetail,
  labels,
  className,
}: TraceTimelineRowProps) {
  const detailId = `${React.useId()}-detail`;
  const clampedDepth = Math.max(0, Math.min(4, Math.floor(depth))) as 0 | 1 | 2 | 3 | 4;
  const meta = STATUS_META[status];
  const Chevron = expanded ? ChevronDown : ChevronRight;
  const hasDetail = Boolean(renderDetail);

  const safeTotal = totalTraceMs > 0 ? totalTraceMs : 1;
  const leftPct = clampPct((Math.max(0, offsetMs) / safeTotal) * 100);
  const rawWidthPct = durationMs != null && durationMs >= 0 ? (durationMs / safeTotal) * 100 : 0;
  const widthPct = clampPct(Math.min(rawWidthPct, 100 - leftPct));
  const toggleLabel = expanded ? (labels?.collapse ?? `Collapse ${label}`) : (labels?.expand ?? `Expand ${label}`);

  return (
    <div
      data-slot="trace-timeline-row"
      data-trace-id={id}
      data-status={status}
      data-depth={String(clampedDepth)}
      data-selected={selected ? "true" : "false"}
      data-expanded={expanded ? "true" : "false"}
      className={cn("border-border bg-card border-b border-l-2", meta.rail, className)}
    >
      <button
        type="button"
        tabIndex={tabIndex}
        aria-expanded={hasDetail ? expanded : undefined}
        aria-controls={hasDetail ? detailId : undefined}
        aria-label={toggleLabel}
        onClick={onToggleExpand}
        onKeyDown={onKeyDown}
        className={cn(
          "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-3 py-2 text-left transition-colors duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:ring-2 focus-visible:ring-[var(--accent-brand)] focus-visible:outline-none focus-visible:ring-inset motion-reduce:transition-none md:grid-cols-[minmax(0,1.4fr)_minmax(120px,1fr)_auto]",
          selected ? "bg-secondary" : "bg-card hover:bg-secondary",
        )}
      >
        <div className={cn("order-1 min-w-0", DEPTH_INDENT[clampedDepth])}>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {hasDetail ? (
              <Chevron className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <span className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot[meta.tone])} aria-hidden="true" />
            )}
            <span className="text-muted-foreground shrink-0 font-mono text-[11px]">{phase}</span>
            <span className="text-foreground min-w-0 text-xs font-medium [overflow-wrap:anywhere]">{label}</span>
            {meta.showBadge ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[10px] font-medium tabular-nums",
                  toneClasses[meta.tone],
                )}
              >
                <span className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot[meta.tone])} aria-hidden="true" />
                {getStatusText(status, labels)}
              </span>
            ) : null}
          </div>
          {errorSummary ? (
            <p className="mt-0.5 font-mono text-[11px] [overflow-wrap:anywhere] text-[var(--tone-red)]">
              {errorSummary}
            </p>
          ) : null}
        </div>

        <div className="order-3 col-span-2 flex items-center gap-2 md:order-2 md:col-span-1">
          <div
            aria-hidden="true"
            className="border-border bg-secondary relative h-2 w-full overflow-hidden rounded-[4px] border"
          >
            <div
              className={cn(
                "absolute top-0 bottom-0 min-w-[4px] rounded-[4px] transition-[left,width] duration-[160ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                meta.bar,
              )}
              style={{
                left: `min(${leftPct.toFixed(2)}%, calc(100% - 4px))`,
                width: `${widthPct.toFixed(2)}%`,
              }}
            />
          </div>
        </div>

        <div className="order-2 flex shrink-0 flex-wrap items-center justify-end gap-2 md:order-3">
          {worker ? (
            <span className="border-border bg-secondary text-muted-foreground hidden rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] sm:inline-block">
              {worker}
            </span>
          ) : null}
          {tokenSummary ? (
            <span className="text-muted-foreground font-mono text-[11px] tabular-nums">{tokenSummary}</span>
          ) : null}
          <span
            title={labels?.offsetLabel ?? "Offset"}
            className="text-muted-foreground hidden font-mono text-[11px] tabular-nums sm:inline"
          >
            +{formatMs(offsetMs)}
          </span>
          <span
            title={labels?.durationLabel ?? "Duration"}
            className="text-foreground min-w-[6ch] text-right font-mono text-xs tabular-nums"
          >
            {formatMs(durationMs)}
          </span>
        </div>
      </button>

      {expanded && renderDetail ? (
        <div id={detailId} className="border-border bg-secondary border-t px-3 py-2.5">
          {renderDetail()}
        </div>
      ) : null}
    </div>
  );
}
