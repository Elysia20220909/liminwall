"use client";

import * as React from "react";

import Link from "next/link";

import {
  ActivityIcon,
  AlertTriangleIcon,
  ArrowLeftIcon,
  BugIcon,
  NetworkIcon,
  ShieldIcon,
  TargetIcon,
  ZapIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ChartConfig } from "@/components/ui/chart";
import { OFFENSIVE } from "@/config/app-config";
import { api } from "@/lib/api";
import type {
  Activity,
  ConvTokenSummary,
  Finding,
  InterceptPending,
  LLMProfile,
  Settings,
  Stats,
  Task,
  TrafficExchange,
  UsageStats,
} from "@/lib/types";

import { OffensiveBottomRows } from "./_components/offensive-bottom-rows";
import { fmtRel, fmtTokens, LiveDot, type TokenBucket } from "./_components/offensive-helpers";
import { OffensiveTokenCard } from "./_components/offensive-token-card";

function errMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function OffensiveDefenseOnlyGuard() {
  const t = useTranslations("dashboard");
  const ta = useTranslations("Aegis");
  const guardTitle = t.has("defenseOnlyTitle") ? t("defenseOnlyTitle") : "攻撃シミュレーションは無効です";
  const guardDesc = t.has("defenseOnlyDescription")
    ? t("defenseOnlyDescription")
    : "このビルドは Defense-Only（RFC 0003）構成のため、攻撃シミュレーションおよび診断ダッシュボード API の取得を無効化しています。アラート・侵害調査へ移動して防御運用を続けてください。";
  const backLabel = t.has("backToDefensive") ? t("backToDefensive") : "アラート・侵害調査へ戻る";

  return (
    <div className="mx-auto flex w-full max-w-4xl min-w-0 flex-1 flex-col gap-5">
      <div className="lw-spec-bar border-border rounded-[8px] border">
        <span className="text-foreground inline-flex items-center gap-2 font-semibold">
          <span aria-hidden="true" className="lw-pip" style={{ ["--badge-accent" as string]: "var(--accent-brand)" }} />
          <span>DEFENSE-ONLY · RFC 0003</span>
        </span>
        <span>OFFENSIVE_ROUTES: DISABLED</span>
      </div>

      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{ta("nav.offensive-overview")}</h1>
        <p className="text-muted-foreground text-sm">{guardTitle}</p>
      </div>

      <Card className="border-input border-l-2 border-l-[var(--accent-brand)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldIcon className="size-4 shrink-0 text-[var(--accent-brand)]" aria-hidden="true" />
            {guardTitle}
          </CardTitle>
          <CardDescription className="text-sm leading-relaxed">{guardDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild size="sm">
            <Link href="/defensive/">
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
              {backLabel}
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function OffensiveConsoleContent() {
  const t = useTranslations("dashboard");
  const ta = useTranslations("Aegis");
  const tStatus = useTranslations("status");

  const rel = (ts?: string | number) => {
    const v = fmtRel(ts);
    return v === null ? "—" : t("ago", { value: v });
  };

  const dailyTrendConfig = React.useMemo(
    () =>
      ({
        uncachedInput: { label: t("inputUncached"), color: "var(--chart-1)" },
        output: { label: t("chartOutput"), color: "var(--tone-violet)" },
        cacheRead: { label: t("chartCacheRead"), color: "var(--tone-green)" },
      }) satisfies ChartConfig,
    [t],
  );

  // data state
  const [tasks, setTasks] = React.useState<Task[]>([]);
  const [tasksLoaded, setTasksLoaded] = React.useState(false);
  const [findings, setFindings] = React.useState<Finding[]>([]);
  const [findingsLoaded, setFindingsLoaded] = React.useState(false);
  const [stats, setStats] = React.useState<Stats | null>(null);
  const [statsLoaded, setStatsLoaded] = React.useState(false);
  const [settings, setSettings] = React.useState<Settings | null>(null);
  const [settingsLoaded, setSettingsLoaded] = React.useState(false);
  const [pending, setPending] = React.useState<InterceptPending[]>([]);
  const [pendingLoaded, setPendingLoaded] = React.useState(false);
  const [activity, setActivity] = React.useState<Activity[]>([]);
  const [activityLoaded, setActivityLoaded] = React.useState(false);
  const [convTokens, setConvTokens] = React.useState<ConvTokenSummary[]>([]);
  const [convTokensLoaded, setConvTokensLoaded] = React.useState(false);
  const [usageStats, setUsageStats] = React.useState<UsageStats | null>(null);
  const [usageStatsLoaded, setUsageStatsLoaded] = React.useState(false);
  const [assetCounts, setAssetCounts] = React.useState<Record<string, number>>({});
  const [assetsLoaded, setAssetsLoaded] = React.useState(false);
  const [traffic, setTraffic] = React.useState<TrafficExchange[]>([]);
  const [trafficLoaded, setTrafficLoaded] = React.useState(false);
  const [llmProfiles, setLLMProfiles] = React.useState<LLMProfile[]>([]);

  // Per-endpoint error tracking so failures are surfaced without silently faking healthy states.
  const [pollErrors, setPollErrors] = React.useState<Record<string, string>>({});

  const updateError = React.useCallback((key: string, message: string | null) => {
    setPollErrors((prev) => {
      if (message === null) {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      }
      if (prev[key] === message) return prev;
      return { ...prev, [key]: message };
    });
  }, []);

  // Poll tasks independently so large histories cannot delay fast operational panels.
  React.useEffect(() => {
    let alive = true;
    let loading = false;
    let signature = "";
    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const tr = await api.tasks();
        if (!alive) return;
        const nextSignature = JSON.stringify(tr.tasks);
        if (nextSignature !== signature) {
          signature = nextSignature;
          setTasks(tr.tasks);
        }
        setTasksLoaded(true);
        updateError("tasks", null);
      } catch (err) {
        if (!alive) return;
        updateError("tasks", errMessage(err));
      } finally {
        loading = false;
      }
    };
    void load();
    const timer = setInterval(() => {
      void load();
    }, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [updateError]);

  // Fast operational sources: settled independently so one failing endpoint cannot blank others.
  React.useEffect(() => {
    let alive = true;
    let loading = false;
    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const [findingsRes, statsRes, settingsRes, pendingRes, activityRes, convTokensRes] = await Promise.allSettled([
          api.findings(),
          api.stats(),
          api.settings(),
          api.interceptPending(),
          api.activity(undefined, { limit: 30 }),
          api.conversationTokens(),
        ]);
        if (!alive) return;

        if (findingsRes.status === "fulfilled") {
          setFindings(findingsRes.value);
          setFindingsLoaded(true);
          updateError("findings", null);
        } else {
          updateError("findings", errMessage(findingsRes.reason));
        }

        if (statsRes.status === "fulfilled") {
          setStats(statsRes.value);
          setStatsLoaded(true);
          updateError("stats", null);
        } else {
          updateError("stats", errMessage(statsRes.reason));
        }

        if (settingsRes.status === "fulfilled") {
          setSettings(settingsRes.value);
          setSettingsLoaded(true);
          updateError("settings", null);
        } else {
          updateError("settings", errMessage(settingsRes.reason));
        }

        if (pendingRes.status === "fulfilled") {
          setPending(pendingRes.value);
          setPendingLoaded(true);
          updateError("pending", null);
        } else {
          updateError("pending", errMessage(pendingRes.reason));
        }

        if (activityRes.status === "fulfilled") {
          setActivity(activityRes.value.items);
          setActivityLoaded(true);
          updateError("activity", null);
        } else {
          updateError("activity", errMessage(activityRes.reason));
        }

        if (convTokensRes.status === "fulfilled") {
          setConvTokens(convTokensRes.value);
          setConvTokensLoaded(true);
          updateError("conversationTokens", null);
        } else {
          updateError("conversationTokens", errMessage(convTokensRes.reason));
        }
      } finally {
        loading = false;
      }
    };
    void load();
    const timer = setInterval(() => {
      void load();
    }, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [updateError]);

  // Slow poll: traffic, assets, LLM profiles, and usage ledger (every 15s).
  React.useEffect(() => {
    let alive = true;
    let loading = false;
    const load = async () => {
      if (loading) return;
      loading = true;
      try {
        const [trafficRes, countsRes, profilesRes, usageRes] = await Promise.allSettled([
          api.traffic(0, 50),
          api.assetCounts(),
          api.llmProfiles(),
          api.usageStats(365),
        ]);
        if (!alive) return;

        if (trafficRes.status === "fulfilled") {
          setTraffic(trafficRes.value.exchanges ?? []);
          setTrafficLoaded(true);
          updateError("traffic", null);
        } else {
          updateError("traffic", errMessage(trafficRes.reason));
        }

        if (countsRes.status === "fulfilled") {
          setAssetCounts(countsRes.value ?? {});
          setAssetsLoaded(true);
          updateError("assets", null);
        } else {
          updateError("assets", errMessage(countsRes.reason));
        }

        if (profilesRes.status === "fulfilled") {
          setLLMProfiles(profilesRes.value);
          updateError("llmProfiles", null);
        } else {
          updateError("llmProfiles", errMessage(profilesRes.reason));
        }

        if (usageRes.status === "fulfilled") {
          setUsageStats(usageRes.value);
          setUsageStatsLoaded(true);
          updateError("usageStats", null);
        } else {
          updateError("usageStats", errMessage(usageRes.reason));
        }
      } finally {
        loading = false;
      }
    };
    void load();
    const timer = setInterval(() => {
      void load();
    }, 15000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [updateError]);

  // ── derived ───────────────────────────────────────────────────────────────

  const tasksByStatus = React.useMemo(() => {
    const m: Record<string, number> = {};
    for (const taskItem of tasks) m[taskItem.status] = (m[taskItem.status] ?? 0) + 1;
    return m;
  }, [tasks]);

  const findingsBySev = React.useMemo(() => {
    const m = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const f of findings) {
      if (f.severity in m) m[f.severity as keyof typeof m]++;
    }
    return m;
  }, [findings]);

  const sortedTasks = React.useMemo(
    () =>
      [...tasks]
        .sort((a, b) => (b.last_activity_unix ?? b.created_unix ?? 0) - (a.last_activity_unix ?? a.created_unix ?? 0))
        .slice(0, 5),
    [tasks],
  );

  const recentFindings = React.useMemo(
    () => [...findings].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts)).slice(0, 8),
    [findings],
  );

  const recentActivity = React.useMemo(
    () =>
      [...activity]
        .filter((a) => a.kind !== "usage")
        .sort((a, b) => b.seq - a.seq)
        .slice(0, 6),
    [activity],
  );

  const totalAssets = React.useMemo(() => Object.values(assetCounts).reduce((a, b) => a + b, 0), [assetCounts]);

  const assetByType = React.useMemo(
    () =>
      Object.entries(assetCounts)
        .filter(([, n]) => n > 0)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 8),
    [assetCounts],
  );

  const assetMax = assetByType[0]?.[1] ?? 1;

  const trafficByCodes = React.useMemo(() => {
    const m: Record<number, number> = {};
    for (const e of traffic) {
      const bucket = Math.floor(e.status / 100) * 100;
      m[bucket] = (m[bucket] ?? 0) + 1;
    }
    return Object.entries(m)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([code, n]) => ({ code: Number(code), n }));
  }, [traffic]);

  const trafficMax = Math.max(...trafficByCodes.map((x) => x.n), 1);
  const recentTraffic = React.useMemo(
    () => [...traffic].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts)).slice(0, 5),
    [traffic],
  );

  const activeProfile = llmProfiles.find((p) => p.is_default);
  const pendingCount = pending.length;
  const defaultProfileId = activeProfile ? Number(activeProfile.id) : null;

  const [tokenVersion, setTokenVersion] = React.useState<"old" | "new">("old");
  const [tokenTab, setTokenTab] = React.useState<number | null | "all">("all");
  const [tokenDays, setTokenDays] = React.useState<7 | 30 | 90 | 180 | 365>(30);

  const profileIdByName = React.useMemo(() => {
    const m = new Map<string, number>();
    for (const p of llmProfiles) m.set(p.name, Number(p.id));
    return m;
  }, [llmProfiles]);

  const tokenByProfileOld = React.useMemo<Map<number | null, TokenBucket>>(() => {
    const m = new Map<number | null, TokenBucket>();
    const fold = (key: number | null, inp: number, out: number, cr: number, cw: number, addTask: boolean) => {
      const prev = m.get(key) ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, taskCount: 0 };
      m.set(key, {
        input: prev.input + inp,
        output: prev.output + out,
        cacheRead: prev.cacheRead + cr,
        cacheWrite: prev.cacheWrite + cw,
        taskCount: prev.taskCount + (addTask ? 1 : 0),
      });
    };
    for (const taskItem of tasks) {
      fold(
        taskItem.llm_profile_id ?? defaultProfileId,
        taskItem.tokens?.input_tokens ?? 0,
        taskItem.tokens?.output_tokens ?? 0,
        taskItem.tokens?.cache_read_tokens ?? 0,
        taskItem.tokens?.cache_write_tokens ?? 0,
        true,
      );
    }
    for (const c of convTokens) {
      fold(
        c.llm_profile_id ?? defaultProfileId,
        c.input_tokens,
        c.output_tokens,
        c.cache_read_tokens,
        c.cache_write_tokens,
        false,
      );
    }
    return m;
  }, [tasks, convTokens, defaultProfileId]);

  const tokenByProfileNew = React.useMemo<Map<number | null, TokenBucket>>(() => {
    const m = new Map<number | null, TokenBucket>();
    for (const p of usageStats?.by_profile ?? []) {
      const key = profileIdByName.get(p.profile_name) ?? defaultProfileId;
      const prev = m.get(key) ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, taskCount: 0 };
      m.set(key, {
        input: prev.input + p.input_tokens,
        output: prev.output + p.output_tokens,
        cacheRead: prev.cacheRead + p.cache_read_tokens,
        cacheWrite: prev.cacheWrite + p.cache_write_tokens,
        taskCount: prev.taskCount + p.tasks,
      });
    }
    return m;
  }, [usageStats, profileIdByName, defaultProfileId]);

  const tokenByProfile = tokenVersion === "new" ? tokenByProfileNew : tokenByProfileOld;
  const tokenDataLoaded = tokenVersion === "new" ? usageStatsLoaded : tasksLoaded || convTokensLoaded;

  const displayedTokens = React.useMemo(() => {
    if (tokenTab === "all") {
      let input = 0;
      let output = 0;
      let cacheRead = 0;
      let cacheWrite = 0;
      let taskCount = 0;
      for (const v of tokenByProfile.values()) {
        input += v.input;
        output += v.output;
        cacheRead += v.cacheRead;
        cacheWrite += v.cacheWrite;
        taskCount += v.taskCount;
      }
      return { input, output, cacheRead, cacheWrite, taskCount };
    }
    const v = tokenByProfile.get(tokenTab);
    return v
      ? { input: v.input, output: v.output, cacheRead: v.cacheRead, cacheWrite: v.cacheWrite, taskCount: v.taskCount }
      : { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, taskCount: 0 };
  }, [tokenTab, tokenByProfile]);

  const dailyTokenDataOld = React.useMemo(() => {
    const now = new Date();
    now.setDate(now.getDate() - tokenDays);
    const cutoff = now.toISOString().slice(0, 10);
    const m = new Map<string, { input: number; output: number; cacheRead: number }>();
    const fold = (date: string, inp: number, out: number, cr: number) => {
      if (date < cutoff) return;
      const prev = m.get(date) ?? { input: 0, output: 0, cacheRead: 0 };
      m.set(date, { input: prev.input + inp, output: prev.output + out, cacheRead: prev.cacheRead + cr });
    };
    for (const taskItem of tasks) {
      if (tokenTab !== "all" && (taskItem.llm_profile_id ?? defaultProfileId) !== tokenTab) continue;
      fold(
        taskItem.created_at.slice(0, 10),
        taskItem.tokens?.input_tokens ?? 0,
        taskItem.tokens?.output_tokens ?? 0,
        taskItem.tokens?.cache_read_tokens ?? 0,
      );
    }
    for (const c of convTokens) {
      if (tokenTab !== "all" && (c.llm_profile_id ?? defaultProfileId) !== tokenTab) continue;
      fold(c.created_at.slice(0, 10), c.input_tokens, c.output_tokens, c.cache_read_tokens);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date: date.slice(5), ...v }));
  }, [tasks, convTokens, tokenDays, tokenTab, defaultProfileId]);

  const dailyTokenDataNew = React.useMemo(() => {
    const now = new Date();
    now.setDate(now.getDate() - tokenDays);
    const cutoff = now.toISOString().slice(0, 10);
    const m = new Map<string, { input: number; output: number; cacheRead: number }>();
    for (const d of usageStats?.daily ?? []) {
      if (d.date < cutoff) continue;
      if (tokenTab !== "all" && (profileIdByName.get(d.profile_name) ?? defaultProfileId) !== tokenTab) continue;
      const prev = m.get(d.date) ?? { input: 0, output: 0, cacheRead: 0 };
      m.set(d.date, {
        input: prev.input + d.input_tokens,
        output: prev.output + d.output_tokens,
        cacheRead: prev.cacheRead + d.cache_read_tokens,
      });
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date: date.slice(5), ...v }));
  }, [usageStats, tokenDays, tokenTab, profileIdByName, defaultProfileId]);

  const dailyTokenData = tokenVersion === "new" ? dailyTokenDataNew : dailyTokenDataOld;

  const errorEntries = Object.entries(pollErrors);
  const errorDetail = errorEntries.map(([k, msg]) => `${k}: ${msg}`).join(" / ");
  const loadErrorMessage =
    errorEntries.length > 0
      ? t.has("loadErrorBanner")
        ? t("loadErrorBanner", { detail: errorDetail })
        : `一部の診断データの取得に失敗しました（${errorDetail}）。前回の正常データを維持して再試行します。`
      : null;

  const totalDisplayedTokens = displayedTokens.input + displayedTokens.output;

  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col gap-5">
      {/* ── Build boundary spec bar ── */}
      <div className="lw-spec-bar border-border rounded-[8px] border">
        <span className="text-foreground inline-flex items-center gap-2 font-semibold">
          <span aria-hidden="true" className="lw-pip" style={{ ["--badge-accent" as string]: "var(--ice-black)" }} />
          <span>FULL BUILD · RFC 0004</span>
        </span>
        <span className="tabular-nums">OFFENSIVE_SIMULATION: ENABLED · POLL: 5s / 15s</span>
      </div>

      {/* ── Header ── */}
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{ta("nav.offensive-overview")}</h1>
        <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
      </div>

      {/* ── Load error banner ── */}
      {loadErrorMessage ? (
        <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
          <AlertTriangleIcon className="size-4" aria-hidden="true" />
          <AlertDescription className="text-xs [overflow-wrap:anywhere]">{loadErrorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {/* ── Row 1: 5 stat cards ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {/* アクティブタスク */}
        <Card className="min-w-0 gap-1">
          <CardHeader className="pb-0">
            <div className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              <TargetIcon className="size-3.5 shrink-0" aria-hidden="true" /> {t("activeTasks")}
            </div>
            <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-2xl font-semibold">{tasksLoaded ? (tasksByStatus.running ?? 0) : "—"}</span>
              <span className="text-muted-foreground text-xs">/ {tasksLoaded ? tasks.length : "—"}</span>
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] tabular-nums">
            {!tasksLoaded ? (
              <span className="text-muted-foreground">—</span>
            ) : (
              <>
                {(tasksByStatus.running ?? 0) > 0 ? (
                  <span className="font-medium text-[var(--tone-blue)]">
                    {t("statExplore")} {tasksByStatus.running}
                  </span>
                ) : null}
                {(tasksByStatus.paused ?? 0) > 0 ? (
                  <span className="font-medium text-[var(--tone-amber)]">
                    {t("statPaused")} {tasksByStatus.paused}
                  </span>
                ) : null}
                {(tasksByStatus.done ?? 0) > 0 ? (
                  <span className="font-medium text-[var(--tone-green)]">
                    {t("statDone")} {tasksByStatus.done}
                  </span>
                ) : null}
                {tasks.length === 0 ? <span className="text-muted-foreground">{t("noTasks")}</span> : null}
              </>
            )}
          </CardContent>
        </Card>

        {/* 確認済みの脆弱性 */}
        <Card className="min-w-0 gap-1">
          <CardHeader className="pb-0">
            <div className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              <BugIcon className="size-3.5 shrink-0" aria-hidden="true" /> {t("confirmedFindings")}
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums">
              {findingsLoaded ? findings.length : "—"}
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] tabular-nums">
            {!findingsLoaded ? (
              <span className="text-muted-foreground">—</span>
            ) : (
              <>
                <span className="font-semibold text-[var(--tone-rose)]">
                  {tStatus("severity.critical")} {findingsBySev.critical}
                </span>
                <span className="font-medium text-[var(--tone-red)]">
                  {tStatus("severity.high")} {findingsBySev.high}
                </span>
                <span className="font-medium text-[var(--tone-amber)]">
                  {tStatus("severity.medium")} {findingsBySev.medium}
                </span>
                <span className="text-muted-foreground">
                  {tStatus("severity.low")} {findingsBySev.low}
                </span>
              </>
            )}
          </CardContent>
        </Card>

        {/* 資産ノード */}
        <Card className="min-w-0 gap-1">
          <CardHeader className="pb-0">
            <div className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              <NetworkIcon className="size-3.5 shrink-0" aria-hidden="true" /> {t("assetNodes")}
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums">{assetsLoaded ? totalAssets : "—"}</div>
          </CardHeader>
          <CardContent className="text-muted-foreground text-[11px]">{t("crossTaskShared")}</CardContent>
        </Card>

        {/* トラフィック */}
        <Card className="min-w-0 gap-1">
          <CardHeader className="pb-0">
            <div className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              <ActivityIcon className="size-3.5 shrink-0" aria-hidden="true" /> {t("trafficExchanges")}
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums">{trafficLoaded ? traffic.length : "—"}</div>
          </CardHeader>
          <CardContent className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
            {!settingsLoaded ? (
              <span>—</span>
            ) : settings?.traffic_capture ? (
              <>
                <LiveDot />
                <span>{t("recording")}</span>
              </>
            ) : (
              <span>{t("captureOff")}</span>
            )}
          </CardContent>
        </Card>

        {/* Token 使用量 */}
        <Card className="col-span-2 min-w-0 gap-1 sm:col-span-1">
          <CardHeader className="pb-0">
            <div className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              <ZapIcon className="size-3.5 shrink-0" aria-hidden="true" /> {t("tokenUsage")}
            </div>
            <div className="font-mono text-2xl font-semibold tabular-nums">
              {tokenDataLoaded ? fmtTokens(totalDisplayedTokens) : "—"}
            </div>
          </CardHeader>
          <CardContent className="text-muted-foreground text-[11px] [overflow-wrap:anywhere] tabular-nums">
            {tokenDataLoaded
              ? t("statTokenDetail", {
                  input: fmtTokens(displayedTokens.input),
                  cache: fmtTokens(displayedTokens.cacheRead),
                  output: fmtTokens(displayedTokens.output),
                })
              : "—"}
          </CardContent>
        </Card>
      </div>

      <OffensiveTokenCard
        tokenVersion={tokenVersion}
        setTokenVersion={setTokenVersion}
        tokenTab={tokenTab}
        setTokenTab={setTokenTab}
        tokenDays={tokenDays}
        setTokenDays={setTokenDays}
        llmProfiles={llmProfiles}
        tokenByProfile={tokenByProfile}
        defaultProfileId={defaultProfileId}
        displayedTokens={displayedTokens}
        tokenDataLoaded={tokenDataLoaded}
        dailyTokenData={dailyTokenData}
        dailyTrendConfig={dailyTrendConfig}
      />

      <OffensiveBottomRows
        activity={activity}
        recentActivity={recentActivity}
        activityLoaded={activityLoaded}
        recentFindings={recentFindings}
        findingsLoaded={findingsLoaded}
        tasks={tasks}
        sortedTasks={sortedTasks}
        tasksLoaded={tasksLoaded}
        assetByType={assetByType}
        assetMax={assetMax}
        totalAssets={totalAssets}
        assetsLoaded={assetsLoaded}
        traffic={traffic}
        trafficByCodes={trafficByCodes}
        trafficMax={trafficMax}
        recentTraffic={recentTraffic}
        trafficLoaded={trafficLoaded}
        stats={stats}
        statsLoaded={statsLoaded}
        settings={settings}
        settingsLoaded={settingsLoaded}
        activeProfile={activeProfile}
        pending={pending}
        pendingCount={pendingCount}
        pendingLoaded={pendingLoaded}
        pendingError={pollErrors.pending ?? null}
        rel={rel}
      />
    </div>
  );
}

export default function OffensivePage() {
  if (!OFFENSIVE) {
    return <OffensiveDefenseOnlyGuard />;
  }
  return <OffensiveConsoleContent />;
}
