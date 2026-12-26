"use client";

import * as React from "react";

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { type Tone, toneDot } from "@/lib/status";
import type { Activity, InterceptExecution } from "@/lib/types";
import { cn } from "@/lib/utils";

// Resolve one exact persisted call, independently of transcript pagination.
export function useApprovalFocus({ taskId, conversationId }: { taskId?: string; conversationId?: number }) {
  const t = useTranslations("approvalFocus");
  const [state, setState] = React.useState<{
    id: number;
    source?: InterceptExecution;
    error?: string;
    loading: boolean;
  } | null>(null);
  const [revision, setRevision] = React.useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision is the explicit retry trigger.
  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = Number(q.get("approval"));
    const matches = conversationId ? q.get("c") === String(conversationId) : q.get("id") === taskId;
    if (!matches || !Number.isSafeInteger(id) || id <= 0) {
      setState(null);
      return;
    }
    let cancelled = false;
    setState({ id, loading: true });
    api
      .interceptExecution(id, conversationId)
      .then((source) => {
        if (cancelled) return;
        if (
          conversationId
            ? source.conversation_id !== conversationId
            : source.task_id !== taskId || source.conversation_id != null
        ) {
          throw new Error(t("mismatch"));
        }
        setState({ id, source, loading: false });
      })
      .catch((e) => {
        if (!cancelled) setState({ id, error: (e as Error).message || t("noSource"), loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [taskId, conversationId, revision]);
  const close = React.useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("approval");
    window.history.replaceState(null, "", url);
    setState(null);
  }, []);
  return { state, close, retry: () => setRevision((v) => v + 1) };
}

type HistoryPage = { items: Activity[]; hasMore: boolean };

// Fill the existing transcript continuously back to the call, preserving all
// intervening messages. Never splice an isolated call into a paginated history.
export function useApprovalHistory(
  source: InterceptExecution | undefined,
  loaded: boolean,
  items: Activity[],
  loadPage: (before: number) => Promise<HistoryPage>,
  mergePage: (page: HistoryPage) => void,
) {
  const t = useTranslations("approvalFocus");
  const itemsRef = React.useRef(items);
  itemsRef.current = items;
  const [result, setResult] = React.useState<{ source: InterceptExecution; error?: string } | null>(null);
  React.useEffect(() => {
    if (!source || !loaded) return;
    let cancelled = false;
    void (async () => {
      let current = itemsRef.current;
      let before = current[0]?.seq ?? 0;
      while (!current.some((a) => a.seq === source.seq && a.kind === "tool_use")) {
        const page = await loadPage(before);
        if (cancelled) return;
        if (!page.items.length || (before > 0 && page.items[0].seq >= before)) {
          throw new Error(t("notFoundDeleted"));
        }
        mergePage(page);
        current = page.items;
        before = current[0].seq;
        if (!page.hasMore && !current.some((a) => a.seq === source.seq)) {
          throw new Error(t("notFound"));
        }
      }
      if (!cancelled) setResult({ source });
    })().catch((error) => {
      if (!cancelled) setResult({ source, error: (error as Error).message });
    });
    return () => {
      cancelled = true;
    };
  }, [source, loaded, loadPage, mergePage, t]);
  const matched = Boolean(source && result && result.source === source);
  return {
    ready: matched && !result?.error,
    error: matched ? result?.error : undefined,
  };
}

const FOCUS_RAIL: Record<Extract<Tone, "red" | "green" | "blue">, string> = {
  red: "border-l-[var(--tone-red)]",
  green: "border-l-[var(--tone-green)]",
  blue: "border-l-[var(--tone-blue)]",
};

export function ApprovalExecutionFocus({
  focus,
  history,
}: {
  focus: ReturnType<typeof useApprovalFocus>;
  history: ReturnType<typeof useApprovalHistory>;
}) {
  const t = useTranslations("approvalFocus");
  const { state } = focus;
  if (!state) return null;
  const error = state.error || history.error;

  let tone: Extract<Tone, "red" | "green" | "blue"> = "blue";
  let message = t("loading", { id: state.id });
  if (error) {
    tone = "red";
    message = t("locateFail", { error });
  } else if (history.ready) {
    tone = "green";
    message = t("expanded", { id: state.id });
  }

  let closeLabel = t("cancel");
  if (history.ready) {
    closeLabel = t.has("dismiss") ? t("dismiss") : "閉じる";
  }

  return (
    <div
      role={error ? "alert" : "status"}
      className={cn(
        "border-border bg-card flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-l-2 px-4 py-2 text-xs",
        FOCUS_RAIL[tone],
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span aria-hidden="true" className={cn("size-1.5 shrink-0", toneDot[tone])} />
        <span
          className={cn(
            "min-w-0 [overflow-wrap:anywhere] tabular-nums",
            error ? "text-[var(--tone-red)]" : "text-muted-foreground",
          )}
        >
          {message}
        </span>
      </div>
      <div className="flex shrink-0 gap-2">
        {error ? (
          <Button size="sm" variant="outline" onClick={focus.retry}>
            {t("retry")}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={focus.close}>
          {closeLabel}
        </Button>
      </div>
    </div>
  );
}
