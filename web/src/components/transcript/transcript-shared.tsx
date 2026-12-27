"use client";

import * as React from "react";

import { DATE_LOCALE } from "@/i18n/config";
import type { Group } from "@/lib/transcript-groups";
import type { InterceptPending } from "@/lib/types";
import { cn } from "@/lib/utils";

// ---- Viewport proximity hook ----

// Latches true once the element comes within `rootMargin` of the enclosing ScrollArea
// viewport so long threads defer detail fetches until blocks approach the screen.
export function useInView(rootMargin = "400px"): [React.RefObject<HTMLDivElement | null>, boolean] {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = React.useState(false);
  React.useEffect(() => {
    if (inView) return;
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const root = el.closest('[data-slot="scroll-area-viewport"]') as HTMLElement | null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setInView(true);
      },
      { root, rootMargin },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView, rootMargin]);
  return [ref, inView];
}

// ---- Per-agent lane tone tokens (WCAG AA >= 4.5:1 on light/dark surfaces) ----

const WORKER_TONES = [
  "var(--tone-blue)",
  "var(--tone-violet)",
  "var(--tone-green)",
  "var(--tone-amber)",
  "var(--tone-red)",
] as const;

export function workerAccentToken(name: string): string {
  if (name === "planner") return "var(--tone-amber)";
  if (name === "mainagent") return "var(--accent-brand)";
  const match = /#(\d+)/.exec(name);
  const index = match ? (Number.parseInt(match[1], 10) - 1) % WORKER_TONES.length : 0;
  return WORKER_TONES[Math.max(0, index)];
}

export function WorkerLaneBadge({ worker, className }: { worker: string; className?: string }) {
  const accent = workerAccentToken(worker);
  return (
    <span className={cn("lw-instrument-badge shrink-0", className)} style={{ ["--badge-accent" as string]: accent }}>
      <span className="lw-pip" aria-hidden="true" />
      <span>{worker}</span>
    </span>
  );
}

// ---- Timestamp display ----

const FULL_DATE_TIME_FORMATTER = new Intl.DateTimeFormat(DATE_LOCALE, {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
});

const ACTIVITY_TIME_FORMATTER = new Intl.DateTimeFormat(DATE_LOCALE, {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const SHORT_CLOCK_FORMATTER = new Intl.DateTimeFormat(DATE_LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function ActivityTime({ ts }: { ts: string }) {
  if (!ts) return null;
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return null;
  return (
    <time
      dateTime={date.toISOString()}
      title={FULL_DATE_TIME_FORMATTER.format(date)}
      className="text-muted-foreground font-mono text-[10px] tabular-nums"
      suppressHydrationWarning
    >
      {ACTIVITY_TIME_FORMATTER.format(date)}
    </time>
  );
}

export function fmtShortClock(ts?: string): string | undefined {
  if (!ts) return undefined;
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return undefined;
  return SHORT_CLOCK_FORMATTER.format(date);
}

export function computeDurationMs(startTs?: string, endTs?: string): number | null {
  if (!startTs || !endTs) return null;
  const start = Date.parse(startTs);
  const end = Date.parse(endTs);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return end - start;
}

// ---- Tool input & intercept summary parsers ----

// Extracts the shell command from Bash tool_use JSON input; falls back to raw text.
export function toolInputText(tool: string, raw: string): string {
  if (tool !== "Bash") return raw;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.command === "string") return parsed.command;
  } catch {
    // Collapsed summaries may be truncated mid-JSON; extract the command string best-effort.
  }
  const match = raw.match(/"command"\s*:\s*"((?:\\.|[^"\\])*)/);
  if (match) {
    try {
      return JSON.parse(`"${match[1]}"`);
    } catch {
      return match[1].replace(/\\(["\\/nrt])/g, (_s, ch) => {
        if (ch === "n") return "\n";
        if (ch === "r") return "\r";
        if (ch === "t") return "\t";
        return ch;
      });
    }
  }
  return raw;
}

// Extracts pending_id and tool name from localized (JA/EN) intercept_request summaries.
export function extractInterceptMeta(summary: string): { pendingId: number | null; toolName: string } {
  const idMatch = /\(#(\d+)\)/.exec(summary);
  const parsedId = idMatch ? Number.parseInt(idMatch[1], 10) : NaN;
  const pendingId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;

  const patterns = [
    /ツール\s+(\S+)\s+の承認/,
    /approval\s+request\s+(?:for\s+)?(?:tool\s+)?([A-Za-z0-9_.:/-]+)/i,
    /\btool\s+([A-Za-z0-9_.:/-]+)\s+(?:approval|requires\s+approval|request)/i,
    /\btool:\s*([A-Za-z0-9_.:/-]+)/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(summary);
    if (match?.[1]) {
      return { pendingId, toolName: match[1] };
    }
  }
  const stripped = summary.replace(/\s*\(#\d+\)\s*$/, "").trim();
  return { pendingId, toolName: stripped || summary };
}

export interface MsgAttachment {
  name: string;
  path: string;
  size: number;
}

export function parseUserBody(body: string): { text: string; attachments: MsgAttachment[] } {
  if (body.startsWith("{")) {
    try {
      const parsed = JSON.parse(body);
      if (parsed && Array.isArray(parsed.attachments)) {
        return { text: typeof parsed.text === "string" ? parsed.text : "", attachments: parsed.attachments };
      }
    } catch {
      // Plain text starting with "{"
    }
  }
  return { text: body, attachments: [] };
}

// ---- Boundary phase classification (evidence vs inference vs response) ----

export type TranscriptPhase = "evidence" | "inference" | "response" | null;

export function phaseOfGroup(group: Group): TranscriptPhase {
  switch (group.type) {
    case "tool":
    case "intercept":
      return "evidence";
    case "msg":
      return "inference";
    case "answer":
      return "response";
    default:
      return null;
  }
}

// ---- Parent-owned cache surviving virtual-scroll unmounts ----

export interface CachedToolDetail {
  detailKey: string;
  input?: string;
  output?: string;
  error?: boolean;
}

export interface CachedMessageDetail {
  detailKey: string;
  body: string;
}

export interface CachedInterceptState {
  detail?: Record<string, unknown> | null;
  detailLoaded?: boolean;
  pending?: InterceptPending | null;
  decided?: "allowed" | "denied" | "timeout" | null;
}

const MAX_CACHE_ENTRIES = 2000;

function setBounded<K, V>(map: Map<K, V>, key: K, value: V): void {
  if (map.size >= MAX_CACHE_ENTRIES && !map.has(key)) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

export interface TranscriptCache {
  isExpanded: (key: string) => boolean | undefined;
  setExpanded: (key: string, open: boolean) => void;
  getStepDetail: (seq: number) => string | undefined;
  setStepDetail: (seq: number, value: string) => void;
  getToolDetail: (key: string) => CachedToolDetail | undefined;
  setToolDetail: (key: string, value: CachedToolDetail) => void;
  getMessageDetail: (key: string) => CachedMessageDetail | undefined;
  setMessageDetail: (key: string, value: CachedMessageDetail) => void;
  getIntercept: (seq: number) => CachedInterceptState | undefined;
  patchIntercept: (seq: number, patch: Partial<CachedInterceptState>) => void;
  clear: () => void;
}

export function createTranscriptCache(): TranscriptCache {
  const expanded = new Map<string, boolean>();
  const stepDetails = new Map<number, string>();
  const toolDetails = new Map<string, CachedToolDetail>();
  const messageDetails = new Map<string, CachedMessageDetail>();
  const intercepts = new Map<number, CachedInterceptState>();

  return {
    isExpanded: (key) => expanded.get(key),
    setExpanded: (key, open) => setBounded(expanded, key, open),
    getStepDetail: (seq) => stepDetails.get(seq),
    setStepDetail: (seq, value) => setBounded(stepDetails, seq, value),
    getToolDetail: (key) => toolDetails.get(key),
    setToolDetail: (key, value) => setBounded(toolDetails, key, value),
    getMessageDetail: (key) => messageDetails.get(key),
    setMessageDetail: (key, value) => setBounded(messageDetails, key, value),
    getIntercept: (seq) => intercepts.get(seq),
    patchIntercept: (seq, patch) => {
      const prev = intercepts.get(seq) ?? {};
      setBounded(intercepts, seq, { ...prev, ...patch });
    },
    clear: () => {
      expanded.clear();
      stepDetails.clear();
      toolDetails.clear();
      messageDetails.clear();
      intercepts.clear();
    },
  };
}
