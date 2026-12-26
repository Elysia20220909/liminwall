"use client";

import * as React from "react";

import { AlertCircle, Ban, Check, ChevronDown, ChevronRight, Clock, Copy, ShieldAlert, Terminal } from "lucide-react";

import { type Tone, toneClasses, toneDot } from "@/lib/status";
import { cn, copyText } from "@/lib/utils";

export type ToolCallStatus = "running" | "succeeded" | "failed" | "blocked" | "pending_approval";
export type ToolCallDensity = "compact" | "comfortable";

const DEFAULT_LABELS = {
  statusRunning: "Running",
  statusSucceeded: "Succeeded",
  statusFailed: "Failed",
  statusBlocked: "Blocked",
  statusPendingApproval: "Pending Approval",
  inputTitle: "Input",
  outputTitle: "Verified Output",
  errorTitle: "Error",
  truncatedNotice: "Truncated",
  copyInput: "Copy",
  copyOutput: "Copy",
  copied: "Copied",
  expand: "Expand",
  collapse: "Collapse",
  inspectApproval: "Inspect",
  emptyOutput: "No output recorded.",
} as const;

export type ToolCallCardLabels = Partial<Record<keyof typeof DEFAULT_LABELS, string>>;

export interface ToolCallCardProps {
  id: string;
  toolName: string;
  argsSummary?: string;
  argsDetail?: string;
  status: ToolCallStatus;
  durationMs?: number | null;
  timestamp?: string;
  worker?: string;
  output?: string;
  outputTruncated?: boolean;
  errorMessage?: string;
  density?: ToolCallDensity;
  defaultExpanded?: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onInspectApproval?: () => void;
  focused?: boolean;
  headerExtra?: React.ReactNode;
  children?: React.ReactNode;
  labels?: ToolCallCardLabels;
  className?: string;
}

type IconComp = React.ComponentType<{ className?: string }>;
type LblKey = keyof typeof DEFAULT_LABELS;
const META: Record<ToolCallStatus, readonly [Tone, string, string, IconComp, LblKey]> = {
  running: ["blue", "border-l-[var(--tone-blue)]", "text-[var(--tone-blue)]", Terminal, "statusRunning"],
  succeeded: ["green", "border-l-[var(--tone-green)]", "text-[var(--tone-green)]", Check, "statusSucceeded"],
  failed: ["red", "border-l-[var(--tone-red)]", "text-[var(--tone-red)]", AlertCircle, "statusFailed"],
  blocked: ["rose", "border-l-[var(--tone-rose)]", "text-[var(--tone-rose)]", Ban, "statusBlocked"],
  pending_approval: [
    "amber",
    "border-l-[var(--tone-amber)]",
    "text-[var(--tone-amber)]",
    Clock,
    "statusPendingApproval",
  ],
};
const PRE =
  "border-border bg-card text-foreground overflow-auto rounded-[6px] border p-2 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap";
const BTN =
  "inline-flex items-center gap-1 rounded-[6px] border text-[11px] transition-colors duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:ring-2 focus-visible:ring-[var(--accent-brand)] focus-visible:outline-none motion-reduce:transition-none";

function fmtMs(ms?: number | null): string {
  if (typeof ms !== "number" || Number.isNaN(ms)) return "—";
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(ms >= 10_000 ? 1 : 2)}s`;
}

export function ToolCallCard(props: ToolCallCardProps) {
  const { id, toolName, argsSummary, argsDetail, status, durationMs, timestamp, worker, output } = props;
  const density = props.density ?? "comfortable";
  const focused = props.focused ?? false;
  const l = { ...DEFAULT_LABELS, ...props.labels };
  const panelId = `${React.useId()}-panel`;
  const [innerExpanded, setInnerExpanded] = React.useState(props.defaultExpanded ?? false);
  const [copiedKey, setCopiedKey] = React.useState<"input" | "output" | null>(null);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const open = props.expanded ?? innerExpanded;
  const [tone, rail, iconColor, StatusIcon, lblKey] = META[status];
  const Chevron = open ? ChevronDown : ChevronRight;
  const inputPayload = argsDetail ?? argsSummary;
  const hasOutput = output !== undefined || props.children != null;
  const hasDetails = Boolean(inputPayload || hasOutput || props.errorMessage);
  const toggle = () => {
    if (!hasDetails) return;
    if (props.expanded === undefined) setInnerExpanded(!open);
    props.onExpandedChange?.(!open);
  };
  const copyBtn = (kind: "input" | "output", value: string, bg: string) => {
    const ok = copiedKey === kind;
    const base = kind === "input" ? l.copyInput : l.copyOutput;
    const lbl = ok ? l.copied : base;
    const Icon = ok ? Check : Copy;
    const runCopy = () => {
      void copyText(value).then((done) => {
        if (!done) return;
        setCopiedKey(kind);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setCopiedKey(null), 1500);
      });
    };
    return (
      <button
        type="button"
        aria-label={lbl}
        onClick={runCopy}
        className={cn(
          BTN,
          "border-border text-muted-foreground hover:border-input hover:text-foreground px-1.5 py-0.5",
          bg,
        )}
      >
        <Icon className={cn("size-3 shrink-0", ok && "text-[var(--tone-green)]")} aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">{lbl}</span>
      </button>
    );
  };

  return (
    <article
      data-slot="tool-call-card"
      data-tool-id={id}
      data-status={status}
      data-density={density}
      data-expanded={String(open)}
      data-focused={String(focused)}
      className={cn(
        "border-border bg-card overflow-hidden rounded-[8px] border border-l-2 transition-colors duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        rail,
        focused && "border-input ring-1 ring-[var(--accent-brand)]",
        props.className,
      )}
    >
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5",
          density === "compact" ? "px-2.5 py-1.5" : "px-3 py-2",
        )}
      >
        <button
          type="button"
          disabled={!hasDetails}
          aria-expanded={hasDetails ? open : undefined}
          aria-controls={hasDetails ? panelId : undefined}
          aria-label={`${open ? l.collapse : l.expand} ${toolName}`}
          onClick={toggle}
          className={cn(
            "flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[4px] text-left focus-visible:ring-2 focus-visible:ring-[var(--accent-brand)] focus-visible:outline-none",
            hasDetails ? "cursor-pointer" : "cursor-default",
          )}
        >
          {hasDetails ? <Chevron className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" /> : null}
          <StatusIcon className={cn("size-3.5 shrink-0", iconColor)} aria-hidden="true" />
          <span className="text-foreground font-mono text-xs font-medium [overflow-wrap:anywhere]">{toolName}</span>
          {argsSummary ? (
            <span className="text-muted-foreground max-w-full min-w-0 basis-full font-mono text-xs [overflow-wrap:anywhere] sm:basis-auto sm:truncate">
              {argsSummary}
            </span>
          ) : null}
        </button>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {status !== "succeeded" ? (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium tabular-nums",
                toneClasses[tone],
              )}
            >
              <span className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot[tone])} aria-hidden="true" />
              {l[lblKey]}
            </span>
          ) : null}
          {worker ? (
            <span className="border-border bg-secondary text-muted-foreground rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px]">
              {worker}
            </span>
          ) : null}
          <span className="text-muted-foreground font-mono text-[11px] tabular-nums">{fmtMs(durationMs)}</span>
          {timestamp ? (
            <span className="text-muted-foreground font-mono text-[11px] tabular-nums">{timestamp}</span>
          ) : null}
          {props.onInspectApproval ? (
            <button
              type="button"
              onClick={props.onInspectApproval}
              className={cn(BTN, "border-input bg-secondary text-foreground hover:bg-card px-2 py-0.5 font-medium")}
            >
              <ShieldAlert className="size-3 shrink-0 text-[var(--tone-amber)]" aria-hidden="true" />
              {l.inspectApproval}
            </button>
          ) : null}
          {inputPayload ? copyBtn("input", inputPayload, "bg-secondary") : null}
          {props.headerExtra}
        </div>
      </div>
      {open && hasDetails ? (
        <div id={panelId} className="divide-border border-border bg-secondary divide-y border-t">
          {props.errorMessage ? (
            <div className="bg-card border-l-2 border-l-[var(--tone-red)] px-3 py-2">
              <p className="text-[11px] font-semibold text-[var(--tone-red)]">{l.errorTitle}</p>
              <p className="text-foreground mt-1 font-mono text-xs [overflow-wrap:anywhere]">{props.errorMessage}</p>
            </div>
          ) : null}
          {inputPayload ? (
            <div className="px-3 py-2">
              <p className="text-muted-foreground mb-1 text-[11px] font-medium">{l.inputTitle}</p>
              <pre className={cn(PRE, "max-h-56")}>{inputPayload}</pre>
            </div>
          ) : null}
          {hasOutput ? (
            <div className="px-3 py-2">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground text-[11px] font-medium">{l.outputTitle}</span>
                  {props.outputTruncated ? (
                    <span className="border-border bg-card text-muted-foreground rounded-[4px] border px-1.5 py-0.5 text-[10px]">
                      {l.truncatedNotice}
                    </span>
                  ) : null}
                </div>
                {output ? copyBtn("output", output, "bg-card") : null}
              </div>
              {props.children ??
                (output ? (
                  <pre className={cn(PRE, "max-h-72")}>{output}</pre>
                ) : (
                  <p className="text-muted-foreground text-xs">{l.emptyOutput}</p>
                ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
