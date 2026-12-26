"use client";

import type * as React from "react";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  KeyRound,
  Play,
  Radio,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Skull,
  Terminal,
  Zap,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  GameActionID,
  GameCatalogResponse,
  GameInterruptResult,
  GameNode,
  GameRunOptions,
  GameRunState,
} from "@/lib/types";

import {
  actionCost,
  canRunNodeAction,
  formatRatioPct,
  iceAccentMeta,
  rankBadgeClass,
} from "./game-helpers";
import { decoyButtonClass, GaugeBar, logBadgeTone, nextStageFor } from "./game-widgets";

export function GameCommandRoom({
  catalog,
  run,
  setRun,
  selectedNodeID,
  setSelectedNodeID,
  selectedNode,
  selectedDecoy,
  setSelectedDecoy,
  busy,
  absCoverOpen,
  setAbsCoverOpen,
  absConfirm,
  setAbsConfirm,
  interruptMsLeft,
  lastInterruptFeedback,
  startRun,
  startStage,
  execAction,
  submitInterrupt,
  resolveTurn,
}: {
  catalog: GameCatalogResponse | null;
  run: GameRunState;
  setRun: React.Dispatch<React.SetStateAction<GameRunState | null>>;
  selectedNodeID: string;
  setSelectedNodeID: React.Dispatch<React.SetStateAction<string>>;
  selectedNode: GameNode | null;
  selectedDecoy: string;
  setSelectedDecoy: React.Dispatch<React.SetStateAction<string>>;
  busy: boolean;
  absCoverOpen: boolean;
  setAbsCoverOpen: React.Dispatch<React.SetStateAction<boolean>>;
  absConfirm: string;
  setAbsConfirm: React.Dispatch<React.SetStateAction<string>>;
  interruptMsLeft: number;
  lastInterruptFeedback: GameInterruptResult | null;
  startRun: (opts: GameRunOptions) => Promise<void>;
  startStage: (stageID: string) => Promise<void>;
  execAction: (body: {
    action: GameActionID;
    target_id?: string;
    decoy_route?: string;
    rule_candidate_id?: string;
    confirm?: string;
  }) => Promise<void>;
  submitInterrupt: (choice: "allow" | "deny" | "ask" | "timeout") => Promise<void>;
  resolveTurn: () => Promise<void>;
}) {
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
