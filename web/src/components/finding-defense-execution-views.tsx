"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { EvidenceBoundaryPanel } from "@/components/instruments";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { fmtBytes, fmtDateTime } from "@/lib/format";
import { safeInternalHref } from "@/lib/safe-url";
import type { DefenseAssessment, DefenseComparison, DefenseDiagnostic, DefenseExecution } from "@/lib/security-api";
import { cn } from "@/lib/utils";

export const isExecutionActive = (execution: DefenseExecution) =>
  execution.retest.status === "pending" || execution.retest.status === "running";

export const executionSourceKind = (execution: DefenseExecution) =>
  execution.source_kind ?? ("kind" in execution.source_snapshot ? execution.source_snapshot.kind : "splunk");

function outcomeRail(value: string) {
  if (value === "detected" || value === "blocked") {
    return "border-l-[var(--tone-green)] text-[var(--tone-green)]";
  }
  if (value === "missed" || value === "not_blocked") {
    return "border-l-[var(--tone-red)] text-[var(--tone-red)]";
  }
  return "border-l-[var(--tone-amber)] text-[var(--tone-amber)]";
}

export function ExecutionDiagnosisCard({ execution }: { execution: DefenseExecution }) {
  const t = useTranslations("purple.execution");
  return (
    <div className="border-border bg-secondary rounded-[8px] border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-sm font-medium">{t("diagnosis")}</h4>
          <StatusBadge
            domain="retestVerdict"
            value={execution.retest.status}
            label={t(`status.${execution.retest.status}`)}
            dot
          />
          {execution.retest.verdict ? (
            <StatusBadge
              domain="retestVerdict"
              value={execution.retest.verdict}
              label={`${t("diagnosisVerdict")}: ${t(`verdict.${execution.retest.verdict}`)}`}
              dot
            />
          ) : null}
        </div>
        {execution.retest.conversation_id != null ? (
          <Button asChild variant="ghost" size="sm">
            <Link href={safeInternalHref("/chat", "c", execution.retest.conversation_id)}>{t("viewSession")}</Link>
          </Button>
        ) : null}
      </div>
      {execution.retest.summary ? (
        <p className="text-muted-foreground mt-2 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
          {execution.retest.summary}
        </p>
      ) : null}
      {execution.retest.error ? (
        <p className="mt-2 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-[var(--tone-red)]">
          {execution.retest.error}
        </p>
      ) : null}
      <p className="text-muted-foreground mt-2 text-xs">{t("verdictBoundary")}</p>
    </div>
  );
}

function DiagnosticList({ items }: { items: DefenseDiagnostic[] }) {
  const t = useTranslations("purple.execution");
  const tu = useTranslations("purple.upload");
  return (
    <div className="divide-border mt-2 divide-y">
      {items.map((item) => (
        <div
          key={`${item.code}-${item.file_name ?? ""}-${item.line ?? 0}-${item.event_ids?.join(",") ?? ""}`}
          className="flex flex-col gap-1.5 py-2.5 text-sm first:pt-0 last:pb-0"
        >
          <p className="text-foreground leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">{item.message}</p>
          {item.file_name ? (
            <p className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
              {item.file_name}
              {item.line ? ` · ${tu("line", { n: item.line })}` : ""}
            </p>
          ) : null}
          {item.event_ids?.length ? (
            <p className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
              {tu("eventIds")}: {item.event_ids.join(", ")}
            </p>
          ) : null}
          {item.recommendation ? (
            <p className="text-muted-foreground text-xs leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
              <span className="text-foreground font-medium">{t("recommendations")}: </span>
              {item.recommendation}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function AssessmentView({ assessment }: { assessment: DefenseAssessment }) {
  const t = useTranslations("purple.execution");
  const tu = useTranslations("purple.upload");
  const diagnostics = assessment.diagnostics?.length ? assessment.diagnostics : (assessment.evidence.diagnostics ?? []);
  const observedDiagnostics = diagnostics.filter((item) => item.certainty === "observed");
  const hypothesisDiagnostics = diagnostics.filter((item) => item.certainty === "hypothesis");
  const upload = assessment.evidence.upload;
  let completenessLabel = assessment.evidence.complete ? t("complete") : t("incomplete");
  if (upload) completenessLabel = assessment.evidence.complete ? tu("fileComplete") : tu("fileIncomplete");
  const boundaryText = upload ? tu("fileEvidenceBoundary") : tu("directEvidenceBoundary");

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="lw-spec-bar border-border rounded-[8px] border">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            domain="freshness"
            value={assessment.evidence.complete ? "current" : "stale"}
            label={completenessLabel}
            dot
          />
          <span className="tabular-nums">
            {t("events", { n: assessment.event_count, audits: assessment.audit_count, alerts: assessment.alert_count })}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
          <span>
            {t("window")}: {fmtDateTime(assessment.evidence.window_start)} —{" "}
            {fmtDateTime(assessment.evidence.window_end)}
          </span>
          <span>
            {t("collectedAt")}: {fmtDateTime(assessment.evidence.collected_at)}
          </span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div
          className={cn("border-border bg-card rounded-[8px] border border-l-2 p-3", outcomeRail(assessment.detection))}
        >
          <p className="text-muted-foreground text-xs">{t("detectionTitle")}</p>
          <p className="mt-1 text-sm font-semibold">{t(`detection.${assessment.detection}`)}</p>
        </div>
        <div
          className={cn(
            "border-border bg-card rounded-[8px] border border-l-2 p-3",
            outcomeRail(assessment.prevention),
          )}
        >
          <p className="text-muted-foreground text-xs">{t("preventionTitle")}</p>
          <p className="mt-1 text-sm font-semibold">{t(`prevention.${assessment.prevention}`)}</p>
        </div>
      </div>

      {diagnostics.length ? (
        <EvidenceBoundaryPanel
          layout="split"
          boundaryCaption={boundaryText}
          headingLevel={4}
          evidence={
            observedDiagnostics.length
              ? {
                  title: tu("diagnostics.observed"),
                  badge: `${observedDiagnostics.length}`,
                  integrity: "verified",
                  capturedAt: fmtDateTime(assessment.evidence.collected_at),
                  children: <DiagnosticList items={observedDiagnostics} />,
                }
              : undefined
          }
          inference={
            hypothesisDiagnostics.length
              ? {
                  title: tu("diagnostics.hypothesis"),
                  badge: `${hypothesisDiagnostics.length}`,
                  tone: "amber",
                  children: <DiagnosticList items={hypothesisDiagnostics} />,
                }
              : undefined
          }
        />
      ) : (
        <p className="text-muted-foreground border-border bg-secondary rounded-[6px] border px-3 py-2 text-xs">
          {boundaryText}
        </p>
      )}

      {!diagnostics.length && assessment.reasons.length ? (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {assessment.reasons.map((reason) => (
            <li key={reason} className="[overflow-wrap:anywhere]">
              {reason}
            </li>
          ))}
        </ul>
      ) : null}

      {assessment.evidence.warnings.length ? (
        <Alert className="border-l-2 border-l-[var(--tone-amber)]">
          <AlertDescription>
            <ul className="list-disc space-y-1 pl-4">
              {assessment.evidence.warnings.map((warning) => (
                <li key={warning} className="[overflow-wrap:anywhere]">
                  {warning}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {!diagnostics.length && assessment.recommendations.length ? (
        <div className="border-border bg-secondary rounded-[8px] border p-3">
          <h4 className="mb-2 text-sm font-medium">{t("recommendations")}</h4>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {assessment.recommendations.map((recommendation) => (
              <li key={recommendation} className="[overflow-wrap:anywhere]">
                {recommendation}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {upload ? (
        <details className="border-border bg-card rounded-[8px] border p-3">
          <summary className="cursor-pointer text-sm font-medium">{tu("provenance")}</summary>
          <div className="mt-3 flex flex-col gap-3">
            <p className="text-muted-foreground text-xs">
              {tu("coverageDeclaration")}: {upload.coverage_complete ? tu("declared") : tu("notDeclared")} ·{" "}
              {tu("noAlertsDeclaration")}: {upload.no_alerts ? tu("declared") : tu("notDeclared")}
            </p>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  "total_rows",
                  "matched",
                  "unrelated",
                  "outside_window",
                  "invalid_events",
                  "duplicate_events",
                  "truncated",
                ] as const
              ).map((key) => (
                <div key={key} className="border-border bg-secondary rounded-[6px] border p-2">
                  <dt className="text-muted-foreground text-xs">{tu(`stats.${key}`)}</dt>
                  <dd className="mt-1 font-mono text-sm font-medium tabular-nums">{upload.stats[key]}</dd>
                </div>
              ))}
            </dl>
            <div className="divide-border border-border bg-secondary divide-y rounded-[6px] border">
              {upload.files.map((file) => (
                <div key={`${file.kind}-${file.sha256}`} className="min-w-0 p-3">
                  <p className="text-sm [overflow-wrap:anywhere]">
                    {t(`eventKind.${file.kind}`)} · {file.name}
                  </p>
                  <p className="text-muted-foreground mt-1 font-mono text-xs tabular-nums">
                    {tu("fileStats", { bytes: file.bytes, rows: file.rows })} ({fmtBytes(file.bytes)})
                  </p>
                  <p className="text-muted-foreground mt-1 font-mono text-xs [overflow-wrap:anywhere]">
                    SHA-256 · {file.sha256}
                  </p>
                </div>
              ))}
            </div>
            <p className="text-muted-foreground text-xs">{tu("originalInExport")}</p>
          </div>
        </details>
      ) : null}

      {assessment.evidence_truncated ? <p className="text-muted-foreground text-xs">{t("truncated")}</p> : null}

      <details>
        <summary className="cursor-pointer text-sm font-medium">{t("evidenceDetails")}</summary>
        <div className="mt-3 flex flex-col gap-2">
          {assessment.evidence.events.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("noEvents")}</p>
          ) : (
            <div className="divide-border border-border divide-y rounded-[8px] border">
              {assessment.evidence.events.map((event) => (
                <details key={`${event.kind}-${event.id}`} className="p-3">
                  <summary className="cursor-pointer font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
                    {t(`eventKind.${event.kind}`)} · {event.id} · {fmtDateTime(event.occurred_at)} ·{" "}
                    {t(`action.${event.action}`)}
                  </summary>
                  <p className="mt-2 font-mono text-xs [overflow-wrap:anywhere]">{event.correlation_id}</p>
                  {event.file_name ? (
                    <p className="text-muted-foreground mt-1 font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
                      {event.file_name}
                      {event.line ? ` · ${tu("line", { n: event.line })}` : ""}
                    </p>
                  ) : null}
                  <pre className="border-border bg-secondary mt-2 max-h-64 overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                    {event.raw ? JSON.stringify(event.raw, null, 2) : t("rawInExport")}
                  </pre>
                </details>
              ))}
            </div>
          )}
        </div>
      </details>
    </div>
  );
}

export function ComparisonView({ comparison }: { comparison: DefenseComparison }) {
  const t = useTranslations("purple.execution");
  return (
    <div className="border-border bg-card flex flex-col gap-3 rounded-[8px] border border-l-2 border-l-[var(--tone-violet)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium">{t("comparisonTitle")}</h4>
        <StatusBadge
          domain="freshness"
          value={comparison.comparable ? "current" : "stale"}
          label={comparison.comparable ? t("comparable") : t("notComparable")}
          dot
        />
      </div>
      {comparison.reasons.length ? (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {comparison.reasons.map((reason) => (
            <li key={reason} className="[overflow-wrap:anywhere]">
              {reason}
            </li>
          ))}
        </ul>
      ) : null}
      {comparison.comparable ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {(["baseline", "current"] as const).map((key) => {
            const execution = comparison[key];
            const result = execution.assessments[0];
            return (
              <div key={key} className="border-border bg-secondary rounded-[6px] border p-3">
                <p className="font-mono text-sm font-medium tabular-nums">
                  {t(key)} · #{execution.id}
                </p>
                <p className="text-muted-foreground mt-1 font-mono text-xs tabular-nums">
                  {fmtDateTime(execution.created_at)}
                </p>
                <p className="mt-2 text-sm">
                  {t("detectionTitle")}: {result ? t(`detection.${result.detection}`) : t("uncollected")}
                </p>
                <p className="text-sm">
                  {t("preventionTitle")}: {result ? t(`prevention.${result.prevention}`) : t("uncollected")}
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{t("comparisonUnavailable")}</p>
      )}
    </div>
  );
}
