"use client";

import Link from "next/link";

import { FileDiffIcon, Repeat2Icon, SaveIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PrimaryCtaKind } from "@/components/closed-loop/closed-loop-stage-meter";
import {
  asArray,
  formatJson,
  ToneTag,
  toneForClosedLoopStatus,
  toneForVerdict,
  tx,
} from "@/components/closed-loop/shared";
import { EvidenceBoundaryPanel } from "@/components/instruments";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { LoopRule } from "@/lib/closedloop-api";
import { type LiveCycle, type LiveCycleObservation, liveLoopApi } from "@/lib/closedloop-live-api";
import { fmtDateTime } from "@/lib/format";
import type { DefenseExecution } from "@/lib/security-api";

export function verdictLabel(value: string | undefined, t: ReturnType<typeof useTranslations>): string {
  if (!value) return t("notCollected");
  return t.has(`verdict.${value}`) ? t(`verdict.${value}`) : value;
}

export function LiveCandidateCard({
  selected,
  busy,
  uploadBusy,
  active,
  pairLocked,
  baselineObservation,
  hasCandidate,
  primaryCta,
  candidateText,
  candidateNote,
  candidateDirty,
  suggestionWarnings,
  setCandidateText,
  setCandidateNote,
  setCandidateDirty,
  setSuggestionWarnings,
  setNotice,
  adopt,
  action,
}: {
  selected: LiveCycle;
  busy: string | null;
  uploadBusy: boolean;
  active: boolean;
  pairLocked: boolean;
  baselineObservation: LiveCycleObservation | undefined;
  hasCandidate: boolean;
  primaryCta: PrimaryCtaKind;
  candidateText: string;
  candidateNote: string;
  candidateDirty: boolean;
  suggestionWarnings: string[];
  setCandidateText: (value: string) => void;
  setCandidateNote: (value: string) => void;
  setCandidateDirty: (value: boolean) => void;
  setSuggestionWarnings: (value: string[]) => void;
  setNotice: (value: string) => void;
  adopt: (cycle: LiveCycle, resetCandidate?: boolean) => void;
  action: (kind: string, work: () => Promise<void>) => Promise<void>;
}) {
  const t = useTranslations("LiveLoop");
  const hasDraft = Boolean(candidateText.trim());
  const suggestIsPrimary = primaryCta === "candidate" && !hasDraft;
  const saveIsPrimary = primaryCta === "candidate" && hasDraft;
  const rerunIsPrimary = primaryCta === "rerun";

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("candidateTitle")}</CardTitle>
        <CardDescription>{t("candidateHelp")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button
          type="button"
          variant={suggestIsPrimary ? "default" : "outline"}
          disabled={!!busy || uploadBusy || active || pairLocked || !baselineObservation}
          onClick={() =>
            void action("suggest", async () => {
              const proposal = await liveLoopApi.suggest(selected.id);
              setCandidateText(formatJson(proposal.candidate_rule));
              setCandidateDirty(true);
              setSuggestionWarnings(asArray(proposal.warnings));
              setNotice(t("suggested"));
            })
          }
        >
          {busy === "suggest" ? <Spinner /> : <FileDiffIcon />}
          {t("suggest")}
        </Button>

        <div className="grid gap-4 xl:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-sm font-medium">{t("savedBaseline")}</h3>
            <pre className="border-border bg-secondary max-h-80 [scrollbar-gutter:stable] overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
              {formatJson(selected.baseline_rule)}
            </pre>
          </div>
          <div className="space-y-2">
            <Label htmlFor="live-candidate">{t("candidateRule")}</Label>
            <Textarea
              id="live-candidate"
              className="[scrollbar-gutter:stable] font-mono text-xs"
              rows={10}
              value={candidateText}
              disabled={!!busy || uploadBusy || active || pairLocked}
              onChange={(event) => {
                setCandidateText(event.target.value);
                setCandidateDirty(true);
              }}
              placeholder={t("rulePlaceholder")}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="live-candidate-note">{t("candidateNote")}</Label>
          <Textarea
            id="live-candidate-note"
            value={candidateNote}
            onChange={(event) => {
              setCandidateNote(event.target.value);
              setCandidateDirty(true);
            }}
            rows={2}
            maxLength={4000}
            disabled={!!busy || uploadBusy || active || pairLocked}
          />
        </div>

        {selected.remediation_note ? (
          <p className="text-muted-foreground text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
            {t("candidateNote")}: {selected.remediation_note}
          </p>
        ) : null}

        {suggestionWarnings.length ? (
          <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-xs">
            {suggestionWarnings.map((warning) => (
              <li key={warning}>{t.has(`warnings.${warning}`) ? t(`warnings.${warning}`) : warning}</li>
            ))}
          </ul>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant={saveIsPrimary ? "default" : "outline"}
            disabled={
              !!busy ||
              uploadBusy ||
              active ||
              pairLocked ||
              !baselineObservation ||
              !candidateText.trim() ||
              !candidateNote.trim() ||
              !candidateDirty
            }
            onClick={() =>
              void action("candidate", async () => {
                const cycle = await liveLoopApi.saveCandidate(selected.id, {
                  expected_revision: selected.revision,
                  rule: JSON.parse(candidateText) as LoopRule,
                  note: candidateNote.trim(),
                });
                adopt(cycle, true);
                setNotice(t("candidateSaved"));
              })
            }
          >
            {busy === "candidate" ? <Spinner /> : <SaveIcon />}
            {t("saveCandidate")}
          </Button>
          <Button
            type="button"
            variant={rerunIsPrimary ? "default" : "outline"}
            disabled={!!busy || uploadBusy || active || pairLocked || !hasCandidate || candidateDirty}
            onClick={() =>
              void action("rerun", async () => {
                const response = await liveLoopApi.rerun(selected.id, selected.revision);
                adopt(response.cycle);
                setNotice(t("rerunStarted"));
              })
            }
          >
            {busy === "rerun" ? <Spinner /> : <Repeat2Icon />}
            {t("startRerun")}
          </Button>
        </div>

        {candidateDirty ? <p className="text-xs font-medium text-[var(--tone-amber)]">{t("candidateDirty")}</p> : null}
        {pairLocked ? <p className="text-muted-foreground text-xs">{t("pairLocked")}</p> : null}
        <p className="text-muted-foreground text-xs leading-relaxed">{t("shadowBoundary")}</p>
      </CardContent>
    </Card>
  );
}

export function LiveComparisonCard({ comparison }: { comparison: LiveCycle["comparison"] }) {
  const t = useTranslations("LiveLoop");
  const candidateAttributed = comparison.candidate_native_rule_detection === "detected";
  const reasons = asArray(comparison.reasons);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("comparison")}</CardTitle>
        <CardDescription>{t("comparisonHelp")}</CardDescription>
      </CardHeader>
      <CardContent>
        <EvidenceBoundaryPanel
          layout="stacked"
          headingLevel={3}
          evidence={{
            integrity: comparison.comparable ? "verified" : "unverified",
            title: t("nativeTitle"),
            badge: tx(t, "nativeZoneBadge", "実検知の一次証跡"),
            children: (
              <div className="mt-3 space-y-4">
                <div className="[scrollbar-gutter:stable] overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("resultKind")}</TableHead>
                        <TableHead>{t("baselinePhase")}</TableHead>
                        <TableHead>{t("rerunPhase")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow>
                        <TableCell>{t("nativeDetection")}</TableCell>
                        <TableCell>
                          <ToneTag
                            tone={toneForVerdict(comparison.baseline_native_detection)}
                            label={verdictLabel(comparison.baseline_native_detection, t)}
                          />
                        </TableCell>
                        <TableCell>
                          <ToneTag
                            tone={toneForVerdict(comparison.current_native_detection)}
                            label={verdictLabel(comparison.current_native_detection, t)}
                          />
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>

                <div className="border-border bg-secondary space-y-2 rounded-[6px] border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-foreground text-xs font-semibold">{t("candidateNativeTitle")}</p>
                    <ToneTag
                      tone={candidateAttributed ? "green" : "slate"}
                      dot={candidateAttributed}
                      label={t(candidateAttributed ? "candidateNativeDetected" : "candidateNativeNotAttributed")}
                    />
                  </div>
                  <p className="text-muted-foreground text-xs leading-relaxed">{t("candidateNativeHelp")}</p>
                </div>

                <div className="space-y-2">
                  <ToneTag
                    tone={comparison.comparable ? "green" : "amber"}
                    dot
                    label={t(comparison.comparable ? "comparable" : "notComparable")}
                  />
                  {reasons.length ? (
                    <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-xs">
                      {reasons.map((reason) => (
                        <li key={reason} className="[overflow-wrap:anywhere]">
                          {reason}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            ),
          }}
          inference={{
            tone: "amber",
            title: t("sameRerunAudits"),
            badge: tx(t, "shadowZoneBadge", "シャドウ試算"),
            disclaimer: t("metricBoundary"),
            children: (
              <div className="mt-3 [scrollbar-gutter:stable] overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("resultKind")}</TableHead>
                      <TableHead>{t("baselineRule")}</TableHead>
                      <TableHead>{t("candidateRule")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow>
                      <TableCell>{t("shadowDetection")}</TableCell>
                      <TableCell>
                        <ToneTag
                          tone={toneForVerdict(comparison.baseline_shadow_detection)}
                          label={verdictLabel(comparison.baseline_shadow_detection, t)}
                        />
                      </TableCell>
                      <TableCell>
                        <ToneTag
                          tone={toneForVerdict(comparison.candidate_shadow_detection)}
                          label={verdictLabel(comparison.candidate_shadow_detection, t)}
                        />
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            ),
          }}
        />
      </CardContent>
    </Card>
  );
}

export function LiveExecutionView({ execution, phase }: { execution: DefenseExecution; phase: "baseline" | "rerun" }) {
  const t = useTranslations("LiveLoop");
  const tr = useTranslations("retest.panel");

  return (
    <div className="min-w-0 space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t(phase === "baseline" ? "baselinePhase" : "rerunPhase")}</h3>
        <ToneTag
          tone={toneForClosedLoopStatus(execution.retest.status)}
          dot
          label={tr(`status.${execution.retest.status}`)}
        />
      </div>

      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-muted-foreground text-[11px]">{t("executionId")}</dt>
          <dd className="font-mono [overflow-wrap:anywhere] tabular-nums">{execution.id}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground text-[11px]">{t("retestId")}</dt>
          <dd className="font-mono [overflow-wrap:anywhere] tabular-nums">{execution.retest.id}</dd>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-muted-foreground text-[11px]">{t("correlation")}</dt>
          <dd className="font-mono text-[11px] [overflow-wrap:anywhere] tabular-nums">{execution.correlation_id}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">{t("reproduction")}:</span>
        <ToneTag
          tone={toneForVerdict(execution.retest.verdict)}
          label={execution.retest.verdict ? tr(`verdict.${execution.retest.verdict}`) : t("pending")}
        />
      </div>

      {execution.retest.summary ? (
        <p className="text-muted-foreground text-xs leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
          {execution.retest.summary}
        </p>
      ) : null}

      {execution.retest.error ? (
        <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
          <AlertDescription className="[overflow-wrap:anywhere]">{execution.retest.error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p className="text-muted-foreground font-mono text-[11px] tabular-nums">
          {fmtDateTime(execution.retest.started_at)} → {fmtDateTime(execution.retest.finished_at)}
        </p>
        {execution.retest.conversation_id ? (
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/chat/?c=${encodeURIComponent(execution.retest.conversation_id)}`}>{t("attackTrace")}</Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function LiveObservationView({ observation }: { observation: LiveCycleObservation }) {
  const t = useTranslations("LiveLoop");
  const tp = useTranslations("purple.execution");
  const phaseLabel = t(observation.phase === "baseline" ? "baselinePhase" : "rerunPhase");
  const nativeReasons = asArray(observation.native.reasons);
  const nativeRecommendations = asArray(observation.native.recommendations);
  const shadowWarnings = asArray(observation.shadow.warnings);
  const shadowEvents = asArray(observation.shadow.events);

  return (
    <EvidenceBoundaryPanel
      layout="split"
      headingLevel={4}
      boundaryCaption={`${phaseLabel} / ${t("revision", { n: observation.rule_revision })} / ${t("executionId")}: ${observation.execution_id} / ${t("assessmentId")}: ${observation.assessment_id}`}
      evidence={{
        integrity: observation.shadow.complete ? "verified" : "unverified",
        title: t("nativeTitle"),
        badge: tp(`detection.${observation.native.detection}`),
        capturedAt: fmtDateTime(observation.created_at),
        digest: `SHA-256: ${observation.evidence_sha256}`,
        fields: [
          { id: "detection", label: tp("detectionTitle"), value: tp(`detection.${observation.native.detection}`) },
          { id: "prevention", label: tp("preventionTitle"), value: tp(`prevention.${observation.native.prevention}`) },
          {
            id: "counts",
            label: t("resultKind"),
            value: t("nativeCounts", { audit: observation.native.audit_count, alert: observation.native.alert_count }),
            mono: true,
          },
          {
            id: "window",
            label: t("actualWindow"),
            value: `${fmtDateTime(observation.shadow.window_start)} → ${fmtDateTime(observation.shadow.window_end)}`,
            mono: true,
          },
        ],
        children: (
          <div className="mt-3 space-y-3">
            {nativeReasons.length ? (
              <ul className="text-foreground list-disc space-y-1 pl-4 text-xs">
                {nativeReasons.map((reason) => (
                  <li key={reason} className="[overflow-wrap:anywhere]">
                    {reason}
                  </li>
                ))}
              </ul>
            ) : null}

            {observation.native_rule_refs?.length ? (
              <div className="border-border border-t pt-2.5">
                <p className="text-foreground text-xs font-medium">{t("nativeRuleRefs")}</p>
                <div className="mt-1.5 space-y-1">
                  {observation.native_rule_refs.map((ref) => (
                    <div
                      key={`${ref.detection_rule_id}:${ref.rule_sha256}`}
                      className="flex flex-wrap items-baseline gap-x-2 font-mono text-[11px] [overflow-wrap:anywhere] tabular-nums"
                    >
                      <span className="text-foreground font-medium">{ref.detection_rule_id}</span>
                      <span className="text-muted-foreground">{ref.rule_sha256}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ),
      }}
      inference={{
        tone: "amber",
        title: t("shadowTitle"),
        badge: t(observation.shadow.complete ? "complete" : "incomplete"),
        disclaimer: t("shadowBoundary"),
        children: (
          <div className="mt-3 space-y-3">
            {nativeRecommendations.length ? (
              <div className="space-y-1">
                <p className="text-foreground text-xs font-semibold">{tp("recommendations")}</p>
                <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-xs">
                  {nativeRecommendations.map((recommendation) => (
                    <li key={recommendation} className="[overflow-wrap:anywhere]">
                      {recommendation}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {shadowWarnings.length ? (
              <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-xs">
                {shadowWarnings.map((warning) => (
                  <li key={warning}>{t.has(`warnings.${warning}`) ? t(`warnings.${warning}`) : warning}</li>
                ))}
              </ul>
            ) : null}

            <div className="divide-border border-border divide-y border-t">
              <details className="py-2">
                <summary className="cursor-pointer text-xs font-medium">{t("ruleHashes")}</summary>
                <div className="mt-2 space-y-1.5 font-mono text-[11px] [overflow-wrap:anywhere] tabular-nums">
                  <p>
                    <span className="text-muted-foreground">{t("baselineRule")}: </span>
                    {observation.shadow.baseline_rule_sha256}
                  </p>
                  <p>
                    <span className="text-muted-foreground">{t("candidateRule")}: </span>
                    {observation.phase === "rerun" ? observation.shadow.candidate_rule_sha256 : t("noCandidateRule")}
                  </p>
                </div>
              </details>

              <details className="py-2">
                <summary className="cursor-pointer text-xs font-medium">{t("shadowEvents")}</summary>
                <div className="mt-2 max-h-72 [scrollbar-gutter:stable] overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("eventId")}</TableHead>
                        <TableHead>{t("baselineRule")}</TableHead>
                        <TableHead>{t("candidateRule")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shadowEvents.map((event) => (
                        <TableRow key={event.event_id}>
                          <TableCell className="font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
                            {event.event_id}
                          </TableCell>
                          <TableCell>
                            <ToneTag tone={toneForVerdict(event.baseline)} label={verdictLabel(event.baseline, t)} />
                          </TableCell>
                          <TableCell>
                            {observation.phase === "rerun" ? (
                              <ToneTag
                                tone={toneForVerdict(event.candidate)}
                                label={verdictLabel(event.candidate, t)}
                              />
                            ) : (
                              <span className="text-muted-foreground text-xs">{t("noCandidateRule")}</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </details>

              <details className="pt-2">
                <summary className="cursor-pointer text-xs font-medium">{t("sourceQuery")}</summary>
                <pre className="border-border bg-card mt-2 max-h-60 [scrollbar-gutter:stable] overflow-auto rounded-[6px] border p-2.5 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {observation.shadow.query}
                </pre>
              </details>
            </div>
          </div>
        ),
      }}
    />
  );
}
