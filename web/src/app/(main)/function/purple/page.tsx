"use client";

import * as React from "react";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { AlertCircleIcon, ArrowUpRightIcon, RefreshCwIcon, ShieldCheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { DefenseReplayBadge, DefenseStateBadge } from "@/components/defense-state-badge";
import { StatusBadge } from "@/components/status-badge";
import { TablePagination } from "@/components/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { type PurpleOverview, purpleApi } from "@/lib/purple-api";
import { cn } from "@/lib/utils";

const MANUAL_METRICS = [
  "total_findings",
  "planned",
  "validated",
  "needs_revalidation",
  "detected",
  "missed",
  "blocked",
] as const;
const REPLAY_METRICS = ["replayed", "replay_passed", "replay_needs_revalidation"] as const;
const EXECUTION_METRICS = [
  "execution_total",
  "execution_detected",
  "execution_missed",
  "execution_blocked",
  "execution_inconclusive",
] as const;
const PAGE_LIMITS = [10, 20, 50] as const;

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

function parseLimit(raw: string | null): number {
  const n = parsePositiveInt(raw, 20);
  return (PAGE_LIMITS as readonly number[]).includes(n) ? n : 20;
}

function PurplePageContent() {
  const t = useTranslations("purple");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [data, setData] = React.useState<PurpleOverview | null>(null);
  const [page, setPage] = React.useState(() => parsePositiveInt(searchParams.get("page"), 1));
  const [limit, setLimit] = React.useState(() => parseLimit(searchParams.get("limit")));
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [refresh, setRefresh] = React.useState(0);

  // Sync pagination state to URL search params.
  const currentSearch = searchParams.toString();
  React.useEffect(() => {
    const sp = new URLSearchParams();
    if (page > 1) sp.set("page", String(page));
    if (limit !== 20) sp.set("limit", String(limit));
    const nextSearch = sp.toString();
    if (nextSearch !== currentSearch) {
      router.replace(nextSearch ? `${pathname}?${nextSearch}` : pathname, { scroll: false });
    }
  }, [currentSearch, limit, page, pathname, router]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh explicitly reloads the same page at the user's request.
  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    purpleApi
      .overview(page, limit)
      .then((result) => {
        if (alive) setData(result);
      })
      .catch((e: Error) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [page, limit, refresh]);

  const coverage = data?.stats.total_findings
    ? Math.round((data.stats.validated / data.stats.total_findings) * 100)
    : 0;
  const retryLabel = t.has("retry") ? t("retry") : t("refresh");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheckIcon className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
            <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          </div>
          <p className="text-foreground text-sm font-medium">{t("boardTitle")}</p>
          <p className="text-muted-foreground max-w-3xl text-xs leading-relaxed [overflow-wrap:anywhere]">
            {t("boardDescription")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/function/purple/sources">
              {t("sources.title")}
              <ArrowUpRightIcon aria-hidden="true" />
            </Link>
          </Button>
          <Button variant="outline" size="sm" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>
            <RefreshCwIcon className={cn(loading && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
            {t("refresh")}
          </Button>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircleIcon className="size-4 shrink-0" aria-hidden="true" />
            <AlertDescription className="text-destructive/90 [overflow-wrap:anywhere]">{error}</AlertDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-7 shrink-0"
            disabled={loading}
            onClick={() => setRefresh((value) => value + 1)}
          >
            <RefreshCwIcon className="size-3.5" aria-hidden="true" />
            {retryLabel}
          </Button>
        </Alert>
      ) : null}

      {!data && loading ? (
        <div className="grid gap-3 lg:grid-cols-12">
          <Skeleton className="h-28 lg:col-span-7" />
          <Skeleton className="h-28 lg:col-span-5" />
          <Skeleton className="h-24 lg:col-span-12" />
        </div>
      ) : null}

      {data ? (
        <>
          {/* Compact 2-band metric strip: Execution + Replay on row 1, Manual + Coverage on row 2 */}
          <div className="grid gap-3 lg:grid-cols-12" aria-busy={loading}>
            <Card size="sm" className="bg-card border-border lg:col-span-7">
              <CardHeader>
                <CardTitle>
                  <h2 className="text-sm font-semibold">{t("execution.boardTitle")}</h2>
                </CardTitle>
                <CardDescription className="text-xs [overflow-wrap:anywhere]">
                  {t("execution.boardDescription")}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {EXECUTION_METRICS.map((key) => (
                  <div key={key} className="border-border bg-secondary/50 rounded-md border px-2.5 py-2">
                    <p className="text-muted-foreground text-[11px] leading-snug">{t(`execution.metrics.${key}`)}</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
                      {data.stats[key].toLocaleString()}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card size="sm" className="bg-card border-border lg:col-span-5">
              <CardHeader>
                <CardTitle>
                  <h2 className="text-sm font-semibold">{t("replay.boardTitle")}</h2>
                </CardTitle>
                <CardDescription className="text-xs [overflow-wrap:anywhere]">{t("replay.scope")}</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-2">
                {REPLAY_METRICS.map((key) => (
                  <div key={key} className="border-border bg-secondary/50 rounded-md border px-2.5 py-2">
                    <p className="text-muted-foreground text-[11px] leading-snug">{t(`replay.metrics.${key}`)}</p>
                    <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
                      {data.stats[key].toLocaleString()}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card size="sm" className="bg-card border-border lg:col-span-12">
              <CardHeader className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                <div className="min-w-0">
                  <CardTitle>
                    <h2 className="text-sm font-semibold">{t("manualRecord")}</h2>
                  </CardTitle>
                  <CardDescription className="text-xs [overflow-wrap:anywhere]">
                    {t("coverageDescription")}
                  </CardDescription>
                </div>
                <span className="text-foreground shrink-0 font-mono text-xs font-semibold tabular-nums">
                  {t("coverage", { n: coverage })}
                </span>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                {MANUAL_METRICS.map((key) => {
                  const needsRevalidationAlert = key === "needs_revalidation" && data.stats[key] > 0;
                  return (
                    <div
                      key={key}
                      className={cn(
                        "border-border bg-card rounded-md border px-2.5 py-2",
                        needsRevalidationAlert && "border-l-2 border-l-[var(--tone-amber)]",
                      )}
                    >
                      <p className="text-muted-foreground text-[11px] leading-snug">{t(`metrics.${key}`)}</p>
                      <p
                        className={cn(
                          "mt-1 font-mono text-lg font-semibold tabular-nums",
                          needsRevalidationAlert && "text-[var(--tone-amber)]",
                        )}
                      >
                        {data.stats[key].toLocaleString()}
                      </p>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          <Card className="bg-card border-border gap-0 overflow-hidden py-0">
            <CardHeader className="py-4">
              <CardTitle>
                <h2 className="text-base font-semibold">{t("findingsTitle")}</h2>
              </CardTitle>
              <CardDescription className="[overflow-wrap:anywhere]">{t("findingsDescription")}</CardDescription>
            </CardHeader>
            {data.total === 0 ? (
              <Empty className="border-t py-14">
                <EmptyHeader>
                  <ShieldCheckIcon className="text-muted-foreground mx-auto mb-2 size-8" aria-hidden="true" />
                  <EmptyTitle>{t("emptyTitle")}</EmptyTitle>
                  <EmptyDescription>{t("emptyDescription")}</EmptyDescription>
                </EmptyHeader>
                <Button variant="outline" asChild>
                  <Link href="/function/tasks">
                    {t("viewTasks")}
                    <ArrowUpRightIcon aria-hidden="true" />
                  </Link>
                </Button>
              </Empty>
            ) : (
              <>
                <div className="w-full overflow-x-auto border-t">
                  <Table aria-busy={loading}>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-4 lg:pl-6">{t("finding")}</TableHead>
                        <TableHead>{t("severity")}</TableHead>
                        <TableHead>{t("execution.tableTitle")}</TableHead>
                        <TableHead>{t("replay.title")}</TableHead>
                        <TableHead>{t("execution.manualState")}</TableHead>
                        <TableHead>{t("execution.manualDetection")}</TableHead>
                        <TableHead>{t("execution.manualPrevention")}</TableHead>
                        <TableHead className="pr-4 text-right lg:pr-6">{t("action")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.items.map((item) => (
                        <TableRow key={item.finding_id}>
                          <TableCell className="max-w-xs pl-4 whitespace-normal lg:pl-6">
                            <Link
                              className="block font-medium [overflow-wrap:anywhere] hover:underline"
                              href={`/function/findings/detail?id=${encodeURIComponent(item.finding_id)}&tab=defense`}
                            >
                              {item.name || item.vulnclass || t("unnamedFinding")}
                            </Link>
                            <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono tabular-nums">#{item.finding_id}</span>
                              <StatusBadge domain="finding" value={item.finding_status} />
                            </div>
                          </TableCell>
                          <TableCell>
                            <StatusBadge domain="severity" value={item.severity} dot />
                          </TableCell>
                          <TableCell className="max-w-64 whitespace-normal">
                            {item.execution_state !== "none" && item.execution_id ? (
                              <Link
                                className="flex flex-col gap-1 text-xs hover:underline"
                                href={`/function/findings/detail?id=${encodeURIComponent(item.finding_id)}&tab=defense`}
                              >
                                <span className="font-medium [overflow-wrap:anywhere] tabular-nums">
                                  #{item.execution_id} ·{" "}
                                  {item.execution_status
                                    ? t(`execution.status.${item.execution_status}`)
                                    : t("execution.tableTitle")}
                                </span>
                                {item.execution_state === "stale" ? (
                                  <span className="text-muted-foreground">{t("execution.stale")}</span>
                                ) : (
                                  <span className="text-muted-foreground [overflow-wrap:anywhere]">
                                    {item.execution_detection
                                      ? `${t(`execution.detection.${item.execution_detection}`)} · ${item.execution_prevention ? t(`execution.prevention.${item.execution_prevention}`) : t("execution.waitingEvidence")}`
                                      : t("execution.waitingEvidence")}
                                  </span>
                                )}
                              </Link>
                            ) : (
                              <span className="text-muted-foreground text-xs">{t("execution.notStarted")}</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {item.replay_verdict ? (
                              <DefenseReplayBadge verdict={item.replay_verdict} stale={item.replay_state === "stale"} />
                            ) : (
                              <span className="text-muted-foreground text-xs">{t("replay.none")}</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <DefenseStateBadge state={item.state} />
                            {item.plan_revision > 0 ? (
                              <p className="text-muted-foreground mt-1 font-mono text-xs tabular-nums">
                                {t("revision", { n: item.plan_revision })}
                              </p>
                            ) : null}
                          </TableCell>
                          <TableCell
                            className={cn(
                              "text-xs",
                              item.state === "current" &&
                                item.detection === "missed" &&
                                "font-medium text-[var(--tone-red)]",
                            )}
                          >
                            {item.state === "current" ? t(`detectionResult.${item.detection}`) : "—"}
                          </TableCell>
                          <TableCell className="text-xs">
                            {item.state === "current" ? t(`preventionResult.${item.prevention}`) : "—"}
                          </TableCell>
                          <TableCell className="pr-4 text-right lg:pr-6">
                            <Button variant="ghost" size="sm" asChild>
                              <Link
                                href={`/function/findings/detail?id=${encodeURIComponent(item.finding_id)}&tab=defense`}
                              >
                                {t("openFinding")}
                                <ArrowUpRightIcon aria-hidden="true" />
                              </Link>
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <TablePagination
                  page={page}
                  pageSize={limit}
                  total={data.total}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setLimit(size);
                    setPage(1);
                  }}
                />
              </>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function PurplePage() {
  return (
    <React.Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <PurplePageContent />
    </React.Suspense>
  );
}
