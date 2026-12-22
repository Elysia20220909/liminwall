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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { OFFENSIVE } from "@/config/app-config";
import { type AegisOverview, aegisApi, type DefensiveCaseSummary, defensiveApi } from "@/lib/defensive-api";

// 防御を中心にした並び（RFC 0001）。調査で検知を確かめ、ルールを改善し、攻撃シミュレーションで
// その防御を検証する。カード・流れの図・開始の入口は、すべてこの順に並べる。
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

export default function DashboardPage() {
  const t = useTranslations("Aegis");
  const [data, setData] = React.useState<AegisOverview | null>(null);
  const [cases, setCases] = React.useState<DefensiveCaseSummary[]>([]);
  const [error, setError] = React.useState("");
  const [caseError, setCaseError] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const refresh = React.useCallback(async () => {
    setLoading(true);
    const results = await Promise.allSettled([aegisApi.overview(), defensiveApi.list()]);
    if (results[0].status === "fulfilled") {
      setData(results[0].value);
      setError("");
    } else setError((results[0].reason as Error).message);
    if (results[1].status === "fulfilled") {
      setCases(results[1].value.cases ?? []);
      setCaseError("");
    } else setCaseError((results[1].reason as Error).message);
    setLoading(false);
  }, []);
  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  // 領域ごとのカード。id は overview.area.* / overview.help.* の文言のキー。
  const areaByStep: Record<
    FlowStep,
    {
      id: string;
      href: string;
      icon: typeof TargetIcon;
      color: string;
      count: number | undefined;
      metric: string;
      secondary: string;
    }
  > = {
    defend: {
      id: "defensive",
      href: "/defensive/",
      icon: ShieldCheckIcon,
      color: "text-[var(--accent-brand)]",
      count: data?.defensive.cases,
      metric: "cases",
      secondary: data
        ? t("overview.defensiveCounts", { active: data.defensive.active_runs, sources: data.defensive.sources })
        : "",
    },
    improve: {
      id: "closedLoop",
      href: "/closed-loop/",
      icon: WorkflowIcon,
      color: "text-foreground",
      count: data?.closed_loop.cycles,
      metric: "cycles",
      secondary: t("overview.loopCounts"),
    },
    attack: {
      id: "offensive",
      href: "/offensive/",
      icon: TargetIcon,
      color: "text-[var(--ice-black)]",
      count: data?.offensive.tasks,
      metric: "tasks",
      secondary: data
        ? t("overview.offensiveCounts", {
            active: data.offensive.active_tasks,
            findings: data.offensive.findings,
            assets: data.offensive.assets,
          })
        : "",
    },
  };
  const areas = DEFENSE_FIRST_FLOW.map((step) => areaByStep[step]);
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Badge variant="outline">AegisLoop</Badge>
          <h1 className="text-2xl font-semibold tracking-tight">{t("overview.title")}</h1>
          <p className="text-muted-foreground max-w-3xl text-sm leading-relaxed">{t("overview.description")}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={loading}>
          <RefreshCwIcon className={loading ? "animate-spin" : ""} />
          {t("refresh")}
        </Button>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className={`grid gap-4 ${OFFENSIVE ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
        {areas.map((area) => (
          <Card
            key={area.id}
            className="relative overflow-hidden border-t-2"
            style={{
              borderTopColor:
                area.id === "defensive"
                  ? "var(--accent-brand)"
                  : area.id === "offensive"
                    ? "var(--ice-black)"
                    : "var(--input)",
            }}
          >
            <CardHeader>
              <div className="flex items-center justify-between">
                <area.icon className={`size-5 ${area.color}`} />
                <Badge variant="secondary">{t(`overview.area.${area.id}`)}</Badge>
              </div>
              <CardTitle className="pt-2">{t(`overview.area.${area.id}`)}</CardTitle>
              <CardDescription className="min-h-10 leading-relaxed">{t(`overview.help.${area.id}`)}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-baseline gap-2">
                {loading && !data ? (
                  <Skeleton className="h-9 w-12" />
                ) : (
                  <span className="font-mono text-3xl font-semibold tabular-nums">{area.count ?? "—"}</span>
                )}
                <span className="text-muted-foreground text-sm">{t(`overview.metric.${area.metric}`)}</span>
              </div>
              <p className="text-muted-foreground min-h-8 text-xs leading-relaxed">{area.secondary}</p>
              <Button asChild className="w-full" variant="outline">
                <Link prefetch={false} href={area.href}>
                  {t("open")}
                  <ArrowUpRightIcon />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div className="space-y-1.5">
              <CardTitle className="text-base">{t("overview.recentCases")}</CardTitle>
              <CardDescription>{t("overview.recentHelp")}</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link prefetch={false} href="/defensive/">
                {t("all")}
                <ArrowRightIcon />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {caseError ? (
              <Alert variant="destructive">
                <AlertDescription>{caseError}</AlertDescription>
              </Alert>
            ) : null}
            {!cases.length && !caseError ? (
              <div className="border-input bg-background rounded-[6px] border border-dashed p-6 text-center">
                <FileSearchIcon className="text-muted-foreground mx-auto mb-3 size-6" />
                <p className="text-muted-foreground text-sm">{loading ? t("loading") : t("overview.emptyCases")}</p>
                <Button className="mt-4" size="sm" asChild>
                  <Link prefetch={false} href="/defensive/?new=1">{t("defensive.newCase")}</Link>
                </Button>
              </div>
            ) : (
              cases.slice(0, 4).map((item) => (
                <Link
                  key={item.id}
                  prefetch={false}
                  href={`/defensive/?case=${encodeURIComponent(item.id)}`}
                  className="border-border bg-background hover:border-input hover:bg-secondary block space-y-2 rounded-[6px] border p-4 transition-colors duration-[120ms]"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{item.title}</span>
                    <Badge variant="outline">{item.source_kind === "splunk" ? "Splunk" : t("defensive.file")}</Badge>
                    <span className="text-muted-foreground ml-auto text-xs">
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-muted-foreground line-clamp-2 text-sm">{item.summary}</p>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("overview.startTitle")}</CardTitle>
            <CardDescription>{t("overview.startHelp")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {DEFENSE_FIRST_FLOW.map((key) => ({ key, ...START_LINKS[key] })).map((item) => (
              <Link
                key={item.key}
                prefetch={false}
                href={item.href}
                className="border-border bg-background hover:border-input hover:bg-secondary flex items-center gap-3 rounded-[6px] border p-4 transition-colors duration-[120ms]"
              >
                <item.icon className="text-muted-foreground size-5 shrink-0" />
                <div>
                  <p className="text-sm font-medium">{t(`overview.start.${item.key}`)}</p>
                  <p className="text-muted-foreground mt-1 text-xs">{t(`overview.startHint.${item.key}`)}</p>
                </div>
                <ArrowRightIcon className="ml-auto size-4 shrink-0" />
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
      <Card className="overflow-hidden pt-0">
        <div className="lw-spec-bar">
          <span className="text-foreground font-semibold">{"AEGISLOOP // DEFENSE-FIRST WORKFLOW"}</span>
          <span>{OFFENSIVE ? "DEFENSE + FULL VERIFICATION" : "DEFENSE-ONLY · RFC 0003"}</span>
        </div>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <WorkflowIcon className="size-4 text-[var(--accent-brand)]" />
            {t("overview.flowTitle")}
          </CardTitle>
          <CardDescription>{t("overview.flowHelp")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div
            className={`grid items-center gap-3 ${OFFENSIVE ? "md:grid-cols-[1fr_auto_1fr_auto_1fr]" : "md:grid-cols-[1fr_auto_1fr]"}`}
          >
            {DEFENSE_FIRST_FLOW.map((step, i) => (
              <React.Fragment key={step}>
                {i ? <ArrowRightIcon className="text-muted-foreground hidden size-4 md:block" /> : null}
                <div className="border-border bg-background rounded-[6px] border p-4">
                  <span className="font-mono text-[11px] font-semibold text-[var(--accent-brand)] tabular-nums">
                    STEP 0{i + 1}
                  </span>
                  <p className="mt-1 text-sm font-medium">{t(`overview.flow.${step}`)}</p>
                </div>
              </React.Fragment>
            ))}
          </div>
          <p className="text-muted-foreground mt-4 text-xs leading-relaxed">{t("overview.metricsBoundary")}</p>
        </CardContent>
      </Card>
      {data ? (
        <p className="text-muted-foreground text-right text-xs">
          {t("overview.generated", { at: new Date(data.generated_at).toLocaleString() })}
        </p>
      ) : null}
    </div>
  );
}
