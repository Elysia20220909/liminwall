"use client";

import * as React from "react";

import { RefreshCw } from "lucide-react";
import { toast } from "sonner";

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
