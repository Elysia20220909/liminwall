"use client";

import type * as React from "react";

import {
  Award,
  Bot,
  Calendar,
  Cpu,
  Crosshair,
  Layers,
  Lock,
  Play,
  RefreshCw,
  Sparkles,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { GameCatalogResponse, GameHistoryItem, GameModuleID } from "@/lib/types";

import { rankBadgeClass } from "./game-helpers";
import { StageStatusBadge } from "./game-widgets";

export function GameLobbyView({
  catalog,
  history,
  busy,
  equippedModules,
  setEquippedModules,
  toggleModule,
  endlessSeed,
  setEndlessSeed,
  llmEnabled,
  setLlmEnabled,
  llmProfileID,
  setLlmProfileID,
  loadLobby,
  startStage,
  startEndless,
  resumeRun,
}: {
  catalog: GameCatalogResponse | null;
  history: GameHistoryItem[];
  busy: boolean;
  equippedModules: GameModuleID[];
  setEquippedModules: React.Dispatch<React.SetStateAction<GameModuleID[]>>;
  toggleModule: (id: GameModuleID, unlocked: boolean) => void;
  endlessSeed: string;
  setEndlessSeed: React.Dispatch<React.SetStateAction<string>>;
  llmEnabled: boolean;
  setLlmEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  llmProfileID: number;
  setLlmProfileID: React.Dispatch<React.SetStateAction<number>>;
  loadLobby: () => Promise<void>;
  startStage: (stageID: string) => Promise<void>;
  startEndless: () => Promise<void>;
  resumeRun: (runID: number) => Promise<void>;
}) {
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
