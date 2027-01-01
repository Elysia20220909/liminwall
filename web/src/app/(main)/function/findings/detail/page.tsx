"use client";

import * as React from "react";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { ArrowLeftIcon, ArrowUpRightIcon, CpuIcon, ShieldAlertIcon, ShieldCheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { CopyButton } from "@/components/copy-button";
import { FindingRetestPanel } from "@/components/finding-retest-panel";
import { FindingTrafficPanel } from "@/components/finding-traffic-panel";
import { Markdown } from "@/components/markdown";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, HttpError } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { toneClasses, toneDot } from "@/lib/status";
import type { Finding, FindingStatus, Severity } from "@/lib/types";
import { cn } from "@/lib/utils";

function FindingTabSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <Skeleton className="h-12 w-full rounded-[8px]" />
      <Skeleton className="h-72 w-full rounded-[8px]" />
    </div>
  );
}

const FindingDefensePanel = dynamic(
  () => import("@/components/finding-defense-panel").then((m) => m.FindingDefensePanel),
  { ssr: false, loading: () => <FindingTabSkeleton /> },
);
const FindingInvestigationPanel = dynamic(
  () => import("@/components/finding-investigation-panel").then((m) => m.FindingInvestigationPanel),
  { ssr: false, loading: () => <FindingTabSkeleton /> },
);
const FindingLineageView = dynamic(() => import("./lineage").then((m) => m.FindingLineageView), {
  ssr: false,
  loading: () => <FindingTabSkeleton />,
});

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];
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
const DETAIL_TABS = ["overview", "defense", "investigation", "lineage"] as const;
type DetailTab = (typeof DETAIL_TABS)[number];

function parseDetailTab(raw: string | null): DetailTab {
  if (raw && (DETAIL_TABS as readonly string[]).includes(raw)) {
    return raw as DetailTab;
  }
  return "overview";
}

// FieldRow is one label/value line in the right-hand status panel.
function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <span className="text-muted-foreground shrink-0 pt-0.5 text-xs">{label}</span>
      <div className="flex min-w-0 flex-col items-end gap-1 text-right text-sm">{children}</div>
    </div>
  );
}

function FindingDetailInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const id = searchParams.get("id") ?? "";
  const contextTaskId = searchParams.get("context_task") ?? "";
  const urlTab = parseDetailTab(searchParams.get("tab"));
  const [finding, setFinding] = React.useState<Finding | null>(null);
  const [loaded, setLoaded] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");
  const [tab, setTab] = React.useState<DetailTab>(urlTab);
  const t = useTranslations("findings");
  const tPurple = useTranslations("purple");
  const tInvestigation = useTranslations("investigation");
  const tStatus = useTranslations("status");

  React.useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  const handleTabChange = React.useCallback(
    (nextRaw: string) => {
      const next = parseDetailTab(nextRaw);
      setTab(next);
      const params = new URLSearchParams(searchParams.toString());
      if (next === "overview") params.delete("tab");
      else params.set("tab", next);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const load = React.useCallback(() => {
    if (!id) {
      setFinding(null);
      setLoadError("");
      setLoaded(true);
      return;
    }
    setLoadError("");
    api
      .getFinding(id, contextTaskId || undefined)
      .then((f) => {
        setFinding(f);
        setLoadError("");
      })
      .catch((error: unknown) => {
        if (error instanceof HttpError && error.status === 404) {
          setFinding(null);
          setLoadError("");
          return;
        }
        setLoadError((error as Error).message || "Unknown error");
      })
      .finally(() => setLoaded(true));
  }, [contextTaskId, id]);

  React.useEffect(() => {
    load();
  }, [load]);

  const changeSeverity = React.useCallback(
    async (next: Severity) => {
      if (!finding || finding.inherited || next === finding.severity) return;
      const prev = finding.severity;
      setFinding({ ...finding, severity: next });
      try {
        const updated = await api.setFindingSeverity(id, next);
        setFinding(updated);
        toast.success(t("detail.severityChanged", { label: tStatus(`severity.${next}`) }));
      } catch (e) {
        setFinding((cur) => (cur ? { ...cur, severity: prev } : cur));
        toast.error(t("toast.updateFailed", { error: (e as Error).message }));
      }
    },
    [finding, id, t, tStatus],
  );

  const changeStatus = React.useCallback(
    async (next: FindingStatus) => {
      if (!finding || finding.inherited || next === finding.status) return;
      const prev = finding.status;
      setFinding({ ...finding, status: next });
      try {
        const updated = await api.setFindingStatus(id, next);
        setFinding(updated);
        toast.success(t("detail.statusChanged", { label: tStatus(`finding.${next}`) }));
      } catch (e) {
        setFinding((cur) => (cur ? { ...cur, status: prev } : cur));
        toast.error(t("toast.updateFailed", { error: (e as Error).message }));
      }
    },
    [finding, id, t, tStatus],
  );

  if (!finding) {
    const retryLabel = t.has("common.retry") ? t("common.retry") : "再試行";
    const loadErrorText = t.has("detail.loadError")
      ? t("detail.loadError", { error: loadError })
      : `脆弱性の詳細を読み込めませんでした：${loadError}`;
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-4 p-10 text-center">
        {loadError ? (
          <Alert variant="destructive" className="text-left">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{loadErrorText}</span>
              <Button variant="outline" size="sm" onClick={load}>
                {retryLabel}
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <p className="text-muted-foreground">{loaded ? t("detail.notFound", { id }) : t("common.loading")}</p>
        )}
        {loaded && (
          <Button asChild variant="outline">
            <Link href="/function/findings">
              <ArrowLeftIcon aria-hidden="true" /> {t("detail.back")}
            </Link>
          </Button>
        )}
      </div>
    );
  }

  const title = (finding.name ?? "") || finding.vulnclass || t("table.unclassified");
  const primaryEvidenceBadge = t.has("detail.primaryEvidenceBadge") ? t("detail.primaryEvidenceBadge") : "一次証跡";
  const aiAnalysisBadge = t.has("detail.aiAnalysisBadge") ? t("detail.aiAnalysisBadge") : "要約・分析";
  const reportStaleBadge = t.has("detail.reportStaleBadge") ? t("detail.reportStaleBadge") : "要更新";

  return (
    <Tabs value={tab} onValueChange={handleTabChange} className="flex flex-1 flex-col gap-0">
      {/* Sticky header */}
      <header className="bg-background border-border sticky top-0 z-10 flex flex-col gap-2 border-b px-4 py-2.5 lg:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <SidebarTrigger className="-ml-1" />
          <Button asChild variant="ghost" size="icon" className="size-7">
            <Link href="/function/findings" aria-label={t("detail.back")} title={t("detail.back")}>
              <ArrowLeftIcon aria-hidden="true" />
            </Link>
          </Button>
          <ShieldAlertIcon className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          <h1 className="max-w-md truncate text-sm font-semibold" title={title}>
            {title}
          </h1>
          <code className="bg-secondary text-muted-foreground border-border rounded-[4px] border px-1.5 py-0.5 font-mono text-xs tabular-nums">
            #{finding.id}
          </code>
          <Separator orientation="vertical" className="mx-1 h-4" />
          <StatusBadge domain="severity" value={finding.severity} dot />
          <StatusBadge domain="finding" value={finding.status} dot />
          {finding.inherited && finding.source_task_id && (
            <Badge variant="outline">{t("detail.sourceTask", { id: finding.source_task_id })}</Badge>
          )}
        </div>
        <TabsList>
          <TabsTrigger value="overview">{t("detail.tab.overview")}</TabsTrigger>
          <TabsTrigger value="defense">{tPurple("title")}</TabsTrigger>
          <TabsTrigger value="investigation">{tInvestigation("title")}</TabsTrigger>
          <TabsTrigger value="lineage">{t("detail.tab.lineage")}</TabsTrigger>
        </TabsList>
      </header>

      {/* Unified container width across all tabs to prevent horizontal jump */}
      <div className="mx-auto w-full max-w-6xl flex-1 p-4 lg:p-6">
        {loadError ? (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {t.has("detail.loadError")
                  ? t("detail.loadError", { error: loadError })
                  : `脆弱性の詳細を読み込めませんでした：${loadError}`}
              </span>
              <Button variant="outline" size="sm" onClick={load}>
                {t.has("common.retry") ? t("common.retry") : "再試行"}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        <TabsContent value="defense" className="mt-0">
          <FindingDefensePanel
            key={id}
            findingId={id}
            readOnly={finding.inherited}
            onOpenRetest={() => handleTabChange("overview")}
          />
        </TabsContent>

        <TabsContent value="investigation" className="mt-0">
          <FindingInvestigationPanel
            key={id}
            findingId={id}
            readOnly={finding.inherited}
            onOpenDefense={() => handleTabChange("defense")}
          />
        </TabsContent>

        {/* Overview: left (Primary Evidence + Retest + Analysis Summary/Report) / right (Status panel) */}
        <TabsContent value="overview" className="mt-0">
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
              {/* Primary evidence: PoC / raw artifact */}
              <Card className="border-l-2 border-l-[var(--tone-green)]">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <ShieldCheckIcon className="size-4 text-[var(--tone-green)]" aria-hidden="true" />
                    {t("detail.evidence")}
                  </CardTitle>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold",
                      toneClasses.green,
                    )}
                  >
                    <span className={cn("size-1.5 shrink-0", toneDot.green)} aria-hidden="true" />
                    {primaryEvidenceBadge}
                  </span>
                </CardHeader>
                <CardContent>
                  {finding.evidence ? (
                    <pre className="border-border bg-secondary max-h-[46vh] overflow-auto rounded-[6px] border px-3 py-2 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                      {finding.evidence}
                    </pre>
                  ) : (
                    <p className="text-muted-foreground text-sm">{t("detail.evidenceEmpty")}</p>
                  )}
                </CardContent>
              </Card>

              {/* Primary evidence: immutable bound HTTP traffic snapshots */}
              <FindingTrafficPanel
                key={id}
                findingId={id}
                contextTask={contextTaskId || undefined}
                readOnly={finding.inherited}
                onChanged={load}
              />

              {/* Retest workflow (sole Primary CTA on Overview tab) */}
              <FindingRetestPanel
                key={id}
                findingId={id}
                findingName={title}
                readOnly={finding.inherited}
                onCompleted={load}
              />

              {/* AI / Analytical summary */}
              <Card className="border-l-2 border-l-[var(--tone-blue)]">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <CpuIcon className="size-4 text-[var(--tone-blue)]" aria-hidden="true" />
                    {t("detail.summary")}
                  </CardTitle>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold",
                      toneClasses.blue,
                    )}
                  >
                    <span className={cn("size-1.5 shrink-0", toneDot.blue)} aria-hidden="true" />
                    {aiAnalysisBadge}
                  </span>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                    {finding.summary || t("detail.summaryEmpty")}
                  </p>
                </CardContent>
              </Card>

              {/* Detailed Markdown report — amber rail when stale */}
              <Card
                className={
                  finding.report_stale
                    ? "border-l-2 border-l-[var(--tone-amber)]"
                    : "border-l-2 border-l-[var(--tone-blue)]"
                }
              >
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-sm">{t("table.detailReport")}</CardTitle>
                    {finding.report_stale ? (
                      <StatusBadge domain="freshness" value="stale" label={reportStaleBadge} dot />
                    ) : (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold",
                          toneClasses.blue,
                        )}
                      >
                        <span className={cn("size-1.5 shrink-0", toneDot.blue)} aria-hidden="true" />
                        {aiAnalysisBadge}
                      </span>
                    )}
                  </div>
                  {finding.report ? (
                    <CopyButton text={finding.report} successMessage={t("table.reportCopied")} />
                  ) : null}
                </CardHeader>
                <CardContent className="space-y-3">
                  {finding.report_stale ? (
                    <Alert className="border-l-2 border-l-[var(--tone-amber)]">
                      <AlertDescription>{t("detail.reportStale")}</AlertDescription>
                    </Alert>
                  ) : null}
                  {finding.report ? (
                    <div className="min-w-0 [&_pre]:font-mono [&_pre]:[overflow-wrap:anywhere] [&_pre]:whitespace-pre-wrap">
                      <Markdown text={finding.report} />
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm">{t("table.reportEmpty")}</p>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right column: status & metadata */}
            <Card className="h-fit lg:sticky lg:top-24">
              <CardHeader>
                <CardTitle className="text-sm">{t("detail.statusTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="divide-border divide-y">
                <FieldRow label={t("detail.fieldId")}>
                  <code className="bg-secondary text-muted-foreground border-border rounded-[4px] border px-1.5 py-0.5 font-mono text-xs tabular-nums">
                    #{finding.id}
                  </code>
                </FieldRow>

                <FieldRow label={t("detail.fieldSeverity")}>
                  {finding.inherited ? (
                    <StatusBadge domain="severity" value={finding.severity} dot />
                  ) : (
                    <Select value={finding.severity} onValueChange={(v) => void changeSeverity(v as Severity)}>
                      <SelectTrigger
                        size="sm"
                        aria-label={t("detail.fieldSeverity")}
                        className="h-7 w-auto border-transparent px-1 shadow-none"
                      >
                        <StatusBadge domain="severity" value={finding.severity} dot />
                      </SelectTrigger>
                      <SelectContent position="popper" align="end">
                        <SelectGroup>
                          {SEVERITIES.map((sv) => (
                            <SelectItem key={sv} value={sv}>
                              {tStatus(`severity.${sv}`)}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  )}
                </FieldRow>

                <FieldRow label={t("detail.fieldStatus")}>
                  {finding.inherited ? (
                    <StatusBadge domain="finding" value={finding.status} dot />
                  ) : (
                    <Select value={finding.status} onValueChange={(v) => void changeStatus(v as FindingStatus)}>
                      <SelectTrigger
                        size="sm"
                        aria-label={t("detail.fieldStatus")}
                        className="h-7 w-auto border-transparent px-1 shadow-none"
                      >
                        <StatusBadge domain="finding" value={finding.status} dot />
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
                  )}
                </FieldRow>

                <FieldRow label={t("detail.fieldType")}>
                  {finding.vulnclass ? (
                    <code className="bg-secondary border-border rounded-[4px] border px-1.5 py-0.5 font-mono text-xs [overflow-wrap:anywhere]">
                      {finding.vulnclass}
                    </code>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </FieldRow>

                <FieldRow label={t("detail.fieldAssets")}>
                  {finding.assets && finding.assets.length > 0 ? (
                    <div className="flex flex-wrap justify-end gap-1">
                      {finding.assets.map((a) => (
                        <code
                          key={a.id}
                          className="bg-secondary border-border max-w-[16rem] truncate rounded-[4px] border px-1.5 py-0.5 font-mono text-xs"
                          title={`${a.type} · ${a.label}`}
                        >
                          {a.label}
                        </code>
                      ))}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </FieldRow>

                <FieldRow label={t("detail.fieldTask")}>
                  {finding.task_id ? (
                    <Link
                      href={`/function/tasks/detail?id=${finding.task_id}`}
                      className="text-primary inline-flex max-w-[16rem] items-center gap-1 hover:underline"
                      title={finding.task_description}
                    >
                      <span className="truncate">{(finding.task_description ?? "") || `#${finding.task_id}`}</span>
                      <ArrowUpRightIcon className="size-3 shrink-0" aria-hidden="true" />
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">{t("detail.taskDeleted")}</span>
                  )}
                </FieldRow>

                <FieldRow label={t("detail.fieldTime")}>
                  <span className="font-mono text-xs tabular-nums">{fmtDateTime(finding.ts)}</span>
                </FieldRow>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="lineage" className="mt-0">
          <FindingLineageView findingId={finding.id} />
        </TabsContent>
      </div>
    </Tabs>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function FindingDetailPage() {
  return (
    <React.Suspense fallback={null}>
      <FindingDetailInner />
    </React.Suspense>
  );
}
