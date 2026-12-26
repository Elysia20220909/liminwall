"use client";

import Link from "next/link";

import {
  ActivityIcon,
  ArrowUpRightIcon,
  BugIcon,
  ClockIcon,
  NetworkIcon,
  ShieldCheckIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { safeInternalHref } from "@/lib/safe-url";
import type {
  Activity,
  Finding,
  InterceptPending,
  LLMProfile,
  Settings,
  Stats,
  Task,
  TrafficExchange,
} from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  ASSET_COLORS,
  kindLabel,
  SectionTitle,
  statusBg,
  statusColor,
  workerBg,
} from "./offensive-helpers";

export function OffensiveBottomRows({
  activity,
  recentActivity,
  recentFindings,
  tasks,
  sortedTasks,
  assetByType,
  assetMax,
  totalAssets,
  traffic,
  trafficByCodes,
  trafficMax,
  recentTraffic,
  stats,
  settings,
  activeProfile,
  pending,
  pendingCount,
  rel,
}: {
  activity: Activity[];
  recentActivity: Activity[];
  recentFindings: Finding[];
  tasks: Task[];
  sortedTasks: Task[];
  assetByType: [string, number][];
  assetMax: number;
  totalAssets: number;
  traffic: TrafficExchange[];
  trafficByCodes: { code: number; n: number }[];
  trafficMax: number;
  recentTraffic: TrafficExchange[];
  stats: Stats | null;
  settings: Settings | null;
  activeProfile: LLMProfile | undefined;
  pending: InterceptPending[];
  pendingCount: number;
  rel: (ts?: string | number) => string;
}) {
  const t = useTranslations("dashboard");
  return (
    <>
      {/* ── Row 3: 活动流 | 发现 ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* 活动流 */}
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <ActivityIcon className="text-muted-foreground size-3.5" />
              {t("activityStream")}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground text-[10px]">
                {t("eventCount", { count: activity.filter((a) => a.kind !== "usage").length })}
              </span>
              <Link
                href="/function/tasks"
                className="text-muted-foreground hover:text-foreground flex items-center gap-0.5 text-[10px]"
              >
                {t("viewTasks")} <ArrowUpRightIcon className="size-3" />
              </Link>
            </div>
          </div>

          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {(["tool_use", "tool_result", "text", "thinking", "result"] as const).map((kind) => {
              const count = activity.filter((a) => a.kind === kind).length;
              if (count === 0) return null;
              return (
                <span key={kind} className="bg-muted/20 text-muted-foreground rounded border px-1.5 py-0.5 text-[9px]">
                  {kind} <strong className="text-foreground font-semibold tabular-nums">{count}</strong>
                </span>
              );
            })}
          </div>

          <div className="divide-y">
            {recentActivity.length === 0 ? (
              <div className="text-muted-foreground py-4 text-center text-xs">{t("noActivity")}</div>
            ) : (
              recentActivity.map((a) => (
                <div key={a.seq} className="flex gap-2.5 py-2">
                  <span
                    className={cn(
                      "shrink-0 self-start rounded border px-1.5 py-0.5 font-mono text-[9px]",
                      workerBg(a.worker),
                    )}
                  >
                    {a.worker}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-medium">{kindLabel(a)}</div>
                    <div className="text-muted-foreground mt-0.5 truncate text-[10px]">{a.summary}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Badge variant="outline" className="text-muted-foreground px-1.5 py-0 text-[9px]">
                      {a.kind}
                    </Badge>
                    <div className="text-muted-foreground mt-0.5 text-[9px] tabular-nums">{rel(a.ts)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* 发现 */}
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <BugIcon className="text-muted-foreground size-3.5" />
              {t("findings")}
            </div>
            <Link
              href="/function/findings"
              className="text-muted-foreground hover:text-foreground flex items-center gap-0.5 text-[10px]"
            >
              {t("all")} <ArrowUpRightIcon className="size-3" />
            </Link>
          </div>

          <div className="divide-y">
            {recentFindings.length === 0 ? (
              <div className="text-muted-foreground py-4 text-center text-xs">{t("noFindings")}</div>
            ) : (
              recentFindings.map((f) => (
                <div key={f.id} className="flex items-start gap-2 py-2">
                  <StatusBadge
                    domain="severity"
                    value={f.severity}
                    className="mt-0.5 shrink-0 px-1.5 py-0 text-[10px]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold">{f.vulnclass}</span>
                      {f.task_description && (
                        <span className="text-muted-foreground truncate text-[10px]">{f.task_description}</span>
                      )}
                    </div>
                    <div className="text-muted-foreground mt-0.5 line-clamp-2 text-[10px] leading-snug">
                      {f.summary}
                    </div>
                  </div>
                  <span className="text-muted-foreground shrink-0 text-[9px] tabular-nums">{rel(f.ts)}</span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* ── Row 4: 任务表格 ── */}
      <Card className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <ClockIcon className="text-muted-foreground size-3.5" />
            {t("tasks")}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-[10px]">{t("taskCount", { count: tasks.length })}</span>
            <Link
              href="/function/tasks"
              className="text-muted-foreground hover:text-foreground flex items-center gap-0.5 text-[10px]"
            >
              {t("all")} <ArrowUpRightIcon className="size-3" />
            </Link>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-xs">
          <thead>
            <tr className="border-b">
              {[
                t("colTask"),
                t("colStatus"),
                t("colEngine"),
                t("colGoalProgress"),
                t("colInFlight"),
                t("colLastActivity"),
              ].map((h) => (
                <th
                  key={h}
                  className="text-muted-foreground px-4 py-2 text-left text-[9px] font-semibold tracking-widest uppercase first:pl-4"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedTasks.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-muted-foreground px-4 py-6 text-center text-xs">
                  {t("noTasks")}
                </td>
              </tr>
            ) : (
              sortedTasks.map((t) => {
                const goalsPct = t.goals_total ? Math.round(((t.goals_met ?? 0) / t.goals_total) * 100) : null;
                return (
                  <tr key={t.id} className="hover:bg-muted/30 border-b transition-colors last:border-0">
                    <td className="max-w-xs px-4 py-3">
                      <Link href={safeInternalHref("/function/tasks/detail", "id", t.id)} className="group flex flex-col">
                        <span className="truncate font-medium group-hover:underline">{t.description}</span>
                        <span className="text-muted-foreground mt-0.5 truncate font-mono text-[10px]">{t.id}</span>
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge domain="task" value={t.status} dot className="px-1.5 py-0 text-[10px]" />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        domain="engine"
                        value={t.engine_mode ?? "idle"}
                        className="px-1.5 py-0 text-[10px]"
                      />
                    </td>
                    <td className="px-4 py-3">
                      {goalsPct !== null ? (
                        <div className="flex items-center gap-2">
                          <Progress value={goalsPct} className="h-1 w-14" />
                          <span className="text-muted-foreground tabular-nums">
                            {t.goals_met ?? 0}/{t.goals_total}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {(t.in_flight ?? 0) > 0 ? (
                        <span className="font-semibold">{t.in_flight}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="text-muted-foreground px-4 py-3 tabular-nums">
                      {rel(t.last_activity_unix ?? t.created_unix)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        </div>
      </Card>

      {/* ── Row 5: 资产分布 | 流量状态码 | 拦截 & 待审批 ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* 资产分布 */}
        <Card className="p-4">
          <SectionTitle icon={NetworkIcon} sub={t("byType")}>
            {t("assetDistribution")}
          </SectionTitle>

          {assetByType.length === 0 ? (
            <div className="text-muted-foreground py-6 text-center text-xs">{t("noAssetData")}</div>
          ) : (
            <div className="flex flex-col gap-2">
              {assetByType.map(([type, count]) => (
                <div key={type} className="flex items-center gap-2 text-xs">
                  <span className="text-muted-foreground w-20 shrink-0 truncate text-right text-[10px]">
                    {t.has(`assetType.${type}`) ? t(`assetType.${type}`) : type}
                  </span>
                  <div className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
                    <div
                      className={cn("h-full rounded-full", ASSET_COLORS[type] ?? "bg-slate-400")}
                      style={{ width: `${(count / assetMax) * 100}%` }}
                    />
                  </div>
                  <span className="w-4 text-right tabular-nums">{count}</span>
                </div>
              ))}
            </div>
          )}

          <div className="text-muted-foreground mt-3 border-t pt-3 text-[10px]">
            {t("totalNodes", { count: totalAssets })}
          </div>
        </Card>

        {/* 流量状态码 */}
        <Card className="p-4">
          <SectionTitle icon={ActivityIcon} sub={t("requestCount", { count: traffic.length })}>
            {t("trafficStatusCodes")}
          </SectionTitle>

          {/* bar chart */}
          {trafficByCodes.length === 0 ? (
            <div className="text-muted-foreground py-6 text-center text-xs">{t("noTrafficData")}</div>
          ) : (
            <>
              <div className="mb-3 flex items-end gap-2" style={{ height: 52 }}>
                {trafficByCodes.map(({ code, n }) => (
                  <div key={code} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-muted-foreground text-[9px] tabular-nums">{n}</span>
                    <div
                      className={cn("min-h-1 w-full rounded-sm", statusBg(code), "opacity-80")}
                      style={{ height: Math.max(4, (n / trafficMax) * 36) }}
                    />
                    <span className={cn("font-mono text-[9px]", statusColor(code))}>{code}</span>
                  </div>
                ))}
              </div>

              <div className="border-t pt-2.5">
                <div className="text-muted-foreground mb-1.5 text-[10px]">{t("recentRequests")}</div>
                <div className="flex flex-col gap-1.5">
                  {recentTraffic.map((e) => (
                    <div key={e.id} className="flex items-center gap-1.5 text-[10px]">
                      <span
                        className={cn(
                          "shrink-0 rounded border px-1 py-0 font-mono text-[9px]",
                          e.method === "GET"
                            ? "bg-card border-[var(--tone-green)]/40 text-[var(--tone-green)]"
                            : "bg-card border-[var(--tone-blue)]/40 text-[var(--tone-blue)]",
                        )}
                      >
                        {e.method}
                      </span>
                      <span className="text-muted-foreground min-w-0 flex-1 truncate">
                        {e.host}
                        {e.url.replace(/^https?:\/\/[^/]+/, "").substring(0, 30)}
                      </span>
                      <span className={cn("shrink-0 font-mono text-[9px]", statusColor(e.status))}>{e.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </Card>

        {/* 系统状态 & 待审批 */}
        <Card className="p-4">
          <SectionTitle icon={ShieldCheckIcon}>{t("systemStatus")}</SectionTitle>

          <div className="flex flex-col gap-2">
            <div className="bg-muted/20 flex items-center justify-between rounded-lg border px-3 py-2">
              <div className="text-muted-foreground text-[10px]">{t("llmConfig")}</div>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px]",
                  stats?.llm_configured
                    ? "bg-card border-[var(--tone-green)]/40 text-[var(--tone-green)]"
                    : "bg-card border-[var(--tone-red)]/40 text-[var(--tone-red)]",
                )}
              >
                {stats?.llm_configured ? t("configured") : t("notConfigured")}
              </Badge>
            </div>

            <div className="bg-muted/20 flex items-center justify-between rounded-lg border px-3 py-2">
              <div className="text-muted-foreground text-[10px]">{t("trafficCapture")}</div>
              <Badge
                variant="outline"
                className={cn(
                  "text-[10px]",
                  settings?.traffic_capture
                    ? "bg-card border-[var(--tone-purple)]/40 text-[var(--tone-purple)]"
                    : "text-muted-foreground",
                )}
              >
                {settings?.traffic_capture ? t("on") : t("off")}
              </Badge>
            </div>

            {activeProfile && (
              <div className="bg-muted/20 flex items-center justify-between rounded-lg border px-3 py-2">
                <div className="text-muted-foreground text-[10px]">{t("activeModel")}</div>
                <span className="font-mono text-[10px]">{activeProfile.model}</span>
              </div>
            )}
          </div>

          {/* pending approvals */}
          {pendingCount > 0 && (
            <div className="mt-3">
              <div className="mb-1.5 text-[10px] font-medium text-[var(--tone-amber)]">
                {t("pendingApprovals", { count: pendingCount })}
              </div>
              <div className="flex flex-col gap-1.5">
                {pending.slice(0, 3).map((p) => (
                  <Link
                    key={p.id}
                    href="/system/intercept/approvals"
                    className="bg-card hover:bg-muted/40 flex items-center justify-between rounded-lg border border-[var(--tone-amber)]/35 px-2.5 py-2 transition-colors duration-[150ms]"
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium">{p.tool_name}</div>
                      <div className="text-muted-foreground text-[9px]">{p.agent_name}</div>
                    </div>
                    <ArrowUpRightIcon className="size-3 shrink-0 text-[var(--tone-amber)]" />
                  </Link>
                ))}
                {pendingCount > 3 && (
                  <Link
                    href="/system/intercept/approvals"
                    className="text-muted-foreground hover:text-foreground text-center text-[10px]"
                  >
                    {t("morePending", { count: pendingCount - 3 })}
                  </Link>
                )}
              </div>
            </div>
          )}

          {pendingCount === 0 && (
            <div className="bg-muted/10 text-muted-foreground mt-3 rounded-lg border px-3 py-3 text-center text-[10px]">
              <ShieldCheckIcon className="mx-auto mb-1 size-4 text-[var(--tone-green)]" />
              {t("noPendingIntercepts")}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
