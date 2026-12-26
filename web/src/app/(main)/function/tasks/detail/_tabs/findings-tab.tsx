"use client";

import * as React from "react";

import Link from "next/link";

import { ArrowDownIcon, ArrowUpIcon, ArrowUpRightIcon, ChevronRightIcon, CircleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { useStoredSortPreference } from "@/lib/sort-preference";
import type { Finding, FindingStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

type FindingSortField = "time";

const FINDING_SORT_FIELDS: readonly FindingSortField[] = ["time"];
const FINDING_SORT_PREFERENCE_KEY = "liminwall_task_findings_sort";
const SKELETON_ROWS = ["f0", "f1", "f2", "f3"] as const;

function findingLabel(finding: Finding, unclassified: string): string {
  if (finding.name?.trim()) return finding.name;
  if (finding.vulnclass?.trim()) return finding.vulnclass;
  return unclassified;
}

const FINDING_STATUSES: FindingStatus[] = [
  "pending",
  "in_progress",
  "confirmed",
  "resolved",
  "fixed",
  "false_positive",
  "ignored",
  "duplicate",
  "risk_accepted",
];

function Row({
  f,
  contextTaskId,
  onStatus,
}: {
  f: Finding;
  contextTaskId: string;
  onStatus: (f: Finding, next: FindingStatus) => void;
}) {
  const t = useTranslations("taskDetail.findings");
  const tStatus = useTranslations("status");
  const [open, setOpen] = React.useState(false);
  const trafficCount = f.traffic_count ?? 0;
  const statusAria = t.has("statusAria") ? t("statusAria") : "脆弱性ステータスを変更";

  return (
    <div className="border-b last:border-b-0">
      <div className="hover:bg-accent/40 flex w-full items-center gap-3 px-4 py-3 text-sm">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <ChevronRightIcon
            className={cn("text-muted-foreground size-4 shrink-0 transition-transform", open && "rotate-90")}
          />
          <StatusBadge domain="severity" value={f.severity} dot />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate font-medium">{findingLabel(f, t("unclassified"))}</span>
              {f.inherited && f.source_task_id && (
                <Badge variant="outline" className="shrink-0">
                  {t("sourceReadonly", { id: f.source_task_id })}
                </Badge>
              )}
            </div>
            <span className="text-muted-foreground truncate text-xs">{f.summary}</span>
          </div>
        </button>
        {trafficCount > 0 && (
          <Badge variant="outline" className="tabular-nums">
            {t("trafficEvidence", { count: trafficCount })}
          </Badge>
        )}
        {f.assets && f.assets.length > 0 && (
          <div className="hidden shrink-0 flex-wrap justify-end gap-1 sm:flex">
            {f.assets.slice(0, 2).map((a) => (
              <code
                key={a.id}
                className="bg-muted max-w-[10rem] truncate rounded-[4px] px-1.5 py-0.5 font-mono text-xs"
                title={`${a.type} · ${a.label}`}
              >
                {a.label}
              </code>
            ))}
            {f.assets.length > 2 && (
              <span className="text-muted-foreground font-mono text-xs tabular-nums">+{f.assets.length - 2}</span>
            )}
          </div>
        )}
        {f.finding_id && !f.inherited ? (
          <Select value={f.status} onValueChange={(v) => onStatus(f, v as FindingStatus)}>
            <SelectTrigger size="sm" className="h-7 w-28 shrink-0 border-none px-1 shadow-none" aria-label={statusAria}>
              <StatusBadge domain="finding" value={f.status} dot />
            </SelectTrigger>
            <SelectContent position="popper" align="end">
              <SelectGroup>
                {FINDING_STATUSES.map((st) => (
                  <SelectItem key={st} value={st}>
                    {tStatus(`finding.${st}`)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : (
          <StatusBadge domain="finding" value={f.status} dot />
        )}
        <span className="text-muted-foreground hidden shrink-0 font-mono text-xs tabular-nums md:block">
          {fmtDateTime(f.ts)}
        </span>
        {f.finding_id && (
          <Link
            href={
              f.inherited
                ? `/function/findings/detail?id=${f.finding_id}&context_task=${contextTaskId}`
                : `/function/findings/detail?id=${f.finding_id}`
            }
            className="text-muted-foreground hover:text-primary inline-flex shrink-0 items-center gap-0.5 text-xs"
            title={t("viewDetail")}
          >
            {t("detail")}
            <ArrowUpRightIcon className="size-3" />
          </Link>
        )}
      </div>
      {open && (
        <div className="bg-secondary px-4 pb-4 pl-11">
          <div className="text-muted-foreground mb-1 pt-3 text-xs font-medium">{t("evidencePoc")}</div>
          <pre className="bg-background overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
            {f.evidence}
          </pre>
        </div>
      )}
    </div>
  );
}

export function FindingsTab({ taskId }: { taskId: string }) {
  const t = useTranslations("taskDetail.findings");
  const tStatus = useTranslations("status");
  const [findings, setFindings] = React.useState<Finding[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [sortPreference, setSortPreference] = useStoredSortPreference(
    FINDING_SORT_PREFERENCE_KEY,
    FINDING_SORT_FIELDS,
    "time",
    "desc",
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshTick is an explicit manual-retry trigger.
  React.useEffect(() => {
    let active = true;
    const load = () => {
      api
        .findings(taskId)
        .then((fs) => {
          if (!active) return;
          setFindings(fs);
          setLoadError("");
          setLoaded(true);
        })
        .catch((error: unknown) => {
          if (!active) return;
          setLoadError(error instanceof Error ? error.message : String(error));
          setLoaded(true);
        });
    };
    load();
    const timer = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [taskId, refreshTick]);

  const onStatus = React.useCallback(
    async (f: Finding, next: FindingStatus) => {
      if (f.inherited || !f.finding_id || next === f.status) return;
      const prev = f.status;
      setFindings((cur) => cur.map((x) => (x.id === f.id ? { ...x, status: next } : x)));
      try {
        await api.setFindingStatus(f.finding_id, next);
        toast.success(t("markedAs", { label: tStatus(`finding.${next}`) }));
      } catch (e) {
        setFindings((cur) => cur.map((x) => (x.id === f.id ? { ...x, status: prev } : x)));
        toast.error(t("updateFailed", { message: (e as Error).message }));
      }
    },
    [t, tStatus],
  );

  const items = findings
    .filter((f) => f.task_id === taskId || f.inherited)
    .sort((a, b) => {
      const compared = Date.parse(a.ts) - Date.parse(b.ts);
      if (compared !== 0) return sortPreference.direction === "asc" ? compared : -compared;
      return b.id.localeCompare(a.id, undefined, { numeric: true });
    });

  const retryLabel = t.has("retry") ? t("retry") : "再試行";
  const loadErrorText = t.has("loadError")
    ? t("loadError", { message: loadError })
    : `脆弱性一覧を読み込めませんでした：${loadError}`;

  return (
    <Card className="overflow-hidden py-0">
      <CardContent className="px-0">
        <div className="text-muted-foreground flex items-center border-b px-4 py-2 text-xs">
          <span className="min-w-0 flex-1">{t("columnFinding")}</span>
          <button
            type="button"
            className="inline-flex items-center gap-1 outline-none focus-visible:underline"
            aria-label={t("sortAria", {
              order: sortPreference.direction === "asc" ? t("orderAsc") : t("orderDesc"),
            })}
            onClick={() =>
              setSortPreference((current) => ({
                field: "time",
                direction: current.direction === "asc" ? "desc" : "asc",
              }))
            }
          >
            <span>{t("sortTime")}</span>
            {sortPreference.direction === "asc" ? (
              <ArrowUpIcon className="size-3.5" />
            ) : (
              <ArrowDownIcon className="size-3.5" />
            )}
          </button>
        </div>
        {loadError && (
          <div className="border-b p-4">
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
                <span>{loadErrorText}</span>
                <Button size="sm" variant="outline" onClick={() => setRefreshTick((n) => n + 1)}>
                  {retryLabel}
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        )}
        {!loaded ? (
          <div className="flex flex-col gap-2 p-4">
            {SKELETON_ROWS.map((key) => (
              <Skeleton key={key} className="h-12 w-full" />
            ))}
          </div>
        ) : items.length > 0 ? (
          items.map((f) => (
            <Row key={f.id} f={f} contextTaskId={taskId} onStatus={(item, st) => void onStatus(item, st)} />
          ))
        ) : !loadError ? (
          <p className="text-muted-foreground px-4 py-8 text-center text-sm">{t("empty")}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
