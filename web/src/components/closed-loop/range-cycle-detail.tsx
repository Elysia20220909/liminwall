"use client";

import type * as React from "react";

import { DownloadIcon, RefreshCwIcon, Repeat2Icon, SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  ClosedLoopStageMeter,
  deriveRangeStages,
  type StageItem,
} from "@/components/closed-loop/closed-loop-stage-meter";
import { RangeCandidateCard } from "@/components/closed-loop/range-candidate-card";
import { asArray, ToneTag, tx } from "@/components/closed-loop/shared";
import { ChainComparison, evidenceVerdict, RangeRunView } from "@/components/closed-loop-range-views";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  type RangeCycle,
  type RangeExplanation,
  type RangeRun,
  type RangeScenario,
  rangeLoopApi,
} from "@/lib/closedloop-range-api";
import { downloadSecurityJSON } from "@/lib/security-api";

const RANGE_NEXT_FALLBACKS: Record<string, string> = {
  inProgress: "実行・収集・ルールの適用が進行中です。完了までお待ちください。",
  collect: "次：実際の Windows ログ・Splunk アラートを収集して根拠を確認してください。",
  evidenceGap: "次：不完全または判定不能な根拠があります。同じ実行を再収集して確認してください。",
  candidate: "次：基準ログの根拠から候補ルールを作成し、演習用 Splunk へ適用してください。",
  rerun: "次：適用済みの候補ルールで新しい検証 ID の再実行を開始してください。",
  compare: "前後の実測アラートと根拠を確認し、JSON 証拠を保管してください。",
  failed: "実行または適用が失敗しました。エラー内容を確認して新しい演習を準備してください。",
};

function resolveRangeNextText(t: ReturnType<typeof useTranslations>, nextKey: string, chain: boolean): string {
  if (chain) {
    const chainKey = nextKey === "candidate" ? "improve" : nextKey;
    if (t.has(`chain.next.${chainKey}`)) return t(`chain.next.${chainKey}`);
  }
  return tx(t, `next.${nextKey}`, RANGE_NEXT_FALLBACKS[nextKey] ?? RANGE_NEXT_FALLBACKS.collect);
}

export interface RangeCycleDetailProps {
  detailRef: React.RefObject<HTMLDivElement | null>;
  selected: RangeCycle;
  chain: boolean;
  ready: boolean;
  active: boolean;
  pairLocked: boolean;
  baselineReady: boolean;
  currentRun: RangeRun | undefined;
  scenarios: RangeScenario[];
  busy: string | null;
  statusLabel: (value: string, rerun?: boolean) => string;
  candidateText: string;
  setCandidateText: (value: string) => void;
  candidateNote: string;
  setCandidateNote: React.Dispatch<React.SetStateAction<string>>;
  candidateDirty: boolean;
  setCandidateDirty: (value: boolean) => void;
  warnings: string[];
  setWarnings: (value: string[]) => void;
  suggestionExplanation: RangeExplanation | null;
  setSuggestionExplanation: (value: RangeExplanation | null) => void;
  setNotice: (value: string) => void;
  adopt: (cycle: RangeCycle, resetDraft?: boolean, syncUrl?: boolean) => void;
  onAction: (kind: string, work: () => Promise<void>) => Promise<void>;
  onStartNextVerification: () => void;
}

export function RangeCycleDetail({
  detailRef,
  selected,
  chain,
  ready,
  active,
  pairLocked,
  baselineReady,
  currentRun,
  scenarios,
  busy,
  statusLabel,
  candidateText,
  setCandidateText,
  candidateNote,
  setCandidateNote,
  candidateDirty,
  setCandidateDirty,
  warnings,
  setWarnings,
  suggestionExplanation,
  setSuggestionExplanation,
  setNotice,
  adopt,
  onAction,
  onStartNextVerification,
}: RangeCycleDetailProps) {
  const t = useTranslations("RangeLoop");
  const stageDerivation = deriveRangeStages(selected, candidateDirty, baselineReady, chain);
  const primaryCta = stageDerivation.primaryCta;
  const comparisonReasons = asArray(selected.comparison.reasons);

  const stageItems: StageItem[] = [
    {
      id: "baseline",
      step: 1,
      label: chain ? t("chain.steps.baseline") : tx(t, "stages.baseline", "基準実行"),
      state: stageDerivation.states.baseline,
    },
    {
      id: "collect",
      step: 2,
      label: chain ? t("chain.steps.evidence") : tx(t, "stages.collect", "根拠収集"),
      state: stageDerivation.states.collect,
    },
    {
      id: "candidate",
      step: 3,
      label: chain ? t("chain.steps.improve") : tx(t, "stages.candidate", "候補適用"),
      state: stageDerivation.states.candidate,
    },
    {
      id: "rerun",
      step: 4,
      label: chain ? t("chain.steps.rerun") : tx(t, "stages.rerun", "再実行"),
      state: stageDerivation.states.rerun,
    },
    {
      id: "compare",
      step: 5,
      label: chain ? t("chain.steps.compare") : tx(t, "stages.compare", "前後比較"),
      state: stageDerivation.states.compare,
    },
  ];

  return (
    <div ref={detailRef} className="flex flex-col gap-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle className="[overflow-wrap:anywhere]">{selected.name}</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums">
              <span className="[overflow-wrap:anywhere]">{selected.id}</span>
              <span>{t("revision", { n: selected.revision })}</span>
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!!busy}
              onClick={() => void onAction("get", async () => adopt(await rangeLoopApi.get(selected.id), false, false))}
            >
              <RefreshCwIcon />
              {t("refresh")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={primaryCta === "compare" ? "default" : "outline"}
              disabled={!!busy}
              onClick={() =>
                void onAction("export", async () =>
                  downloadSecurityJSON(await rangeLoopApi.export(selected.id), `aegisloop-windows-${selected.id}.json`),
                )
              }
            >
              <DownloadIcon />
              {t("export")}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <ClosedLoopStageMeter
            stages={stageItems}
            nextText={resolveRangeNextText(t, stageDerivation.nextKey, chain)}
            executionLine={
              active
                ? {
                    phaseLabel: statusLabel(selected.status, Boolean(selected.current)),
                    state: selected.status === "queued" ? "waiting" : "active",
                    startedAt: currentRun?.started_at ?? selected.created_at,
                    detail: t("pollHelp"),
                  }
                : null
            }
          />

          {selected.error ? (
            <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
              <AlertDescription className="[overflow-wrap:anywhere]">{selected.error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="divide-border border-border grid divide-y rounded-[8px] border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            <RangeRunView run={selected.baseline} phase="baseline" />
            {selected.current ? (
              <RangeRunView run={selected.current} phase="rerun" />
            ) : (
              <div className="text-muted-foreground flex items-center justify-center p-6 text-sm">
                {t("rerunPending")}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant={primaryCta === "collect" ? "default" : "outline"}
              disabled={
                !!busy ||
                active ||
                !ready ||
                !currentRun?.finished_at ||
                ["failed", "interrupted"].includes(currentRun.status)
              }
              onClick={() =>
                void onAction("collect", async () => {
                  adopt(await rangeLoopApi.collect(selected.id));
                  setNotice(t("collectionStarted"));
                })
              }
            >
              {busy === "collect" ? <Spinner /> : <SearchIcon />}
              {t("collect")}
            </Button>
            <p className="text-muted-foreground max-w-3xl text-xs leading-relaxed">{t("collectionHelp")}</p>
          </div>
        </CardContent>
      </Card>

      <RangeCandidateCard
        selected={selected}
        chain={chain}
        ready={ready}
        active={active}
        pairLocked={pairLocked}
        baselineReady={baselineReady}
        busy={busy}
        primaryCta={primaryCta}
        candidateText={candidateText}
        setCandidateText={setCandidateText}
        candidateNote={candidateNote}
        setCandidateNote={setCandidateNote}
        candidateDirty={candidateDirty}
        setCandidateDirty={setCandidateDirty}
        warnings={warnings}
        setWarnings={setWarnings}
        suggestionExplanation={suggestionExplanation}
        setSuggestionExplanation={setSuggestionExplanation}
        setNotice={setNotice}
        adopt={adopt}
        onAction={onAction}
      />

      <Card>
        <CardHeader>
          <CardTitle>{t("comparisonTitle")}</CardTitle>
          <CardDescription>{t("comparisonHelp")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {chain ? (
            <ChainComparison cycle={selected} />
          ) : (
            <div className="[scrollbar-gutter:stable] overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("scenario")}</TableHead>
                    <TableHead>{t("baseline")}</TableHead>
                    <TableHead>{t("rerunPhase")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {selected.scenario_ids.map((id) => (
                    <TableRow key={id}>
                      <TableCell className="[overflow-wrap:anywhere]">
                        {scenarios.find((scenario) => scenario.id === id)?.name ?? id}
                      </TableCell>
                      <TableCell>{evidenceVerdict(selected.baseline.evidence, id, t)}</TableCell>
                      <TableCell>{evidenceVerdict(selected.current?.evidence, id, t)}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow>
                    <TableCell className="font-medium">{t("detectedCount")}</TableCell>
                    <TableCell className="font-mono tabular-nums">
                      {selected.baseline.evidence
                        ? `${selected.comparison.baseline_detected} / ${selected.comparison.total_scenarios}`
                        : t("notCollected")}
                    </TableCell>
                    <TableCell className="font-mono tabular-nums">
                      {selected.current?.evidence
                        ? `${selected.comparison.current_detected} / ${selected.comparison.total_scenarios}`
                        : t("notCollected")}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}

          <ToneTag
            tone={selected.comparison.comparable ? "green" : "amber"}
            dot
            label={t(selected.comparison.comparable ? "comparable" : "notComparable")}
          />

          {comparisonReasons.length ? (
            <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-xs">
              {comparisonReasons.map((reason) => (
                <li key={reason} className="[overflow-wrap:anywhere]">
                  {reason}
                </li>
              ))}
            </ul>
          ) : null}

          <p className="text-muted-foreground text-xs leading-relaxed">
            {t(chain ? "chain.metricBoundary" : "metricBoundary")}
          </p>

          {chain && selected.current?.evidence ? (
            <Button type="button" variant="outline" disabled={!!busy || active} onClick={onStartNextVerification}>
              <Repeat2Icon />
              {t("chain.nextVerification")}
            </Button>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
