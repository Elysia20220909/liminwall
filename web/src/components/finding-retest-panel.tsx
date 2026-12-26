"use client";

import * as React from "react";

import Link from "next/link";

import { RotateCcwIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { FindingRetestDialog } from "@/components/finding-retest-dialog";
import { ExecutionStatusLine } from "@/components/instruments";
import { Markdown } from "@/components/markdown";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { safeInternalHref } from "@/lib/safe-url";
import type { FindingRetest } from "@/lib/types";

function active(r: FindingRetest) {
  return r.status === "pending" || r.status === "running";
}

export function FindingRetestPanel({
  findingId,
  findingName,
  readOnly = false,
  onCompleted,
}: {
  findingId: string;
  findingName?: string;
  readOnly?: boolean;
  onCompleted?: () => void;
}) {
  const t = useTranslations("retest.panel");
  const [items, setItems] = React.useState<FindingRetest[] | null>(null);
  const [error, setError] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const requestSeq = React.useRef(0);
  const previousItems = React.useRef<FindingRetest[]>([]);

  const load = React.useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const rows = await api.findingRetests(findingId);
      if (seq !== requestSeq.current) return;
      const completed = previousItems.current.some(
        (item) => active(item) && rows.some((row) => row.id === item.id && !active(row)),
      );
      previousItems.current = rows;
      setItems(rows);
      setError("");
      if (completed) onCompleted?.();
    } catch (e) {
      if (seq === requestSeq.current) setError((e as Error).message);
    }
  }, [findingId, onCompleted]);

  React.useEffect(() => {
    void load();
    return () => {
      requestSeq.current++;
    };
  }, [load]);

  React.useEffect(() => {
    if (error || !items?.some(active)) return;
    const timer = setTimeout(() => void load(), 3000);
    return () => clearTimeout(timer);
  }, [error, items, load]);

  const running = items?.find(active);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle className="text-sm">{t("title")}</CardTitle>
          <CardDescription>{t("desc")}</CardDescription>
        </div>
        {running?.conversation_id != null ? (
          <Button asChild variant="outline" size="sm">
            <Link href={safeInternalHref("/chat", "c", running.conversation_id)} title={t("viewRunning")}>
              <Spinner data-icon="inline-start" aria-hidden="true" />
              {t("status.running")}
            </Link>
          </Button>
        ) : null}
        {!running && !readOnly ? (
          <Button size="sm" onClick={() => setOpen(true)} disabled={items === null || !!error}>
            <RotateCcwIcon data-icon="inline-start" aria-hidden="true" />
            {t("start")}
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {running ? (
          <ExecutionStatusLine
            state={running.status === "pending" ? "waiting" : "active"}
            phaseLabel={t(`status.${running.status}`)}
            startedAt={running.started_at ?? running.created_at}
            detail={`#${running.id}`}
            compact
          />
        ) : null}
        {error ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{t("loadError", { error })}</span>
              <Button variant="outline" size="sm" onClick={() => void load()}>
                {t("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        {!error && items === null ? <Skeleton className="h-16 w-full" /> : null}
        {!error && items?.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("emptyTitle")}</EmptyTitle>
              <EmptyDescription>{t("emptyDesc")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
        {!error && items && items.length > 0 ? (
          <div className="divide-border border-border divide-y rounded-[8px] border">
            {items.map((item) => {
              const badgeValue = item.status === "completed" && item.verdict ? item.verdict : item.status;
              const badgeLabel =
                item.status === "completed" && item.verdict ? t(`verdict.${item.verdict}`) : t(`status.${item.status}`);
              return (
                <div key={item.id} className="flex min-w-0 flex-col gap-2 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge domain="retestVerdict" value={badgeValue} label={badgeLabel} dot />
                    <span className="text-muted-foreground font-mono text-xs tabular-nums">
                      #{item.id} · {fmtDateTime(item.created_at)}
                    </span>
                    {item.conversation_id != null ? (
                      <Button asChild variant="ghost" size="sm" className="ml-auto">
                        <Link href={safeInternalHref("/chat", "c", item.conversation_id)}>{t("viewSession")}</Link>
                      </Button>
                    ) : (
                      <span className="text-muted-foreground ml-auto text-xs">{t("sessionDeleted")}</span>
                    )}
                  </div>
                  {item.status === "completed" && item.summary ? (
                    <p className="text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                      {item.summary}
                    </p>
                  ) : null}
                  {item.error ? (
                    <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-[var(--tone-red)]">
                      {item.error}
                    </p>
                  ) : null}
                  {item.notes ? (
                    <p className="text-muted-foreground border-border bg-secondary rounded-[6px] border border-l-2 border-l-[var(--tone-slate)] px-2.5 py-1.5 text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                      {t("notes", { notes: item.notes })}
                    </p>
                  ) : null}
                  {item.status === "completed" && item.evidence ? (
                    <details className="min-w-0">
                      <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs font-medium">
                        {t("evidence")}
                      </summary>
                      <div className="border-border bg-secondary mt-2 overflow-x-auto rounded-[6px] border p-3 [&_pre]:font-mono [&_pre]:[overflow-wrap:anywhere] [&_pre]:whitespace-pre-wrap">
                        <Markdown text={item.evidence} />
                      </div>
                    </details>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </CardContent>
      {open ? (
        <FindingRetestDialog
          findingId={findingId}
          findingName={findingName}
          onClose={() => setOpen(false)}
          onStarted={(retest) => {
            requestSeq.current++;
            const rows = [retest, ...previousItems.current.filter((item) => item.id !== retest.id)];
            previousItems.current = rows;
            setItems(rows);
            setError("");
            void load();
          }}
        />
      ) : null}
    </Card>
  );
}
