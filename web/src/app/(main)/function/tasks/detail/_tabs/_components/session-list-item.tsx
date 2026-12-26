"use client";

import * as React from "react";

import {
  BrainIcon,
  CircleCheckIcon,
  CircleSlashIcon,
  CircleXIcon,
  ClockIcon,
  HistoryIcon,
  PauseIcon,
  RadioIcon,
  ShieldAlertIcon,
  Trash2Icon,
  UserIcon,
  ZapOffIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { fmtBytes, fmtDurationMs, fmtTokens } from "@/lib/format";
import { toneClasses, toneDot } from "@/lib/status";
import type { Activity, IntentAsset, Session, SessionStatus, TaskLLMResolution, TaskNode } from "@/lib/types";
import { cn } from "@/lib/utils";

export { fmtBytes, fmtDurationMs as fmtDuration, fmtTokens };

// resolutionLabel names the LLM a session runs on. The badge shows this alone and
// keeps the model id in its tooltip.
export function resolutionLabel(r: TaskLLMResolution, unnamed: string): string {
  return r.name || r.model || unnamed;
}

// ── Reliability model (see docs/task-session-history-sse-remediation.md) ──────────
export const PAGE = 200; // history page size
export const SYSTEM_SCAN_PAGE = 500; // generic activity pages scanned to recover sparse system audit events
export const MAX_KEEP = 4000; // per-session in-memory cap; older pages re-fetched on scroll-up
export const STREAM_WINDOW_MS = 5000; // "live" = activity seen within this window
export const MAX_WORKER_MESSAGE_CHARS = 4000;

export function newWorkerMessageRequestID(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `worker-message-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  );
}

export function workerMessageCharCount(value: string): number {
  return Array.from(value).length;
}

export type SessionState = {
  items: Activity[];
  loaded: boolean;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  earliestSeq: number;
  unread: number;
  lastTs: string;
  error?: string;
};
export type SessionStore = Record<string, SessionState>;

export function emptyState(): SessionState {
  return {
    items: [],
    loaded: false,
    loading: false,
    loadingMore: false,
    hasMore: false,
    earliestSeq: 0,
    unread: 0,
    lastTs: "",
  };
}

export function sessionKeyOf(a: Activity): string {
  if (a.worker === "system" || a.kind === "llm_switch" || a.kind === "llm_failover") return "system";
  if (a.worker === "mainagent") return `main:${a.main_seg ?? 0}`;
  if (a.worker === "planner") return "plan";
  if (a.intent_id) return `intent:${a.intent_id}`;
  return "unknown";
}

// statusIcon maps a session status to its icon using deterministic --tone-* tokens.
export function statusIcon(status: SessionStatus) {
  switch (status) {
    case "running":
      return <Spinner className="size-3.5 text-[var(--tone-blue)]" />;
    case "paused":
      return <PauseIcon className="size-3.5 text-[var(--tone-amber)]" />;
    case "pending":
      return <ClockIcon className="text-muted-foreground size-3.5" />;
    case "done":
      return <CircleCheckIcon className="size-3.5 text-[var(--tone-green)]" />;
    case "stopped":
      return <CircleSlashIcon className="size-3.5 text-[var(--tone-amber)]" />;
    case "blocked":
      return <CircleXIcon className="size-3.5 text-[var(--tone-red)]" />;
    case "exhausted":
      return <ZapOffIcon className="size-3.5 text-[var(--tone-violet)]" />;
    case "deleted":
      return <CircleSlashIcon className="text-muted-foreground size-3.5" />;
  }
}

export const TokenMetrics = React.forwardRef<
  HTMLSpanElement,
  React.ComponentPropsWithoutRef<"span"> & {
    input: number;
    cache: number;
    output: number;
    labels?: "short" | "long";
  }
>(({ input, cache, output, labels = "short", className, ...props }, ref) => {
  const t = useTranslations("sessions");
  const names =
    labels === "short"
      ? [t("token.inShort"), t("token.cacheShort"), t("token.outShort")]
      : [t("token.inLong"), t("token.cacheLong"), t("token.outLong")];
  const values = [input, cache, output];
  return (
    <span
      ref={ref}
      className={cn(
        "text-muted-foreground inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums",
        className,
      )}
      {...props}
    >
      {values.map((value, index) => (
        <span key={names[index]} className="inline-flex items-baseline gap-1">
          <span>{names[index]}</span>
          <span className="text-foreground font-semibold">{fmtTokens(value)}</span>
        </span>
      ))}
    </span>
  );
});
TokenMetrics.displayName = "TokenMetrics";

export const roleMeta = {
  mainagent: { icon: UserIcon },
  planner: { icon: BrainIcon },
  worker: { icon: RadioIcon },
  system: { icon: HistoryIcon },
} as const;

export const mainSessionId = (seg: number) => `s-main-${seg}`;
export const mainSessionKey = (seg: number) => `main:${seg}`;
export const MAIN_ID = mainSessionId(0);
export const MAIN_SESSION: Session = {
  id: MAIN_ID,
  role: "mainagent",
  title: "",
  status: "running",
  live: true,
  last_activity: "",
  seg: 0,
};

export const PLANNER_ID = "s-planner";
export const PLANNER_SESSION: Session = {
  id: PLANNER_ID,
  role: "planner",
  title: "",
  status: "running",
  live: true,
  last_activity: "",
};

export const SYSTEM_ID = "s-system";
export const SYSTEM_SESSION: Session = {
  id: SYSTEM_ID,
  role: "system",
  title: "",
  status: "done",
  live: false,
  last_activity: "",
};

export function keyForSession(s: Session): string {
  if (s.role === "mainagent") return `main:${s.seg ?? 0}`;
  if (s.role === "planner") return "plan";
  if (s.role === "system") return "system";
  return `intent:${s.intent_id}`;
}

export function intentStatus(state: string): SessionStatus {
  switch (state) {
    case "done":
      return "done";
    case "blocked":
      return "blocked";
    case "exhausted":
      return "exhausted";
    case "stopped":
      return "stopped";
    case "paused":
      return "paused";
    case "open":
      return "pending";
    case "deleted":
      return "deleted";
    default:
      return "running";
  }
}

export function intentToSession(n: TaskNode): Session {
  const label = (n.payload ?? "").trim();
  const state = intentStatus(n.state);
  return {
    id: n.id,
    role: "worker",
    title: label || `Intent ${n.id}`,
    status: state,
    live: !n.inherited && state === "running",
    last_activity: n.ts,
    intent_id: n.id,
    source_task_id: n.source_task_id,
    inherited: n.inherited,
  };
}

export function SessionItem({
  s,
  active,
  displayTitle,
  hasPending,
  unread,
  onClick,
  onCancel,
  controlling,
  deleted,
}: {
  s: Session;
  active: boolean;
  displayTitle: string;
  hasPending?: boolean;
  unread?: number;
  onClick: () => void;
  onCancel?: () => void;
  controlling?: boolean;
  deleted?: boolean;
}) {
  const t = useTranslations("sessions");
  let icon: React.ReactNode = null;
  if (deleted) {
    icon = <Trash2Icon className="text-destructive size-3.5" />;
  } else if (s.role === "worker") {
    icon = statusIcon(s.status);
  } else if (s.live) {
    icon = <Spinner className="size-3.5 text-[var(--tone-blue)]" />;
  }

  const cancellable =
    s.role === "worker" &&
    !s.inherited &&
    !deleted &&
    (s.status === "running" || s.status === "paused" || s.status === "pending");

  return (
    <div
      className={cn(
        "group/session flex w-full items-center rounded-md transition-colors",
        active ? "bg-accent text-accent-foreground" : "hover:bg-accent/50",
      )}
    >
      <button
        type="button"
        onClick={onClick}
        className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left text-sm"
      >
        {icon ?? <span className="size-3.5 shrink-0" />}
        {s.intent_id && (
          <span className="bg-muted text-muted-foreground shrink-0 rounded-[4px] px-1 py-0.5 font-mono text-[10px] tabular-nums">
            #{s.intent_id}
          </span>
        )}
        {s.inherited && s.source_task_id && (
          <Badge variant="outline" className="shrink-0">
            {t("item.sourceTask", { id: s.source_task_id })}
          </Badge>
        )}
        <span
          className={cn("min-w-0 flex-1 truncate text-sm font-medium", deleted && "text-muted-foreground line-through")}
        >
          {displayTitle}
        </span>
        {deleted && (
          <Badge variant="outline" className="shrink-0 border-[var(--tone-red)] text-[var(--tone-red)]">
            {t("item.deleted")}
          </Badge>
        )}
        {hasPending && <ShieldAlertIcon className="size-3.5 shrink-0 text-[var(--tone-amber)]" />}
        {!active && unread ? (
          <span
            className={cn(
              "inline-flex min-w-4 items-center justify-center rounded-[4px] border px-1 font-mono text-[10px] font-semibold tabular-nums",
              toneClasses.blue,
            )}
          >
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
        {s.live && (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
              toneClasses.blue,
            )}
          >
            <span className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot.blue)} aria-hidden="true" />
            {t("item.live")}
          </span>
        )}
      </button>
      {cancellable && (
        <div className="flex shrink-0 items-center gap-0.5 pr-1 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-focus-within/session:opacity-100 sm:group-hover/session:opacity-100">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onCancel}
            disabled={controlling}
            title={t("item.deleteTitle")}
            aria-label={t("item.deleteTitle")}
            className="text-destructive hover:text-destructive"
          >
            <Trash2Icon />
          </Button>
        </div>
      )}
    </div>
  );
}

function truncateWorkerAssetLabel(value: string, maxChars = 30): string {
  const chars = Array.from(value.trim());
  if (chars.length <= maxChars) return chars.join("");
  return `${chars.slice(0, Math.max(0, maxChars - 1)).join("")}…`;
}

export function WorkerAssetBadge({ assets }: { assets: IntentAsset[] }) {
  const t = useTranslations("sessions");
  const displayAssets = assets.filter(
    (asset) => asset.type === "root_domain" || asset.type === "subdomain" || asset.type === "ip",
  );
  if (displayAssets.length === 0) return null;

  const first = displayAssets[0];
  const firstRawLabel = first.label.trim() || `#${first.asset_id}`;
  const firstLabel = truncateWorkerAssetLabel(firstRawLabel);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className="max-w-60 shrink-0 font-normal" title={firstRawLabel}>
          <span className="truncate">{t("asset.current", { label: firstLabel })}</span>
          {displayAssets.length > 1 && <span className="shrink-0 tabular-nums">+{displayAssets.length - 1}</span>}
        </Badge>
      </TooltipTrigger>
      <TooltipContent side="right" align="start" className="max-w-sm">
        <div className="flex flex-col gap-2">
          {displayAssets.map((asset) => (
            <div key={`${asset.intent_id}-${asset.asset_id}`} className="min-w-0">
              <div className="font-mono text-xs break-all">{asset.label.trim() || `#${asset.asset_id}`}</div>
              <div className="text-muted-foreground mt-0.5 text-xs">
                {t(`asset.type.${asset.type}`)} ·{" "}
                {t.has(`asset.source.${asset.source}`) ? t(`asset.source.${asset.source}`) : asset.source}
                {asset.inherited ? ` · ${t("asset.sourceTask", { id: asset.source_task_id })}` : ""}
              </div>
              <div className="mt-0.5 text-xs [overflow-wrap:anywhere]">{asset.source_summary}</div>
            </div>
          ))}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
