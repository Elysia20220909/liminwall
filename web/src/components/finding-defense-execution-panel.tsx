"use client";

import * as React from "react";

import Link from "next/link";

import { CableIcon, DownloadIcon, RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { DEFAULT_FILE_CONFIG, FindingDefenseExecutionForm } from "@/components/finding-defense-execution-form";
import {
  AssessmentView,
  ComparisonView,
  ExecutionDiagnosisCard,
  executionSourceKind,
  isExecutionActive,
} from "@/components/finding-defense-execution-views";
import { FindingDefenseFileUpload } from "@/components/finding-defense-file-upload";
import { ExecutionStatusLine } from "@/components/instruments";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { HttpError } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import type { FindingDefense } from "@/lib/purple-api";
import {
  type DefenseComparison,
  type DefenseExecution,
  type DefenseFileConfig,
  downloadSecurityJSON,
  type SecuritySource,
  securityApi,
} from "@/lib/security-api";

export function FindingDefenseExecutionPanel({
  findingId,
  data,
  dirty,
  readOnly,
  parentBusy,
  onRefresh,
  onRunningChange,
  isPrimaryPhase = false,
}: {
  findingId: string;
  data: FindingDefense;
  dirty: boolean;
  readOnly: boolean;
  parentBusy: boolean;
  onRefresh: () => Promise<boolean>;
  onRunningChange: (running: boolean) => void;
  isPrimaryPhase?: boolean;
}) {
  const t = useTranslations("purple.execution");
  const tp = useTranslations("purple");
  const tu = useTranslations("purple.upload");
  const fieldId = React.useId();
  const [sourceKind, setSourceKind] = React.useState<"file" | "splunk">("file");
  const [fileConfig, setFileConfig] = React.useState<DefenseFileConfig>({ ...DEFAULT_FILE_CONFIG });
  const [sources, setSources] = React.useState<SecuritySource[] | null>(null);
  const [sourceId, setSourceId] = React.useState("");
  const [sourceError, setSourceError] = React.useState("");
  const [executions, setExecutions] = React.useState<DefenseExecution[] | null>(null);
  const [selectedId, setSelectedId] = React.useState("");
  const [baselineId, setBaselineId] = React.useState("");
  const [remediation, setRemediation] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState<"start" | "collect" | "compare" | "export" | "upload" | null>(null);
  const [error, setError] = React.useState("");
  const [historyError, setHistoryError] = React.useState("");
  const [comparison, setComparison] = React.useState<DefenseComparison | null>(null);
  const [visible, setVisible] = React.useState(true);
  const seq = React.useRef(0);
  const sourceSeq = React.useRef(0);

  const selected = executions?.find((execution) => execution.id === selectedId);
  const readySources = sources?.filter((source) => source.enabled && source.credential_set) ?? [];
  const sourceReady =
    sourceKind === "file"
      ? Object.values(fileConfig).every((value) => value.trim())
      : readySources.some((source) => source.id === sourceId);
  const hasActive = executions?.some(isExecutionActive) ?? false;

  const loadSources = React.useCallback(async () => {
    const request = ++sourceSeq.current;
    setSourceError("");
    try {
      const result = await securityApi.sources();
      if (request !== sourceSeq.current) return;
      const rows = result.sources ?? [];
      setSources(rows);
      setSourceId((current) => current || rows.find((source) => source.enabled && source.credential_set)?.id || "");
    } catch (e) {
      if (request === sourceSeq.current) setSourceError((e as Error).message);
    }
  }, []);

  React.useEffect(() => {
    if (sourceKind !== "splunk") return;
    void loadSources();
    return () => {
      sourceSeq.current++;
    };
  }, [loadSources, sourceKind]);

  const load = React.useCallback(async () => {
    const request = ++seq.current;
    setLoading(true);
    setHistoryError("");
    try {
      const result = await securityApi.executions(findingId);
      if (request !== seq.current) return;
      const rows = result.executions ?? [];
      setExecutions(rows);
      setSelectedId((current) => (rows.some((row) => row.id === current) ? current : (rows[0]?.id ?? "")));
    } catch (e) {
      if (request === seq.current) setHistoryError((e as Error).message);
    } finally {
      if (request === seq.current) setLoading(false);
    }
  }, [findingId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: plan/source changes invalidate stored execution comparisons and must refresh state.
  React.useEffect(() => {
    void load();
    setComparison(null);
    return () => {
      seq.current++;
    };
  }, [load, data.plan?.revision, data.source_fingerprint]);

  React.useEffect(() => {
    const updateVisibility = () => setVisible(document.visibilityState === "visible");
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  React.useEffect(() => {
    if (!visible || !hasActive || loading || busy || historyError) return;
    const timer = setTimeout(() => void load(), 5000);
    return () => clearTimeout(timer);
  }, [visible, hasActive, loading, busy, historyError, load]);

  const start = async () => {
    if (
      !data.plan ||
      dirty ||
      readOnly ||
      busy ||
      parentBusy ||
      hasActive ||
      !sourceReady ||
      (baselineId && !remediation.trim())
    ) {
      return;
    }
    setBusy("start");
    onRunningChange(true);
    setError("");
    try {
      const result = await securityApi.startExecution(findingId, {
        source_kind: sourceKind,
        source_id: sourceKind === "file" ? "0" : sourceId,
        ...(sourceKind === "file" ? { file_config: fileConfig } : {}),
        plan_revision: data.plan.revision,
        expected_evidence_version: data.evidence_version,
        expected_source_fingerprint: data.source_fingerprint,
        ...(baselineId ? { baseline_id: baselineId } : {}),
        remediation_note: remediation.trim(),
        notes: notes.trim(),
      });
      seq.current++;
      setLoading(false);
      setExecutions((current) => [
        result.execution,
        ...(current ?? []).filter((item) => item.id !== result.execution.id),
      ]);
      setSelectedId(result.execution.id);
      setComparison(null);
      setNotes("");
      setRemediation("");
      setBaselineId("");
      toast.success(t("started"));
    } catch (e) {
      if (e instanceof HttpError && e.status === 409) {
        await load();
        await onRefresh();
      }
      setError((e as Error).message);
    } finally {
      setBusy(null);
      onRunningChange(false);
    }
  };

  const collect = async () => {
    if (!selected || busy || parentBusy || readOnly) return;
    setBusy("collect");
    onRunningChange(true);
    setError("");
    setComparison(null);
    try {
      await securityApi.collect(findingId, selected.id);
      await load();
      toast.success(t("collected"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      onRunningChange(false);
    }
  };

  const compare = async () => {
    if (!selected?.baseline_id || busy) return;
    setBusy("compare");
    setError("");
    const request = seq.current;
    try {
      const result = await securityApi.compare(findingId, selected.baseline_id, selected.id);
      if (request === seq.current) setComparison(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const exportExecution = async () => {
    if (!selected || busy) return;
    setBusy("export");
    setError("");
    try {
      downloadSecurityJSON(
        await securityApi.exportExecution(findingId, selected.id),
        `liminwall-defense-execution-${findingId}-${selected.id}.json`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const awaitingFileUpload = Boolean(
    selected &&
      executionSourceKind(selected) === "file" &&
      !isExecutionActive(selected) &&
      selected.assessments.length === 0,
  );
  const startIsPrimary = isPrimaryPhase && !awaitingFileUpload;
  const uploadIsPrimary = isPrimaryPhase && awaitingFileUpload;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle className="flex items-center gap-2">
            <CableIcon className="size-5 text-[var(--tone-violet)]" aria-hidden="true" />
            {t("title")}
          </CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/function/purple/sources">{t("manageSources")}</Link>
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {sourceKind === "splunk" && sourceError ? (
          <Alert variant="destructive">
            <AlertDescription>{sourceError}</AlertDescription>
          </Alert>
        ) : null}
        <p className="text-muted-foreground text-sm">{t("scope")}</p>
        <details className="border-border bg-secondary rounded-[8px] border p-3">
          <summary className="cursor-pointer text-sm font-medium">{t("correlationHelpTitle")}</summary>
          <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{t("correlationHelp")}</p>
        </details>
        {!data.plan ? <p className="text-muted-foreground text-sm">{tp("savePlanFirst")}</p> : null}
        {dirty ? <p className="text-sm text-[var(--tone-amber)]">{tp("saveChangesFirst")}</p> : null}
        {sourceKind === "splunk" && sources !== null && !readySources.length ? (
          <Alert className="border-l-2 border-l-[var(--tone-amber)]">
            <AlertDescription>
              {t("noSources")}{" "}
              <Link className="underline" href="/function/purple/sources">
                {t("manageSources")}
              </Link>
            </AlertDescription>
          </Alert>
        ) : null}

        {!readOnly ? (
          <FindingDefenseExecutionForm
            fieldId={fieldId}
            data={data}
            dirty={dirty}
            disabled={!!busy || parentBusy || hasActive}
            starting={busy === "start"}
            primaryAction={startIsPrimary}
            sourceKind={sourceKind}
            onChangeSourceKind={(next) => {
              setSourceKind(next);
              setBaselineId("");
            }}
            fileConfig={fileConfig}
            onChangeFileConfig={setFileConfig}
            readySources={readySources}
            sourceId={sourceId}
            onChangeSourceId={setSourceId}
            sourceReady={sourceReady}
            executions={executions}
            baselineId={baselineId}
            onChangeBaselineId={setBaselineId}
            remediation={remediation}
            onChangeRemediation={setRemediation}
            notes={notes}
            onChangeNotes={setNotes}
            onSubmit={() => void start()}
          />
        ) : null}

        {hasActive ? <p className="text-muted-foreground text-sm">{t("activeNotice")}</p> : null}

        <div className="border-border flex flex-col gap-3 border-t pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">{t("history")}</h3>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={loading || !!busy}
              onClick={() => {
                setComparison(null);
                void load();
                if (sourceKind === "splunk") void loadSources();
              }}
            >
              <RefreshCwIcon
                className={loading ? "animate-spin motion-reduce:animate-none" : undefined}
                aria-hidden="true"
              />
              {tp("refresh")}
            </Button>
          </div>
          {historyError ? (
            <Alert variant="destructive">
              <AlertDescription>{historyError}</AlertDescription>
            </Alert>
          ) : null}
          {!executions && loading ? <Skeleton className="h-24" /> : null}
          {executions?.length === 0 ? <p className="text-muted-foreground text-sm">{t("empty")}</p> : null}
          {executions?.length ? (
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${fieldId}-history`}>{t("selectExecution")}</Label>
              <Select
                value={selectedId}
                disabled={!!busy}
                onValueChange={(value) => {
                  setSelectedId(value);
                  setComparison(null);
                }}
              >
                <SelectTrigger id={`${fieldId}-history`} className="w-full font-mono text-xs tabular-nums">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {executions.map((execution) => (
                    <SelectItem key={execution.id} value={execution.id} className="font-mono text-xs tabular-nums">
                      #{execution.id} · {t(`status.${execution.retest.status}`)} · {fmtDateTime(execution.created_at)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {selected ? (
            <div className="border-border bg-card flex min-w-0 flex-col gap-4 rounded-[8px] border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono tabular-nums">
                    {executionSourceKind(selected) === "file" ? tu("fileModeShort") : "Splunk"} ·{" "}
                    {selected.source_snapshot.name} · v{selected.source_revision}
                  </Badge>
                  <StatusBadge
                    domain="freshness"
                    value={selected.state}
                    label={selected.state === "stale" ? t("stale") : t("currentState")}
                    dot
                  />
                  <span className="text-muted-foreground font-mono text-xs tabular-nums">
                    {tp("revision", { n: selected.plan_snapshot.revision })}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!!busy}
                  onClick={() => void exportExecution()}
                >
                  {busy === "export" ? <Spinner aria-hidden="true" /> : <DownloadIcon aria-hidden="true" />}
                  {t("export")}
                </Button>
              </div>

              <p className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere]">
                {t("correlationId")}: {selected.correlation_id}
              </p>

              {isExecutionActive(selected) ? (
                <ExecutionStatusLine
                  state={selected.retest.status === "pending" ? "waiting" : "active"}
                  phaseLabel={`${t("diagnosis")}: ${t(`status.${selected.retest.status}`)}`}
                  startedAt={selected.retest.started_at ?? selected.retest.created_at}
                  detail={`#${selected.id}`}
                  compact
                />
              ) : null}

              <ExecutionDiagnosisCard execution={selected} />

              {selected.remediation_note ? (
                <div>
                  <h4 className="text-sm font-medium">{t("remediationRecorded")}</h4>
                  <p className="text-muted-foreground mt-1 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
                    {selected.remediation_note}
                  </p>
                </div>
              ) : null}

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap gap-2">
                  {executionSourceKind(selected) === "splunk" ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!!busy || parentBusy || readOnly || isExecutionActive(selected)}
                      onClick={() => void collect()}
                    >
                      {busy === "collect" ? <Spinner aria-hidden="true" /> : <RefreshCwIcon aria-hidden="true" />}
                      {t("collect")}
                    </Button>
                  ) : null}
                  {selected.baseline_id ? (
                    <Button type="button" variant="outline" disabled={!!busy} onClick={() => void compare()}>
                      {busy === "compare" ? <Spinner aria-hidden="true" /> : null}
                      {t("compare")}
                    </Button>
                  ) : null}
                </div>
                <p className="text-muted-foreground text-xs">
                  {executionSourceKind(selected) === "file" ? tu("periodHelp") : t("settling")}
                </p>
              </div>

              {executionSourceKind(selected) === "file" && isExecutionActive(selected) ? (
                <p className="text-muted-foreground text-sm">{tu("waitForDiagnosis")}</p>
              ) : null}

              {executionSourceKind(selected) === "file" && !isExecutionActive(selected) ? (
                <FindingDefenseFileUpload
                  key={selected.id}
                  findingId={findingId}
                  execution={selected}
                  disabled={parentBusy || (busy !== null && busy !== "upload")}
                  readOnly={readOnly}
                  primaryAction={uploadIsPrimary}
                  onRunningChange={(running) => {
                    setBusy(running ? "upload" : null);
                    onRunningChange(running);
                  }}
                  onUploaded={async () => {
                    setComparison(null);
                    await load();
                  }}
                />
              ) : null}

              {selected.assessments.length ? (
                <AssessmentView assessment={selected.assessments[0]} />
              ) : (
                <p className="text-muted-foreground text-sm">{t("uncollected")}</p>
              )}

              {comparison?.current.id === selected.id ? <ComparisonView comparison={comparison} /> : null}

              {selected.assessments_truncated ? (
                <p className="text-muted-foreground text-xs">{t("truncated")}</p>
              ) : null}

              {selected.assessments.length > 1 ? (
                <details>
                  <summary className="cursor-pointer text-sm font-medium tabular-nums">
                    {t("previousAssessments", { n: selected.assessments.length - 1 })}
                  </summary>
                  <div className="divide-border border-border mt-3 flex flex-col divide-y rounded-[8px] border">
                    {selected.assessments.slice(1).map((assessment) => (
                      <div key={assessment.id} className="p-3">
                        <p className="text-muted-foreground mb-3 font-mono text-xs tabular-nums">
                          #{assessment.id} · {fmtDateTime(assessment.created_at)}
                        </p>
                        <AssessmentView assessment={assessment} />
                      </div>
                    ))}
                  </div>
                </details>
              ) : null}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
