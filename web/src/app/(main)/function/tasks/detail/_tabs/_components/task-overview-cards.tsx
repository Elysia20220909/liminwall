"use client";

import {
  ActivityIcon,
  AlertTriangleIcon,
  BugIcon,
  ClockIcon,
  CoinsIcon,
  RefreshCwIcon,
  TargetIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { DATE_LOCALE } from "@/i18n/config";
import { fmtDateTime, fmtTokens } from "@/lib/format";
import type { Finding, ModelTokenStat, Stats, Task, TaskNode, TaskScopeRow } from "@/lib/types";

export { fmtTokens };

// キャッシュヒット率 = キャッシュ読み取り / 入力。
export function cacheHitRate(cacheRead: number, input: number): string {
  if (input <= 0) return "—";
  return `${Math.round((cacheRead / input) * 100)}%`;
}

// テスト範囲 1 件の表示値: ドメイン / アドレス帯 / 会社。
export function scopeValue(row: TaskScopeRow, companyFallback: (id: number | string) => string): string {
  if (row.value) return row.value;
  if (row.domain) return row.domain;
  if (row.net) return row.net;
  if (row.company_id) return row.company_name?.trim() ? row.company_name : companyFallback(row.company_id);
  return "—";
}

export function TaskTokensCard({
  modelTokens,
  tokenTotals,
}: {
  modelTokens: ModelTokenStat[];
  tokenTotals: { calls: number; input: number; output: number; cacheRead: number };
}) {
  const t = useTranslations("taskDetail.overviewTab");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <CoinsIcon className="text-muted-foreground size-4" /> {t("tokens.title")}
          <span className="text-muted-foreground text-xs font-normal tabular-nums">
            {t("tokens.hint", { calls: tokenTotals.calls })}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {modelTokens.length > 0 ? (
          <>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
              <span className="tabular-nums">
                <span className="text-muted-foreground">{t("tokens.input")} </span>
                <span className="font-mono font-semibold">{fmtTokens(tokenTotals.input)}</span>
              </span>
              <span className="tabular-nums">
                <span className="text-muted-foreground">{t("tokens.output")} </span>
                <span className="font-mono font-semibold">{fmtTokens(tokenTotals.output)}</span>
              </span>
              <span className="tabular-nums">
                <span className="text-muted-foreground">{t("tokens.cacheRead")} </span>
                <span className="font-mono font-semibold">{fmtTokens(tokenTotals.cacheRead)}</span>
              </span>
              <span className="tabular-nums">
                <span className="text-muted-foreground">{t("tokens.cacheHitRate")} </span>
                <span className="font-mono font-semibold text-[var(--tone-green)]">
                  {cacheHitRate(tokenTotals.cacheRead, tokenTotals.input)}
                </span>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b text-left text-xs">
                    <th className="py-1.5 pr-3 font-medium">{t("tokens.colModel")}</th>
                    <th className="py-1.5 pr-3 text-right font-medium">{t("tokens.colCalls")}</th>
                    <th className="py-1.5 pr-3 text-right font-medium">{t("tokens.input")}</th>
                    <th className="py-1.5 pr-3 text-right font-medium">{t("tokens.output")}</th>
                    <th className="py-1.5 pr-3 text-right font-medium">{t("tokens.cacheRead")}</th>
                    <th className="py-1.5 text-right font-medium">{t("tokens.colHitRate")}</th>
                  </tr>
                </thead>
                <tbody>
                  {modelTokens.map((m) => (
                    <tr key={m.model} className="border-b last:border-0">
                      <td className="max-w-[16rem] truncate py-1.5 pr-3 font-mono text-xs" title={m.model}>
                        {m.model}
                      </td>
                      <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{m.calls}</td>
                      <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{fmtTokens(m.input_tokens)}</td>
                      <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{fmtTokens(m.output_tokens)}</td>
                      <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                        {fmtTokens(m.cache_read_tokens)}
                      </td>
                      <td className="py-1.5 text-right font-mono text-[var(--tone-green)] tabular-nums">
                        {cacheHitRate(m.cache_read_tokens, m.input_tokens)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="text-muted-foreground text-sm">{t("tokens.empty")}</p>
        )}
      </CardContent>
    </Card>
  );
}

export function TaskRuntimeStatusSection({
  task,
  stats,
  goalsPct,
  running,
  open,
  blocked,
  taskFindings,
  rerunning,
  rerunOne,
  rerunAll,
}: {
  task: Task | null;
  stats: Stats | null;
  goalsPct: number;
  running: TaskNode[];
  open: TaskNode[];
  blocked: TaskNode[];
  taskFindings: Finding[];
  rerunning: Set<string>;
  rerunOne: (id: string) => Promise<void>;
  rerunAll: () => Promise<void>;
}) {
  const t = useTranslations("taskDetail.overviewTab");
  return (
    <>
      {/* Heartbeat */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ActivityIcon className="text-muted-foreground size-4" /> {t("heartbeat.title")}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <div className="text-muted-foreground text-xs">{t("heartbeat.engineState")}</div>
            <StatusBadge
              domain="engine"
              value={stats?.engine_mode ?? task?.engine_mode ?? "idle"}
              dot
              className="mt-1"
            />
          </div>
          <div>
            <div className="text-muted-foreground text-xs">{t("heartbeat.runningWorker")}</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums">{running.length}</div>
          </div>
          <div>
            <div className="text-muted-foreground text-xs">{t("heartbeat.lastActivity")}</div>
            <div className="mt-1 inline-flex items-center gap-1 font-mono text-sm tabular-nums">
              <ClockIcon className="text-muted-foreground size-3.5" />
              {task?.last_activity ? new Date(task.last_activity).toLocaleTimeString(DATE_LOCALE) : "—"}
            </div>
          </div>
          <div>
            <div className="text-muted-foreground text-xs tabular-nums">
              {t("heartbeat.goals", { met: task?.goals_met ?? 0, total: task?.goals_total ?? 0 })}
            </div>
            <Progress value={goalsPct} className="mt-2" />
          </div>
          {task?.completed_unix && task.completed_unix > 0 ? (
            <div>
              <div className="text-muted-foreground text-xs">{t("heartbeat.completedAt")}</div>
              <div className="mt-1 inline-flex items-center gap-1 font-mono text-sm tabular-nums">
                <ClockIcon className="text-muted-foreground size-3.5" />
                {fmtDateTime(task.completed_unix)}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Work set */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <TargetIcon className="text-muted-foreground size-4" /> {t("running.title")}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {running.slice(0, 6).map((i) => (
              <div key={i.id} className="flex items-center gap-2 text-sm">
                <StatusBadge domain="intent" value={i.state} />
                <span className="min-w-0 flex-1 truncate">{i.payload}</span>
              </div>
            ))}
            {running.length === 0 && <p className="text-muted-foreground text-sm">{t("running.empty")}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <AlertTriangleIcon className="size-4 text-[var(--tone-amber)]" /> {t("attention.title")}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <div className="font-mono text-2xl font-semibold text-[var(--tone-red)] tabular-nums">
                {taskFindings.length}
              </div>
              <div className="text-muted-foreground text-xs">{t("attention.confirmedVuln")}</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold text-[var(--tone-blue)] tabular-nums">
                {running.length}
              </div>
              <div className="text-muted-foreground text-xs">{t("attention.executing")}</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold tabular-nums">{open.length}</div>
              <div className="text-muted-foreground text-xs">{t("attention.frontierPending")}</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold text-[var(--tone-red)] tabular-nums">
                {blocked.length}
              </div>
              <div className="text-muted-foreground text-xs">{t("attention.blockedIntent")}</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <BugIcon className="text-muted-foreground size-4" /> {t("recent.title")}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {taskFindings.slice(0, 6).map((f) => (
              <div key={f.id} className="flex items-center gap-2 text-sm">
                <StatusBadge domain="severity" value={f.severity} dot />
                <span className="min-w-0 flex-1 truncate">{f.summary}</span>
              </div>
            ))}
            {taskFindings.length === 0 && <p className="text-muted-foreground text-sm">{t("recent.empty")}</p>}
          </CardContent>
        </Card>
      </div>

      {/* Blocked intents */}
      {blocked.length > 0 && (
        <Card className="border-border border-l-2 border-l-[var(--tone-red)]">
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
              <AlertTriangleIcon className="size-4 text-[var(--tone-red)]" /> {t("blocked.title")}
              <span className="text-muted-foreground text-xs font-normal tabular-nums">
                {t("blocked.hint", { count: blocked.length })}
              </span>
            </CardTitle>
            <Button
              size="sm"
              variant="outline"
              className="h-8"
              disabled={rerunning.has("__all__")}
              onClick={() => void rerunAll()}
            >
              {rerunning.has("__all__") ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon className="size-3.5" />}
              {t("blocked.rerunAll")}
            </Button>
          </CardHeader>
          <CardContent className="divide-border divide-y">
            {blocked.slice(0, 20).map((i) => (
              <div key={i.id} className="flex items-center gap-2 py-2 text-sm">
                <StatusBadge domain="intent" value={i.state} />
                <span className="min-w-0 flex-1 truncate">{i.payload}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 shrink-0 px-2 text-xs"
                  disabled={rerunning.has(i.id)}
                  onClick={() => void rerunOne(i.id)}
                >
                  {rerunning.has(i.id) ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon className="size-3" />}
                  {t("blocked.rerun")}
                </Button>
              </div>
            ))}
            {blocked.length > 20 && (
              <p className="text-muted-foreground pt-2 text-xs tabular-nums">
                {t("blocked.truncated", { rest: blocked.length - 20 })}
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
