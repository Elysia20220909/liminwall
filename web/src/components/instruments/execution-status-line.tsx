"use client";

import * as React from "react";

import { Activity, AlertTriangle, Clock, OctagonAlert, Square } from "lucide-react";

import { type Tone, toneDot } from "@/lib/status";
import { cn } from "@/lib/utils";

export type ExecutionLineState = "active" | "waiting" | "stalled" | "stopping" | "error";

export interface ExecutionStatusLineProps {
  phaseLabel: string;
  state: ExecutionLineState;
  startedAt?: number | string | Date | null;
  elapsedSec?: number | null;
  detail?: string;
  progressPercent?: number | null;
  onStop?: () => void;
  stopLabel?: string;
  stopDisabled?: boolean;
  compact?: boolean;
  className?: string;
}

type IconComp = React.ComponentType<{ className?: string }>;
const META: Record<ExecutionLineState, readonly [Tone, string, string, IconComp]> = {
  active: ["blue", "border-l-[var(--tone-blue)]", "text-[var(--tone-blue)]", Activity],
  waiting: ["amber", "border-l-[var(--tone-amber)]", "text-[var(--tone-amber)]", Clock],
  stalled: ["amber", "border-l-[var(--tone-amber)]", "text-[var(--tone-amber)]", AlertTriangle],
  stopping: ["slate", "border-l-[var(--tone-slate)]", "text-[var(--tone-slate)]", Square],
  error: ["red", "border-l-[var(--tone-red)]", "text-[var(--tone-red)]", OctagonAlert],
};
const ROW =
  "border-border bg-card flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-[8px] border border-l-2";
const BAR =
  "h-full rounded-[4px] transition-[width] duration-[160ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";
const STOP =
  "bg-card hover:bg-secondary inline-flex items-center gap-1 rounded-[6px] border border-[var(--tone-red)] px-2 py-0.5 text-xs font-medium text-[var(--tone-red)] transition-colors duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:ring-2 focus-visible:ring-[var(--accent-brand)] focus-visible:outline-none disabled:opacity-50 motion-reduce:transition-none";
const MONO_R = "text-muted-foreground text-right font-mono tabular-nums";

const calcSec = (ms: number) => Math.max(0, Math.floor((Date.now() - ms) / 1000));
const toStartMs = (v?: number | string | Date | null) => {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const ms = v instanceof Date ? v.getTime() : Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
};
const fmtElapsed = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

export function ExecutionStatusLine(props: ExecutionStatusLineProps) {
  const { phaseLabel, state, startedAt, elapsedSec, detail, progressPercent, onStop, className } = props;
  const compact = props.compact ?? false;
  const startMs = toStartMs(startedAt);
  const [liveSec, setLiveSec] = React.useState<number | null>(() => (startMs == null ? null : calcSec(startMs)));

  React.useEffect(() => {
    if (typeof elapsedSec === "number" || startMs == null) return setLiveSec(null);
    const tick = () => setLiveSec(calcSec(startMs));
    tick();
    if (state === "error") return;
    let id: ReturnType<typeof setInterval> | null = null;
    const sync = () => {
      if (document.visibilityState === "hidden") {
        if (id) clearInterval(id);
        id = null;
      } else if (!id) {
        tick();
        id = setInterval(tick, 1000);
      }
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      if (id) clearInterval(id);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [elapsedSec, startMs, state]);

  const seconds = typeof elapsedSec === "number" ? elapsedSec : liveSec;
  const pct =
    typeof progressPercent === "number" && Number.isFinite(progressPercent)
      ? Math.max(0, Math.min(100, Math.round(progressPercent)))
      : null;
  const [tone, rail, color, Icon] = META[state];
  const urgent = state === "error" || state === "stalled";
  const attrs = { "data-slot": "execution-status-line", "data-state": state, "data-compact": String(compact) };

  return (
    <div {...attrs} className={cn(ROW, rail, compact ? "px-2.5 py-1.5" : "px-3 py-2", className)}>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <span className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot[tone])} aria-hidden="true" />
        <Icon className={cn("size-3.5 shrink-0", color)} aria-hidden="true" />
        <span
          role={urgent ? "alert" : "status"}
          aria-live={urgent ? "assertive" : "polite"}
          aria-atomic="true"
          className="text-foreground text-xs font-medium [overflow-wrap:anywhere]"
        >
          {phaseLabel}
        </span>
        {detail ? (
          <span className="text-muted-foreground min-w-0 font-mono text-[11px] [overflow-wrap:anywhere]">{detail}</span>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        {pct !== null ? (
          <div className="flex items-center gap-1.5">
            <div
              aria-hidden="true"
              className="border-border bg-secondary h-1.5 w-16 overflow-hidden rounded-[4px] border"
            >
              <div className={cn(BAR, toneDot[tone])} style={{ width: `${pct}%` }} />
            </div>
            <span className={cn(MONO_R, "min-w-[3.5ch] text-[11px]")}>{pct}%</span>
          </div>
        ) : null}
        {seconds !== null ? (
          <time dateTime={`PT${Math.max(0, Math.floor(seconds))}S`} className={cn(MONO_R, "min-w-[5ch] text-xs")}>
            {fmtElapsed(seconds)}
          </time>
        ) : null}
        {onStop ? (
          <button type="button" disabled={props.stopDisabled} onClick={onStop} className={STOP}>
            <Square className="size-3 shrink-0" aria-hidden="true" />
            {props.stopLabel ?? "Stop"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
