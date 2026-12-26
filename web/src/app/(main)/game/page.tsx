"use client";

import * as React from "react";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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

import { GameCommandRoom } from "./_components/game-command-room";
import { computeInitialInterruptRemainingMs } from "./_components/game-helpers";
import { GameLobbyView } from "./_components/game-lobby-view";

function GameLobbySkeleton() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6" aria-busy="true">
      <span className="sr-only">作戦室データを読み込み中...</span>
      <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-4 w-full max-w-xl" />
        </div>
        <Skeleton className="h-7 w-20" />
      </div>
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="space-y-2 pb-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-7 w-24" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-3.5 w-36" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="space-y-2 pb-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-7 w-24" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-3.5 w-32" />
          </CardContent>
        </Card>
        <Card className="md:col-span-2">
          <CardHeader className="pb-2">
            <Skeleton className="h-4 w-36" />
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {["a", "b", "c", "d", "e", "f"].map((id) => (
              <Skeleton key={id} className="h-5 w-24" />
            ))}
          </CardContent>
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {["s1", "s2", "s3"].map((id) => (
          <Card key={id}>
            <CardHeader className="space-y-2">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-6 w-44" />
              <Skeleton className="h-3.5 w-full" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-7 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function ContainmentOpsGamePage() {
  const [catalog, setCatalog] = React.useState<GameCatalogResponse | null>(null);
  const [history, setHistory] = React.useState<GameHistoryItem[]>([]);
  const [run, setRun] = React.useState<GameRunState | null>(null);
  const [selectedNodeID, setSelectedNodeID] = React.useState<string>("");
  const [selectedDecoy, setSelectedDecoy] = React.useState<string>("");
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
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
    setLoadError(null);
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
      const msg = err instanceof Error ? err.message : "作戦カタログを読み込めませんでした";
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  const retryLobby = React.useCallback(async () => {
    setLoading(true);
    await loadLobby();
  }, [loadLobby]);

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
      return firstActive ? firstActive.id : (next.nodes[0]?.id ?? "");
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
          toast.error(
            res.result.timed_out ? "Judgment 時間切れ" : `Judgment 失敗（正解: ${res.result.expected.toUpperCase()}）`,
          );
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
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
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
        if (target && (target.tagName === "BUTTON" || target.closest("button, a, [role='button'], [role='tab']"))) {
          return;
        }
        e.preventDefault();
        void resolveTurn();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [absCoverOpen, busy, resolveTurn, run, submitInterrupt]);

  const selectedNode: GameNode | null = run?.nodes.find((n) => n.id === selectedNodeID) ?? null;

  if (loading && !run && !catalog) {
    return <GameLobbySkeleton />;
  }

  // ---- LOBBY LOAD ERROR VIEW ----
  if (!run && !catalog && loadError) {
    return (
      <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
        <Alert
          variant="destructive"
          className="border-input bg-card border-l-2 border-l-[var(--tone-red)] text-[var(--tone-red)]"
        >
          <AlertTriangle className="size-4" />
          <AlertTitle>作戦カタログを読み込めませんでした</AlertTitle>
          <AlertDescription className="text-foreground mt-2 space-y-3">
            <p className="[overflow-wrap:anywhere]">{loadError}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void retryLobby()}>
              <RotateCcw className="size-3.5" />
              再試行
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  // ---- LOBBY VIEW ----
  if (!run) {
    return (
      <GameLobbyView
        catalog={catalog}
        history={history}
        busy={busy}
        equippedModules={equippedModules}
        setEquippedModules={setEquippedModules}
        toggleModule={toggleModule}
        endlessSeed={endlessSeed}
        setEndlessSeed={setEndlessSeed}
        llmEnabled={llmEnabled}
        setLlmEnabled={setLlmEnabled}
        llmProfileID={llmProfileID}
        setLlmProfileID={setLlmProfileID}
        loadLobby={loadLobby}
        startStage={startStage}
        startEndless={startEndless}
        resumeRun={resumeRun}
      />
    );
  }

  // ---- ACTIVE / DEBRIEF COMMAND ROOM VIEW ----
  return (
    <GameCommandRoom
      catalog={catalog}
      run={run}
      setRun={setRun}
      selectedNodeID={selectedNodeID}
      setSelectedNodeID={setSelectedNodeID}
      selectedNode={selectedNode}
      selectedDecoy={selectedDecoy}
      setSelectedDecoy={setSelectedDecoy}
      busy={busy}
      absCoverOpen={absCoverOpen}
      setAbsCoverOpen={setAbsCoverOpen}
      absConfirm={absConfirm}
      setAbsConfirm={setAbsConfirm}
      interruptMsLeft={interruptMsLeft}
      lastInterruptFeedback={lastInterruptFeedback}
      startRun={startRun}
      startStage={startStage}
      execAction={execAction}
      submitInterrupt={submitInterrupt}
      resolveTurn={resolveTurn}
    />
  );
}
