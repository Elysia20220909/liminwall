"use client";

import type * as React from "react";

import type { Activity } from "@/lib/types";
import { cn } from "@/lib/utils";

export type TokenBucket = { input: number; output: number; cacheRead: number; cacheWrite: number; taskCount: number };
export type DailyTokenPoint = { date: string; input: number; output: number; cacheRead: number };

// Compact relative time. Returns the "{n}{unit}" fragment, or null when there is
// no timestamp; the caller wraps it with the localized "{value} 前" suffix.
export function fmtRel(ts?: string | number): string | null {
  if (!ts) return null;
  const ms = Date.now() - (typeof ts === "number" ? ts * 1000 : Date.parse(ts));
  if (!Number.isFinite(ms)) return null;
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

export function fmtTokens(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

export const ASSET_COLORS: Record<string, string> = {
  root_domain: "bg-[var(--chart-1)]",
  ip: "bg-[var(--tone-slate)]",
  subdomain: "bg-[var(--tone-violet)]",
  app: "bg-[var(--tone-amber)]",
  service: "bg-[var(--tone-blue)]",
  endpoint: "bg-[var(--tone-green)]",
};

export function statusColor(code: number): string {
  if (code < 300) return "text-[var(--tone-green)]";
  if (code < 400) return "text-[var(--tone-blue)]";
  if (code < 500) return "text-[var(--tone-amber)]";
  return "text-[var(--tone-red)]";
}

export function statusBg(code: number): string {
  if (code < 300) return "bg-[var(--tone-green)]";
  if (code < 400) return "bg-[var(--tone-blue)]";
  if (code < 500) return "bg-[var(--tone-amber)]";
  return "bg-[var(--tone-red)]";
}

export function LiveDot({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("inline-block size-1.5 shrink-0 bg-[var(--accent-brand)]", className)} />
  );
}

export function SectionTitle({
  icon: Icon,
  children,
  sub,
}: {
  icon: React.ElementType;
  children: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold">
        <Icon className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
        <span className="[overflow-wrap:anywhere]">{children}</span>
      </div>
      {sub ? <span className="text-muted-foreground text-[11px] tabular-nums">{sub}</span> : null}
    </div>
  );
}

export function kindLabel(a: Activity): string {
  if (a.kind === "tool_use") return a.tool ?? "tool_use";
  if (a.kind === "tool_result") return "tool_result";
  return a.kind;
}

export function workerBg(w: string): string {
  if (w === "planner") {
    return "border-input border-l-2 border-l-[var(--tone-violet)] bg-card text-[var(--tone-violet)]";
  }
  if (w === "mainagent") {
    return "border-input border-l-2 border-l-[var(--tone-blue)] bg-card text-[var(--tone-blue)]";
  }
  return "border-input border-l-2 border-l-[var(--tone-slate)] bg-card text-[var(--tone-slate)]";
}
