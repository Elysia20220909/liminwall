"use client";

import * as React from "react";

import { RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { ClosedLoopHistoryCard, type ClosedLoopHistoryItem } from "@/components/closed-loop/closed-loop-history-card";
import { LiveCycleDetail } from "@/components/closed-loop/live-cycle-detail";
import { LivePrepareCard } from "@/components/closed-loop/live-prepare-card";
import {
  asArray,
  ErrorStackAlert,
  formatJson,
  isLoopRuleWithAny,
  type LoadState,
  requestUUID,
  scrollElementIntoView,
  tx,
} from "@/components/closed-loop/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { api, HttpError } from "@/lib/api";
import type { LoopRule } from "@/lib/closedloop-api";
import { type LiveCycle, type LiveCycleSummary, liveLoopApi } from "@/lib/closedloop-live-api";
import { type FindingDefense, purpleApi } from "@/lib/purple-api";
import { type DefenseExecution, type DefenseFileConfig, type SecuritySource, securityApi } from "@/lib/security-api";
import type { Finding } from "@/lib/types";
import { cn } from "@/lib/utils";

const FILE_DEFAULTS: DefenseFileConfig = {
  label: "",
  timestamp_field: "timestamp",
  correlation_field: "liminwall_verification_id",
  action_field: "action",
  event_id_field: "id",
};

const isRunning = (execution?: DefenseExecution | null) =>
  execution?.retest.status === "pending" || execution?.retest.status === "running";

export function ClosedLoopLivePanel({
  cycleId,
  onCycleChange,
}: {
  cycleId?: string | null;
  onCycleChange?: (id: string | null) => void;
}) {
  const t = useTranslations("LiveLoop");
  const [records, setRecords] = React.useState<LiveCycleSummary[]>([]);
  const [historyState, setHistoryState] = React.useState<LoadState>("loading");
  const [selected, setSelected] = React.useState<LiveCycle | null>(null);
  const [findings, setFindings] = React.useState<Finding[]>([]);
  const [findingQuery, setFindingQuery] = React.useState("");
  const [findingId, setFindingId] = React.useState("");
  const [finding, setFinding] = React.useState<Finding | null>(null);
  const [defense, setDefense] = React.useState<FindingDefense | null>(null);
  const [sources, setSources] = React.useState<SecuritySource[]>([]);
  const [sourceKind, setSourceKind] = React.useState<"file" | "splunk">("file");
  const [sourceId, setSourceId] = React.useState("");
  const [fileConfig, setFileConfig] = React.useState<DefenseFileConfig>({ ...FILE_DEFAULTS });
  const [scenario, setScenario] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [logTarget, setLogTarget] = React.useState("");
  const [logPath, setLogPath] = React.useState("");
  const [baselineText, setBaselineText] = React.useState("");
  const [candidateText, setCandidateText] = React.useState("");
  const [candidateNote, setCandidateNote] = React.useState("");
  const [candidateDirty, setCandidateDirty] = React.useState(false);
  const [scopeConfirmed, setScopeConfirmed] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>("load");
  const [errors, setErrors] = React.useState<string[]>([]);
  const [notice, setNotice] = React.useState("");
  const [suggestionWarnings, setSuggestionWarnings] = React.useState<string[]>([]);
  const [createOpen, setCreateOpen] = React.useState(true);
  const [uploadBusy, setUploadBusy] = React.useState(false);

  const seq = React.useRef(0);
  const findingSeq = React.useRef(0);
  const selectedRef = React.useRef<string | null>(null);
  const attemptedCycleRef = React.useRef<string | null>(null);
  const pendingCreate = React.useRef<{ key: string; requestId: string } | null>(null);
  const detailRef = React.useRef<HTMLDivElement | null>(null);

  const readySources = sources.filter((source) => source.enabled && source.credential_set);
  const sourceReady =
    sourceKind === "file"
      ? Object.values(fileConfig).every((value) => value.trim())
      : readySources.some((source) => source.id === sourceId);
  const activeExecution = selected?.current ?? selected?.baseline;
  const active = isRunning(activeExecution);
  const baselineExecutionId = selected?.baseline.id;
  const baselineObservation = asArray(selected?.observations).find(
    (item) => item.execution_id === baselineExecutionId && item.phase === "baseline",
  );
  const hasCandidate = Boolean(selected?.candidate_rule);
  const pairLocked = Boolean(selected?.current);

  const adopt = React.useCallback(
    (cycle: LiveCycle, resetCandidate = false, syncUrl = true) => {
      selectedRef.current = cycle.id;
      setSelected(cycle);
      setRecords((rows) => [cycle, ...rows.filter((row) => row.id !== cycle.id)]);
      if (resetCandidate) {
        setCandidateText(cycle.candidate_rule ? formatJson(cycle.candidate_rule) : "");
        setCandidateDirty(false);
        setCandidateNote(cycle.remediation_note || "");
        setSuggestionWarnings([]);
      }
      if (syncUrl && cycleId !== cycle.id) {
        onCycleChange?.(cycle.id);
      }
    },
    [cycleId, onCycleChange],
  );

  const load = React.useCallback(async () => {
    const request = ++seq.current;
    setBusy("load");
    setHistoryState("loading");
    setErrors([]);
    const results = await Promise.allSettled([
      liveLoopApi.list(),
      api.findingsPage({ page: 1, pageSize: 50 }),
      securityApi.sources(),
    ]);
    if (request !== seq.current) return;
    const nextErrors: string[] = [];
    if (results[0].status === "fulfilled") {
      setRecords(asArray(results[0].value.cycles));
      setHistoryState("loaded");
    } else {
      setHistoryState("error");
      nextErrors.push((results[0].reason as Error).message);
    }
    if (results[1].status === "fulfilled") {
      setFindings(asArray(results[1].value.items));
    } else {
      nextErrors.push((results[1].reason as Error).message);
    }
    if (results[2].status === "fulfilled") {
      setSources(asArray(results[2].value.sources));
    } else {
      nextErrors.push((results[2].reason as Error).message);
    }
    if (nextErrors.length) setErrors(nextErrors);
    setBusy(null);
  }, []);

  React.useEffect(() => {
    void load();
    return () => {
      seq.current++;
      findingSeq.current++;
    };
  }, [load]);

  React.useEffect(() => {
    if (!cycleId || cycleId === selectedRef.current || cycleId === attemptedCycleRef.current) return;
    attemptedCycleRef.current = cycleId;
    let alive = true;
    liveLoopApi
      .get(cycleId)
      .then((cycle) => {
        if (!alive) return;
        adopt(cycle, true, false);
        setCreateOpen(false);
      })
      .catch((caught: Error) => {
        if (!alive) return;
        setErrors((prev) => [
          ...prev,
          `${tx(t, "unknownCycle", "指定された実行ループを開けませんでした。")} ${caught.message}`,
        ]);
      });
    return () => {
      alive = false;
    };
  }, [cycleId, adopt, t]);

  React.useEffect(() => {
    if (!findingId) {
      setFinding(null);
      setDefense(null);
      return;
    }
    const request = ++findingSeq.current;
    setFinding(null);
    setDefense(null);
    setErrors([]);
    setScopeConfirmed(false);
    Promise.all([api.getFinding(findingId), purpleApi.findingDefense(findingId)])
      .then(([found, prepared]) => {
        if (request !== findingSeq.current) return;
        setFinding(found);
        setDefense(prepared);
        if (prepared.plan?.rule_format === "event_filter") {
          try {
            const parsed: unknown = JSON.parse(prepared.plan.rule_text);
            if (isLoopRuleWithAny(parsed)) setBaselineText(formatJson(parsed));
          } catch {
            setBaselineText("");
          }
        } else {
          setBaselineText("");
        }
      })
      .catch((caught: Error) => {
        if (request === findingSeq.current) setErrors([caught.message]);
      });
    return () => {
      findingSeq.current++;
    };
  }, [findingId]);

  const selectedCycleId = selected?.id;
  React.useEffect(() => {
    if (!selectedCycleId || !active || busy || uploadBusy) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const cycle = await liveLoopApi.get(selectedCycleId);
        if (disposed || selectedRef.current !== cycle.id) return;
        adopt(cycle, false, false);
        setErrors([]);
        if (isRunning(cycle.current ?? cycle.baseline)) timer = setTimeout(() => void poll(), 3000);
      } catch (caught) {
        if (!disposed) {
          setErrors([(caught as Error).message]);
          timer = setTimeout(() => void poll(), 5000);
        }
      }
    };
    timer = setTimeout(() => void poll(), 2000);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [selectedCycleId, active, busy, uploadBusy, adopt]);

  const action = async (kind: string, work: () => Promise<void>) => {
    if (busy || uploadBusy) return;
    setBusy(kind);
    setErrors([]);
    setNotice("");
    try {
      await work();
    } catch (caught) {
      if (caught instanceof HttpError && caught.status === 409 && selectedRef.current) {
        try {
          adopt(await liveLoopApi.get(selectedRef.current), false, false);
        } catch {
          /* Keep last confirmed record. */
        }
      }
      setErrors([(caught as Error).message]);
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    if (!defense?.plan || !sourceReady || !scopeConfirmed || !finding || finding.inherited) return;
    const plan = defense.plan;
    await action("create", async () => {
      const rule = JSON.parse(baselineText) as LoopRule;
      const createKey = JSON.stringify({
        scenario,
        findingId,
        notes,
        rule,
        logTarget,
        logPath,
        sourceKind,
        sourceId,
        fileConfig,
        defense,
      });
      if (pendingCreate.current?.key !== createKey) {
        pendingCreate.current = { key: createKey, requestId: requestUUID() };
      }
      const response = await liveLoopApi.create({
        request_id: pendingCreate.current.requestId,
        scenario: scenario.trim(),
        finding_id: findingId,
        notes: notes.trim(),
        baseline_rule: rule,
        log_target: logTarget.trim(),
        log_path: logPath.trim(),
        defense: {
          source_kind: sourceKind,
          source_id: sourceKind === "file" ? "0" : sourceId,
          ...(sourceKind === "file" ? { file_config: fileConfig } : {}),
          plan_revision: plan.revision,
          expected_evidence_version: defense.evidence_version,
          expected_source_fingerprint: defense.source_fingerprint,
          remediation_note: "",
        },
      });
      adopt(response.cycle, true);
      pendingCreate.current = null;
      setCreateOpen(false);
      setNotice(t("started"));
    });
  };

  const open = (id: string) =>
    void action("open", async () => {
      adopt(await liveLoopApi.get(id), true);
      setCreateOpen(false);
      requestAnimationFrame(() => scrollElementIntoView(detailRef.current));
    });

  const refreshSelected = async () => {
    if (selectedRef.current) adopt(await liveLoopApi.get(selectedRef.current), false, false);
  };

  const historyItems: ClosedLoopHistoryItem[] = records.map((record) => ({
    id: record.id,
    displayId: `#${record.id}`,
    title: record.scenario,
    status: record.status,
    statusLabel: t(`status.${record.status}`),
    revisionLabel: t("revision", { n: record.revision }),
    createdAt: record.created_at,
  }));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground max-w-4xl text-sm leading-relaxed">{t("description")}</p>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={!!busy || uploadBusy} onClick={() => void load()}>
          <RefreshCwIcon className={cn(busy === "load" && "animate-spin motion-reduce:animate-none")} />
          {t("refresh")}
        </Button>
      </div>

      <Alert className="border-input border-l-2 border-l-[var(--tone-slate)]">
        <AlertDescription>{t("boundary")}</AlertDescription>
      </Alert>

      <ErrorStackAlert
        errors={errors}
        onRetry={() => void load()}
        retryLabel={tx(t, "retry", "再試行")}
        disabled={!!busy || uploadBusy}
      />

      {notice ? (
        <Alert className="border-input border-l-2 border-l-[var(--tone-blue)]">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}

      <LivePrepareCard
        createOpen={createOpen}
        setCreateOpen={setCreateOpen}
        disabled={!!busy || uploadBusy}
        busy={busy}
        isPrimaryCta={!selected}
        scenario={scenario}
        setScenario={setScenario}
        findingQuery={findingQuery}
        setFindingQuery={setFindingQuery}
        findings={findings}
        setFindings={setFindings}
        findingId={findingId}
        setFindingId={setFindingId}
        finding={finding}
        defense={defense}
        setDefense={setDefense}
        sourceKind={sourceKind}
        setSourceKind={setSourceKind}
        sourceId={sourceId}
        setSourceId={setSourceId}
        readySources={readySources}
        sourceReady={sourceReady}
        fileConfig={fileConfig}
        setFileConfig={setFileConfig}
        logTarget={logTarget}
        setLogTarget={setLogTarget}
        logPath={logPath}
        setLogPath={setLogPath}
        baselineText={baselineText}
        setBaselineText={setBaselineText}
        notes={notes}
        setNotes={setNotes}
        scopeConfirmed={scopeConfirmed}
        setScopeConfirmed={setScopeConfirmed}
        onAction={action}
        onCreate={create}
      />

      <ClosedLoopHistoryCard
        title={t("history")}
        description={t("historyHelp")}
        state={historyState}
        items={historyItems}
        selectedId={selected?.id ?? null}
        disabled={!!busy || uploadBusy}
        emptyText={t("emptyHistory")}
        errorText={tx(
          t,
          "historyError",
          "実際の実行ループ記録を読み込めませんでした。接続を確認して再試行してください。",
        )}
        retryLabel={tx(t, "retry", "再試行")}
        onRetry={() => void load()}
        onSelect={open}
      />

      {selected ? (
        <LiveCycleDetail
          detailRef={detailRef}
          selected={selected}
          active={active}
          activeExecution={activeExecution}
          baselineObservation={baselineObservation}
          hasCandidate={hasCandidate}
          pairLocked={pairLocked}
          busy={busy}
          uploadBusy={uploadBusy}
          setUploadBusy={setUploadBusy}
          candidateText={candidateText}
          setCandidateText={setCandidateText}
          candidateNote={candidateNote}
          setCandidateNote={setCandidateNote}
          candidateDirty={candidateDirty}
          setCandidateDirty={setCandidateDirty}
          suggestionWarnings={suggestionWarnings}
          setSuggestionWarnings={setSuggestionWarnings}
          setNotice={setNotice}
          adopt={adopt}
          onAction={action}
          onRefreshSelected={refreshSelected}
        />
      ) : null}
    </div>
  );
}
