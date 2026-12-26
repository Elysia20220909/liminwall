"use client";

import type * as React from "react";

import Link from "next/link";

import { DownloadIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  downloadJson,
  formatOfflineMetric,
  OfflineComparisonView,
} from "@/components/closed-loop/offline-comparison-view";
import { formatJson, HistoryErrorBox, type LoadState, tx } from "@/components/closed-loop/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type ClosedLoopIteration, type ClosedLoopSummary, closedloopApi } from "@/lib/closedloop-api";
import { fmtDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export function OfflineHistorySection({
  records,
  historyState,
  selected,
  busy,
  detailRef,
  onRetry,
  onOpenSaved,
  onRunAction,
}: {
  records: ClosedLoopSummary[];
  historyState: LoadState;
  selected: ClosedLoopIteration | null;
  busy: boolean;
  detailRef: React.RefObject<HTMLDivElement | null>;
  onRetry: () => void;
  onOpenSaved: (id: string) => void;
  onRunAction: (work: () => Promise<void>) => Promise<void>;
}) {
  const t = useTranslations("ClosedLoop");

  let historyContent: React.ReactNode;
  if (historyState === "loading" && !records.length) {
    historyContent = (
      <div className="space-y-2" aria-busy="true">
        <Skeleton className="h-10 w-full rounded-[6px]" />
        <Skeleton className="h-10 w-full rounded-[6px]" />
        <Skeleton className="h-10 w-full rounded-[6px]" />
      </div>
    );
  } else if (historyState === "error" && !records.length) {
    historyContent = (
      <HistoryErrorBox
        message={tx(t, "historyError", "反復記録を読み込めませんでした。接続と状態を確認して再試行してください。")}
        retryLabel={tx(t, "retry", "再試行")}
        onRetry={onRetry}
        disabled={busy}
      />
    );
  } else if (records.length) {
    historyContent = (
      <div className="[scrollbar-gutter:stable] overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("scenario")}</TableHead>
              <TableHead>{t("createdAt")}</TableHead>
              <TableHead>{t("recallChange")}</TableHead>
              <TableHead>{t("fprChange")}</TableHead>
              <TableHead className="text-right">{t("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.map((record) => {
              const isSelected = selected?.id === record.id;
              return (
                <TableRow key={record.id} className={cn(isSelected && "bg-secondary")}>
                  <TableCell className="[overflow-wrap:anywhere]">
                    <p className="font-medium">{record.scenario}</p>
                    <p className="text-muted-foreground font-mono text-xs tabular-nums">#{record.id}</p>
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">{fmtDateTime(record.created_at)}</TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {formatOfflineMetric(record.comparison.baseline.recall, "recall", t)} →{" "}
                    {formatOfflineMetric(record.comparison.candidate.recall, "recall", t)}
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {formatOfflineMetric(record.comparison.baseline.false_positive_rate, "false_positive_rate", t)} →{" "}
                    {formatOfflineMetric(record.comparison.candidate.false_positive_rate, "false_positive_rate", t)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? "secondary" : "outline"}
                        aria-current={isSelected ? "true" : undefined}
                        disabled={busy}
                        onClick={() => onOpenSaved(record.id)}
                      >
                        {t("view")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void onRunAction(async () =>
                            downloadJson(await closedloopApi.export(record.id), `closed-loop-${record.id}.json`),
                          )
                        }
                      >
                        <DownloadIcon />
                        {t("export")}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    );
  } else {
    historyContent = <p className="text-muted-foreground text-sm">{t("emptyHistory")}</p>;
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("history")}</CardTitle>
          <CardDescription>{t("historyDescription")}</CardDescription>
        </CardHeader>
        <CardContent>{historyContent}</CardContent>
      </Card>

      {selected ? (
        <div ref={detailRef}>
          <Card>
            <CardHeader>
              <CardTitle className="[overflow-wrap:anywhere] tabular-nums">
                {t("savedDetail", { id: selected.id })}: {selected.input.scenario}
              </CardTitle>
              <CardDescription>{t("immutableSnapshot")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {selected.input.finding_id || selected.input.case_id ? (
                <div className="flex flex-wrap gap-2">
                  {selected.input.finding_id ? (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/function/findings/detail?id=${encodeURIComponent(selected.input.finding_id)}`}>
                        {t("linkedFinding", { id: selected.input.finding_id })}
                      </Link>
                    </Button>
                  ) : null}
                  {selected.input.case_id ? (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/defensive?case=${encodeURIComponent(selected.input.case_id)}`}>
                        {t("linkedCase", { id: selected.input.case_id })}
                      </Link>
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {selected.input.notes ? (
                <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">{selected.input.notes}</p>
              ) : null}
              <OfflineComparisonView result={selected.result} synthetic={false} />
              <details className="border-border border-t pt-3">
                <summary className="cursor-pointer text-sm font-medium">{t("savedRules")}</summary>
                <pre className="border-border bg-secondary mt-2 max-h-80 [scrollbar-gutter:stable] overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere]">
                  {formatJson({
                    baseline_rule: selected.input.baseline_rule,
                    candidate_rule: selected.input.candidate_rule,
                  })}
                </pre>
              </details>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </>
  );
}
