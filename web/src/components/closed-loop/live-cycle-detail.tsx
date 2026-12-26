"use client";

import type * as React from "react";

import Link from "next/link";

import { DownloadIcon, FileSearchIcon, RefreshCwIcon, SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  ClosedLoopStageMeter,
  deriveLiveStages,
  type StageItem,
} from "@/components/closed-loop/closed-loop-stage-meter";
import { asArray, tx } from "@/components/closed-loop/shared";
import {
  LiveCandidateCard,
  LiveComparisonCard,
  LiveExecutionView,
  LiveObservationView,
} from "@/components/closed-loop-live-views";
import { FindingDefenseFileUpload } from "@/components/finding-defense-file-upload";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { type LiveCycle, type LiveCycleObservation, liveLoopApi } from "@/lib/closedloop-live-api";
import { type DefenseExecution, downloadSecurityJSON } from "@/lib/security-api";

const LIVE_NEXT_FALLBACKS: Record<string, string> = {
  inProgress: "実行が進行中です。完了または中断後に実際のログを収集してください。",
  collect: "次：実際のログを収集し、既存アラートとシャドウ評価の根拠を確認してください。",
  candidate: "次：基準の監査ログから候補ルールを作成し、変更理由と revision を保存してください。",
  rerun: "次：保存した候補 revision を使い、新しい検証 ID で攻撃を再実行してください。",
  compare: "基準実行と再実行の根拠を比較し、必要に応じて JSON 証拠をエクスポートしてください。",
  stopped: "実行が中断または終了しています。必要に応じて収集するか、新しいループを準備してください。",
};

export interface LiveCycleDetailProps {
  detailRef: React.RefObject<HTMLDivElement | null>;
  selected: LiveCycle;
  active: boolean;
  activeExecution: DefenseExecution | undefined;
  baselineObservation: LiveCycleObservation | undefined;
  hasCandidate: boolean;
  pairLocked: boolean;
  busy: string | null;
  uploadBusy: boolean;
  setUploadBusy: (value: boolean) => void;
  candidateText: string;
  setCandidateText: (value: string) => void;
  candidateNote: string;
  setCandidateNote: (value: string) => void;
  candidateDirty: boolean;
  setCandidateDirty: (value: boolean) => void;
  suggestionWarnings: string[];
  setSuggestionWarnings: (value: string[]) => void;
  setNotice: (value: string) => void;
  adopt: (cycle: LiveCycle, resetCandidate?: boolean, syncUrl?: boolean) => void;
  onAction: (kind: string, work: () => Promise<void>) => Promise<void>;
  onRefreshSelected: () => Promise<void>;
}

export function LiveCycleDetail({
  detailRef,
  selected,
  active,
  activeExecution,
  baselineObservation,
  hasCandidate,
  pairLocked,
  busy,
  uploadBusy,
  setUploadBusy,
  candidateText,
  setCandidateText,
  candidateNote,
  setCandidateNote,
  candidateDirty,
  setCandidateDirty,
  suggestionWarnings,
  setSuggestionWarnings,
  setNotice,
  adopt,
  onAction,
  onRefreshSelected,
}: LiveCycleDetailProps) {
  const t = useTranslations("LiveLoop");
  const stageDerivation = deriveLiveStages(selected, candidateDirty, baselineObservation);
  const primaryCta = stageDerivation.primaryCta;
  const observations = asArray(selected.observations);

  const stageItems: StageItem[] = [
    { id: "baseline", step: 1, label: tx(t, "stages.baseline", "基準実行"), state: stageDerivation.states.baseline },
    { id: "collect", step: 2, label: tx(t, "stages.collect", "根拠収集"), state: stageDerivation.states.collect },
    { id: "candidate", step: 3, label: tx(t, "stages.candidate", "候補改善"), state: stageDerivation.states.candidate },
    { id: "rerun", step: 4, label: tx(t, "stages.rerun", "再実行"), state: stageDerivation.states.rerun },
    { id: "compare", step: 5, label: tx(t, "stages.compare", "前後比較"), state: stageDerivation.states.compare },
  ];

  return (
    <div ref={detailRef} className="flex flex-col gap-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle className="[overflow-wrap:anywhere]">{selected.scenario}</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums">
              <span className="[overflow-wrap:anywhere]">#{selected.id}</span>
              <span>{t("revision", { n: selected.revision })}</span>
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/function/findings/detail/?id=${encodeURIComponent(selected.finding_id)}&tab=investigation`}>
                <FileSearchIcon />
                {t("investigate")}
              </Link>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!!busy || uploadBusy}
              onClick={() => void onAction("refresh", onRefreshSelected)}
            >
              <RefreshCwIcon />
              {t("refresh")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={primaryCta === "compare" ? "default" : "outline"}
              disabled={!!busy || uploadBusy}
              onClick={() =>
                void onAction("export", async () =>
                  downloadSecurityJSON(
                    await liveLoopApi.export(selected.id),
                    `aegisloop-live-cycle-${selected.id}.json`,
                  ),
                )
              }
            >
              <DownloadIcon />
              {t("export")}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <ClosedLoopStageMeter
            stages={stageItems}
            nextText={tx(
              t,
              `next.${stageDerivation.nextKey}`,
              LIVE_NEXT_FALLBACKS[stageDerivation.nextKey] ?? LIVE_NEXT_FALLBACKS.collect,
            )}
            executionLine={
              active && activeExecution
                ? {
                    phaseLabel: t(`status.${selected.status}`),
                    state: busy === "stop" ? "stopping" : "active",
                    startedAt: activeExecution.retest.started_at ?? activeExecution.retest.created_at,
                    detail: t("runningHelp"),
                    onStop: () => void onAction("stop", async () => adopt(await liveLoopApi.stop(selected.id))),
                    stopLabel: t("stop"),
                    stopDisabled: !!busy || uploadBusy,
                  }
                : null
            }
          />

          <div className="divide-border border-border grid divide-y rounded-[8px] border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            <LiveExecutionView execution={selected.baseline} phase="baseline" />
            {selected.current ? (
              <LiveExecutionView execution={selected.current} phase="rerun" />
            ) : (
              <div className="text-muted-foreground flex items-center justify-center p-6 text-sm">
                {t("rerunPending")}
              </div>
            )}
          </div>

          <div className="border-border bg-secondary space-y-1.5 rounded-[6px] border p-3.5">
            <p className="text-foreground text-xs font-semibold">{t("correlation")}</p>
            <p className="text-muted-foreground text-xs leading-relaxed">{t("correlationHelp")}</p>
            <code className="text-foreground block font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
              {activeExecution?.correlation_id}
            </code>
            <p className="text-muted-foreground font-mono text-[11px] [overflow-wrap:anywhere]">
              {t("autoScope")}: {selected.log_target}
              {selected.log_path}
            </p>
          </div>

          {!active && activeExecution ? (
            <div className="space-y-4">
              {activeExecution.source_kind === "file" ? (
                <FindingDefenseFileUpload
                  key={activeExecution.id}
                  findingId={selected.finding_id}
                  execution={activeExecution}
                  disabled={!!busy || uploadBusy}
                  readOnly={false}
                  onRunningChange={setUploadBusy}
                  onUploaded={async () => {
                    adopt(await liveLoopApi.collect(selected.id));
                  }}
                />
              ) : null}
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant={primaryCta === "collect" ? "default" : "outline"}
                  disabled={!!busy || uploadBusy}
                  onClick={() =>
                    void onAction("collect", async () => {
                      adopt(await liveLoopApi.collect(selected.id));
                      setNotice(t("collected"));
                    })
                  }
                >
                  {busy === "collect" ? <Spinner /> : <SearchIcon />}
                  {t(activeExecution.source_kind === "file" ? "evaluateUploaded" : "collect")}
                </Button>
                <p className="text-muted-foreground max-w-3xl text-xs leading-relaxed">{t("collectionHelp")}</p>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <LiveCandidateCard
        selected={selected}
        busy={busy}
        uploadBusy={uploadBusy}
        active={active}
        pairLocked={pairLocked}
        baselineObservation={baselineObservation}
        hasCandidate={hasCandidate}
        primaryCta={primaryCta}
        candidateText={candidateText}
        candidateNote={candidateNote}
        candidateDirty={candidateDirty}
        suggestionWarnings={suggestionWarnings}
        setCandidateText={setCandidateText}
        setCandidateNote={setCandidateNote}
        setCandidateDirty={setCandidateDirty}
        setSuggestionWarnings={setSuggestionWarnings}
        setNotice={setNotice}
        adopt={adopt}
        action={onAction}
      />

      {observations.length ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("evidenceTitle")}</CardTitle>
            <CardDescription>{t("evidenceHelp")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {observations.map((observation) => (
              <LiveObservationView key={observation.id} observation={observation} />
            ))}
          </CardContent>
        </Card>
      ) : null}

      <LiveComparisonCard comparison={selected.comparison} />
    </div>
  );
}
