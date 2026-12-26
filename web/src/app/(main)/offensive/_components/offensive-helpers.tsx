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
  const ms = Date.now() - (typeof ts === "number" ? ts * 1000 : Date.parse(ts as string));
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

export function fmtTokens(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1000) return (n / 1000).toFixed(1) + "k";
  return String(n);
}

export const ASSET_COLORS: Record<string, string> = {
  root_domain: "bg-blue-500",
  ip: "bg-indigo-400",
  subdomain: "bg-violet-500",
  app: "bg-orange-400",
  service: "bg-cyan-500",
  endpoint: "bg-emerald-500",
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

// ── sub-components ────────────────────────────────────────────────────────────

export function LiveDot({ className }: { className?: string }) {
  return <span className={cn("inline-block size-1.5 shrink-0 bg-[var(--accent-brand)]", className)} />;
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
    <div className="mb-3 flex items-center justify-between">
      <div className="flex items-center gap-1.5 text-xs font-semibold">
        <Icon className="text-muted-foreground size-3.5" />
        {children}
      </div>
      {sub && <span className="text-muted-foreground text-[10px]">{sub}</span>}
    </div>
  );
}


export function kindLabel(a: Activity): string {
  if (a.kind === "tool_use") return a.tool ?? "tool_use";
  if (a.kind === "tool_result") return "tool_result";
  return a.kind;
}

export function workerBg(w: string): string {
  if (w === "planner") return "bg-card text-[var(--tone-purple)] border-[var(--tone-purple)]/40";
  if (w === "mainagent") return "bg-card text-[var(--tone-cyan)] border-[var(--tone-cyan)]/40";
  return "bg-card text-[var(--tone-blue)] border-[var(--tone-blue)]/40";
}
