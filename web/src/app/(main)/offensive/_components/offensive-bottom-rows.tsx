"use client";

import Link from "next/link";

import {
  ActivityIcon,
  AlertTriangleIcon,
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

import { ASSET_COLORS, kindLabel, SectionTitle, statusBg, statusColor, workerBg } from "./offensive-helpers";

export function OffensiveBottomRows({
  activity,
  recentActivity,
  activityLoaded,
  recentFindings,
  findingsLoaded,
  tasks,
  sortedTasks,
  tasksLoaded,
  assetByType,
  assetMax,
  totalAssets,
  assetsLoaded,
  traffic,
  trafficByCodes,
  trafficMax,
  recentTraffic,
  trafficLoaded,
  stats,
  statsLoaded,
  settings,
  settingsLoaded,
  activeProfile,
  pending,
  pendingCount,
  pendingLoaded,
  pendingError,
  rel,
}: {
  activity: Activity[];
  recentActivity: Activity[];
  activityLoaded: boolean;
  recentFindings: Finding[];
  findingsLoaded: boolean;
  tasks: Task[];
  sortedTasks: Task[];
  tasksLoaded: boolean;
  assetByType: [string, number][];
  assetMax: number;
  totalAssets: number;
  assetsLoaded: boolean;
  traffic: TrafficExchange[];
  trafficByCodes: { code: number; n: number }[];
  trafficMax: number;
  recentTraffic: TrafficExchange[];
  trafficLoaded: boolean;
  stats: Stats | null;
  statsLoaded: boolean;
  settings: Settings | null;
  settingsLoaded: boolean;
  activeProfile: LLMProfile | undefined;
  pending: InterceptPending[];
  pendingCount: number;
  pendingLoaded: boolean;
  pendingError: string | null;
  rel: (ts?: string | number) => string;
}) {
  const t = useTranslations("dashboard");
  const pendingErrorLabel = t.has("pendingLoadError")
    ? t("pendingLoadError")
    : "承認待ちインターセプトの状態を取得できませんでした";
  const pendingLoadingLabel = t.has("pendingLoading") ? t("pendingLoading") : "承認待ちインターセプトを確認しています…";
  const nonUsageActivityCount = activity.filter((a) => a.kind !== "usage").length;

  return (
    <>
      {/* ── Row 3: 活動流 | 発見 ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* 活動流 */}
        <Card className="min-w-0 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <ActivityIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
              {t("activityStream")}
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-muted-foreground text-[11px] tabular-nums">
                {activityLoaded ? t("eventCount", { count: nonUsageActivityCount }) : "—"}
              </span>
              <Link
                href="/function/tasks"
                className="text-muted-foreground hover:text-foreground flex items-center gap-0.5 text-[11px] transition-colors duration-[120ms]"
              >
                {t("viewTasks")} <ArrowUpRightIcon className="size-3" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {(["tool_use", "tool_result", "text", "thinking", "result"] as const).map((kind) => {
              const count = activity.filter((a) => a.kind === kind).length;
              if (count === 0) return null;
              return (
                <span
                  key={kind}
                  className="border-border bg-secondary text-muted-foreground rounded-[4px] border px-2 py-0.5 font-mono text-[11px] tabular-nums"
                >
                  {kind} <strong className="text-foreground font-semibold tabular-nums">{count}</strong>
                </span>
              );
            })}
          </div>

          <div className="divide-y">
            {!activityLoaded ? (
              <div className="text-muted-foreground py-4 text-center text-xs">—</div>
            ) : recentActivity.length === 0 ? (
              <div className="text-muted-foreground py-4 text-center text-xs">{t("noActivity")}</div>
            ) : (
              recentActivity.map((a) => (
                <div key={a.seq} className="flex min-w-0 gap-2.5 py-2">
                  <span
                    className={cn(
                      "shrink-0 self-start rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] font-semibold",
                      workerBg(a.worker),
                    )}
                  >
                    {a.worker}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium [overflow-wrap:anywhere]">{kindLabel(a)}</div>
                    <div className="text-muted-foreground mt-0.5 line-clamp-2 text-[11px] [overflow-wrap:anywhere]">
                      {a.summary}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <Badge variant="outline" className="text-muted-foreground px-1.5 py-0 text-[11px]">
                      {a.kind}
                    </Badge>
                    <div className="text-muted-foreground mt-0.5 font-mono text-[11px] tabular-nums">{rel(a.ts)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* 発見 */}
        <Card className="min-w-0 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <BugIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
              {t("findings")}
            </div>
            <Link
              href="/function/findings"
              className="text-muted-foreground hover:text-foreground flex items-center gap-0.5 text-[11px] transition-colors duration-[120ms]"
            >
              {t("all")} <ArrowUpRightIcon className="size-3" aria-hidden="true" />
            </Link>
          </div>

          <div className="divide-y">
            {!findingsLoaded ? (
              <div className="text-muted-foreground py-4 text-center text-xs">—</div>
            ) : recentFindings.length === 0 ? (
              <div className="text-muted-foreground py-4 text-center text-xs">{t("noFindings")}</div>
            ) : (
              recentFindings.map((f) => (
                <div key={f.id} className="flex min-w-0 items-start gap-2.5 py-2">
                  <StatusBadge domain="severity" value={f.severity} className="mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold [overflow-wrap:anywhere]">{f.vulnclass}</span>
                      {f.task_description ? (
                        <span className="text-muted-foreground text-[11px] [overflow-wrap:anywhere]">
                          {f.task_description}
                        </span>
                      ) : null}
                    </div>
                    <div className="text-muted-foreground mt-0.5 line-clamp-2 text-[11px] leading-snug [overflow-wrap:anywhere]">
                      {f.summary}
                    </div>
                  </div>
                  <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">{rel(f.ts)}</span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* ── Row 4: タスクテーブル ── */}
      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <ClockIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
            {t("tasks")}
          </div>
          <div className="flex items-center gap-2.5">
            <span className="text-muted-foreground text-[11px] tabular-nums">
              {tasksLoaded ? t("taskCount", { count: tasks.length }) : "—"}
            </span>
            <Link
              href="/function/tasks"
              className="text-muted-foreground hover:text-foreground flex items-center gap-0.5 text-[11px] transition-colors duration-[120ms]"
            >
              {t("all")} <ArrowUpRightIcon className="size-3" aria-hidden="true" />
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
                    className="text-muted-foreground px-4 py-2 text-left text-[11px] font-semibold first:pl-4"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!tasksLoaded ? (
                <tr>
                  <td colSpan={6} className="text-muted-foreground px-4 py-6 text-center text-xs">
                    —
                  </td>
                </tr>
              ) : sortedTasks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-muted-foreground px-4 py-6 text-center text-xs">
                    {t("noTasks")}
                  </td>
                </tr>
              ) : (
                sortedTasks.map((taskItem) => {
                  const goalsPct = taskItem.goals_total
                    ? Math.round(((taskItem.goals_met ?? 0) / taskItem.goals_total) * 100)
                    : null;
                  return (
                    <tr
                      key={taskItem.id}
                      className="hover:bg-secondary border-b transition-colors duration-[120ms] last:border-0"
                    >
                      <td className="max-w-xs px-4 py-3">
                        <Link
                          href={safeInternalHref("/function/tasks/detail", "id", taskItem.id)}
                          className="group flex min-w-0 flex-col"
                        >
                          <span className="truncate font-medium group-hover:underline">{taskItem.description}</span>
                          <span className="text-muted-foreground mt-0.5 font-mono text-[11px] [overflow-wrap:anywhere]">
                            {taskItem.id}
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge domain="task" value={taskItem.status} dot />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge domain="engine" value={taskItem.engine_mode ?? "idle"} />
                      </td>
                      <td className="px-4 py-3">
                        {goalsPct !== null ? (
                          <div className="flex items-center gap-2">
                            <Progress value={goalsPct} className="h-1.5 w-14" />
                            <span className="text-muted-foreground font-mono tabular-nums">
                              {taskItem.goals_met ?? 0}/{taskItem.goals_total}
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums">
                        {(taskItem.in_flight ?? 0) > 0 ? (
                          <span className="font-semibold">{taskItem.in_flight}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="text-muted-foreground px-4 py-3 font-mono tabular-nums">
                        {rel(taskItem.last_activity_unix ?? taskItem.created_unix)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Row 5: 資産分布 | 流量ステータスコード | システム状態 & 待承認 ── */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* 資産分布 */}
        <Card className="min-w-0 p-4">
          <SectionTitle icon={NetworkIcon} sub={t("byType")}>
            {t("assetDistribution")}
          </SectionTitle>

          {!assetsLoaded ? (
            <div className="text-muted-foreground py-6 text-center text-xs">—</div>
          ) : assetByType.length === 0 ? (
            <div className="text-muted-foreground py-6 text-center text-xs">{t("noAssetData")}</div>
          ) : (
            <div className="flex flex-col gap-2">
              {assetByType.map(([type, count]) => (
                <div key={type} className="flex min-w-0 items-center gap-2 text-xs">
                  <span className="text-muted-foreground w-24 shrink-0 truncate text-right text-[11px]">
                    {t.has(`assetType.${type}`) ? t(`assetType.${type}`) : type}
                  </span>
                  <div className="bg-secondary h-1.5 flex-1 overflow-hidden rounded-full">
                    <div
                      className={cn("h-full rounded-full", ASSET_COLORS[type] ?? "bg-[var(--tone-slate)]")}
                      style={{ width: `${(count / assetMax) * 100}%` }}
                    />
                  </div>
                  <span className="min-w-8 shrink-0 text-right font-mono text-xs tabular-nums">{count}</span>
                </div>
              ))}
            </div>
          )}

          <div className="text-muted-foreground mt-3 border-t pt-3 text-[11px] tabular-nums">
            {assetsLoaded ? t("totalNodes", { count: totalAssets }) : "—"}
          </div>
        </Card>

        {/* トラフィックステータスコード */}
        <Card className="min-w-0 p-4">
          <SectionTitle icon={ActivityIcon} sub={trafficLoaded ? t("requestCount", { count: traffic.length }) : "—"}>
            {t("trafficStatusCodes")}
          </SectionTitle>

          {!trafficLoaded ? (
            <div className="text-muted-foreground py-6 text-center text-xs">—</div>
          ) : trafficByCodes.length === 0 ? (
            <div className="text-muted-foreground py-6 text-center text-xs">{t("noTrafficData")}</div>
          ) : (
            <>
              <div className="mb-3 flex items-end gap-2" style={{ height: 64 }}>
                {trafficByCodes.map(({ code, n }) => (
                  <div key={code} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                    <span className="text-muted-foreground font-mono text-[11px] tabular-nums">{n}</span>
                    <div
                      className={cn("min-h-1 w-full rounded-[2px]", statusBg(code))}
                      style={{ height: Math.max(4, (n / trafficMax) * 32) }}
                    />
                    <span className={cn("font-mono text-[11px] tabular-nums", statusColor(code))}>{code}</span>
                  </div>
                ))}
              </div>

              <div className="border-t pt-2.5">
                <div className="text-muted-foreground mb-1.5 text-[11px]">{t("recentRequests")}</div>
                <div className="flex flex-col gap-1.5">
                  {recentTraffic.map((e) => (
                    <div key={e.id} className="flex min-w-0 items-center gap-1.5 text-[11px]">
                      <span
                        className={cn(
                          "bg-card border-input shrink-0 rounded-[4px] border border-l-2 px-1.5 py-0 font-mono text-[11px] font-semibold",
                          e.method === "GET"
                            ? "border-l-[var(--tone-green)] text-[var(--tone-green)]"
                            : "border-l-[var(--tone-blue)] text-[var(--tone-blue)]",
                        )}
                      >
                        {e.method}
                      </span>
                      <span className="text-muted-foreground min-w-0 flex-1 truncate [overflow-wrap:anywhere]">
                        {e.host}
                        {e.url.replace(/^https?:\/\/[^/]+/, "").substring(0, 30)}
                      </span>
                      <span className={cn("shrink-0 font-mono text-[11px] tabular-nums", statusColor(e.status))}>
                        {e.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </Card>

        {/* システム状態 & 承認待ち */}
        <Card className="min-w-0 p-4">
          <SectionTitle icon={ShieldCheckIcon}>{t("systemStatus")}</SectionTitle>

          <div className="flex flex-col gap-2">
            <div className="border-border bg-secondary flex items-center justify-between gap-2 rounded-[6px] border px-3 py-2">
              <div className="text-muted-foreground text-xs">{t("llmConfig")}</div>
              {statsLoaded && stats ? (
                <Badge
                  variant="outline"
                  className={cn(
                    "border-input bg-card border-l-2",
                    stats.llm_configured
                      ? "border-l-[var(--tone-green)] text-[var(--tone-green)]"
                      : "border-l-[var(--tone-red)] text-[var(--tone-red)]",
                  )}
                >
                  {stats.llm_configured ? t("configured") : t("notConfigured")}
                </Badge>
              ) : (
                <Badge variant="secondary">—</Badge>
              )}
            </div>

            <div className="border-border bg-secondary flex items-center justify-between gap-2 rounded-[6px] border px-3 py-2">
              <div className="text-muted-foreground text-xs">{t("trafficCapture")}</div>
              {settingsLoaded && settings ? (
                <Badge
                  variant="outline"
                  className={cn(
                    settings.traffic_capture
                      ? "border-input bg-card border-l-2 border-l-[var(--tone-violet)] text-[var(--tone-violet)]"
                      : "border-border bg-card text-muted-foreground",
                  )}
                >
                  {settings.traffic_capture ? t("on") : t("off")}
                </Badge>
              ) : (
                <Badge variant="secondary">—</Badge>
              )}
            </div>

            {activeProfile ? (
              <div className="border-border bg-secondary flex min-w-0 items-center justify-between gap-2 rounded-[6px] border px-3 py-2">
                <div className="text-muted-foreground shrink-0 text-xs">{t("activeModel")}</div>
                <span className="min-w-0 font-mono text-xs [overflow-wrap:anywhere]">{activeProfile.model}</span>
              </div>
            ) : null}
          </div>

          {/* Pending approvals — never fabricate green "no pending" when API failed or hasn't loaded */}
          {pendingError ? (
            <div
              role="alert"
              className="border-input bg-card mt-3 rounded-[6px] border border-l-2 border-l-[var(--tone-red)] px-3 py-2.5 text-xs text-[var(--tone-red)]"
            >
              <div className="flex items-start gap-2">
                <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 space-y-0.5">
                  <div className="font-medium">{pendingErrorLabel}</div>
                  <div className="text-muted-foreground text-[11px] [overflow-wrap:anywhere]">{pendingError}</div>
                </div>
              </div>
            </div>
          ) : !pendingLoaded ? (
            <div className="border-border bg-secondary text-muted-foreground mt-3 rounded-[6px] border px-3 py-3 text-center text-xs">
              {pendingLoadingLabel}
            </div>
          ) : pendingCount > 0 ? (
            <div className="mt-3">
              <div className="mb-1.5 text-xs font-medium text-[var(--tone-amber)] tabular-nums">
                {t("pendingApprovals", { count: pendingCount })}
              </div>
              <div className="flex flex-col gap-1.5">
                {pending.slice(0, 3).map((p) => (
                  <Link
                    key={p.id}
                    href="/system/intercept/approvals"
                    className="border-input bg-card hover:bg-secondary flex min-w-0 items-center justify-between gap-2 rounded-[6px] border border-l-2 border-l-[var(--tone-amber)] px-2.5 py-2 transition-colors duration-[120ms]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium [overflow-wrap:anywhere]">{p.tool_name}</div>
                      <div className="text-muted-foreground text-[11px] [overflow-wrap:anywhere]">{p.agent_name}</div>
                    </div>
                    <ArrowUpRightIcon className="size-3.5 shrink-0 text-[var(--tone-amber)]" aria-hidden="true" />
                  </Link>
                ))}
                {pendingCount > 3 ? (
                  <Link
                    href="/system/intercept/approvals"
                    className="text-muted-foreground hover:text-foreground text-center text-xs tabular-nums transition-colors duration-[120ms]"
                  >
                    {t("morePending", { count: pendingCount - 3 })}
                  </Link>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="border-input bg-card text-muted-foreground mt-3 rounded-[6px] border border-l-2 border-l-[var(--tone-green)] px-3 py-3 text-center text-xs">
              <ShieldCheckIcon className="mx-auto mb-1 size-4 text-[var(--tone-green)]" aria-hidden="true" />
              {t("noPendingIntercepts")}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
