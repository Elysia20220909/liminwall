"use client";

import type * as React from "react";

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
  dailyTokenData: DailyTokenPoint[];
  dailyTrendConfig: ChartConfig;
}) {
  const t = useTranslations("dashboard");
  return (
      <Card className="p-4">
        {/* Header */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <ZapIcon className="text-muted-foreground size-3.5" />
            {t("tokenConsumption")}
            {/* 数据源开关：旧版=activity 统计（含历史任务），新版=llm_usage 计量账本（更准，仅覆盖启用后） */}
            <div className="bg-muted/30 ml-1 flex gap-0.5 rounded-md border p-0.5">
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
                    "rounded px-2 py-0.5 text-[9px] font-medium transition-colors",
                    tokenVersion === v
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-muted-foreground text-[10px] font-normal">
              {tokenVersion === "new" ? t("srcNew") : t("srcOld")}
            </span>
          </div>
          {/* Profile tabs */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setTokenTab("all")}
              className={cn(
                "rounded-md px-2.5 py-1 text-[10px] font-medium transition-colors",
                tokenTab === "all"
                  ? "bg-foreground text-background"
                  : "bg-muted/30 text-muted-foreground hover:text-foreground",
              )}
            >
              {t("all")}
            </button>
            {llmProfiles.map((p) => {
              const key = Number(p.id);
              const hasData = tokenByProfile.has(key) || (p.is_default && tokenByProfile.has(defaultProfileId));
              const resolvedKey = tokenByProfile.has(key) ? key : p.is_default ? defaultProfileId : key;
              return (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setTokenTab(resolvedKey)}
                  className={cn(
                    "flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-medium transition-colors",
                    tokenTab === resolvedKey
                      ? "bg-foreground text-background"
                      : "bg-muted/30 text-muted-foreground hover:text-foreground",
                    !hasData && "border-border border border-dashed",
                  )}
                >
                  {p.name}
                  {p.is_default && (
                    <span
                      className={cn(
                        "rounded px-1 py-0 text-[8px]",
                        tokenTab === resolvedKey
                          ? "bg-background/20 text-background"
                          : "bg-card border border-[var(--tone-green)]/40 text-[var(--tone-green)]",
                      )}
                    >
                      {t("default")}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body: metrics left + bar chart right */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_1fr]">
          {/* Left: key metrics */}
          <div className="flex flex-col gap-4">
            {/* Total */}
            <div>
              <div className="text-muted-foreground text-[10px]">{t("totalInOut")}</div>
              <div className="mt-0.5 text-3xl font-bold tracking-tight tabular-nums">
                {fmtTokens(displayedTokens.input + displayedTokens.output) || "—"}
              </div>
              <div className="text-muted-foreground mt-0.5 text-[10px]">
                {t("taskCount", { count: displayedTokens.taskCount })}
              </div>
            </div>

            {/* Per-type bars */}
            <div className="space-y-3">
              {(() => {
                // input 已含缓存；拆成不重叠三段：未命中输入 + 缓存命中 + 输出 = 总量。
                const total = displayedTokens.input + displayedTokens.output;
                return [
                  {
                    label: t("inputUncached"),
                    value: displayedTokens.input - displayedTokens.cacheRead,
                    barColor: dailyTrendConfig.input.color!,
                    text: "text-[var(--tone-blue)]",
                  },
                  {
                    label: t("cacheHit"),
                    value: displayedTokens.cacheRead,
                    barColor: dailyTrendConfig.cacheRead.color!,
                    text: "text-[var(--tone-green)]",
                  },
                  {
                    label: t("output"),
                    value: displayedTokens.output,
                    barColor: dailyTrendConfig.output.color!,
                    text: "text-[var(--tone-purple)]",
                  },
                ].map(({ label, value, barColor, text }) => {
                  const pct = total > 0 ? (value / total) * 100 : 0;
                  return (
                    <div key={label}>
                      <div className="mb-1 flex items-center justify-between text-[10px]">
                        <span className="text-muted-foreground">{label}</span>
                        <span className={cn("font-mono font-semibold tabular-nums", text)}>{fmtTokens(value)}</span>
                      </div>
                      <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                        <div
                          className="h-full rounded-full transition-all duration-[160ms]"
                          style={{ width: `${pct}%`, background: barColor }}
                        />
                      </div>
                    </div>
                  );
                });
              })()}
            </div>

            {/* Cache hit rate */}
            {(() => {
              // input 已含缓存 → 命中率 = 缓存命中 / 总输入。
              const denominator = displayedTokens.input;
              const hitPct = denominator > 0 ? Math.round((displayedTokens.cacheRead / denominator) * 100) : 0;
              return (
                <div className="bg-muted/20 flex items-center justify-between rounded-lg border px-3 py-2 text-[10px]">
                  <span className="text-muted-foreground">{t("cacheHitRate")}</span>
                  <span
                    className={cn(
                      "font-semibold tabular-nums",
                      hitPct > 50 ? "text-[var(--tone-green)]" : "text-[var(--tone-amber)]",
                    )}
                  >
                    {hitPct}%
                  </span>
                </div>
              );
            })()}
          </div>

          {/* Right: daily bar chart */}
          <div className="flex min-h-0 flex-col">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-muted-foreground flex gap-3 text-[9px]">
                {(["input", "output", "cacheRead"] as const).map((k) => (
                  <span key={k} className="flex items-center gap-1">
                    <span
                      className="inline-block size-2 rounded-sm"
                      style={{ background: dailyTrendConfig[k].color }}
                    />
                    {dailyTrendConfig[k].label}
                  </span>
                ))}
              </div>
              <div className="bg-muted/30 flex gap-0.5 rounded-md border p-0.5">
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
                      "rounded px-2.5 py-0.5 text-[9px] font-medium transition-colors",
                      tokenDays === days
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {dailyTokenData.length === 0 ? (
              <div
                className="bg-muted/10 text-muted-foreground flex flex-1 items-center justify-center rounded-lg border text-xs"
                style={{ minHeight: 180 }}
              >
                {t("noData")}
              </div>
            ) : (
              <ChartContainer config={dailyTrendConfig} className="h-[200px] w-full">
                <BarChart data={dailyTokenData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} maxBarSize={40}>
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 10 }}
                    tickMargin={6}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tickFormatter={(v) => fmtTokens(Number(v))}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 10 }}
                    width={44}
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
                  <Bar dataKey="input" stackId="1" fill="var(--color-input)" radius={[0, 0, 0, 0]} />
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
