"use client";

import type * as React from "react";

import { AlertCircleIcon, RefreshCwIcon } from "lucide-react";
import type { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { LoopRule } from "@/lib/closedloop-api";
import { type Tone, toneClasses, toneDot } from "@/lib/status";
import { cn } from "@/lib/utils";

export type LoadState = "loading" | "loaded" | "error";

const SKELETON_SLOTS = ["slot-1", "slot-2", "slot-3", "slot-4"] as const;

export function asArray<T>(value: readonly T[] | null | undefined): T[] {
  return Array.isArray(value) ? [...value] : [];
}

export function isLoopRuleWithAny(value: unknown): value is LoopRule {
  return Boolean(value && typeof value === "object" && "any" in value && Array.isArray((value as LoopRule).any));
}

export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function requestUUID(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function preferredScrollBehavior(): ScrollBehavior {
  if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return "auto";
  }
  return "smooth";
}

export function scrollToTop(): void {
  if (typeof window === "undefined") return;
  window.scrollTo({ top: 0, behavior: preferredScrollBehavior() });
}

export function scrollElementIntoView(element: HTMLElement | null): void {
  if (!element) return;
  element.scrollIntoView({ behavior: preferredScrollBehavior(), block: "start" });
}

export function tx(t: ReturnType<typeof useTranslations>, key: string, fallback: string): string {
  return t.has(key) ? t(key) : fallback;
}

export function dedupeErrors(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const trimmed = item.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

const STATUS_TONE_MAP: Record<string, Tone> = {
  queued: "amber",
  pending: "amber",
  awaiting_collection: "amber",
  running: "blue",
  baseline_running: "blue",
  rerun_running: "blue",
  rerunning: "blue",
  collecting: "blue",
  deploying: "blue",
  baseline_ready: "green",
  baseline_collected: "green",
  candidate_ready: "green",
  completed: "green",
  passed: "green",
  success: "green",
  succeeded: "green",
  inconclusive: "amber",
  interrupted: "amber",
  failed: "red",
  stopped: "slate",
  skipped: "neutral",
};

export function toneForClosedLoopStatus(status: string): Tone {
  return STATUS_TONE_MAP[status] ?? "neutral";
}

const VERDICT_TONE_MAP: Record<string, Tone> = {
  detected: "green",
  true_negative: "green",
  verified: "green",
  fixed: "green",
  match: "green",
  matched: "green",
  observed: "blue",
  missed: "red",
  false_positive: "red",
  missing: "red",
  reproduced: "red",
  no_match: "slate",
  not_matched: "slate",
  inconclusive: "amber",
  unknown: "amber",
  not_tested: "neutral",
};

export function toneForVerdict(verdict: string | null | undefined): Tone {
  if (!verdict) return "neutral";
  return VERDICT_TONE_MAP[verdict] ?? "neutral";
}

export function ToneTag({
  tone,
  label,
  dot = false,
  className,
}: {
  tone: Tone;
  label: React.ReactNode;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums",
        toneClasses[tone],
        className,
      )}
    >
      {dot ? <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot[tone])} /> : null}
      {label}
    </span>
  );
}

export function ErrorStackAlert({
  errors,
  onRetry,
  retryLabel,
  disabled = false,
}: {
  errors: string[];
  onRetry?: () => void;
  retryLabel?: string;
  disabled?: boolean;
}) {
  const unique = dedupeErrors(errors);
  if (!unique.length) return null;
  return (
    <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <AlertCircleIcon className="mt-0.5 size-4 shrink-0 text-[var(--tone-red)]" aria-hidden="true" />
          <AlertDescription className="min-w-0 flex-1 [overflow-wrap:anywhere] text-[var(--tone-red)]">
            {unique.length === 1 ? (
              unique[0]
            ) : (
              <ul className="list-disc space-y-1 pl-4">
                {unique.map((msg) => (
                  <li key={msg}>{msg}</li>
                ))}
              </ul>
            )}
          </AlertDescription>
        </div>
        {onRetry && retryLabel ? (
          <Button type="button" variant="outline" size="sm" className="shrink-0" disabled={disabled} onClick={onRetry}>
            <RefreshCwIcon className="size-3.5" aria-hidden="true" />
            {retryLabel}
          </Button>
        ) : null}
      </div>
    </Alert>
  );
}

export function HistorySkeletonGrid() {
  return (
    <div className="grid gap-3 lg:grid-cols-2" aria-busy="true">
      {SKELETON_SLOTS.map((slot) => (
        <Skeleton key={slot} className="h-[78px] w-full rounded-[8px]" />
      ))}
    </div>
  );
}

export function HistoryErrorBox({
  message,
  retryLabel,
  onRetry,
  disabled = false,
}: {
  message: string;
  retryLabel: string;
  onRetry: () => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="alert"
      className="border-input bg-secondary flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-l-2 border-l-[var(--tone-red)] px-3.5 py-3"
    >
      <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--tone-red)]">
        <AlertCircleIcon className="size-4 shrink-0" aria-hidden="true" />
        <p className="[overflow-wrap:anywhere]">{message}</p>
      </div>
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={onRetry}>
        <RefreshCwIcon className="size-3.5" aria-hidden="true" />
        {retryLabel}
      </Button>
    </div>
  );
}
