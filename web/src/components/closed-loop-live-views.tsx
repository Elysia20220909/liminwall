"use client";

import Link from "next/link";

import { Repeat2Icon, SaveIcon, WandSparklesIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type { LoopRule } from "@/lib/closedloop-api";
import {
  type LiveCycle,
  type LiveCycleObservation,
  liveLoopApi,
} from "@/lib/closedloop-live-api";
import type { DefenseExecution } from "@/lib/security-api";

const json = (value: unknown) => JSON.stringify(value, null, 2);
const running = (execution?: DefenseExecution) =>
  execution?.retest.status === "pending" || execution?.retest.status === "running";

export function verdictLabel(value: string | undefined, t: ReturnType<typeof useTranslations>) {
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
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("candidateTitle")}</CardTitle>
        <CardDescription>{t("candidateHelp")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button
          variant="outline"
          disabled={!!busy || uploadBusy || active || pairLocked || !baselineObservation}
          onClick={() =>
            void action("suggest", async () => {
              const proposal = await liveLoopApi.suggest(selected.id);
              setCandidateText(json(proposal.candidate_rule));
              setCandidateDirty(true);
              setSuggestionWarnings(proposal.warnings ?? []);
              setNotice(t("suggested"));
            })
          }
        >
          {busy === "suggest" ? <Spinner /> : <WandSparklesIcon />}
          {t("suggest")}
        </Button>
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="space-y-2">
            <h3 className="font-medium text-sm">{t("savedBaseline")}</h3>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/20 p-3 text-xs">
              {json(selected.baseline_rule)}
            </pre>
          </div>
          <div className="space-y-2">
            <Label htmlFor="live-candidate">{t("candidateRule")}</Label>
            <Textarea
              id="live-candidate"
              className="font-mono text-xs"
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
            onChange={(event) => setCandidateNote(event.target.value)}
            rows={2}
            maxLength={4000}
            disabled={!!busy || uploadBusy || active || pairLocked}
          />
        </div>
        {selected.remediation_note ? (
          <p className="whitespace-pre-wrap text-muted-foreground text-sm">
            {t("candidateNote")}: {selected.remediation_note}
          </p>
        ) : null}
        {suggestionWarnings.length ? (
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground text-sm">
            {suggestionWarnings.map((warning) => (
              <li key={warning}>{t.has(`warnings.${warning}`) ? t(`warnings.${warning}`) : warning}</li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button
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
            variant="outline"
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
        {candidateDirty ? (
          <p className="text-amber-700 text-sm dark:text-amber-300">{t("candidateDirty")}</p>
        ) : null}
        {pairLocked ? <p className="text-muted-foreground text-sm">{t("pairLocked")}</p> : null}
        <p className="text-muted-foreground text-xs leading-relaxed">{t("shadowBoundary")}</p>
      </CardContent>
    </Card>
  );
}

export function LiveComparisonCard({ comparison }: { comparison: LiveCycle["comparison"] }) {
  const t = useTranslations("LiveLoop");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("comparison")}</CardTitle>
        <CardDescription>{t("comparisonHelp")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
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
              <TableCell>{verdictLabel(comparison.baseline_native_detection, t)}</TableCell>
              <TableCell>{verdictLabel(comparison.current_native_detection, t)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <div className="space-y-2 rounded-lg border p-4">
          <p className="font-medium text-sm">{t("candidateNativeTitle")}</p>
          <Badge variant={comparison.candidate_native_rule_detection === "detected" ? "default" : "secondary"}>
            {t(
              comparison.candidate_native_rule_detection === "detected"
                ? "candidateNativeDetected"
                : "candidateNativeNotAttributed",
            )}
          </Badge>
          <p className="text-muted-foreground text-xs leading-relaxed">{t("candidateNativeHelp")}</p>
        </div>
        <div className="space-y-2">
          <p className="font-medium text-sm">{t("sameRerunAudits")}</p>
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
                <TableCell>{verdictLabel(comparison.baseline_shadow_detection, t)}</TableCell>
                <TableCell>{verdictLabel(comparison.candidate_shadow_detection, t)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
        <Badge variant={comparison.comparable ? "default" : "secondary"}>
          {t(comparison.comparable ? "comparable" : "notComparable")}
        </Badge>
        {(comparison.reasons ?? []).length ? (
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground text-sm">
            {(comparison.reasons ?? []).map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        ) : null}
        <p className="text-muted-foreground text-xs leading-relaxed">{t("metricBoundary")}</p>
      </CardContent>
    </Card>
  );
}

export function LiveExecutionView({ execution, phase }: { execution: DefenseExecution; phase: "baseline" | "rerun" }) {
  const t = useTranslations("LiveLoop");
  const tr = useTranslations("retest.panel");
  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{t(phase === "baseline" ? "baselinePhase" : "rerunPhase")}</h3>
        <Badge variant={running(execution) ? "default" : "secondary"}>{tr(`status.${execution.retest.status}`)}</Badge>
      </div>
      <p className="break-all text-muted-foreground text-xs">
        {t("executionId")}: {execution.id} · {t("retestId")}: {execution.retest.id}
      </p>
      <code className="block break-all text-xs">{execution.correlation_id}</code>
      <p className="text-sm">
        {t("reproduction")}: {execution.retest.verdict ? tr(`verdict.${execution.retest.verdict}`) : t("pending")}
      </p>
      {execution.retest.summary ? (
        <p className="whitespace-pre-wrap text-muted-foreground text-sm leading-relaxed">{execution.retest.summary}</p>
      ) : null}
      {execution.retest.error ? (
        <Alert variant="destructive">
          <AlertDescription>{execution.retest.error}</AlertDescription>
        </Alert>
      ) : null}
      <p className="text-muted-foreground text-xs">
        {execution.retest.started_at ? new Date(execution.retest.started_at).toLocaleString() : "—"} →{" "}
        {execution.retest.finished_at ? new Date(execution.retest.finished_at).toLocaleString() : "—"}
      </p>
      {execution.retest.conversation_id ? (
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/chat/?c=${execution.retest.conversation_id}`}>{t("attackTrace")}</Link>
        </Button>
      ) : null}
    </div>
  );
}

export function LiveObservationView({ observation }: { observation: LiveCycleObservation }) {
  const t = useTranslations("LiveLoop");
  const tp = useTranslations("purple.execution");
  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{t(observation.phase === "baseline" ? "baselinePhase" : "rerunPhase")}</Badge>
        <Badge variant="secondary">{t("revision", { n: observation.rule_revision })}</Badge>
        <span className="text-muted-foreground text-xs">{new Date(observation.created_at).toLocaleString()}</span>
      </div>
      <p className="break-all text-xs">
        {t("executionId")}: {observation.execution_id} · {t("assessmentId")}: {observation.assessment_id}
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2 rounded-md bg-muted/30 p-3">
          <p className="font-medium text-sm">{t("nativeTitle")}</p>
          <p className="text-sm">
            {tp("detectionTitle")}: {tp(`detection.${observation.native.detection}`)}
          </p>
          <p className="text-sm">
            {tp("preventionTitle")}: {tp(`prevention.${observation.native.prevention}`)}
          </p>
          <p className="text-muted-foreground text-xs">
            {t("nativeCounts", { audit: observation.native.audit_count, alert: observation.native.alert_count })}
          </p>
        </div>
        <div className="space-y-2 rounded-md bg-violet-500/5 p-3">
          <p className="font-medium text-sm">{t("shadowTitle")}</p>
          <Badge variant={observation.shadow.complete ? "outline" : "secondary"}>
            {t(observation.shadow.complete ? "complete" : "incomplete")}
          </Badge>
          <p className="text-muted-foreground text-xs">{t("shadowBoundary")}</p>
        </div>
      </div>
      {(observation.native.reasons ?? []).length ? (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {observation.native.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : null}
      {(observation.native.recommendations ?? []).length ? (
        <div className="space-y-2 rounded-md bg-muted/20 p-3">
          <p className="font-medium text-sm">{tp("recommendations")}</p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground text-sm">
            {observation.native.recommendations.map((recommendation) => (
              <li key={recommendation}>{recommendation}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {observation.native_rule_refs?.length ? (
        <div className="space-y-2 rounded-md border p-3">
          <p className="font-medium text-sm">{t("nativeRuleRefs")}</p>
          {observation.native_rule_refs.map((ref) => (
            <p key={`${ref.detection_rule_id}:${ref.rule_sha256}`} className="break-all font-mono text-xs">
              {ref.detection_rule_id} · {ref.rule_sha256}
            </p>
          ))}
        </div>
      ) : null}
      <code className="block break-all text-muted-foreground text-xs">SHA-256: {observation.evidence_sha256}</code>
      <p className="text-muted-foreground text-xs">
        {t("actualWindow")}: {new Date(observation.shadow.window_start).toLocaleString()} →{" "}
        {new Date(observation.shadow.window_end).toLocaleString()}
      </p>
      <details className="rounded-md border p-3">
        <summary className="cursor-pointer font-medium text-sm">{t("ruleHashes")}</summary>
        <div className="mt-3 space-y-2 text-xs">
          <code className="block break-all">
            {t("baselineRule")}: {observation.shadow.baseline_rule_sha256}
          </code>
          <code className="block break-all">
            {t("candidateRule")}:{" "}
            {observation.phase === "rerun" ? observation.shadow.candidate_rule_sha256 : t("noCandidateRule")}
          </code>
        </div>
      </details>
      {observation.shadow.warnings?.length ? (
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground text-sm">
          {observation.shadow.warnings.map((warning) => (
            <li key={warning}>{t.has(`warnings.${warning}`) ? t(`warnings.${warning}`) : warning}</li>
          ))}
        </ul>
      ) : null}
      <details className="rounded-md border p-3">
        <summary className="cursor-pointer font-medium text-sm">{t("shadowEvents")}</summary>
        <div className="mt-3 max-h-80 overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("eventId")}</TableHead>
                <TableHead>{t("baselineRule")}</TableHead>
                <TableHead>{t("candidateRule")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(observation.shadow.events ?? []).map((event) => (
                <TableRow key={event.event_id}>
                  <TableCell className="break-all font-mono text-xs">{event.event_id}</TableCell>
                  <TableCell>{verdictLabel(event.baseline, t)}</TableCell>
                  <TableCell>
                    {observation.phase === "rerun" ? verdictLabel(event.candidate, t) : t("noCandidateRule")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </details>
      <details className="rounded-md border p-3">
        <summary className="cursor-pointer font-medium text-sm">{t("sourceQuery")}</summary>
        <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">
          {observation.shadow.query}
        </pre>
      </details>
    </div>
  );
}
