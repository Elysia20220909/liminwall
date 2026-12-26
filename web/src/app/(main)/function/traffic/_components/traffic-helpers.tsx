"use client";

import { Badge } from "@/components/ui/badge";
import { fmtDateTime } from "@/lib/format";
import type { TrafficExchange } from "@/lib/types";

export const METHODS = ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"] as const;
export const PAGE_SIZES = [25, 50, 100, 200] as const;
export const STATUS_BUCKETS = ["2xx", "3xx", "4xx", "5xx"] as const;
export const SORT_FIELDS = ["ts", "status", "resp_len"] as const;
export const SORT_STORAGE_KEY = "traffic-sort";

export type SortField = (typeof SORT_FIELDS)[number];
export type HostCountSortDirection = "asc" | "desc";
export type TrafficDeleteMode = "filter" | "selected" | "all";

export function parseNonNegInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function parsePageSize(raw: string | null): number {
  const n = parseNonNegInt(raw, 50);
  return (PAGE_SIZES as readonly number[]).includes(n) ? n : 50;
}

export function parseOption(raw: string | null, allowed: readonly string[]): string {
  return raw && allowed.includes(raw) ? raw : "all";
}

export function fmtTrafficTime(ts: string): string {
  return fmtDateTime(ts, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function statusTone(status: number): string {
  if (status >= 500) return "text-[var(--tone-red)]";
  if (status >= 400) return "text-[var(--tone-amber)]";
  if (status >= 300) return "text-[var(--tone-blue)]";
  if (status >= 200) return "text-[var(--tone-green)]";
  return "text-muted-foreground";
}

export function MethodBadge({ method }: { method: string }) {
  return (
    <Badge variant="outline" className="shrink-0 font-mono text-[11px]">
      {method}
    </Badge>
  );
}

// Older captures may predate Host persistence because net/http keeps Host
// outside Request.Header. Fill it for display while newly recorded traffic is
// fixed at the recorder layer as well.
export function requestWithHost(raw: string, exchange: TrafficExchange): string {
  if (!raw.trim() || /^host\s*:/im.test(raw)) return raw;
  let host = exchange.host;
  try {
    host = new URL(exchange.url).host || host;
  } catch {
    // Relative or legacy URLs fall back to the indexed host.
  }
  const newline = raw.includes("\r\n") ? "\r\n" : "\n";
  const firstLineEnd = raw.indexOf(newline);
  if (firstLineEnd < 0) return `${raw}${newline}Host: ${host}`;
  return `${raw.slice(0, firstLineEnd + newline.length)}Host: ${host}${newline}${raw.slice(firstLineEnd + newline.length)}`;
}
