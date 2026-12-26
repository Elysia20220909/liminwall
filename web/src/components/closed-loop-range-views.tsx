"use client";

import * as React from "react";

import { useTranslations } from "next-intl";

import {
  asArray,
  formatJson,
  ToneTag,
  toneForClosedLoopStatus,
  toneForVerdict,
  tx,
} from "@/components/closed-loop/shared";
import { EvidenceBoundaryPanel, type TraceRowStatus, TraceTimelineRow } from "@/components/instruments";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type {
  ChainRule,
  RangeCase,
  RangeCycle,
  RangeEvidence,
  RangeMetrics,
  RangeRun,
  RangeTimelineEvent,
} from "@/lib/closedloop-range-api";
import { fmtDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const TIME_WITH_SECONDS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
};

const STAGE_RAIL: Record<string, string> = {
  verified: "border-l-[var(--tone-green)]",
  observed: "border-l-[var(--tone-blue)]",
  missing: "border-l-[var(--tone-red)]",
  unknown: "border-l-[var(--tone-amber)]",
};

export function evidenceVerdict(
  evidence: RangeEvidence | null | undefined,
  id: string,
  t: ReturnType<typeof useTranslations>,
): string {
  if (!evidence) return t("notCollected");
  if (asArray(evidence.detected_scenarios).includes(id)) return t("detected");
  if (asArray(evidence.missed_scenarios).includes(id) && evidence.complete) return t("missed");
  return t("unknown");
}

function timelineRowStatus(event: RangeTimelineEvent): TraceRowStatus {
  const lower = `${event.source} ${event.action}`.toLowerCase();
  if (lower.includes("alert") || lower.includes("block") || lower.includes("deny")) return "blocked";
  if (lower.includes("error") || lower.includes("fail")) return "failed";
  return "succeeded";
}

function ChainTimelineList({ timeline, cases }: { timeline: RangeTimelineEvent[]; cases: RangeCase[] | undefined }) {
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(() => new Set());

  const parsed = React.useMemo(() => {
    const timestamps = timeline.map((event) => {
      const ms = Date.parse(event.time);
      return Number.isFinite(ms) ? ms : null;
    });
    const valid = timestamps.filter((value): value is number => value !== null);
    const minMs = valid.length ? Math.min(...valid) : 0;
    const maxMs = valid.length ? Math.max(...valid) : 0;
    const totalTraceMs = Math.max(1, maxMs - minMs);
    return { timestamps, minMs, totalTraceMs };
  }, [timeline]);

  const toggle = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="border-border max-h-96 [scrollbar-gutter:stable] overflow-auto rounded-[6px] border">
      {timeline.map((event, idx) => {
        const rowId = `${event.case_id}-${event.time}-${event.event_code}-${idx}`;
        const ms = parsed.timestamps[idx];
        const offsetMs = ms !== null ? Math.max(0, ms - parsed.minMs) : 0;
        const caseLabel = cases?.find((item) => item.case_id === event.case_id)?.label ?? event.case_id;
        return (
          <TraceTimelineRow
            key={rowId}
            id={rowId}
            phase={`${event.source} ${event.event_code}`}
            label={event.action}
            status={timelineRowStatus(event)}
            offsetMs={offsetMs}
            durationMs={null}
            totalTraceMs={parsed.totalTraceMs}
            worker={caseLabel}
            expanded={expandedIds.has(rowId)}
            onToggleExpand={() => toggle(rowId)}
            renderDetail={() => (
              <dl className="grid gap-y-1.5 text-xs">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
                  <span className="text-foreground">{fmtDateTime(event.time, TIME_WITH_SECONDS)}</span>
                  <span className="text-muted-foreground">{event.source}</span>
                  <span className="text-muted-foreground">{event.event_code}</span>
                  <span className="text-muted-foreground">{caseLabel}</span>
                </div>
                {event.process_image ? (
                  <p className="text-foreground font-mono text-[11px] [overflow-wrap:anywhere]">
                    {event.process_image}
                  </p>
                ) : null}
                <p className="text-muted-foreground leading-relaxed [overflow-wrap:anywhere]">{event.summary}</p>
              </dl>
            )}
          />
        );
      })}
    </div>
  );
}

export function RangeRunView({ run, phase }: { run: RangeRun; phase: "baseline" | "rerun" }) {
  const t = useTranslations("RangeLoop");
  const statusLabel = (value: string) => (t.has(`status.${value}`) ? t(`status.${value}`) : value);
  const runStatusLabel =
    run.status === "running" && phase === "rerun" ? t("status.rerunning") : statusLabel(run.status);
  const runResults = asArray(run.results);
  const evidenceWarnings = asArray(run.evidence?.warnings);
  const evidenceEvents = asArray(run.evidence?.events);

  return (
    <div className="min-w-0 space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t(phase === "baseline" ? "baseline" : "rerunPhase")}</h3>
        <ToneTag tone={toneForClosedLoopStatus(run.status)} dot label={runStatusLabel} />
      </div>

      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
        <span className="[overflow-wrap:anywhere]">{run.id}</span>
        <span>
          {fmtDateTime(run.started_at)} → {fmtDateTime(run.finished_at)}
        </span>
      </div>

      {runResults.length ? (
        <div className="divide-border border-border bg-secondary divide-y rounded-[6px] border">
          {runResults.map((result) => (
            <div key={result.scenario_id} className="space-y-1 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-foreground font-medium [overflow-wrap:anywhere]">{result.name}</span>
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                    {t("exitCode")}: {result.exit_code ?? "—"}
                  </span>
                  <ToneTag tone={toneForClosedLoopStatus(result.status)} label={statusLabel(result.status)} />
                </div>
              </div>
              {result.summary ? (
                <p className="text-muted-foreground leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {result.summary}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {run.evidence ? (
        <div className="space-y-3 pt-1">
          {run.evidence.cases ? (
            <ChainEvidenceView evidence={run.evidence} />
          ) : (
            <EvidenceBoundaryPanel
              headingLevel={4}
              evidence={{
                integrity: run.evidence.complete ? "verified" : "unverified",
                title: tx(t, "evidenceZoneTitle", "一次証跡・実行と検知の記録"),
                badge: t(run.evidence.complete ? "complete" : "incomplete"),
                fields: [
                  {
                    id: "counts",
                    label: t("evidenceEvents"),
                    value: t("eventCounts", { audits: run.evidence.audit_count, alerts: run.evidence.alert_count }),
                    mono: true,
                  },
                ],
                children: (
                  <div className="mt-2.5 space-y-2.5">
                    {evidenceWarnings.length ? (
                      <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-xs">
                        {evidenceWarnings.map((warning) => (
                          <li key={warning} className="[overflow-wrap:anywhere]">
                            {warning}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {evidenceEvents.length ? (
                      <details className="border-border border-t pt-2">
                        <summary className="cursor-pointer text-xs font-medium">{t("evidenceEvents")}</summary>
                        <pre className="border-border bg-secondary mt-2 max-h-72 [scrollbar-gutter:stable] overflow-auto rounded-[6px] border p-2.5 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                          {formatJson(evidenceEvents)}
                        </pre>
                      </details>
                    ) : (
                      <p className="text-muted-foreground text-xs">{t("rawInExport")}</p>
                    )}
                  </div>
                ),
              }}
            />
          )}
        </div>
      ) : (
        <p className="text-muted-foreground text-xs">{t("notCollected")}</p>
      )}
    </div>
  );
}

export function ChainProfile({ rule }: { rule: ChainRule }) {
  const t = useTranslations("RangeLoop");
  return (
    <div className="border-border bg-secondary space-y-2 rounded-[6px] border p-3.5">
      <Badge variant="outline">{t(`chain.profiles.${rule.profile}.title`)}</Badge>
      <p className="text-foreground text-sm font-medium [overflow-wrap:anywhere]">{rule.name}</p>
      <p className="text-muted-foreground text-xs leading-relaxed">{t(`chain.profiles.${rule.profile}.description`)}</p>
      <details className="border-border border-t pt-2">
        <summary className="text-muted-foreground cursor-pointer text-xs font-medium">
          {t("chain.ruleDefinition")}
        </summary>
        <pre className="border-border bg-card mt-2 [scrollbar-gutter:stable] overflow-auto rounded-[6px] border p-2.5 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
          {formatJson(rule)}
        </pre>
      </details>
    </div>
  );
}

export function ChainMetricsView({ metrics }: { metrics: RangeMetrics | null | undefined }) {
  const t = useTranslations("RangeLoop");
  if (!metrics) return <p className="text-muted-foreground text-xs">{t("notCollected")}</p>;
  const attackAllDetected = metrics.false_negatives === 0 && metrics.attack_total > 0;
  const benignClean = metrics.false_positives === 0;

  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      <div
        className={cn(
          "border-input bg-card space-y-1 rounded-[6px] border border-l-2 p-3",
          attackAllDetected ? "border-l-[var(--tone-green)]" : "border-l-[var(--tone-red)]",
        )}
      >
        <p className="text-muted-foreground text-[11px]">{t("chain.attackDetection")}</p>
        <p className="font-mono text-base font-semibold tabular-nums">
          {t("chain.tpCount", { tp: metrics.true_positives, total: metrics.attack_total })}
        </p>
        <p className="text-muted-foreground font-mono text-xs tabular-nums">
          {t("chain.fnCount", { n: metrics.false_negatives })}
        </p>
      </div>
      <div
        className={cn(
          "border-input bg-card space-y-1 rounded-[6px] border border-l-2 p-3",
          benignClean ? "border-l-[var(--tone-green)]" : "border-l-[var(--tone-amber)]",
        )}
      >
        <p className="text-muted-foreground text-[11px]">{t("chain.benignFalsePositive")}</p>
        <p className="font-mono text-base font-semibold tabular-nums">
          {t("chain.fpCount", { fp: metrics.false_positives, total: metrics.benign_total })}
        </p>
        <p className="text-muted-foreground font-mono text-xs tabular-nums">
          {t("chain.tnCount", { n: metrics.true_negatives })}
        </p>
      </div>
      {metrics.unknown ? (
        <p className="text-xs font-medium text-[var(--tone-amber)] tabular-nums sm:col-span-2">
          {t("chain.unknownCount", { n: metrics.unknown })}
        </p>
      ) : null}
    </div>
  );
}

export function ChainVerdict({ caseRecord }: { caseRecord: RangeCase | null | undefined }) {
  const t = useTranslations("RangeLoop");
  if (!caseRecord) return <span className="text-muted-foreground text-xs">{t("notCollected")}</span>;
  return <ToneTag tone={toneForVerdict(caseRecord.verdict)} label={t(`chain.verdict.${caseRecord.verdict}`)} />;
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
          <h3 className="text-sm font-medium">{t("baseline")}</h3>
          <ChainMetricsView metrics={cycle.comparison.baseline_metrics} />
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">{t("rerunPhase")}</h3>
          <ChainMetricsView metrics={cycle.comparison.current_metrics} />
        </div>
      </div>

      <div className="[scrollbar-gutter:stable] overflow-x-auto">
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
      </div>

      <div className="border-input bg-secondary space-y-2 rounded-[6px] border border-dashed p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{t("chain.heldout")}</Badge>
          <span className="text-foreground text-sm font-medium">
            {heldout?.label ?? t("chain.caseNames.chain_variant")}
          </span>
          <ChainVerdict caseRecord={heldout} />
        </div>
        <p className="text-muted-foreground text-xs leading-relaxed">{t("chain.heldoutHelp")}</p>
        {heldout?.reason ? <p className="text-xs [overflow-wrap:anywhere]">{heldout.reason}</p> : null}
      </div>
    </div>
  );
}

export function ChainEvidenceView({ evidence }: { evidence: RangeEvidence }) {
  const t = useTranslations("RangeLoop");
  const warnings = asArray(evidence.warnings);
  const events = asArray(evidence.events);

  return (
    <EvidenceBoundaryPanel
      layout="stacked"
      headingLevel={4}
      boundaryCaption={t("chain.sourceBoundary")}
      evidence={{
        integrity: evidence.complete ? "verified" : "unverified",
        title: tx(t, "evidenceZoneTitle", "一次証跡・実行と検知の記録"),
        badge: t(evidence.complete ? "complete" : "incomplete"),
        source: t("eventCounts", { audits: evidence.audit_count, alerts: evidence.alert_count }),
        children: (
          <div className="mt-3 space-y-3.5">
            <ChainMetricsView metrics={evidence.metrics} />

            <div className="[scrollbar-gutter:stable] overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("chain.case")}</TableHead>
                    <TableHead>{t("chain.verdictTitle")}</TableHead>
                    <TableHead className="text-right">{t("chain.alertCount")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(evidence.cases ?? []).map((item) => (
                    <TableRow key={item.case_id}>
                      <TableCell>
                        <p className="text-xs font-medium">{item.label}</p>
                        <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-2 text-[11px]">
                          <span>{t(`chain.expected.${item.expected}`)}</span>
                          <span>
                            {t(item.execution_verified ? "chain.executionVerified" : "chain.executionUnknown")}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <ChainVerdict caseRecord={item} />
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">{item.alert_count}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="divide-border border-border divide-y border-t">
              {(evidence.cases ?? []).map((item) => (
                <details key={item.case_id} className="py-2.5">
                  <summary className="cursor-pointer text-xs font-medium">
                    {item.label} — {t("chain.stageEvidence")}
                  </summary>
                  <div className="mt-2.5 space-y-2.5">
                    <p className="text-muted-foreground text-xs leading-relaxed [overflow-wrap:anywhere]">
                      {item.reason}
                    </p>
                    {item.latency_seconds !== null ? (
                      <p className="text-muted-foreground font-mono text-xs tabular-nums">
                        {t("chain.caseLatency", { n: item.latency_seconds })}
                      </p>
                    ) : null}
                    <div className="divide-border border-border divide-y rounded-[6px] border">
                      {(item.stages ?? []).map((stage) => (
                        <div
                          key={`${item.case_id}-${stage.name}-${stage.time ?? stage.status}`}
                          className={cn(
                            "space-y-1 border-l-2 px-3 py-2",
                            STAGE_RAIL[stage.status] ?? "border-l-[var(--tone-slate)]",
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-foreground text-xs font-medium">{stage.name}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                                {fmtDateTime(stage.time, TIME_WITH_SECONDS)}
                              </span>
                              <ToneTag
                                tone={toneForVerdict(stage.status)}
                                label={t(`chain.stageStatus.${stage.status}`)}
                              />
                            </div>
                          </div>
                          <p className="text-muted-foreground text-xs leading-relaxed [overflow-wrap:anywhere]">
                            {stage.evidence}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </details>
              ))}

              {evidence.timeline?.length ? (
                <details className="py-2.5">
                  <summary className="cursor-pointer text-xs font-medium tabular-nums">
                    {t("chain.timeline", { n: evidence.timeline.length })}
                  </summary>
                  <div className="mt-2.5">
                    <ChainTimelineList timeline={evidence.timeline} cases={evidence.cases} />
                  </div>
                </details>
              ) : null}

              {warnings.length ? (
                <ul className="text-muted-foreground list-disc space-y-1 pt-2.5 pl-4 text-xs">
                  {warnings.map((warning) => (
                    <li key={warning} className="[overflow-wrap:anywhere]">
                      {warning}
                    </li>
                  ))}
                </ul>
              ) : null}

              {events.length ? (
                <details className="pt-2.5">
                  <summary className="cursor-pointer text-xs font-medium">{t("evidenceEvents")}</summary>
                  <pre className="border-border bg-secondary mt-2 max-h-72 [scrollbar-gutter:stable] overflow-auto rounded-[6px] border p-2.5 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                    {formatJson(events)}
                  </pre>
                </details>
              ) : (
                <p className="text-muted-foreground pt-2.5 text-xs">{t("rawInExport")}</p>
              )}
            </div>
          </div>
        ),
      }}
      inference={
        evidence.analysis
          ? {
              tone: "amber",
              title: tx(t, "analysisZoneTitle", "ギャップ分析と改善推奨"),
              badge: tx(t, "analysisZoneBadge", "推論・推奨"),
              rationale: evidence.analysis.summary,
              children: (
                <div className="mt-3 space-y-2.5">
                  {(["gaps", "recommendations"] as const).map((key) =>
                    evidence.analysis?.[key]?.length ? (
                      <div key={key} className="space-y-1">
                        <h5 className="text-foreground text-xs font-semibold">{t(`chain.analysis.${key}`)}</h5>
                        <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-xs">
                          {evidence.analysis[key].map((item) => (
                            <li key={item} className="[overflow-wrap:anywhere]">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null,
                  )}
                </div>
              ),
            }
          : undefined
      }
    />
  );
}
