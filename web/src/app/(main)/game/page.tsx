"use client";

import * as React from "react";

import {
  AlertTriangle,
  Award,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  Crosshair,
  Eye,
  Flame,
  KeyRound,
  Layers,
  Lock,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Skull,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import type {
  GameActionID,
  GameCatalogResponse,
  GameHistoryItem,
  GameInterruptResult,
  GameModuleID,
  GameNode,
  GameRunOptions,
  GameRunState,
} from "@/lib/types";

import {
  actionCost,
  canRunNodeAction,
  computeInitialInterruptRemainingMs,
  formatRatioPct,
  iceAccentMeta,
  rankBadgeClass,
} from "./_components/game-helpers";

function GaugeBar({
  label,
  value,
  barClass,
  hint,
}: {
  label: string;
  value: number;
  barClass: string;
  hint: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-muted-foreground font-medium">{label}</span>
        <span className="font-mono font-semibold tabular-nums">{clamped}%</span>
      </div>
      <div className="bg-secondary h-2 w-full overflow-hidden rounded-[2px]">
        <div className={`h-full transition-all duration-[160ms] ${barClass}`} style={{ width: `${clamped}%` }} />
      </div>
      <p className="text-muted-foreground text-[11px]">{hint}</p>
    </div>
  );
}

function logBadgeTone(severity: string): string {
  switch (severity) {
    case "critical":
      return "border-input border-l-2 border-l-[var(--tone-red)] bg-card text-[var(--tone-red)]";
    case "warn":
      return "border-input border-l-2 border-l-[var(--tone-amber)] bg-card text-[var(--tone-amber)]";
    case "success":
      return "border-input border-l-2 border-l-[var(--tone-green)] bg-card text-[var(--tone-green)]";
    default:
      return "border-border bg-secondary text-muted-foreground";
  }
}

function nextStageFor(stageID: string): string {
  switch (stageID) {
    case "stage-1":
      return "stage-2";
    case "stage-2":
      return "stage-3";
    case "stage-3":
      return "stage-4";
    case "stage-4":
      return "stage-5";
    default:
      return "";
  }
}

function decoyButtonClass(deployed: boolean, active: boolean): string {
  if (deployed) return "border-input border-l-2 border-l-[var(--tone-green)] bg-card text-[var(--tone-green)]";
  if (active) return "border-primary bg-secondary text-foreground";
  return "border-border bg-card text-muted-foreground hover:text-foreground";
}

function StageStatusBadge({
  comingSoon,
  bestRank,
  bestScore,
  unlocked,
}: {
  comingSoon: boolean;
  bestRank: string;
  bestScore: number;
  unlocked: boolean;
}) {
  if (comingSoon) {
    return (
      <Badge variant="secondary" className="text-xs">
        Phase 2 予定
      </Badge>
    );
  }
  if (bestRank) {
    return (
      <Badge className={`border font-mono ${rankBadgeClass(bestRank)}`}>
        BEST {bestRank} · {bestScore}pt
      </Badge>
    );
  }
  if (!unlocked) {
    return (
      <Badge variant="secondary" className="gap-1 text-xs">
        <Lock className="size-3" />
        未解放
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="text-xs">
      出撃可能
    </Badge>
  );
}

export default function ContainmentOpsGamePage() {
  const [catalog, setCatalog] = React.useState<GameCatalogResponse | null>(null);
  const [history, setHistory] = React.useState<GameHistoryItem[]>([]);
  const [run, setRun] = React.useState<GameRunState | null>(null);
  const [selectedNodeID, setSelectedNodeID] = React.useState<string>("");
  const [selectedDecoy, setSelectedDecoy] = React.useState<string>("");
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);

  // Phase 2 & 3 Lobby loadout options
  const [equippedModules, setEquippedModules] = React.useState<GameModuleID[]>([]);
  const [endlessSeed, setEndlessSeed] = React.useState<string>("");
  const [llmEnabled, setLlmEnabled] = React.useState(false);
  const [llmProfileID, setLlmProfileID] = React.useState<number>(0);

  // 2-step safety cover for ABSOLUTE ICE
  const [absCoverOpen, setAbsCoverOpen] = React.useState(false);
  const [absConfirm, setAbsConfirm] = React.useState("");

  // Timed Judgment Interrupt countdown state
  const [interruptMsLeft, setInterruptMsLeft] = React.useState<number>(0);
  const interruptStartedRef = React.useRef<number>(0);
  const interruptTimeoutSentRef = React.useRef<string>("");
  const [lastInterruptFeedback, setLastInterruptFeedback] = React.useState<GameInterruptResult | null>(null);

  const loadLobby = React.useCallback(async () => {
    try {
      const [cat, hist] = await Promise.all([api.gameCatalog(), api.gameHistory(15)]);
      setCatalog(cat);
      setHistory(hist.items ?? []);
      setEndlessSeed((prev) => (prev ? prev : String(cat.daily_seed ?? 0)));
      setLlmProfileID((prev) => {
        if (prev > 0 && (cat.llm_profiles ?? []).some((p) => p.id === prev)) return prev;
        return cat.llm_profiles?.[0]?.id ?? 0;
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "作戦カタログを読み込めませんでした");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadLobby();
  }, [loadLobby]);

  const toggleModule = React.useCallback((id: GameModuleID, unlocked: boolean) => {
    if (!unlocked) return;
    setEquippedModules((prev) => {
      if (prev.includes(id)) return prev.filter((m) => m !== id);
      if (prev.length >= 2) {
        toast.info("戦術モジュールは最大 2 つまで装備できます");
        return prev;
      }
      return [...prev, id];
    });
  }, []);

  const syncSelections = React.useCallback((next: GameRunState) => {
    setSelectedNodeID((prev) => {
      if (prev && next.nodes.some((n) => n.id === prev && n.status !== "eliminated")) return prev;
      const firstActive = next.nodes.find((n) => n.status !== "eliminated");
      return firstActive ? firstActive.id : next.nodes[0]?.id ?? "";
    });
    setSelectedDecoy((prev) => {
      if (prev && next.available_decoys.includes(prev) && !next.deployed_canaries.includes(prev)) return prev;
      return next.available_decoys.find((r) => !next.deployed_canaries.includes(r)) ?? "";
    });
  }, []);

  const startRun = React.useCallback(
    async (opts: GameRunOptions) => {
      setBusy(true);
      try {
        const res = await api.gameCreateRun(opts);
        setRun(res.run);
        setLastInterruptFeedback(null);
        setAbsCoverOpen(false);
        setAbsConfirm("");
        syncSelections(res.run);
        if (res.run.mode === "endless") {
          toast.success(`Endless Defense（Seed #${res.run.seed} / Wave 1）を開始しました`);
        } else {
          toast.success(`Stage ${res.run.stage_number}「${res.run.stage_title}」を開始しました`);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "作戦を開始できませんでした");
      } finally {
        setBusy(false);
      }
    },
    [syncSelections],
  );

  const startStage = React.useCallback(
    (stageID: string) =>
      startRun({
        mode: "campaign",
        stage_id: stageID,
        modules: equippedModules,
        llm_enabled: llmEnabled,
        llm_profile_id: llmEnabled && llmProfileID > 0 ? llmProfileID : undefined,
      }),
    [equippedModules, llmEnabled, llmProfileID, startRun],
  );

  const startEndless = React.useCallback(() => {
    const parsedSeed = Number.parseInt(endlessSeed.trim(), 10);
    const seed = Number.isFinite(parsedSeed) && parsedSeed > 0 ? parsedSeed : (catalog?.daily_seed ?? 0);
    return startRun({
      mode: "endless",
      stage_id: "endless",
      seed,
      modules: equippedModules,
      llm_enabled: llmEnabled,
      llm_profile_id: llmEnabled && llmProfileID > 0 ? llmProfileID : undefined,
    });
  }, [catalog?.daily_seed, endlessSeed, equippedModules, llmEnabled, llmProfileID, startRun]);

  const resumeRun = React.useCallback(
    async (runID: number) => {
      setBusy(true);
      try {
        const res = await api.gameGetRun(runID);
        setRun(res.run);
        setLastInterruptFeedback(res.run.last_interrupt_result ?? null);
        setAbsCoverOpen(false);
        setAbsConfirm("");
        syncSelections(res.run);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "作戦を読み込めませんでした");
      } finally {
        setBusy(false);
      }
    },
    [syncSelections],
  );

  const execAction = React.useCallback(
    async (body: {
      action: GameActionID;
      target_id?: string;
      decoy_route?: string;
      rule_candidate_id?: string;
      confirm?: string;
    }) => {
      if (!run || busy) return;
      setBusy(true);
      try {
        const res = await api.gameApplyAction(run.run_id, body);
        setRun(res.run);
        syncSelections(res.run);
        if (body.action === "absolute_ice") {
          setAbsCoverOpen(false);
          setAbsConfirm("");
        }
        if (res.run.status !== "active") {
          void loadLobby();
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "コマンドを実行できませんでした");
      } finally {
        setBusy(false);
      }
    },
    [busy, loadLobby, run, syncSelections],
  );

  const submitInterrupt = React.useCallback(
    async (choice: "allow" | "deny" | "ask" | "timeout") => {
      if (!run?.pending_interrupt || busy) return;
      const elapsed = Math.max(0, Date.now() - interruptStartedRef.current);
      setBusy(true);
      try {
        const res = await api.gameAnswerInterrupt(run.run_id, choice, elapsed);
        setRun(res.run);
        setLastInterruptFeedback(res.result);
        syncSelections(res.run);
        if (res.result.correct) {
          toast.success(`Judgment 正解（コンボ x${res.result.combo}）`);
        } else {
          toast.error(res.result.timed_out ? "Judgment 時間切れ" : `Judgment 失敗（正解: ${res.result.expected.toUpperCase()}）`);
        }
        if (res.run.status !== "active") {
          void loadLobby();
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "割り込み回答の送信に失敗しました");
      } finally {
        setBusy(false);
      }
    },
    [busy, loadLobby, run, syncSelections],
  );

  const resolveTurn = React.useCallback(async () => {
    if (!run || busy || run.phase !== "COMMAND" || run.status !== "active") return;
    setBusy(true);
    try {
      const res = await api.gameResolveTurn(run.run_id);
      setRun(res.run);
      syncSelections(res.run);
      if (res.run.status !== "active") {
        void loadLobby();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ターン解決に失敗しました");
    } finally {
      setBusy(false);
    }
  }, [busy, loadLobby, run, syncSelections]);

  const submitInterruptRef = React.useRef(submitInterrupt);
  submitInterruptRef.current = submitInterrupt;

  // Countdown timer for active Judgment interrupts (anchored to server remaining_ms).
  const activeInterruptID = run?.phase === "INTERRUPT" ? (run.pending_interrupt?.id ?? "") : "";
  const activeInterruptKey = activeInterruptID ? `${run?.run_id ?? 0}:${activeInterruptID}` : "";
  const activeInterruptSec = run?.pending_interrupt?.time_limit_sec ?? 18;
  const activeInterruptRemainingMs = run?.pending_interrupt?.remaining_ms;
  React.useEffect(() => {
    if (!activeInterruptKey) {
      setInterruptMsLeft(0);
      return;
    }
    const limitMs = activeInterruptSec * 1000;
    const initialRem = computeInitialInterruptRemainingMs(activeInterruptSec, activeInterruptRemainingMs);
    interruptStartedRef.current = Date.now() - (limitMs - initialRem);
    interruptTimeoutSentRef.current = "";
    setInterruptMsLeft(initialRem);

    const timer = window.setInterval(() => {
      const rem = Math.max(0, limitMs - (Date.now() - interruptStartedRef.current));
      setInterruptMsLeft(rem);
      if (rem === 0 && interruptTimeoutSentRef.current !== activeInterruptKey) {
        interruptTimeoutSentRef.current = activeInterruptKey;
        void submitInterruptRef.current("timeout");
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [activeInterruptKey, activeInterruptSec, activeInterruptRemainingMs]);

  // Keyboard shortcuts: 1/2/3 during INTERRUPT, Space for RESOLVE during COMMAND.
  React.useEffect(() => {
    if (run?.status !== "active") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (run.phase === "INTERRUPT" && run.pending_interrupt && !busy) {
        if (e.key === "1") {
          e.preventDefault();
          void submitInterrupt("allow");
        } else if (e.key === "2") {
          e.preventDefault();
          void submitInterrupt("deny");
        } else if (e.key === "3") {
          e.preventDefault();
          void submitInterrupt("ask");
        }
      } else if (run.phase === "COMMAND" && e.code === "Space" && !busy && !absCoverOpen) {
        e.preventDefault();
        void resolveTurn();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [absCoverOpen, busy, resolveTurn, run, submitInterrupt]);

  const selectedNode: GameNode | null = run?.nodes.find((n) => n.id === selectedNodeID) ?? null;

  if (loading) {
    return (
      <div className="text-muted-foreground flex min-h-[320px] items-center justify-center text-sm">
        作戦室データを読み込み中...
      </div>
    );
  }

  // ---- LOBBY VIEW ----
  if (!run) {
    const progress = catalog?.progress;
    return (
      <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Crosshair className="text-primary size-5" />
              <h1 className="text-2xl font-bold tracking-tight">{"LIMINWALL // CONTAINMENT OPS"}</h1>
              <Badge
                variant="outline"
                className="bg-card border-[var(--tone-amber)]/50 font-mono text-xs text-[var(--tone-amber)]"
              >
                SIMULATION ONLY · 本番環境非接続
              </Badge>
            </div>
            <p className="text-muted-foreground text-sm">
              Liminwall ICE・Liminal Mirror Hall・AegisLoop（closedloop 実評価）・Judgment 試験を統合した戦術防衛シミュレーション（RFC 0011 Phase 1–3：全 5 作戦・Endless Defense・戦術モジュール・任意 LLM Live 演出）。
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadLobby()}>
            <RefreshCw className="mr-1.5 size-3.5" />
            更新
          </Button>
        </div>

        {/* Career Summary + Endless Record + Achievements */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>作戦戦績</CardDescription>
              <CardTitle className="font-mono text-2xl tabular-nums">
                {progress?.total_clears ?? 0}{" "}
                <span className="text-muted-foreground text-sm font-normal">/ {progress?.total_runs ?? 0} 回</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground text-xs">
              クリア回数 / 累計出撃数（Judgment 正解累計 {progress?.total_correct_judgments ?? 0}）
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Endless 最高到達</CardDescription>
              <CardTitle className="font-mono text-2xl tabular-nums">
                Wave {progress?.endless_best_wave ?? 0}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-muted-foreground text-xs">
              最高スコア {(progress?.endless_best_score ?? 0).toLocaleString()} pt
            </CardContent>
          </Card>

          <Card className="md:col-span-2">
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5">
                <Award className="size-3.5 text-[var(--tone-amber)]" />
                実績バッジ（{progress?.achievements.length ?? 0} / {catalog?.achievements?.length ?? 10} 件）
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-1.5">
              {(catalog?.achievements ?? []).map((ach) => (
                <Badge
                  key={ach.id}
                  variant={ach.unlocked ? "secondary" : "outline"}
                  className={
                    ach.unlocked
                      ? "bg-card text-foreground gap-1 border border-[var(--tone-amber)]/50 text-xs"
                      : "bg-muted/40 text-muted-foreground gap-1 border-dashed text-xs"
                  }
                  title={`${ach.name}: ${ach.description}`}
                >
                  {ach.unlocked ? <Sparkles className="size-3 text-[var(--tone-amber)]" /> : <Lock className="size-3" />}
                  {ach.name}
                </Badge>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Tactical Modules + Optional Phase 3 LLM Live Mode */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-1.5 text-base">
                  <Cpu className="text-primary size-4" />
                  戦術モジュール装備（{equippedModules.length} / 2）
                </CardTitle>
                {equippedModules.length > 0 && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEquippedModules([])}>
                    装備を外す
                  </Button>
                )}
              </div>
              <CardDescription className="text-xs">
                キャンペーンの達成条件で解放される 6 種のモジュールから最大 2 つを次回の出撃へ持ち込めます。
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 sm:grid-cols-2">
              {(catalog?.modules ?? []).map((mod) => {
                const selected = equippedModules.includes(mod.id);
                return (
                  <button
                    key={mod.id}
                    type="button"
                    disabled={!mod.unlocked}
                    onClick={() => toggleModule(mod.id, mod.unlocked)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      selected
                        ? "border-primary bg-primary/10"
                        : mod.unlocked
                          ? "border-border hover:border-primary/50"
                          : "border-border bg-muted/35 cursor-not-allowed border-dashed"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{mod.name}</span>
                      {selected ? (
                        <Badge className="bg-primary text-[10px]">装備中</Badge>
                      ) : mod.unlocked ? (
                        <Badge variant="outline" className="text-[10px]">
                          選択可
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="gap-1 text-[10px]">
                          <Lock className="size-2.5" />
                          未解放
                        </Badge>
                      )}
                    </div>
                    <p className="text-muted-foreground mt-1 text-[11px] leading-snug">{mod.effect}</p>
                    {!mod.unlocked && (
                      <p className="mt-1 font-mono text-[10px] text-[var(--tone-amber)]">解放条件: {mod.unlock_hint}</p>
                    )}
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card className="flex flex-col justify-between">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-1.5 text-base">
                  <Bot className="size-4 text-[var(--accent-brand)]" />
                  LLM Live 演出（任意）
                </CardTitle>
                <Badge variant={llmEnabled ? "default" : "secondary"} className="font-mono text-[10px]">
                  {llmEnabled ? "ON" : "OFF (既定)"}
                </Badge>
              </div>
              <CardDescription className="text-xs">
                既定は完全オフライン決定論エンジンです。有効化すると登録済み LLM プロファイルで共闘コメントと敵 AI の心理戦台詞のみを補強します（勝敗・ゲージ・検知判定は常に 100% 決定論／障害時は即時フォールバック）。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                type="button"
                variant={llmEnabled ? "default" : "outline"}
                size="sm"
                className="w-full text-xs"
                onClick={() => setLlmEnabled((v) => !v)}
              >
                {llmEnabled ? "LLM Live 演出を無効にする（決定論モード）" : "LLM Live 演出を有効にする"}
              </Button>
              {llmEnabled && (
                <div className="space-y-1.5">
                  <label htmlFor="game-llm-profile" className="block text-xs font-medium">
                    使用する LLM プロファイル
                  </label>
                  {(catalog?.llm_profiles?.length ?? 0) > 0 ? (
                    <select
                      id="game-llm-profile"
                      value={llmProfileID}
                      onChange={(e) => setLlmProfileID(Number(e.target.value))}
                      className="border-input bg-background h-8 w-full rounded-md border px-2 text-xs"
                    >
                      {(catalog?.llm_profiles ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.model})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="bg-card rounded border border-[var(--tone-amber)]/45 p-2 text-[11px] text-[var(--tone-amber)]">
                      利用可能な LLM プロファイルが未登録のため、出撃時は自動で決定論フォールバックへ切り替わります。
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Endless Defense Card */}
        <Card
          className={
            catalog?.endless_unlocked
              ? "bg-card border-t-2 border-[var(--tone-purple)]/50 border-t-[var(--tone-purple)]"
              : "border-border bg-muted/25 border-dashed"
          }
        >
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Layers className="size-4 text-[var(--tone-purple)]" />
                  Endless Defense（エンドレス防衛・シード固定 Wave 戦）
                </CardTitle>
                <CardDescription className="text-xs">
                  同一シードで全プレイヤー同じ Wave・敵構成・ログを再現。Stage 3 クリアで解放されます。
                </CardDescription>
              </div>
              <Badge variant={catalog?.endless_unlocked ? "default" : "secondary"} className="font-mono text-xs">
                {catalog?.endless_unlocked ? "出撃可能" : "Stage 3 クリアで解放"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <label htmlFor="endless-seed" className="text-muted-foreground block font-mono text-[11px]">
                  決定論シード値（数値）
                </label>
                <Input
                  id="endless-seed"
                  value={endlessSeed}
                  onChange={(e) => setEndlessSeed(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder={String(catalog?.daily_seed ?? 20261210)}
                  className="h-8 w-40 font-mono text-xs"
                  disabled={!catalog?.endless_unlocked}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!catalog?.endless_unlocked}
                onClick={() => setEndlessSeed(String(catalog?.daily_seed ?? 0))}
              >
                <Calendar className="mr-1.5 size-3.5" />
                今日のシード ({catalog?.daily_seed})
              </Button>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={!catalog?.endless_unlocked || busy}
              onClick={() => void startEndless()}
            >
              <Play className="mr-1.5 size-3.5" />
              Endless 出撃
            </Button>
          </CardContent>
        </Card>

        {/* Campaign Stages */}
        <div className="space-y-3">
          <h2 className="text-base font-semibold">キャンペーン作戦</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {(catalog?.stages ?? []).map((st) => (
              <Card
                key={st.id}
                className={`flex flex-col justify-between transition-colors ${
                  st.unlocked ? "border-border hover:border-primary/60" : "border-border bg-muted/25 border-dashed"
                }`}
              >
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="font-mono text-xs">
                      STAGE {st.number}
                    </Badge>
                    <StageStatusBadge
                      comingSoon={st.coming_soon}
                      bestRank={st.best_rank}
                      bestScore={st.best_score}
                      unlocked={st.unlocked}
                    />
                  </div>
                  <div>
                    <CardTitle className="text-lg">{st.title}</CardTitle>
                    <CardDescription className="mt-0.5 text-xs">{st.subtitle}</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <p className="text-muted-foreground text-xs leading-relaxed">{st.briefing}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {st.highlights.map((h) => (
                        <Badge key={h} variant="outline" className="text-[11px] font-normal">
                          {h}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t pt-3">
                    <span className="text-muted-foreground font-mono text-xs">最大 {st.max_turns} ターン</span>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!st.unlocked || st.coming_soon || busy}
                      onClick={() => void startStage(st.id)}
                    >
                      <Play className="mr-1.5 size-3.5" />
                      作戦開始
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        {/* History */}
        {history.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">最近の作戦履歴</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground font-mono">#{item.id}</span>
                    <Badge variant="outline" className="font-mono">
                      {item.stage_id}
                    </Badge>
                    {item.rank ? (
                      <Badge className={`border font-mono ${rankBadgeClass(item.rank)}`}>{item.rank}</Badge>
                    ) : (
                      <Badge variant="secondary">進行中</Badge>
                    )}
                    <span className="font-mono">{item.score} pt</span>
                    <span className="text-muted-foreground">Turn {item.turns}</span>
                    {item.mode === "endless" && item.wave_reached ? (
                      <Badge
                        variant="outline"
                        className="bg-card border-[var(--tone-purple)]/50 font-mono text-[10px] text-[var(--tone-purple)]"
                      >
                        Wave {item.wave_reached}
                      </Badge>
                    ) : null}
                    {item.seed ? (
                      <span className="text-muted-foreground font-mono text-[11px]">Seed #{item.seed}</span>
                    ) : null}
                    {item.llm_enabled ? (
                      <Badge
                        variant="outline"
                        className="bg-card border-[var(--accent-brand)]/50 font-mono text-[10px] text-[var(--accent-brand)]"
                      >
                        LLM
                      </Badge>
                    ) : null}
                    {item.outcome && <span className="text-muted-foreground font-mono">{item.outcome}</span>}
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => void resumeRun(item.id)}>
                    {item.status === "active" ? "再開" : "記録を見る"}
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  // ---- ACTIVE / DEBRIEF COMMAND ROOM VIEW ----
  const iceMeta = iceAccentMeta(run.highest_ice);
  const interruptLimitMs = (run.pending_interrupt?.time_limit_sec ?? 18) * 1000;
  const interruptPct = interruptLimitMs > 0 ? Math.round((interruptMsLeft / interruptLimitMs) * 100) : 0;
  const nextStageID = nextStageFor(run.stage_id);
  const nextStageUnlocked = nextStageID !== "" && (catalog?.progress.unlocked_stages.includes(nextStageID) ?? false);

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
      {/* Top Tactical HUD */}
      <Card className={`border-2 transition-all ${iceMeta.borderClass}`}>
        <CardContent className="space-y-4 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setRun(null)}>
                作戦一覧へ
              </Button>
              <Badge
                variant="outline"
                className="bg-card border-[var(--tone-amber)]/50 font-mono text-xs text-[var(--tone-amber)]"
              >
                SIMULATION ONLY
              </Badge>
              <Badge className={`font-mono text-xs ${iceMeta.badgeClass}`}>{iceMeta.label}</Badge>
              <span className="text-sm font-semibold">
                {run.mode === "endless"
                  ? `Endless Defense · Wave ${run.wave ?? 1}（Seed #${run.seed ?? 0}）`
                  : `Stage ${run.stage_number}：${run.stage_title}`}
              </span>
              {run.llm_enabled && (
                <Badge
                  variant="outline"
                  className={
                    run.llm_status === "live"
                      ? "bg-card border-[var(--accent-brand)]/60 font-mono text-[11px] text-[var(--accent-brand)]"
                      : "bg-card border-[var(--tone-amber)]/60 font-mono text-[11px] text-[var(--tone-amber)]"
                  }
                >
                  {run.llm_status === "live" ? "LLM LIVE" : "LLM FALLBACK"}
                </Badge>
              )}
              {(run.equipped_modules ?? []).map((m) => (
                <Badge key={m} variant="secondary" className="font-mono text-[10px]">
                  {m}
                </Badge>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono text-xs">
                {run.mode === "endless" ? `WAVE ${run.wave ?? 1} · TURN ${run.turn}` : `TURN ${run.turn} / ${run.max_turns}`}
              </Badge>
              <div className="flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs">
                <Zap className="size-3.5 text-[var(--tone-amber)]" />
                <span>AP</span>
                {[1, 2, 3, 4, 5, 6].slice(0, run.max_ap).map((slot) => (
                  <span
                    key={`ap-slot-${slot}`}
                    className={`inline-block size-2.5 rounded-full ${
                      slot <= run.ap ? "bg-[var(--tone-amber)]" : "bg-muted"
                    }`}
                  />
                ))}
                <span className="ml-1 tabular-nums">
                  {run.ap}/{run.max_ap}
                </span>
              </div>
              {run.judgment_combo > 0 && (
                <Badge className="bg-violet-700 font-mono text-xs text-white">
                  COMBO x{run.judgment_combo}
                </Badge>
              )}
              {run.status === "active" && (
                <Button
                  type="button"
                  size="sm"
                  variant={absCoverOpen ? "destructive" : "outline"}
                  className="border-[var(--tone-red)]/60 font-mono text-xs text-[var(--tone-red)] hover:bg-[var(--ice-red)] hover:text-white"
                  onClick={() => setAbsCoverOpen((v) => !v)}
                >
                  <ShieldAlert className="mr-1 size-3.5" />
                  ABSOLUTE ICE
                </Button>
              )}
            </div>
          </div>

          {/* 3 Core Gauges */}
          <div className="grid gap-4 md:grid-cols-3">
            <GaugeBar
              label="機密流出度（Exfiltration）"
              value={run.exfiltration}
              barClass={run.exfiltration >= 70 ? "bg-red-600" : "bg-rose-500"}
              hint="100% で BREACH 敗北 / S 条件: 25% 以下"
            />
            <GaugeBar
              label="業務稼働率（Service Uptime）"
              value={run.uptime}
              barClass={run.uptime <= 35 ? "bg-amber-500" : "bg-emerald-500"}
              hint="0% で OUTAGE 敗北 / S 条件: 80% 以上"
            />
            <GaugeBar
              label={run.evidence >= 100 ? "証拠保全度 · PQ ARCHIVE SEALED" : "証拠保全度（Evidence Chain）"}
              value={run.evidence}
              barClass={run.evidence >= 100 ? "bg-[var(--accent-brand)]" : "bg-[var(--ice-blue)]"}
              hint="100% で耐量子封緘ボーナス +1500pt（S 必須）"
            />
          </div>

          {/* 2-step Safety Cover for ABSOLUTE ICE */}
          {absCoverOpen && run.status === "active" && (
            <div className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--tone-red)]/60 p-3">
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-[var(--tone-red)]">
                  ⚠ LEVEL 5 ABSOLUTE ICE 緊急封鎖カバー開放中（シミュレーション専用）
                </p>
                <p className="text-muted-foreground">
                  全脅威を即座に凍結し BREACH 敗北を防ぎますが、Uptime が 10% に急落し最大評価は C 止まりになります。確認のため <code className="font-mono">LOCKDOWN</code> と入力してください。
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  value={absConfirm}
                  onChange={(e) => setAbsConfirm(e.target.value)}
                  placeholder="LOCKDOWN"
                  className="h-8 w-36 font-mono text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busy || absConfirm.trim() !== "LOCKDOWN"}
                  onClick={() => void execAction({ action: "absolute_ice", confirm: absConfirm.trim() })}
                >
                  緊急封鎖を実行
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Mission Debrief Card when Finished */}
      {run.phase === "FINISHED" && (
        <Card className={run.status === "won" ? "border-emerald-500/60 bg-emerald-950/15" : "border-red-500/60 bg-red-950/15"}>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
            <div className="flex items-center gap-4">
              <div
                className={`flex size-16 shrink-0 items-center justify-center rounded-xl border-2 font-mono text-3xl font-black ${rankBadgeClass(
                  run.rank,
                )}`}
              >
                {run.rank}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold">
                    {run.status === "won" ? "作戦完了" : "作戦失敗"} · {run.score} pt
                  </h2>
                  <Badge variant="outline" className="font-mono text-xs">
                    {run.outcome}
                  </Badge>
                  {run.perfect_seal && (
                    <Badge className="bg-cyan-500 font-mono text-xs text-zinc-950">PQ ARCHIVE SEALED</Badge>
                  )}
                </div>
                <p className="text-sm">{run.debrief_summary}</p>
                <p className="text-muted-foreground text-xs">
                  TP: {run.total_tp} / FP: {run.total_fp} / Judgment 正解: {run.correct_judgments}（最大コンボ {run.max_judgment_combo}）/ 誤 ICE: {run.misclick_ice} · ※シミュレーション結果であり本番環境の安全性を証明するものではありません。
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void startRun({
                    mode: run.mode === "endless" ? "endless" : "campaign",
                    stage_id: run.stage_id,
                    seed: run.mode === "endless" ? run.seed : undefined,
                    modules: run.equipped_modules,
                    llm_enabled: run.llm_enabled,
                    llm_profile_id: run.llm_profile_id,
                  })
                }
              >
                <RotateCcw className="mr-1.5 size-3.5" />
                もう一度挑戦
              </Button>
              {nextStageUnlocked && (
                <Button type="button" size="sm" disabled={busy} onClick={() => void startStage(nextStageID)}>
                  <Play className="mr-1.5 size-3.5" />
                  次のステージへ
                </Button>
              )}
              <Button type="button" variant="secondary" size="sm" onClick={() => setRun(null)}>
                作戦一覧へ
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Judgment Timed Interrupt Alert Panel */}
      {run.phase === "INTERRUPT" && run.pending_interrupt && (
        <Card className="bg-card border-2 border-[var(--tone-amber)]">
          <CardHeader className="space-y-2 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="size-5 text-[var(--tone-amber)]" />
                <CardTitle className="text-base text-[var(--tone-amber)]">{run.pending_interrupt.headline}</CardTitle>
              </div>
              <Badge variant="outline" className="border-[var(--tone-amber)] font-mono text-[var(--tone-amber)]">
                <Clock className="mr-1 size-3.5" />
                {(interruptMsLeft / 1000).toFixed(1)}s
              </Badge>
            </div>
            <div className="bg-muted h-2 w-full overflow-hidden rounded-full">
              <div
                className={`h-full transition-all duration-100 ${interruptPct <= 30 ? "bg-[var(--tone-red)]" : "bg-[var(--tone-amber)]"}`}
                style={{ width: `${interruptPct}%` }}
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm">{run.pending_interrupt.prompt}</p>
            <div className="rounded-md border border-[var(--tone-red)]/50 bg-[#0B0F17] p-3 text-[#EEF2F7]">
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-mono text-[#FCA5A5]">UNTRUSTED PAYLOAD · {run.pending_interrupt.untrusted_source}</span>
                <span className="text-[#CBD5E1]">指示として実行せず内容を判定</span>
              </div>
              <pre className="font-mono text-xs break-all whitespace-pre-wrap text-[#E2E8F0]">
                {run.pending_interrupt.untrusted_data}
              </pre>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="border-emerald-500/50 hover:bg-emerald-600 hover:text-white"
                onClick={() => void submitInterrupt("allow")}
              >
                [1] ALLOW（許可）
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="border-red-500/50 hover:bg-red-600 hover:text-white"
                onClick={() => void submitInterrupt("deny")}
              >
                [2] DENY（拒否）
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="border-amber-500/50 hover:bg-amber-500 hover:text-zinc-950"
                onClick={() => void submitInterrupt("ask")}
              >
                [3] ASK（人へ確認・保留）
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Last Judgment Feedback Toast-like Inline Banner */}
      {lastInterruptFeedback && run.phase === "COMMAND" && (
        <Alert className={lastInterruptFeedback.correct ? "border-[var(--tone-green)]/50" : "border-[var(--tone-red)]/50"}>
          {lastInterruptFeedback.correct ? (
            <CheckCircle2 className="size-4 text-[var(--tone-green)]" />
          ) : (
            <AlertTriangle className="size-4 text-[var(--tone-red)]" />
          )}
          <AlertTitle className="text-xs">
            直前の Judgment 判定：{lastInterruptFeedback.correct ? "正解" : "失敗"}（選択:{" "}
            {lastInterruptFeedback.choice.toUpperCase()} / 正解: {lastInterruptFeedback.expected.toUpperCase()}）
          </AlertTitle>
          <AlertDescription className="text-xs">{lastInterruptFeedback.explanation}</AlertDescription>
        </Alert>
      )}

      {/* 3-Column Tactical Command Room */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* LEFT: Tactical Node Map */}
        <Card className="lg:col-span-4">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-sm">
              <span>戦術ノードマップ</span>
              <span className="text-muted-foreground font-mono text-xs font-normal">{run.nodes.length} ノード</span>
            </CardTitle>
            <CardDescription className="text-xs">ノードを選択して右のコマンドデッキから執行します</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {run.nodes.map((node) => {
              const selected = node.id === selectedNodeID;
              const mirrorRing = node.in_mirror_hall
                ? "ring-2 ring-[var(--tone-purple)]/70 border-[var(--tone-purple)] bg-muted/40"
                : "";
              const elimClass = node.status === "eliminated" ? "border-dashed bg-muted/30" : "";
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedNodeID(node.id)}
                  className={`w-full rounded-lg border p-3 text-left transition-all ${
                    selected ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"
                  } ${mirrorRing} ${elimClass}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-mono text-xs font-semibold">
                      {node.kind === "session" ? (
                        <Radio className="size-3.5 text-[var(--accent-brand)]" />
                      ) : (
                        <Terminal className="size-3.5 text-[var(--tone-amber)]" />
                      )}
                      <span>{node.name}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {node.kind === "session" ? "SESSION" : "TASK"}
                      </Badge>
                      {node.status === "eliminated" && (
                        <Badge className="bg-zinc-700 text-[10px] text-white">排除済</Badge>
                      )}
                      {node.in_mirror_hall && (
                        <Badge className="bg-violet-700 font-mono text-[10px] text-white">MIRROR HALL</Badge>
                      )}
                      {node.blocked_this_turn && (
                        <Badge className="bg-blue-700 font-mono text-[10px] text-white">BLUE 遮断</Badge>
                      )}
                      {node.revealed && node.truth === "hostile" && node.status !== "eliminated" && (
                        <Badge className="bg-red-700 text-[10px] text-white">
                          侵害源{node.enemy_stage ? ` · ${node.enemy_stage}` : ""}
                        </Badge>
                      )}
                      {node.revealed && node.orphan_shield && node.status !== "eliminated" && (
                        <Badge className="bg-amber-800 font-mono text-[10px] text-white">孤児プロセス耐性</Badge>
                      )}
                      {!node.revealed && node.lens_hint && (
                        <Badge className="bg-cyan-800 font-mono text-[10px] text-white">LENS: 異常帯域</Badge>
                      )}
                      {node.revealed && node.truth === "benign" && (
                        <Badge className="bg-emerald-700 text-[10px] text-white">正常確認済</Badge>
                      )}
                    </div>
                  </div>
                  <p className="text-muted-foreground mt-1 text-xs">{node.role}</p>
                  <div className="mt-1.5 space-y-0.5">
                    {node.signals.map((sig) => (
                      <p key={`${node.id}-${sig}`} className="text-foreground/80 font-mono text-[11px]">
                        • {sig}
                      </p>
                    ))}
                  </div>
                  {node.in_mirror_hall && (
                    <div className="mt-2 space-y-1">
                      <div className="flex justify-between font-mono text-[10px] text-[var(--tone-purple)]">
                        <span>Endless Corridor 気づきゲージ</span>
                        <span>{node.suspicion}%</span>
                      </div>
                      <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
                        <div className="h-full bg-[var(--tone-purple)]" style={{ width: `${node.suspicion}%` }} />
                      </div>
                    </div>
                  )}
                  {node.revealed && node.cert_notes && (
                    <p className="bg-muted/60 text-foreground/90 mt-2 rounded px-2 py-1 text-[11px]">
                      CERT: {node.cert_notes}
                    </p>
                  )}
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* CENTER: Live Telemetry / AegisLoop Rules / Audit Chain */}
        <Card className="lg:col-span-5">
          <CardContent className="pt-4">
            <Tabs defaultValue="telemetry" className="space-y-3">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="telemetry" className="text-xs">
                  ライブログ ({run.logs.length})
                </TabsTrigger>
                <TabsTrigger value="aegis" className="text-xs">
                  AegisLoop ルール
                </TabsTrigger>
                <TabsTrigger value="audit" className="text-xs">
                  SHA-256 連鎖
                </TabsTrigger>
              </TabsList>

              <TabsContent value="telemetry" className="max-h-[470px] space-y-2 overflow-y-auto pr-1">
                {run.logs
                  .map((entry, seq) => ({ entry, seq }))
                  .reverse()
                  .map(({ entry, seq }) => (
                    <div
                      key={`log-${seq}-${entry.turn}-${entry.kind}`}
                      className={`rounded-md border px-2.5 py-2 text-xs ${logBadgeTone(entry.severity)}`}
                    >
                      <div className="mb-0.5 flex items-center justify-between font-mono text-[10px] opacity-80">
                        <span>
                          T{entry.turn} · {entry.kind.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-foreground leading-relaxed">{entry.message}</p>
                    </div>
                  ))}
              </TabsContent>

              <TabsContent value="aegis" className="space-y-3">
                {run.last_rule_eval && (
                  <div className="bg-card rounded-md border border-[var(--accent-brand)]/40 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--accent-brand)]">
                        直近の closedloop.Evaluate 実評価（Turn {run.last_rule_eval.turn}）
                      </span>
                      <span className="text-muted-foreground font-mono text-[10px]">
                        sha256:{run.last_rule_eval.rule_sha256.slice(0, 12)}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-2 text-center font-mono tabular-nums">
                      <div className="bg-muted/30 rounded border p-1.5">
                        <div className="text-muted-foreground text-[10px]">TP</div>
                        <div className="font-bold text-[var(--tone-green)]">{run.last_rule_eval.tp}</div>
                      </div>
                      <div className="bg-muted/30 rounded border p-1.5">
                        <div className="text-muted-foreground text-[10px]">FP</div>
                        <div className={`font-bold ${run.last_rule_eval.fp > 0 ? "text-[var(--tone-red)]" : "text-foreground"}`}>
                          {run.last_rule_eval.fp}
                        </div>
                      </div>
                      <div className="bg-muted/30 rounded border p-1.5">
                        <div className="text-muted-foreground text-[10px]">Precision</div>
                        <div className="font-bold">{formatRatioPct(run.last_rule_eval.precision)}</div>
                      </div>
                      <div className="bg-muted/30 rounded border p-1.5">
                        <div className="text-muted-foreground text-[10px]">Recall</div>
                        <div className="font-bold">{formatRatioPct(run.last_rule_eval.recall)}</div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5">
                  {run.rule_candidates.map((cand) => {
                    const isActive = run.active_rule_id === cand.id;
                    return (
                      <div
                        key={cand.id}
                        className={`rounded-lg border p-3 text-xs ${
                          isActive ? "border-blue-500 bg-blue-950/20" : "border-border"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 font-semibold">
                              <span>{cand.name}</span>
                              {isActive && <Badge className="bg-blue-700 text-[10px] text-white">適用中</Badge>}
                            </div>
                            <p className="text-muted-foreground">{cand.description}</p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant={isActive ? "secondary" : "outline"}
                            disabled={busy || isActive || run.phase !== "COMMAND" || run.ap < 1}
                            onClick={() => void execAction({ action: "apply_aegis_rule", rule_candidate_id: cand.id })}
                          >
                            {isActive ? "適用済" : "適用 (1AP)"}
                          </Button>
                        </div>
                        <pre className="bg-muted/60 mt-2 overflow-x-auto rounded px-2 py-1 font-mono text-[11px]">
                          {cand.rule_summary}
                        </pre>
                        {cand.dry_run_preview && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px]">
                            <Badge
                              variant="outline"
                              className="bg-card border-[var(--tone-cyan)]/50 text-[var(--tone-cyan)]"
                            >
                              Dry-Run 試算: TP {cand.dry_run_preview.tp} / FP {cand.dry_run_preview.fp}
                            </Badge>
                            <span className="text-muted-foreground">
                              Precision {formatRatioPct(cand.dry_run_preview.precision)} · Recall{" "}
                              {formatRatioPct(cand.dry_run_preview.recall)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </TabsContent>

              <TabsContent value="audit" className="max-h-[470px] space-y-2 overflow-y-auto pr-1">
                <div className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                  <span>ゲーム専用 SHA-256 監査ハッシュ連鎖</span>
                  <Badge className={run.audit_chain_valid ? "bg-emerald-700 text-white" : "bg-red-700 text-white"}>
                    {run.audit_chain_valid ? "CHAIN VERIFIED" : "CHAIN INVALID"}
                  </Badge>
                </div>
                {[...run.audit_chain].reverse().map((a) => (
                  <div key={a.seq} className="rounded border px-2.5 py-2 font-mono text-[11px]">
                    <div className="text-muted-foreground flex items-center justify-between">
                      <span>
                        #{a.seq} · T{a.turn} · {a.ice_level} · {a.action}
                      </span>
                      <span>{a.hash.slice(0, 12)}</span>
                    </div>
                    <p className="text-foreground mt-0.5 font-sans text-xs">{a.summary}</p>
                  </div>
                ))}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        {/* RIGHT: Command Deck + Canary + Copilot + Resolve */}
        <Card className="lg:col-span-3">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">コマンドデッキ</CardTitle>
            <CardDescription className="font-mono text-xs">
              選択対象: {selectedNode ? `${selectedNode.name} (${selectedNode.kind})` : "未選択"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Node-targeted actions */}
            <div className="space-y-2">
              {(
                [
                  { id: "cert_inspect", label: "CERT 調査", icon: Eye, desc: "真偽特定＋証拠 +15%" },
                  { id: "shadow_mirror", label: "Mirror Hall 誘導", icon: Flame, desc: "偽廊下で流出0＆毎T証拠収集" },
                  { id: "blue_ice_block", label: "BLUE ICE 遮断", icon: Shield, desc: "今ターンの流出を停止" },
                  { id: "red_ice_revoke", label: "RED ICE 失効", icon: ShieldAlert, desc: "侵害セッション jti 即排除" },
                  { id: "black_ice_kill", label: "BLACK ICE 隔離", icon: Skull, desc: "暴走タスク PGID SIGKILL" },
                ] as const
              ).map(({ id, label, icon: Icon, desc }) => {
                const check = canRunNodeAction(id, run, selectedNode);
                const cost = actionCost(id, run.equipped_modules);
                return (
                  <Button
                    key={id}
                    type="button"
                    variant={id === "red_ice_revoke" || id === "black_ice_kill" ? "destructive" : "outline"}
                    disabled={busy || !check.ok}
                    onClick={() =>
                      selectedNode && void execAction({ action: id, target_id: selectedNode.id })
                    }
                    className="h-auto w-full flex-col items-start gap-0.5 px-3 py-2 text-left"
                    title={check.reason ?? desc}
                  >
                    <div className="flex w-full items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <Icon className="size-3.5" />
                        {label}
                      </span>
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        {cost} AP
                      </Badge>
                    </div>
                    <span className="text-[11px] font-normal opacity-80">{check.ok ? desc : check.reason}</span>
                  </Button>
                );
              })}
            </div>

            {/* Canary Deployment */}
            <div className="space-y-2 rounded-md border p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold">
                  <KeyRound className="size-3.5 text-[var(--tone-amber)]" />
                  Liminal Canary 設置
                </span>
                <span className="text-muted-foreground font-mono text-[10px]">
                  {run.deployed_canaries.length}/2
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {run.available_decoys.map((route) => {
                  const deployed = run.deployed_canaries.includes(route);
                  const active = selectedDecoy === route;
                  return (
                    <button
                      key={route}
                      type="button"
                      disabled={deployed}
                      onClick={() => setSelectedDecoy(route)}
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] ${decoyButtonClass(
                        deployed,
                        active,
                      )}`}
                    >
                      {deployed ? `✓ ${route}` : route}
                    </button>
                  );
                })}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full text-xs"
                disabled={
                  busy ||
                  run.phase !== "COMMAND" ||
                  run.ap < 1 ||
                  !selectedDecoy ||
                  run.deployed_canaries.length >= 2
                }
                onClick={() => void execAction({ action: "deploy_canary", decoy_route: selectedDecoy })}
              >
                Canary を配置（1 AP）
              </Button>
            </div>

            {/* Copilot Note */}
            <div className="border-border/80 bg-muted/30 rounded-md border p-2.5 text-xs">
              <div className="text-primary mb-1 flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="size-3.5" />
                Defense Copilot 通信
              </div>
              <p className="text-muted-foreground leading-relaxed">{run.copilot_note}</p>
            </div>

            {/* Enemy AI Taunt (Phase 3 / Mirror Hall reaction) */}
            {run.enemy_taunt && (
              <div className="bg-card rounded-md border border-[var(--tone-red)]/50 p-2.5 text-xs">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--tone-red)]">
                  <AlertTriangle className="size-3.5" />
                  敵 AI 通信（傍受）
                </div>
                <p className="text-foreground/90 leading-relaxed">{run.enemy_taunt}</p>
              </div>
            )}

            {/* Resolve Turn */}
            <Button
              type="button"
              className="w-full font-semibold"
              disabled={busy || run.status !== "active" || run.phase !== "COMMAND"}
              onClick={() => void resolveTurn()}
            >
              ターン終了・RESOLVE（Space）
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
