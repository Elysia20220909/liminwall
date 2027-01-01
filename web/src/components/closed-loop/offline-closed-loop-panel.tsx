"use client";

import * as React from "react";

import { FlaskConicalIcon, RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  BASELINE_EXAMPLE,
  CANDIDATE_EXAMPLE,
  EVALUATION_EXAMPLE,
  OfflineComparisonView,
  TUNING_EXAMPLE,
} from "@/components/closed-loop/offline-comparison-view";
import { OfflineHistorySection } from "@/components/closed-loop/offline-history-section";
import {
  asArray,
  ErrorStackAlert,
  formatJson,
  type LoadState,
  scrollElementIntoView,
  tx,
} from "@/components/closed-loop/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  type ClosedLoopIteration,
  type ClosedLoopSummary,
  closedloopApi,
  type LoopInput,
  type LoopResult,
  type LoopRule,
  type LoopSuggestion,
} from "@/lib/closedloop-api";
import { cn } from "@/lib/utils";

interface PreviewInputSnapshot {
  scenario: string;
  findingId: string;
  caseId: string;
  baselineText: string;
  candidateText: string;
  tuningLogs: string;
  evaluationLogs: string;
  notes: string;
  confirmedTimes: boolean;
}

// Compare small fields first so typing in metadata or short inputs short-circuits in O(1)
// without scanning or stringifying up to 4 MB of tuning/evaluation logs.
function isSamePreviewSnapshot(a: PreviewInputSnapshot, b: PreviewInputSnapshot): boolean {
  return (
    a.confirmedTimes === b.confirmedTimes &&
    a.scenario === b.scenario &&
    a.findingId === b.findingId &&
    a.caseId === b.caseId &&
    a.notes === b.notes &&
    a.baselineText === b.baselineText &&
    a.candidateText === b.candidateText &&
    a.tuningLogs === b.tuningLogs &&
    a.evaluationLogs === b.evaluationLogs
  );
}

export function OfflineClosedLoopPanel({
  cycleId,
  onCycleChange,
}: {
  cycleId?: string | null;
  onCycleChange?: (id: string | null) => void;
}) {
  const t = useTranslations("ClosedLoop");
  const [scenario, setScenario] = React.useState("");
  const [findingId, setFindingId] = React.useState("");
  const [caseId, setCaseId] = React.useState("");
  const [baselineText, setBaselineText] = React.useState(formatJson(BASELINE_EXAMPLE));
  const [candidateText, setCandidateText] = React.useState(formatJson(CANDIDATE_EXAMPLE));
  const [tuningLogs, setTuningLogs] = React.useState("");
  const [evaluationLogs, setEvaluationLogs] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [confirmedTimes, setConfirmedTimes] = React.useState(false);
  const [synthetic, setSynthetic] = React.useState(false);
  const [suggestion, setSuggestion] = React.useState<LoopSuggestion | null>(null);
  const [preview, setPreview] = React.useState<{ snapshot: PreviewInputSnapshot; result: LoopResult } | null>(null);
  const [records, setRecords] = React.useState<ClosedLoopSummary[]>([]);
  const [historyState, setHistoryState] = React.useState<LoadState>("loading");
  const [selected, setSelected] = React.useState<ClosedLoopIteration | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<string[]>([]);
  const [message, setMessage] = React.useState("");

  const seqRef = React.useRef(0);
  const selectedRef = React.useRef<string | null>(null);
  const attemptedCycleRef = React.useRef<string | null>(null);
  const detailRef = React.useRef<HTMLDivElement | null>(null);

  const inputSnapshot: PreviewInputSnapshot = {
    scenario,
    findingId,
    caseId,
    baselineText,
    candidateText,
    tuningLogs,
    evaluationLogs,
    notes,
    confirmedTimes,
  };
  const currentPreview = preview && isSamePreviewSnapshot(preview.snapshot, inputSnapshot) ? preview.result : null;

  const refresh = React.useCallback(async () => {
    const seq = ++seqRef.current;
    setHistoryState("loading");
    try {
      const result = await closedloopApi.list();
      if (seq !== seqRef.current) return;
      setRecords(asArray(result.iterations));
      setHistoryState("loaded");
    } catch (caught) {
      if (seq !== seqRef.current) return;
      setHistoryState("error");
      setErrors([caught instanceof Error ? caught.message : t("requestFailed")]);
    }
  }, [t]);

  React.useEffect(() => {
    void refresh();
    return () => {
      seqRef.current++;
    };
  }, [refresh]);

  React.useEffect(() => {
    if (!cycleId || cycleId === selectedRef.current || cycleId === attemptedCycleRef.current) return;
    attemptedCycleRef.current = cycleId;
    let alive = true;
    closedloopApi
      .get(cycleId)
      .then((item) => {
        if (!alive) return;
        selectedRef.current = item.id;
        setSelected(item);
      })
      .catch((caught: Error) => {
        if (!alive) return;
        setErrors((prev) => [
          ...prev,
          `${tx(t, "unknownIteration", "指定された反復記録を開けませんでした。")} ${caught.message}`,
        ]);
      });
    return () => {
      alive = false;
    };
  }, [cycleId, t]);

  function buildInput(): LoopInput {
    if ((findingId && !/^[1-9]\d*$/.test(findingId)) || (caseId && !/^[1-9]\d*$/.test(caseId))) {
      throw new Error(t("invalidId"));
    }
    return {
      scenario,
      ...(findingId ? { finding_id: findingId } : {}),
      ...(caseId ? { case_id: caseId } : {}),
      baseline_rule: JSON.parse(baselineText) as LoopRule,
      candidate_rule: JSON.parse(candidateText) as LoopRule,
      tuning_logs: tuningLogs,
      evaluation_logs: evaluationLogs,
      notes,
      timestamp_provenance_confirmed: confirmedTimes,
    };
  }

  async function runAction(work: () => Promise<void>) {
    setBusy(true);
    setErrors([]);
    setMessage("");
    try {
      await work();
    } catch (caught) {
      setErrors([caught instanceof Error ? caught.message : t("requestFailed")]);
    } finally {
      setBusy(false);
    }
  }

  async function uploadFile(event: React.ChangeEvent<HTMLInputElement>, kind: "tuning" | "evaluation") {
    const file = event.target.files?.[0];
    if (!file) return;
    await runAction(async () => {
      if (file.size > 2 * 1024 * 1024) throw new Error(t("tooLarge"));
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer());
      } catch {
        throw new Error(t("invalidEncoding"));
      }
      if (kind === "tuning") setTuningLogs(text);
      else setEvaluationLogs(text);
      setSynthetic(false);
      setSuggestion(null);
      setMessage(t("uploaded", { name: file.name }));
    });
    event.target.value = "";
  }

  const openSaved = (id: string) =>
    void runAction(async () => {
      const detail = await closedloopApi.get(id);
      selectedRef.current = detail.id;
      setSelected(detail);
      onCycleChange?.(detail.id);
      requestAnimationFrame(() => scrollElementIntoView(detailRef.current));
    });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight">{t("heading")}</h1>
          <p className="text-muted-foreground max-w-4xl text-sm leading-relaxed">{t("description")}</p>
        </div>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void runAction(refresh)}>
          <RefreshCwIcon className={cn(historyState === "loading" && "animate-spin motion-reduce:animate-none")} />
          {t("refresh")}
        </Button>
      </div>

      <ErrorStackAlert
        errors={errors}
        onRetry={() => void runAction(refresh)}
        retryLabel={tx(t, "retry", "再試行")}
        disabled={busy}
      />

      {message ? (
        <Alert className="border-input border-l-2 border-l-[var(--tone-blue)]">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t("prepare")}</CardTitle>
          <CardDescription>{t("prepareDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-2 lg:col-span-3">
              <Label htmlFor="loop-scenario">{t("scenario")}</Label>
              <Input
                id="loop-scenario"
                maxLength={200}
                value={scenario}
                disabled={busy}
                onChange={(e) => setScenario(e.target.value)}
                placeholder={t("scenarioPlaceholder")}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="loop-finding">{t("findingId")}</Label>
              <Input
                id="loop-finding"
                inputMode="numeric"
                className="font-mono tabular-nums"
                value={findingId}
                disabled={busy}
                onChange={(e) => setFindingId(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="loop-case">{t("caseId")}</Label>
              <Input
                id="loop-case"
                inputMode="numeric"
                className="font-mono tabular-nums"
                value={caseId}
                disabled={busy}
                onChange={(e) => setCaseId(e.target.value)}
              />
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setScenario(t("syntheticScenario"));
                  setNotes("");
                  setTuningLogs(TUNING_EXAMPLE);
                  setEvaluationLogs(EVALUATION_EXAMPLE);
                  setBaselineText(formatJson(BASELINE_EXAMPLE));
                  setCandidateText(formatJson(CANDIDATE_EXAMPLE));
                  setConfirmedTimes(false);
                  setSynthetic(true);
                  setSuggestion(null);
                  setPreview(null);
                  setFindingId("");
                  setCaseId("");
                  setMessage(t("syntheticNotice"));
                }}
              >
                <FlaskConicalIcon />
                {t("loadExample")}
              </Button>
            </div>
          </div>

          <p className="text-muted-foreground text-xs">{t("referenceLimits")}</p>

          {synthetic ? (
            <Alert className="border-input bg-secondary border-l-2 border-l-[var(--tone-amber)]">
              <AlertDescription className="text-foreground">{t("syntheticNotice")}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-5 xl:grid-cols-2">
            {(["tuning", "evaluation"] as const).map((kind) => (
              <div key={kind} className="space-y-3">
                <Label htmlFor={`loop-${kind}`}>{t(kind)}</Label>
                <p className="text-muted-foreground text-xs leading-relaxed">{t(`${kind}Description`)}</p>
                <Input
                  aria-label={t(`${kind}Upload`)}
                  type="file"
                  accept=".jsonl,.ndjson,.json,.txt"
                  disabled={busy}
                  onChange={(e) => void uploadFile(e, kind)}
                />
                <Textarea
                  id={`loop-${kind}`}
                  className="min-h-44 [scrollbar-gutter:stable] font-mono text-xs"
                  value={kind === "tuning" ? tuningLogs : evaluationLogs}
                  disabled={busy}
                  onChange={(e) => {
                    if (kind === "tuning") setTuningLogs(e.target.value);
                    else setEvaluationLogs(e.target.value);
                    setSynthetic(false);
                    setSuggestion(null);
                  }}
                  placeholder={t("jsonlPlaceholder")}
                />
              </div>
            ))}
          </div>

          <details className="border-border border-t pt-3">
            <summary className="cursor-pointer text-sm font-medium">{t("format")}</summary>
            <p className="text-muted-foreground mt-2 text-xs leading-relaxed">{t("formatDescription")}</p>
            <pre className="border-border bg-secondary mt-2 overflow-auto rounded-[6px] border p-2.5 font-mono text-xs [overflow-wrap:anywhere]">
              {
                '{"event_id":"unique-id","label":"attack","fields":{"path":"/private/export.csv","auth_state":"anonymous"}}'
              }
            </pre>
            <p className="text-muted-foreground mt-2 text-xs leading-relaxed">{t("timestampFormat")}</p>
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("improve")}</CardTitle>
          <CardDescription>{t("ruleDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-5 xl:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="loop-baseline">{t("baselineRule")}</Label>
              <Textarea
                id="loop-baseline"
                className="min-h-60 [scrollbar-gutter:stable] font-mono text-xs"
                value={baselineText}
                disabled={busy}
                onChange={(e) => {
                  setBaselineText(e.target.value);
                  setSuggestion(null);
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="loop-candidate">{t("candidateRule")}</Label>
              <Textarea
                id="loop-candidate"
                className="min-h-60 [scrollbar-gutter:stable] font-mono text-xs"
                value={candidateText}
                disabled={busy}
                onChange={(e) => {
                  setCandidateText(e.target.value);
                  setSuggestion(null);
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={busy || !tuningLogs.trim()}
              onClick={() =>
                void runAction(async () => {
                  const proposal = await closedloopApi.suggest(tuningLogs, JSON.parse(baselineText) as LoopRule);
                  setCandidateText(formatJson(proposal.candidate_rule));
                  setSuggestion(proposal);
                  setPreview(null);
                })
              }
            >
              {t("suggest")}
            </Button>
            <p className="text-muted-foreground text-xs leading-relaxed">{t("suggestDescription")}</p>
          </div>

          {suggestion ? (
            <div className="border-input bg-secondary space-y-2 rounded-[6px] border border-l-2 border-l-[var(--tone-amber)] p-3 text-xs">
              <p className="text-foreground font-medium tabular-nums">
                {t("suggestionCount", { count: suggestion.added_conditions.length })}
              </p>
              {suggestion.warnings.map((warning) => (
                <p key={warning} className="text-muted-foreground">
                  {t(`warnings.${warning}`)}
                </p>
              ))}
              {suggestion.unresolved_event_ids.length ? (
                <p className="font-mono [overflow-wrap:anywhere]">
                  {t("unresolved")}: {suggestion.unresolved_event_ids.join(", ")}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="loop-notes">{t("notes")}</Label>
            <Textarea
              id="loop-notes"
              maxLength={4000}
              value={notes}
              disabled={busy}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex items-start gap-2">
            <Checkbox
              id="loop-timing"
              checked={confirmedTimes}
              disabled={busy}
              onCheckedChange={(value) => setConfirmedTimes(value === true)}
            />
            <Label htmlFor="loop-timing" className="text-sm leading-relaxed">
              {t("confirmedTimes")}
            </Label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={currentPreview ? "outline" : "default"}
              disabled={busy || !scenario.trim() || !tuningLogs.trim() || !evaluationLogs.trim()}
              onClick={() =>
                void runAction(async () => {
                  const snapshot = inputSnapshot;
                  const result = await closedloopApi.evaluate(buildInput());
                  setPreview({ snapshot, result });
                  selectedRef.current = null;
                  setSelected(null);
                  onCycleChange?.(null);
                })
              }
            >
              {t("evaluate")}
            </Button>
            <Button
              type="button"
              variant={currentPreview ? "default" : "outline"}
              disabled={busy || !currentPreview}
              onClick={() =>
                void runAction(async () => {
                  const saved = await closedloopApi.save(buildInput());
                  selectedRef.current = saved.id;
                  setSelected(saved);
                  onCycleChange?.(saved.id);
                  await refresh();
                  setMessage(t("saved", { id: saved.id }));
                })
              }
            >
              {t("save")}
            </Button>
          </div>

          {preview && !currentPreview ? (
            <p className="text-xs font-medium text-[var(--tone-amber)]">{t("previewStale")}</p>
          ) : null}
        </CardContent>
      </Card>

      {currentPreview ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("comparison")}</CardTitle>
            <CardDescription>{t("heldOutSameData")}</CardDescription>
          </CardHeader>
          <CardContent>
            <OfflineComparisonView result={currentPreview} synthetic={synthetic} />
          </CardContent>
        </Card>
      ) : null}

      <OfflineHistorySection
        records={records}
        historyState={historyState}
        selected={selected}
        busy={busy}
        detailRef={detailRef}
        onRetry={() => void runAction(refresh)}
        onOpenSaved={openSaved}
        onRunAction={runAction}
      />
    </div>
  );
}
