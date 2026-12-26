"use client";

import * as React from "react";

import { CheckIcon, ChevronDown, ChevronRight, ShieldAlertIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { ApprovalDetail } from "@/components/approval-records";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { api } from "@/lib/api";
import type { Activity, InterceptPending } from "@/lib/types";
import { cn } from "@/lib/utils";

import { useInView } from "./transcript-blocks";
import { extractInterceptMeta, type TranscriptCache } from "./transcript-shared";

type InterceptDecision = "allowed" | "denied" | "timeout";

function decisionAccent(decided: InterceptDecision | null, inherited?: boolean): string {
  if (inherited) return "var(--tone-slate)";
  if (decided === "allowed") return "var(--tone-green)";
  if (decided === "denied") return "var(--tone-red)";
  if (decided === "timeout") return "var(--tone-slate)";
  return "var(--tone-amber)";
}

function decisionRailClass(decided: InterceptDecision | null, inherited?: boolean): string {
  if (inherited) return "border-l-[var(--tone-slate)]";
  if (decided === "allowed") return "border-l-[var(--tone-green)]";
  if (decided === "denied") return "border-l-[var(--tone-red)]";
  if (decided === "timeout") return "border-l-[var(--tone-slate)]";
  return "border-l-[var(--tone-amber)]";
}

function decisionLabel(t: ReturnType<typeof useTranslations>, decided: InterceptDecision): string {
  if (decided === "allowed") return t("approval.allowed");
  if (decided === "timeout") return t("approval.timeout");
  return t("approval.denied");
}

export const TranscriptInterceptCard = React.memo(function TranscriptInterceptCard({
  step,
  getDetail,
  cache,
}: {
  step: Activity;
  getDetail: (seq: number) => Promise<string>;
  cache: TranscriptCache;
}) {
  const t = useTranslations("transcript");
  const [viewRef, inView] = useInView();
  const { pendingId, toolName: parsedToolName } = React.useMemo(
    () => extractInterceptMeta(step.summary),
    [step.summary],
  );
  const expandKey = `ic:${step.seq}`;
  const cached = cache.getIntercept(step.seq);

  const [detail, setDetail] = React.useState<Record<string, unknown> | null>(() => cached?.detail ?? null);
  const [decided, setDecided] = React.useState<InterceptDecision | null>(() => cached?.decided ?? null);
  const [deciding, setDeciding] = React.useState(false);
  const [expanded, setExpanded] = React.useState<boolean>(() => cache.isExpanded(expandKey) ?? false);
  const [pending, setPending] = React.useState<InterceptPending | null>(() => cached?.pending ?? null);
  const [statusError, setStatusError] = React.useState("");
  const [retry, setRetry] = React.useState(0);

  const handleExpandedChange = React.useCallback(
    (next: boolean) => {
      cache.setExpanded(expandKey, next);
      setExpanded(next);
    },
    [cache, expandKey],
  );

  // Lazy-load persisted detail JSON when scrolled near viewport.
  React.useEffect(() => {
    if (!inView) return;
    const existing = cache.getIntercept(step.seq);
    if (existing?.detailLoaded) return;
    let live = true;
    getDetail(step.seq)
      .then((raw) => {
        if (!live) return;
        let parsed: Record<string, unknown> | null = null;
        if (raw) {
          try {
            const value = JSON.parse(raw);
            if (value && typeof value === "object") parsed = value as Record<string, unknown>;
          } catch {
            parsed = null;
          }
        }
        cache.patchIntercept(step.seq, { detail: parsed, detailLoaded: true });
        setDetail(parsed);
      })
      .catch(() => {
        if (live) cache.patchIntercept(step.seq, { detailLoaded: true });
      });
    return () => {
      live = false;
    };
  }, [inView, step.seq, getDetail, cache]);

  // Lazy-load current backend approval status when near viewport (or explicitly retried).
  React.useEffect(() => {
    if (!inView || !pendingId) return;
    const existing = cache.getIntercept(step.seq);
    if (retry === 0 && existing?.pending) return;
    let live = true;
    api
      .interceptGetOne(pendingId)
      .then((record) => {
        if (!live) return;
        const resolved = record.status !== "pending" ? (record.status as InterceptDecision) : null;
        cache.patchIntercept(step.seq, { pending: record, decided: resolved ?? undefined });
        setPending(record);
        setStatusError("");
        if (resolved) setDecided(resolved);
      })
      .catch((error) => {
        if (live) setStatusError((error as Error).message || t("approval.loadError"));
      });
    return () => {
      live = false;
    };
  }, [inView, pendingId, retry, step.seq, cache, t]);

  async function decide(decision: "allowed" | "denied") {
    if (step.inherited || !pendingId || deciding) return;
    setDeciding(true);
    try {
      await api.interceptDecide(pendingId, decision);
      cache.patchIntercept(step.seq, { decided: decision });
      setDecided(decision);
      toast.success(decision === "allowed" ? t("approval.allowedToast") : t("approval.deniedToast"));
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setDeciding(false);
    }
  }

  const handleResolved = React.useCallback(
    (status: InterceptDecision) => {
      cache.patchIntercept(step.seq, { decided: status });
      setDecided(status);
    },
    [cache, step.seq],
  );

  let detailToolName: string | undefined;
  if (typeof detail?.tool_name === "string") detailToolName = detail.tool_name;
  else if (typeof detail?.tool === "string") detailToolName = detail.tool;
  const toolName = pending?.tool_name || detailToolName || parsedToolName;
  const inputStr = detail?.input ? JSON.stringify(detail.input).slice(0, 200) : null;
  const row = pending
    ? { ...pending, status: decided ?? pending.status, conv_title: "", conv_agent_key: "", rule_name: "" }
    : null;
  const accent = decisionAccent(decided, step.inherited);

  let statusControl: React.ReactNode;
  if (step.inherited) {
    statusControl = (
      <span className="lw-instrument-badge shrink-0" style={{ ["--badge-accent" as string]: "var(--tone-slate)" }}>
        <span className="lw-pip" aria-hidden="true" />
        <span>{t("approval.historyReadonly")}</span>
      </span>
    );
  } else if (decided) {
    statusControl = (
      <span className="lw-instrument-badge shrink-0" style={{ ["--badge-accent" as string]: accent }}>
        <span className="lw-pip" aria-hidden="true" />
        <span>{decisionLabel(t, decided)}</span>
      </span>
    );
  } else {
    statusControl = (
      <div className="flex shrink-0 items-center gap-1.5">
        <Button size="sm" variant="outline" disabled={deciding || !pendingId} onClick={() => void decide("allowed")}>
          <CheckIcon className="size-3.5 text-[var(--tone-green)]" aria-hidden="true" />
          {t("approval.allow")}
        </Button>
        <Button size="sm" variant="destructive" disabled={deciding || !pendingId} onClick={() => void decide("denied")}>
          <XIcon className="size-3.5" aria-hidden="true" />
          {t("approval.deny")}
        </Button>
      </div>
    );
  }

  let collapsibleBody: React.ReactNode;
  if (expanded && row) {
    collapsibleBody = (
      <ApprovalDetail
        row={row}
        busy={deciding}
        decide={(_id, decision) => decide(decision)}
        revision={retry}
        readOnly={Boolean(step.inherited)}
        defaultExpanded
        onResolved={handleResolved}
      />
    );
  } else if (statusError) {
    collapsibleBody = (
      <div className="flex flex-wrap items-center gap-2 p-3 text-[var(--tone-red)]" role="alert">
        <span className="[overflow-wrap:anywhere]">{statusError}</span>
        <Button variant="outline" size="sm" onClick={() => setRetry((value) => value + 1)}>
          {t("approval.retry")}
        </Button>
      </div>
    );
  } else {
    collapsibleBody = <p className="text-muted-foreground p-3">{t("approval.loading")}</p>;
  }

  return (
    <div
      ref={viewRef}
      className={cn(
        "border-border bg-card my-2 min-w-0 rounded-[8px] border border-l-2 p-3 text-xs",
        decisionRailClass(decided, step.inherited),
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <ShieldAlertIcon className="mt-0.5 size-3.5 shrink-0" style={{ color: accent }} aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 font-medium">
              <span className="text-foreground">{t("approval.request")}</span>
              <code className="border-border bg-secondary text-foreground rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] [overflow-wrap:anywhere]">
                {toolName}
              </code>
              {pendingId ? <span className="text-muted-foreground font-mono tabular-nums">#{pendingId}</span> : null}
            </div>
            {inputStr ? (
              <p className="text-muted-foreground truncate font-mono text-[11px] [overflow-wrap:anywhere]">
                {inputStr}
              </p>
            ) : null}
          </div>
        </div>

        {statusControl}
      </div>

      {pendingId ? (
        <Collapsible open={expanded} onOpenChange={handleExpandedChange} className="mt-2 min-w-0">
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm" aria-label={expanded ? t("approval.collapse") : t("approval.expand")}>
              {expanded ? (
                <ChevronDown data-icon="inline-start" aria-hidden="true" />
              ) : (
                <ChevronRight data-icon="inline-start" aria-hidden="true" />
              )}
              {expanded ? t("approval.collapse") : t("approval.expand")}
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>{collapsibleBody}</CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
});
