"use client";

import * as React from "react";

import {
  ChevronDown,
  ChevronRight,
  Cpu,
  CrosshairIcon,
  Flag,
  MessageSquare,
  MessageSquareText,
  PaperclipIcon,
  ShieldCheck,
  UserIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Markdown } from "@/components/markdown";
import { fmtBytes } from "@/lib/format";
import { type Group, groupKeyOf } from "@/lib/transcript-groups";
import type { Activity } from "@/lib/types";
import { cn } from "@/lib/utils";

import { ActivityTime, parseUserBody, type TranscriptCache, useInView, WorkerLaneBadge } from "./transcript-shared";

export { useInView } from "./transcript-shared";

export type BoundaryKind = "evidence" | "inference" | "response";

const BOUNDARY_META: Record<
  BoundaryKind,
  {
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
    accent: string;
    key: string;
    fallback: string;
  }
> = {
  evidence: { icon: ShieldCheck, accent: "var(--tone-green)", key: "boundary.evidence", fallback: "証跡" },
  inference: { icon: Cpu, accent: "var(--tone-amber)", key: "boundary.inference", fallback: "推論" },
  response: { icon: MessageSquareText, accent: "var(--accent-brand)", key: "boundary.response", fallback: "回答" },
};

export const EvidenceBoundarySeparator = React.memo(function EvidenceBoundarySeparator({
  kind,
}: {
  kind: BoundaryKind;
}) {
  const t = useTranslations("transcript");
  const meta = BOUNDARY_META[kind];
  const Icon = meta.icon;
  const label = t.has(meta.key) ? t(meta.key) : meta.fallback;
  return (
    <div
      data-slot="evidence-boundary-separator"
      data-boundary={kind}
      className="my-1.5 flex items-center gap-2 text-[11px]"
    >
      <span className="border-border bg-card inline-flex shrink-0 items-center gap-1 rounded-[4px] border px-1.5 py-0.5 font-mono font-medium">
        <Icon className="size-3 shrink-0" style={{ color: meta.accent }} aria-hidden="true" />
        <span style={{ color: meta.accent }}>{label}</span>
      </span>
      <span className="bg-border h-px flex-1" aria-hidden="true" />
    </div>
  );
});

function kindKey(kind: string): "thinking" | "result" | "note" {
  if (kind === "thinking") return "thinking";
  if (kind === "result") return "result";
  return "note";
}

function useLazyStepDetail(
  step: Activity,
  inView: boolean,
  getDetail: (seq: number) => Promise<string>,
  cache: TranscriptCache,
  allowInline: boolean,
): string | null {
  const inline = allowInline && step.detail && step.detail.length > 0 ? step.detail : null;
  const [full, setFull] = React.useState<string | null>(() => inline ?? cache.getStepDetail(step.seq) ?? null);

  React.useEffect(() => {
    if (inline || full !== null || !inView) return;
    const cached = cache.getStepDetail(step.seq);
    if (cached !== undefined) {
      setFull(cached);
      return;
    }
    let live = true;
    getDetail(step.seq)
      .then((detail) => {
        if (!live) return;
        const resolved = detail || step.summary;
        cache.setStepDetail(step.seq, resolved);
        setFull(resolved);
      })
      .catch(() => {
        if (live) setFull(step.summary);
      });
    return () => {
      live = false;
    };
  }, [inView, step.seq, step.summary, inline, full, getDetail, cache]);

  return full;
}

export const ThinkingNoteBlock = React.memo(function ThinkingNoteBlock({
  group,
  getDetail,
  cache,
  showWorker,
}: {
  group: Extract<Group, { type: "msg" }>;
  getDetail: (seq: number) => Promise<string>;
  cache: TranscriptCache;
  showWorker?: boolean;
}) {
  const t = useTranslations("transcript");
  const itemKey = groupKeyOf(group);
  const panelId = React.useId();
  const detailKey = group.steps.map((s) => s.seq).join(",");

  const [open, setOpen] = React.useState<boolean>(() => cache.isExpanded(itemKey) ?? false);
  const cached = cache.getMessageDetail(itemKey);
  const [loaded, setLoaded] = React.useState<{ detailKey: string; body: string } | null>(() =>
    cached ? { detailKey: cached.detailKey, body: cached.body } : null,
  );

  const speak = group.steps.filter((s) => s.kind !== "thinking");
  const hasThinking = group.steps.some((s) => s.kind === "thinking");
  const isError = group.steps.some((s) => s.is_error);
  const body = (speak.length ? speak : group.steps).map((s) => s.summary).join("  ") || "…";
  const Icon = isError ? Flag : MessageSquare;
  const toneClass = isError ? "text-[var(--tone-red)]" : "text-foreground";
  const needsFetch = open && loaded?.detailKey !== detailKey;

  React.useEffect(() => {
    if (!needsFetch) return;
    const fromCache = cache.getMessageDetail(itemKey);
    if (fromCache && fromCache.detailKey === detailKey) {
      setLoaded(fromCache);
      return;
    }
    let live = true;
    void Promise.all(
      group.steps.map((s) =>
        getDetail(s.seq)
          .then((d) => d || s.summary)
          .catch(() => s.summary),
      ),
    ).then((parts) => {
      if (!live) return;
      const formatted = group.steps.map((s, i) => `【${t(`kind.${kindKey(s.kind)}`)}】\n${parts[i]}`).join("\n\n");
      const entry = { detailKey, body: formatted };
      cache.setMessageDetail(itemKey, entry);
      setLoaded(entry);
    });
    return () => {
      live = false;
    };
  }, [needsFetch, cache, itemKey, detailKey, group.steps, getDetail, t]);

  return (
    <div className="min-w-0 text-xs">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          cache.setExpanded(itemKey, next);
          setOpen(next);
        }}
        aria-expanded={open}
        aria-controls={panelId}
        className="hover:bg-secondary focus-visible:ring-ring flex w-full items-start gap-2 rounded-[6px] px-1.5 py-1.5 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
      >
        <span className="text-muted-foreground mt-0.5 shrink-0" aria-hidden="true">
          {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        </span>
        <Icon className={cn("mt-0.5 size-3.5 shrink-0", toneClass)} aria-hidden="true" />
        {showWorker ? <WorkerLaneBadge worker={group.worker} /> : null}
        <span className={cn("min-w-0 flex-1 truncate", toneClass)}>
          {body}
          {hasThinking ? (
            <span className="text-muted-foreground ml-1.5 font-mono text-[10px]">· {t("withThinking")}</span>
          ) : null}
        </span>
      </button>
      {open ? (
        <pre
          id={panelId}
          className="border-border bg-secondary text-foreground mt-1 mb-1.5 ml-6 max-h-72 overflow-auto rounded-[6px] border p-2.5 font-mono text-[11px] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap"
        >
          {loaded?.detailKey === detailKey ? loaded.body : t("loading")}
        </pre>
      ) : null}
    </div>
  );
});

export const UserRow = React.memo(function UserRow({
  step,
  intent,
  getDetail,
  cache,
}: {
  step: Activity;
  intent?: boolean;
  getDetail: (seq: number) => Promise<string>;
  cache: TranscriptCache;
}) {
  const Icon = intent ? CrosshairIcon : UserIcon;
  const [ref, inView] = useInView();
  const full = useLazyStepDetail(step, inView, getDetail, cache, true);
  const { text, attachments } = parseUserBody(full ?? step.summary);

  return (
    <div ref={ref} className="mt-3 mb-2 flex min-w-0 justify-end gap-2">
      <div className="flex max-w-[85%] min-w-0 flex-col items-end gap-1.5">
        {attachments.length > 0 ? (
          <div className="flex max-w-full min-w-0 flex-wrap justify-end gap-1.5">
            {attachments.map((attachment) => (
              <div
                key={attachment.path}
                className="border-border bg-secondary flex max-w-full min-w-0 items-center gap-1.5 rounded-[6px] border px-2 py-1 text-xs"
                title={attachment.path}
              >
                <PaperclipIcon className="text-primary size-3 shrink-0" aria-hidden="true" />
                <span className="max-w-[180px] truncate font-medium">{attachment.name}</span>
                <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">
                  {fmtBytes(attachment.size)}
                </span>
              </div>
            ))}
          </div>
        ) : null}
        {text ? (
          <div className="bg-primary text-primary-foreground max-w-full min-w-0 rounded-[8px] rounded-tr-[4px] px-3 py-1.5 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
            {text}
          </div>
        ) : null}
        <ActivityTime ts={step.ts} />
      </div>
      <div className="border-border bg-secondary mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border">
        <Icon className="text-primary size-3.5" aria-hidden="true" />
      </div>
    </div>
  );
});

export const AnswerBlock = React.memo(function AnswerBlock({
  step,
  getDetail,
  cache,
}: {
  step: Activity;
  getDetail: (seq: number) => Promise<string>;
  cache: TranscriptCache;
}) {
  const [ref, inView] = useInView();
  const full = useLazyStepDetail(step, inView, getDetail, cache, false);

  return (
    <div ref={ref} className="mt-1 mb-2 flex min-w-0 flex-col gap-1">
      <div
        className={cn(
          "border-border bg-secondary min-w-0 flex-1 rounded-[8px] border px-3 py-2 [overflow-wrap:anywhere]",
          step.is_error && "border-l-2 border-l-[var(--tone-red)] text-sm text-[var(--tone-red)]",
        )}
      >
        {step.is_error ? (
          <span className="whitespace-pre-wrap">{full ?? step.summary}</span>
        ) : (
          <Markdown text={full ?? step.summary} />
        )}
      </div>
      <ActivityTime ts={step.ts} />
    </div>
  );
});
