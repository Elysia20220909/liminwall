"use client";

import * as React from "react";

import { ZapIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { Card } from "@/components/ui/card";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { LLMProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

import { type DailyTokenPoint, fmtTokens, type TokenBucket } from "./offensive-helpers";

export function OffensiveTokenCard({
  tokenVersion,
  setTokenVersion,
  tokenTab,
  setTokenTab,
  tokenDays,
  setTokenDays,
  llmProfiles,
  tokenByProfile,
  defaultProfileId,
  displayedTokens,
  tokenDataLoaded,
  dailyTokenData,
  dailyTrendConfig,
}: {
  tokenVersion: "old" | "new";
  setTokenVersion: React.Dispatch<React.SetStateAction<"old" | "new">>;
  tokenTab: number | null | "all";
  setTokenTab: React.Dispatch<React.SetStateAction<number | null | "all">>;
  tokenDays: 7 | 30 | 90 | 180 | 365;
  setTokenDays: React.Dispatch<React.SetStateAction<7 | 30 | 90 | 180 | 365>>;
  llmProfiles: LLMProfile[];
  tokenByProfile: Map<number | null, TokenBucket>;
  defaultProfileId: number | null;
  displayedTokens: TokenBucket;
  tokenDataLoaded: boolean;
  dailyTokenData: DailyTokenPoint[];
  dailyTrendConfig: ChartConfig;
}) {
  const t = useTranslations("dashboard");

  // input にはキャッシュ読み取り分が含まれるため、積み上げ棒グラフでは未ヒット分を分離して二重計上を防ぐ。
  const chartData = React.useMemo(
    () =>
      dailyTokenData.map((d) => ({
        date: d.date,
        uncachedInput: Math.max(0, d.input - d.cacheRead),
        output: d.output,
        cacheRead: d.cacheRead,
      })),
    [dailyTokenData],
  );

  const totalTokens = displayedTokens.input + displayedTokens.output;
  const uncachedInputTotal = Math.max(0, displayedTokens.input - displayedTokens.cacheRead);
  const hitPct =
    displayedTokens.input > 0 ? Math.round((displayedTokens.cacheRead / displayedTokens.input) * 100) : null;

  return (
    <Card className="p-4">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="inline-flex items-center gap-1.5">
            <ZapIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
            {t("tokenConsumption")}
          </span>
          <div className="border-border bg-secondary flex gap-0.5 rounded-[6px] border p-0.5">
            {(
              [
                { v: "old", label: t("verOld") },
                { v: "new", label: t("verNew") },
              ] as const
            ).map(({ v, label }) => (
              <button
                type="button"
                key={v}
                onClick={() => setTokenVersion(v)}
                title={v === "new" ? t("tooltipNew") : t("tooltipOld")}
                className={cn(
                  "rounded-[4px] px-2 py-0.5 text-[11px] font-medium transition-colors duration-[120ms]",
                  tokenVersion === v
                    ? "bg-card text-foreground border-border border"
                    : "text-muted-foreground hover:text-foreground border border-transparent",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-muted-foreground text-[11px] font-normal">
            {tokenVersion === "new" ? t("srcNew") : t("srcOld")}
          </span>
        </div>

        {/* Profile tabs */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setTokenTab("all")}
            className={cn(
              "rounded-[6px] px-2.5 py-1 text-[11px] font-medium transition-colors duration-[120ms]",
              tokenTab === "all"
                ? "bg-foreground text-background"
                : "bg-secondary text-muted-foreground hover:text-foreground",
            )}
          >
            {t("all")}
          </button>
          {llmProfiles.map((p) => {
            const key = Number(p.id);
            const hasData = tokenByProfile.has(key) || (p.is_default && tokenByProfile.has(defaultProfileId));
            const resolvedKey = tokenByProfile.has(key) ? key : p.is_default ? defaultProfileId : key;
            const isSelected = tokenTab === resolvedKey;
            return (
              <button
                type="button"
                key={p.id}
                onClick={() => setTokenTab(resolvedKey)}
                className={cn(
                  "flex max-w-full items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-[11px] font-medium transition-colors duration-[120ms]",
                  isSelected
                    ? "bg-foreground text-background"
                    : "bg-secondary text-muted-foreground hover:text-foreground",
                  !hasData && "border-border border border-dashed",
                )}
              >
                <span className="[overflow-wrap:anywhere]">{p.name}</span>
                {p.is_default ? (
                  <span
                    className={cn(
                      "shrink-0 rounded-[4px] border px-1.5 py-0 font-mono text-[11px]",
                      isSelected
                        ? "border-background bg-background text-foreground"
                        : "border-input bg-card border-l-2 border-l-[var(--tone-green)] text-[var(--tone-green)]",
                    )}
                  >
                    {t("default")}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Body: metrics left + bar chart right */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr]">
        {/* Left: key metrics */}
        <div className="flex min-w-0 flex-col gap-4">
          {/* Total */}
          <div>
            <div className="text-muted-foreground text-xs">{t("totalInOut")}</div>
            <div className="mt-0.5 font-mono text-3xl font-bold tracking-tight tabular-nums">
              {tokenDataLoaded ? fmtTokens(totalTokens) : "—"}
            </div>
            <div className="text-muted-foreground mt-0.5 text-xs tabular-nums">
              {tokenDataLoaded ? t("taskCount", { count: displayedTokens.taskCount }) : "—"}
            </div>
          </div>

          {/* Per-type bars */}
          <div className="space-y-3">
            {[
              {
                label: t("inputUncached"),
                value: uncachedInputTotal,
                barColor: dailyTrendConfig.uncachedInput.color ?? "var(--chart-1)",
                text: "text-[var(--tone-blue)]",
              },
              {
                label: t("cacheHit"),
                value: displayedTokens.cacheRead,
                barColor: dailyTrendConfig.cacheRead.color ?? "var(--tone-green)",
                text: "text-[var(--tone-green)]",
              },
              {
                label: t("output"),
                value: displayedTokens.output,
                barColor: dailyTrendConfig.output.color ?? "var(--tone-violet)",
                text: "text-[var(--tone-violet)]",
              },
            ].map(({ label, value, barColor, text }) => {
              const pct = tokenDataLoaded && totalTokens > 0 ? Math.min(100, (value / totalTokens) * 100) : 0;
              return (
                <div key={label} className="min-w-0">
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground min-w-0 [overflow-wrap:anywhere]">{label}</span>
                    <span className={cn("shrink-0 font-mono font-semibold tabular-nums", text)}>
                      {tokenDataLoaded ? fmtTokens(value) : "—"}
                    </span>
                  </div>
                  <div className="bg-secondary h-1.5 overflow-hidden rounded-full">
                    <div
                      className="h-full rounded-full transition-[width] duration-[160ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                      style={{ width: `${pct}%`, background: barColor }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Cache hit rate */}
          <div className="border-border bg-secondary flex items-center justify-between gap-2 rounded-[6px] border px-3 py-2 text-xs">
            <span className="text-muted-foreground">{t("cacheHitRate")}</span>
            <span
              className={cn(
                "font-mono font-semibold tabular-nums",
                !tokenDataLoaded || hitPct === null
                  ? "text-muted-foreground"
                  : hitPct > 50
                    ? "text-[var(--tone-green)]"
                    : "text-[var(--tone-amber)]",
              )}
            >
              {tokenDataLoaded && hitPct !== null ? `${hitPct}%` : "—"}
            </span>
          </div>
        </div>

        {/* Right: daily bar chart */}
        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-muted-foreground flex flex-wrap gap-3 text-[11px]">
              {(["uncachedInput", "output", "cacheRead"] as const).map((k) => (
                <span key={k} className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="inline-block size-2 shrink-0 rounded-[2px]"
                    style={{ background: dailyTrendConfig[k].color }}
                  />
                  {dailyTrendConfig[k].label}
                </span>
              ))}
            </div>
            <div className="border-border bg-secondary flex flex-wrap gap-0.5 rounded-[6px] border p-0.5">
              {(
                [
                  { days: 7, label: t("range7") },
                  { days: 30, label: t("range30") },
                  { days: 90, label: t("range90") },
                  { days: 180, label: t("range180") },
                  { days: 365, label: t("range365") },
                ] as const
              ).map(({ days, label }) => (
                <button
                  type="button"
                  key={days}
                  onClick={() => setTokenDays(days)}
                  className={cn(
                    "rounded-[4px] px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors duration-[120ms]",
                    tokenDays === days
                      ? "bg-card text-foreground border-border border"
                      : "text-muted-foreground hover:text-foreground border border-transparent",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {chartData.length === 0 ? (
            <div
              className="border-border bg-secondary text-muted-foreground flex flex-1 items-center justify-center rounded-[8px] border text-xs"
              style={{ minHeight: 180 }}
            >
              {t("noData")}
            </div>
          ) : (
            <ChartContainer config={dailyTrendConfig} className="h-[200px] w-full">
              <BarChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} maxBarSize={40}>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11 }}
                  tickMargin={6}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tickFormatter={(v) => fmtTokens(Number(v))}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11 }}
                  width={48}
                />
                <ChartTooltip
                  cursor={false}
                  content={
                    <ChartTooltipContent
                      indicator="line"
                      formatter={(value, name) => (
                        <div className="flex w-full items-center justify-between gap-4">
                          <span>
                            {(dailyTrendConfig as Record<string, { label: string }>)[String(name)]?.label ??
                              String(name)}
                          </span>
                          <span className="font-mono font-semibold tabular-nums">{fmtTokens(Number(value))}</span>
                        </div>
                      )}
                    />
                  }
                />
                <Bar dataKey="uncachedInput" stackId="1" fill="var(--color-uncachedInput)" radius={[0, 0, 0, 0]} />
                <Bar dataKey="output" stackId="1" fill="var(--color-output)" radius={[0, 0, 0, 0]} />
                <Bar dataKey="cacheRead" stackId="1" fill="var(--color-cacheRead)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartContainer>
          )}
        </div>
      </div>
    </Card>
  );
}
