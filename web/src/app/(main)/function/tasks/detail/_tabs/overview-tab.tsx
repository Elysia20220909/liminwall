"use client";

import * as React from "react";

import { CircleAlertIcon, TargetIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/api";
import type {
  Finding,
  ModelTokenStat,
  Stats,
  Task,
  TaskConstraint,
  TaskGoal,
  TaskNode,
  TaskScopeRow,
} from "@/lib/types";

import { TaskConstraintsCard, TaskGoalsCard } from "./_components/task-goals-constraints-cards";
import { TaskInterceptRulesCard } from "./_components/task-intercept-rules-card";
import { TaskRuntimeStatusSection, TaskTokensCard } from "./_components/task-overview-cards";
import { TaskScopeCard } from "./_components/task-scope-card";

export function OverviewTab({ taskId }: { taskId: string }) {
  const t = useTranslations("taskDetail.overviewTab");
  const [task, setTask] = React.useState<Task | null>(null);
  const [stats, setStats] = React.useState<Stats | null>(null);
  const [intents, setIntents] = React.useState<TaskNode[]>([]);
  const [findings, setFindings] = React.useState<Finding[]>([]);
  const [loadError, setLoadError] = React.useState("");
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [coverage, setCoverage] = React.useState<{
    enabled: boolean;
    scope_rows: number;
    denominator: number;
    tested: number;
    pct: number | null;
    by_type: { type: string; total: number; tested: number }[];
  } | null>(null);
  const [rerunning, setRerunning] = React.useState<Set<string>>(new Set());
  const [scope, setScope] = React.useState<TaskScopeRow[]>([]);
  const [modelTokens, setModelTokens] = React.useState<ModelTokenStat[]>([]);
  const [goals, setGoals] = React.useState<TaskGoal[]>([]);
  const [constraints, setConstraints] = React.useState<TaskConstraint[]>([]);

  const loadTokens = React.useCallback(async () => {
    try {
      const resp = await api.tokensByModel(taskId);
      setModelTokens(resp.models);
    } catch {
      // PG がなければ API がエラーを返し、カードは自然に空になる
    }
  }, [taskId]);

  const loadScope = React.useCallback(async () => {
    try {
      const resp = await api.taskScope(taskId);
      setScope(resp.scope);
    } catch {
      // asset store がなければ API が 503 を返し、範囲カードは自然に空になる
    }
  }, [taskId]);

  const loadGoals = React.useCallback(async () => {
    try {
      const resp = await api.taskGoals(taskId);
      setGoals(resp.goals);
    } catch {
      // 一瞬のエラー。次のポーリングで再試行
    }
  }, [taskId]);

  const loadConstraints = React.useCallback(async () => {
    try {
      const resp = await api.taskConstraints(taskId);
      setConstraints(resp.constraints);
    } catch {
      // 一瞬のエラー。次のポーリングで再試行
    }
  }, [taskId]);

  const markRerun = (key: string, on: boolean) =>
    setRerunning((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  const rerunOne = async (id: string) => {
    markRerun(id, true);
    try {
      await api.rerunIntent(taskId, id);
      setIntents((prev) => prev.map((i) => (i.id === id ? { ...i, state: "open" } : i)));
    } catch {
      // 次のポーリングでも blocked と出て再試行可能
    } finally {
      markRerun(id, false);
    }
  };

  const rerunAll = async () => {
    markRerun("__all__", true);
    try {
      await api.rerunBlocked(taskId);
      setIntents((prev) => prev.map((i) => (i.state === "blocked" ? { ...i, state: "open" } : i)));
    } catch {
      // ignore
    } finally {
      markRerun("__all__", false);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshTick is an explicit manual-retry trigger.
  React.useEffect(() => {
    let cancelled = false;
    let loading = false;

    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const [taskResp, statsResp, intentsResp, findingsResp] = await Promise.all([
          api.task(taskId),
          api.stats(taskId),
          api.intents(taskId),
          api.findings(taskId),
        ]);
        if (cancelled) return;
        const activeTask = statsResp.active_task;
        setTask(
          activeTask
            ? {
                ...taskResp,
                in_flight: activeTask.in_flight,
                goals_total: activeTask.goals_total,
                goals_met: activeTask.goals_met,
                engine_mode: statsResp.engine_mode ?? activeTask.engine_mode,
                paused: activeTask.paused,
              }
            : taskResp,
        );
        setStats(statsResp);
        setIntents(intentsResp);
        setFindings(findingsResp);
        setLoadError("");
        api
          .taskCoverage(taskId)
          .then((c) => {
            if (!cancelled) setCoverage(c);
          })
          .catch(() => {
            // A transient coverage failure is retried by the next poll.
          });
      } catch (error) {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error));
      } finally {
        loading = false;
      }
    };

    void load();
    void loadScope();
    void loadTokens();
    void loadGoals();
    void loadConstraints();
    const timer = setInterval(() => {
      void load();
      void loadTokens();
      void loadGoals();
      void loadConstraints();
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [taskId, loadScope, loadTokens, loadGoals, loadConstraints, refreshTick]);

  const running = intents.filter((i) => i.state === "running");
  const open = intents.filter((i) => i.state === "open");
  const blocked = intents.filter((i) => i.state === "blocked");
  const taskFindings = findings.filter((f) => f.task_id === taskId);
  const goalsPct = task?.goals_total ? Math.round(((task.goals_met ?? 0) / task.goals_total) * 100) : 0;
  const tokenTotals = modelTokens.reduce(
    (acc, m) => {
      acc.input += m.input_tokens;
      acc.output += m.output_tokens;
      acc.cacheRead += m.cache_read_tokens;
      acc.cacheWrite += m.cache_write_tokens;
      acc.calls += m.calls;
      return acc;
    },
    { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 },
  );

  const retryLabel = t.has("retry") ? t("retry") : "再試行";
  const loadErrorText = t.has("loadError")
    ? t("loadError", { message: loadError })
    : `概要データを読み込めませんでした：${loadError}`;

  return (
    <div className="flex flex-col gap-4">
      {loadError && (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
            <span>{loadErrorText}</span>
            <Button size="sm" variant="outline" onClick={() => setRefreshTick((n) => n + 1)}>
              {retryLabel}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TargetIcon className="text-muted-foreground size-4" /> {t("desc.title")}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <div className="text-muted-foreground text-xs font-medium">{t("desc.descLabel")}</div>
            <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">{task?.description?.trim() || "—"}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="text-muted-foreground text-xs font-medium">{t("desc.goalLabel")}</div>
            <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">{task?.goal?.trim() || "—"}</p>
          </div>
        </CardContent>
      </Card>
      <TaskGoalsCard taskId={taskId} goals={goals} setGoals={setGoals} reload={loadGoals} />
      <TaskConstraintsCard
        taskId={taskId}
        constraints={constraints}
        setConstraints={setConstraints}
        reload={loadConstraints}
      />
      <TaskInterceptRulesCard taskId={taskId} />
      {coverage?.enabled && coverage.scope_rows > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              <TargetIcon className="text-muted-foreground size-4" /> {t("coverage.title")}
              <span className="text-muted-foreground text-xs font-normal">{t("coverage.rough")}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-2xl font-semibold tabular-nums">
                {coverage.pct != null ? `${Math.round(coverage.pct * 100)}%` : "—"}
              </span>
              <span className="text-muted-foreground text-sm tabular-nums">
                {t("coverage.testedOf", { tested: coverage.tested, total: coverage.denominator })}
              </span>
            </div>
            {coverage.pct != null && <Progress value={Math.round(coverage.pct * 100)} />}
            {coverage.by_type.length > 0 && (
              <div className="flex flex-wrap gap-1.5 text-xs">
                {coverage.by_type.map((b) => (
                  <span key={b.type} className="bg-muted rounded-[4px] px-1.5 py-0.5">
                    <span className="text-muted-foreground">{b.type}</span>{" "}
                    <span className="font-mono font-medium tabular-nums">
                      {b.tested}/{b.total}
                    </span>
                  </span>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
      <TaskTokensCard modelTokens={modelTokens} tokenTotals={tokenTotals} />
      <TaskScopeCard taskId={taskId} scope={scope} setScope={setScope} reload={loadScope} />
      <TaskRuntimeStatusSection
        task={task}
        stats={stats}
        goalsPct={goalsPct}
        running={running}
        open={open}
        blocked={blocked}
        taskFindings={taskFindings}
        rerunning={rerunning}
        rerunOne={rerunOne}
        rerunAll={rerunAll}
      />
    </div>
  );
}
