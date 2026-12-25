"use client";

import * as React from "react";

import { ChevronRightIcon, WorkflowIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  type ChainRule,
  type RangeCase,
  type RangeCycle,
  type RangeEvidence,
  type RangeMetrics,
  type RangeRun,
} from "@/lib/closedloop-range-api";

const ACTIVE = new Set(["queued", "running", "rerunning", "collecting", "deploying"]);
const json = (value: unknown) => JSON.stringify(value, null, 2);
const time = (value?: string | null) => (value ? new Date(value).toLocaleString() : "—");

export function evidenceVerdict(
  evidence: RangeEvidence | null | undefined,
  id: string,
  t: ReturnType<typeof useTranslations>,
) {
  if (!evidence) return t("notCollected");
  if (evidence.detected_scenarios?.includes(id)) return t("detected");
  if (evidence.missed_scenarios?.includes(id) && evidence.complete) return t("missed");
  return t("unknown");
}

export function RangeRunView({ run, phase }: { run: RangeRun; phase: "baseline" | "rerun" }) {
  const t = useTranslations("RangeLoop");
  const statusLabel = (value: string) => (t.has(`status.${value}`) ? t(`status.${value}`) : value);
  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{t(phase === "baseline" ? "baseline" : "rerunPhase")}</h3>
        <Badge variant="secondary">
          {run.status === "running" && phase === "rerun" ? t("status.rerunning") : statusLabel(run.status)}
        </Badge>
      </div>
      <p className="break-all font-mono text-xs">{run.id}</p>
      <p className="text-muted-foreground text-xs">
        {time(run.started_at)} → {time(run.finished_at)}
      </p>
      {(run.results ?? []).map((result) => (
        <div key={result.scenario_id} className="space-y-1 rounded-md bg-muted/30 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{result.name}</span>
            <Badge variant="outline">{statusLabel(result.status)}</Badge>
          </div>
          <p className="text-muted-foreground text-xs">
            {t("exitCode")}: {result.exit_code ?? "—"}
          </p>
          {result.summary ? (
            <p className="whitespace-pre-wrap break-words text-muted-foreground text-xs">{result.summary}</p>
          ) : null}
        </div>
      ))}
      {run.evidence ? (
        <div className="space-y-3 border-t pt-3">
          {run.evidence.cases ? <ChainEvidenceView evidence={run.evidence} /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={run.evidence.complete ? "outline" : "secondary"}>
              {t(run.evidence.complete ? "complete" : "incomplete")}
            </Badge>
            <span className="text-muted-foreground text-xs">
              {t("eventCounts", { audits: run.evidence.audit_count, alerts: run.evidence.alert_count })}
            </span>
          </div>
          {(run.evidence.warnings ?? []).length ? (
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground text-xs">
              {run.evidence.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
          {run.evidence.events?.length ? (
            <details className="rounded-md border p-3">
              <summary className="cursor-pointer font-medium text-sm">{t("evidenceEvents")}</summary>
              <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-all text-xs">
                {json(run.evidence.events)}
              </pre>
            </details>
          ) : (
            <p className="text-muted-foreground text-xs">{t("rawInExport")}</p>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{t("notCollected")}</p>
      )}
    </div>
  );
}

export function ChainProfile({ rule }: { rule: ChainRule }) {
  const t = useTranslations("RangeLoop");
  return (
    <div className="space-y-2 rounded-md border bg-muted/20 p-4">
      <Badge variant="outline">{t(`chain.profiles.${rule.profile}.title`)}</Badge>
      <p className="font-medium text-sm">{rule.name}</p>
      <p className="text-muted-foreground text-xs leading-relaxed">{t(`chain.profiles.${rule.profile}.description`)}</p>
      <details>
        <summary className="cursor-pointer text-muted-foreground text-xs">{t("chain.ruleDefinition")}</summary>
        <pre className="mt-2 overflow-auto whitespace-pre-wrap break-all text-xs">{json(rule)}</pre>
      </details>
    </div>
  );
}

export function ChainWorkflow({ cycle, dirty }: { cycle: RangeCycle; dirty: boolean }) {
  const t = useTranslations("RangeLoop");
  const baselineReady = cycle.baseline.evidence?.complete && cycle.comparison.baseline_metrics?.unknown === 0;
  const currentReady =
    cycle.current?.evidence?.complete &&
    cycle.comparison.current_metrics?.unknown === 0 &&
    !cycle.current.evidence.metrics?.unknown;
  const step = ACTIVE.has(cycle.status)
    ? "inProgress"
    : !cycle.baseline.evidence
      ? "collect"
      : !baselineReady
        ? "evidenceGap"
        : !cycle.candidate_rule || dirty || (cycle.status !== "candidate_ready" && !cycle.current)
          ? "improve"
          : !cycle.current
            ? "rerun"
            : !cycle.current.evidence
              ? "collect"
              : !currentReady
                ? "evidenceGap"
                : "compare";
  return (
    <div className="space-y-3 rounded-lg border bg-sky-500/5 p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <WorkflowIcon className="size-4 text-sky-600" />
        {(["baseline", "evidence", "improve", "rerun", "compare"] as const).map((name, index) => (
          <React.Fragment key={name}>
            {index ? <ChevronRightIcon className="size-3 text-muted-foreground" /> : null}
            <span>
              {index + 1}. {t(`chain.steps.${name}`)}
            </span>
          </React.Fragment>
        ))}
      </div>
      <p className="font-medium text-sm">{t(`chain.next.${step}`)}</p>
    </div>
  );
}

export function ChainMetricsView({ metrics }: { metrics: RangeMetrics | null | undefined }) {
  const t = useTranslations("RangeLoop");
  if (!metrics) return <p className="text-muted-foreground text-sm">{t("notCollected")}</p>;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="space-y-1 rounded-md border bg-emerald-500/5 p-3">
        <p className="text-muted-foreground text-xs">{t("chain.attackDetection")}</p>
        <p className="font-semibold text-lg">
          {t("chain.tpCount", { tp: metrics.true_positives, total: metrics.attack_total })}
        </p>
        <p className="text-muted-foreground text-xs">{t("chain.fnCount", { n: metrics.false_negatives })}</p>
      </div>
      <div className="space-y-1 rounded-md border bg-amber-500/5 p-3">
        <p className="text-muted-foreground text-xs">{t("chain.benignFalsePositive")}</p>
        <p className="font-semibold text-lg">
          {t("chain.fpCount", { fp: metrics.false_positives, total: metrics.benign_total })}
        </p>
        <p className="text-muted-foreground text-xs">{t("chain.tnCount", { n: metrics.true_negatives })}</p>
      </div>
      {metrics.unknown ? (
        <p className="text-amber-700 text-xs sm:col-span-2 dark:text-amber-300">
          {t("chain.unknownCount", { n: metrics.unknown })}
        </p>
      ) : null}
    </div>
  );
}

export function ChainComparison({ cycle }: { cycle: RangeCycle }) {
  const t = useTranslations("RangeLoop");
  const heldout = cycle.comparison.heldout_variant;
  const commonIDs = cycle.comparison.common_case_ids ?? ["chain_attack", "chain_benign"];
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">{t("chain.commonComparison")}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <h3 className="font-medium text-sm">{t("baseline")}</h3>
          <ChainMetricsView metrics={cycle.comparison.baseline_metrics} />
        </div>
        <div className="space-y-2">
          <h3 className="font-medium text-sm">{t("rerunPhase")}</h3>
          <ChainMetricsView metrics={cycle.comparison.current_metrics} />
        </div>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("chain.case")}</TableHead>
            <TableHead>{t("baseline")}</TableHead>
            <TableHead>{t("rerunPhase")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {commonIDs.map((id) => {
            const before = cycle.baseline.evidence?.cases?.find((item) => item.case_id === id);
            const after = cycle.current?.evidence?.cases?.find((item) => item.case_id === id);
            return (
              <TableRow key={id}>
                <TableCell>{before?.label ?? after?.label ?? t(`chain.caseNames.${id}`)}</TableCell>
                <TableCell>
                  <ChainVerdict caseRecord={before} />
                </TableCell>
                <TableCell>
                  <ChainVerdict caseRecord={after} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <div className="space-y-2 rounded-lg border border-dashed p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{t("chain.heldout")}</Badge>
          <span className="font-medium text-sm">{heldout?.label ?? t("chain.caseNames.chain_variant")}</span>
          <ChainVerdict caseRecord={heldout} />
        </div>
        <p className="text-muted-foreground text-xs leading-relaxed">{t("chain.heldoutHelp")}</p>
        {heldout?.reason ? <p className="text-sm">{heldout.reason}</p> : null}
      </div>
    </div>
  );
}

export function ChainVerdict({ caseRecord }: { caseRecord: RangeCase | null | undefined }) {
  const t = useTranslations("RangeLoop");
  if (!caseRecord) return <span className="text-muted-foreground text-xs">{t("notCollected")}</span>;
  return (
    <Badge
      variant={caseRecord.verdict === "detected" || caseRecord.verdict === "true_negative" ? "outline" : "secondary"}
    >
      {t(`chain.verdict.${caseRecord.verdict}`)}
    </Badge>
  );
}

export function ChainEvidenceView({ evidence }: { evidence: RangeEvidence }) {
  const t = useTranslations("RangeLoop");
  return (
    <div className="space-y-4">
      <ChainMetricsView metrics={evidence.metrics} />
      {evidence.analysis ? (
        <div className="space-y-3 rounded-md bg-muted/30 p-3 text-sm">
          <p className="font-medium">{evidence.analysis.summary}</p>
          {(["gaps", "recommendations"] as const).map((key) =>
            evidence.analysis?.[key]?.length ? (
              <div key={key} className="space-y-1">
                <h4 className="font-medium text-xs">{t(`chain.analysis.${key}`)}</h4>
                <ul className="list-disc space-y-1 pl-4 text-muted-foreground text-xs">
                  {evidence.analysis[key].map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
        </div>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("chain.case")}</TableHead>
            <TableHead>{t("chain.verdictTitle")}</TableHead>
            <TableHead>{t("chain.alertCount")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(evidence.cases ?? []).map((item) => (
            <TableRow key={item.case_id}>
              <TableCell>
                <p className="font-medium text-xs">{item.label}</p>
                <p className="text-muted-foreground text-xs">
                  {t(`chain.expected.${item.expected}`)} ·{" "}
                  {t(item.execution_verified ? "chain.executionVerified" : "chain.executionUnknown")}
                </p>
              </TableCell>
              <TableCell>
                <ChainVerdict caseRecord={item} />
              </TableCell>
              <TableCell>{item.alert_count}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {(evidence.cases ?? []).map((item) => (
        <details key={item.case_id} className="rounded-md border p-3">
          <summary className="cursor-pointer font-medium text-sm">
            {item.label} · {t("chain.stageEvidence")}
          </summary>
          <div className="mt-3 space-y-3">
            <p className="text-muted-foreground text-xs leading-relaxed">{item.reason}</p>
            {item.latency_seconds !== null ? (
              <p className="text-muted-foreground text-xs">{t("chain.caseLatency", { n: item.latency_seconds })}</p>
            ) : null}
            {(item.stages ?? []).map((stage, index) => (
              <div key={`${stage.name}-${index}`} className="relative space-y-1 border-sky-500/30 border-l-2 pl-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-xs">{stage.name}</span>
                  <Badge variant="outline">{t(`chain.stageStatus.${stage.status}`)}</Badge>
                </div>
                <p className="text-muted-foreground text-xs">{time(stage.time)}</p>
                <p className="break-words text-xs leading-relaxed">{stage.evidence}</p>
              </div>
            ))}
          </div>
        </details>
      ))}
      {evidence.timeline?.length ? (
        <details className="rounded-md border p-3">
          <summary className="cursor-pointer font-medium text-sm">
            {t("chain.timeline", { n: evidence.timeline.length })}
          </summary>
          <div className="mt-3 max-h-96 space-y-3 overflow-auto">
            {evidence.timeline.map((event, index) => (
              <div key={`${event.case_id}-${event.time}-${index}`} className="space-y-1 border-l-2 pl-3 text-xs">
                <p className="text-muted-foreground">
                  {time(event.time)} · {event.source} · {event.event_code}
                </p>
                <Badge variant="outline">
                  {evidence.cases?.find((item) => item.case_id === event.case_id)?.label ?? event.case_id}
                </Badge>
                <p className="font-medium">
                  {event.action}
                  {event.process_image ? ` · ${event.process_image}` : ""}
                </p>
                <p className="break-words leading-relaxed">{event.summary}</p>
              </div>
            ))}
          </div>
        </details>
      ) : null}
      <p className="text-muted-foreground text-xs">{t("chain.sourceBoundary")}</p>
    </div>
  );
}
