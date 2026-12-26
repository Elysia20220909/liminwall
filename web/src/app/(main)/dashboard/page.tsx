"use client";

import * as React from "react";

import Link from "next/link";

import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  FileSearchIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  TargetIcon,
  WorkflowIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { OFFENSIVE } from "@/config/app-config";
import { DATE_LOCALE } from "@/i18n/config";
import { type AegisOverview, aegisApi, type DefensiveCaseSummary, defensiveApi } from "@/lib/defensive-api";

// 防御を中心にした並び（RFC 0001）。調査で検知を確かめ、ルールを改善し、攻撃シミュレーションで
// その防御を検証する。カード・開始の入口は、すべてこの順に並べる。
const ALL_STEPS = ["defend", "improve", "attack"] as const;
type FlowStep = (typeof ALL_STEPS)[number];
// 防御専用のビルド（RFC 0003）には、攻撃シミュレーションの入口を出さない。
const DEFENSE_FIRST_FLOW: readonly FlowStep[] = OFFENSIVE ? ALL_STEPS : ALL_STEPS.filter((step) => step !== "attack");

// 「どこから始めますか」の入口。キーは overview.start.* / overview.startHint.* の文言と対応する。
const START_LINKS: Record<FlowStep, { href: string; icon: typeof TargetIcon }> = {
  defend: { href: "/defensive/?new=1", icon: FileSearchIcon },
  improve: { href: "/closed-loop/", icon: WorkflowIcon },
  attack: { href: "/function/tasks/", icon: TargetIcon },
};

const CASE_SKELETON_IDS = ["case-skeleton-1", "case-skeleton-2", "case-skeleton-3"] as const;

type OverviewSnapshot = {
  defensive?: Partial<AegisOverview["defensive"]>;
  closed_loop?: Partial<AegisOverview["closed_loop"]>;
  offensive?: Partial<AegisOverview["offensive"]>;
  generated_at?: string;
};

interface AreaCardItem {
  id: "defensive" | "closedLoop" | "offensive";
  href: string;
  icon: typeof TargetIcon;
  color: string;
  count: number | undefined;
  metric: "cases" | "cycles" | "tasks";
  help: string;
  secondary: string;
  actionLabel: string;
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function formatTimestamp(value?: string): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(DATE_LOCALE);
}

export default function DashboardPage() {
  const t = useTranslations("Aegis");
  const [data, setData] = React.useState<OverviewSnapshot | null>(null);
  const [cases, setCases] = React.useState<DefensiveCaseSummary[]>([]);
  const [error, setError] = React.useState("");
  const [caseError, setCaseError] = React.useState("");
  const [loading, setLoading] = React.useState(true);

  const tOr = React.useCallback(
    (primaryKey: string, fallbackKey: string) => (t.has(primaryKey) ? t(primaryKey) : t(fallbackKey)),
    [t],
  );

  const refresh = React.useCallback(async () => {
    setLoading(true);
    const results = await Promise.allSettled([aegisApi.overview(), defensiveApi.list()]);
    if (results[0].status === "fulfilled") {
      setData(results[0].value);
      setError("");
    } else {
      setError(errorMessage(results[0].reason));
    }
    if (results[1].status === "fulfilled") {
      setCases(results[1].value.cases ?? []);
      setCaseError("");
    } else {
      setCaseError(errorMessage(results[1].reason));
    }
    setLoading(false);
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  // 領域ごとのカードは DEFENSE_FIRST_FLOW に含まれる領域だけ評価し、Defense-Only で未返却の項目に触れない。
  const areas: AreaCardItem[] = DEFENSE_FIRST_FLOW.map((step) => {
    if (step === "defend") {
      const defensive = data?.defensive;
      return {
        id: "defensive",
        href: "/defensive/",
        icon: ShieldCheckIcon,
        color: "text-[var(--accent-brand)]",
        count: defensive?.cases,
        metric: "cases",
        help: t("overview.help.defensive"),
        secondary: defensive
          ? t("overview.defensiveCounts", {
              active: defensive.active_runs ?? 0,
              sources: defensive.sources ?? 0,
            })
          : "",
        actionLabel: tOr("overview.openDefensive", "open"),
      };
    }
    if (step === "improve") {
      const closedLoop = data?.closed_loop;
      return {
        id: "closedLoop",
        href: "/closed-loop/",
        icon: WorkflowIcon,
        color: "text-foreground",
        count: closedLoop?.cycles,
        metric: "cycles",
        help: OFFENSIVE
          ? t("overview.help.closedLoop")
          : tOr("overview.help.closedLoopDefenseOnly", "overview.help.closedLoop"),
        secondary: t("overview.loopCounts"),
        actionLabel: tOr("overview.openClosedLoop", "open"),
      };
    }
    const offensive = data?.offensive;
    return {
      id: "offensive",
      href: "/offensive/",
      icon: TargetIcon,
      color: "text-[var(--ice-black)]",
      count: offensive?.tasks,
      metric: "tasks",
      help: t("overview.help.offensive"),
      secondary: offensive
        ? t("overview.offensiveCounts", {
            active: offensive.active_tasks ?? 0,
            findings: offensive.findings ?? 0,
            assets: offensive.assets ?? 0,
          })
        : "",
      actionLabel: tOr("overview.openOffensive", "open"),
    };
  });

  const descriptionText = OFFENSIVE
    ? t("overview.description")
    : tOr("overview.descriptionDefenseOnly", "overview.description");
  const recentHelpText = OFFENSIVE
    ? t("overview.recentHelp")
    : tOr("overview.recentHelpDefenseOnly", "overview.recentHelp");
  const metricsBoundaryText = OFFENSIVE
    ? t("overview.metricsBoundary")
    : tOr("overview.metricsBoundaryDefenseOnly", "overview.metricsBoundary");
  const buildBoundaryLabel = OFFENSIVE ? "FULL BUILD · RFC 0004" : "DEFENSE-ONLY · RFC 0003";
  const showCaseSkeleton = loading && cases.length === 0;
  const showCaseEmpty = !loading && !caseError && cases.length === 0;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">{t("overview.title")}</h1>
          <p className="text-muted-foreground max-w-3xl text-sm leading-relaxed [overflow-wrap:anywhere]">
            {descriptionText}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={loading}>
            <RefreshCwIcon aria-hidden="true" className={loading ? "animate-spin" : ""} />
            {t("refresh")}
          </Button>
          <Button size="sm" asChild>
            <Link prefetch={false} href="/defensive/?new=1">
              <FileSearchIcon aria-hidden="true" />
              {tOr("overview.startInvestigation", "defensive.newCase")}
            </Link>
          </Button>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className={`grid gap-4 ${OFFENSIVE ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
        {areas.map((area) => (
          <Card key={area.id}>
            <CardHeader>
              <div className="flex items-center gap-2">
                <area.icon aria-hidden="true" className={`size-4 shrink-0 ${area.color}`} />
                <CardTitle className="min-w-0 [overflow-wrap:anywhere]">{t(`overview.area.${area.id}`)}</CardTitle>
              </div>
              <CardDescription className="min-h-10 leading-relaxed [overflow-wrap:anywhere]">
                {area.help}
              </CardDescription>
            </CardHeader>
            <CardContent className="mt-auto space-y-4">
              <div className="flex items-baseline gap-2">
                {loading && !data ? (
                  <Skeleton className="h-9 w-14" />
                ) : (
                  <span className="font-mono text-3xl font-semibold tabular-nums">{area.count ?? "—"}</span>
                )}
                <span className="text-muted-foreground text-sm">{t(`overview.metric.${area.metric}`)}</span>
              </div>
              <p className="text-muted-foreground min-h-8 text-xs leading-relaxed [overflow-wrap:anywhere] tabular-nums">
                {area.secondary}
              </p>
              <Button asChild className="w-full" variant="outline">
                <Link prefetch={false} href={area.href}>
                  {area.actionLabel}
                  <ArrowUpRightIcon aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr] lg:items-start">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-base">{t("overview.recentCases")}</CardTitle>
              <CardDescription className="[overflow-wrap:anywhere]">{recentHelpText}</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link prefetch={false} href="/defensive/">
                {t("all")}
                <ArrowRightIcon aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {caseError ? (
              <Alert variant="destructive">
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{caseError}</span>
                  <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={loading}>
                    {tOr("retry", "refresh")}
                  </Button>
                </AlertDescription>
              </Alert>
            ) : null}

            {showCaseSkeleton ? (
              <div
                role="status"
                aria-label={t("loading")}
                className="border-border divide-border -mx-4 -mb-4 divide-y border-t"
              >
                <span className="sr-only">{t("loading")}</span>
                {CASE_SKELETON_IDS.map((id) => (
                  <div key={id} className="space-y-2 px-4 py-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <Skeleton className="h-4 w-44" />
                      <Skeleton className="h-3.5 w-28" />
                    </div>
                    <Skeleton className="h-3.5 w-full" />
                  </div>
                ))}
              </div>
            ) : null}

            {showCaseEmpty ? (
              <div className="border-input bg-background rounded-[6px] border border-dashed p-6 text-center">
                <FileSearchIcon aria-hidden="true" className="text-muted-foreground mx-auto mb-3 size-6" />
                <p className="text-muted-foreground text-sm [overflow-wrap:anywhere]">{t("overview.emptyCases")}</p>
                <Button className="mt-4" size="sm" variant="outline" asChild>
                  <Link prefetch={false} href="/defensive/?new=1">
                    {t("defensive.newCase")}
                  </Link>
                </Button>
              </div>
            ) : null}

            {cases.length > 0 ? (
              <div className="border-border divide-border -mx-4 -mb-4 divide-y border-t">
                {cases.slice(0, 4).map((item) => (
                  <Link
                    key={item.id}
                    prefetch={false}
                    href={`/defensive/?case=${encodeURIComponent(item.id)}`}
                    className="hover:bg-secondary focus-visible:ring-ring block space-y-1.5 px-4 py-3.5 transition-colors duration-[120ms] outline-none focus-visible:ring-2 focus-visible:ring-inset"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{item.title}</span>
                      <span className="text-muted-foreground shrink-0 font-mono text-xs tabular-nums">
                        {item.source_kind === "splunk" ? "Splunk" : t("defensive.file")}
                        {" · "}
                        {formatTimestamp(item.created_at)}
                      </span>
                    </div>
                    <p className="text-muted-foreground line-clamp-2 min-w-0 text-sm [overflow-wrap:anywhere]">
                      {item.summary}
                    </p>
                  </Link>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("overview.startTitle")}</CardTitle>
            <CardDescription className="[overflow-wrap:anywhere]">{t("overview.startHelp")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="border-border divide-border -mx-4 -mb-4 divide-y border-t">
              {DEFENSE_FIRST_FLOW.map((key) => ({ key, ...START_LINKS[key] })).map((item) => (
                <Link
                  key={item.key}
                  prefetch={false}
                  href={item.href}
                  className="hover:bg-secondary focus-visible:ring-ring flex items-center gap-3 px-4 py-3.5 transition-colors duration-[120ms] outline-none focus-visible:ring-2 focus-visible:ring-inset"
                >
                  <item.icon aria-hidden="true" className="text-muted-foreground size-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium [overflow-wrap:anywhere]">{t(`overview.start.${item.key}`)}</p>
                    <p className="text-muted-foreground mt-1 text-xs [overflow-wrap:anywhere]">
                      {t(`overview.startHint.${item.key}`)}
                    </p>
                  </div>
                  <ArrowRightIcon aria-hidden="true" className="text-muted-foreground ml-auto size-4 shrink-0" />
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <section aria-label={buildBoundaryLabel} className="border-border bg-card overflow-hidden rounded-[8px] border">
        <div className="lw-spec-bar">
          <span className="text-foreground font-semibold tabular-nums">{buildBoundaryLabel}</span>
          {data?.generated_at ? (
            <span className="tabular-nums">{t("overview.generated", { at: formatTimestamp(data.generated_at) })}</span>
          ) : null}
        </div>
        <p className="text-muted-foreground px-4 py-3 text-xs leading-relaxed [overflow-wrap:anywhere]">
          {metricsBoundaryText}
        </p>
      </section>
    </div>
  );
}
