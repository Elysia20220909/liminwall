"use client";

import * as React from "react";

import { RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { ClosedLoopHistoryCard, type ClosedLoopHistoryItem } from "@/components/closed-loop/closed-loop-history-card";
import { RANGE_ACTIVE_STATUSES } from "@/components/closed-loop/closed-loop-stage-meter";
import { RangeCycleDetail } from "@/components/closed-loop/range-cycle-detail";
import { RangePrepareCard } from "@/components/closed-loop/range-prepare-card";
import {
  asArray,
  ErrorStackAlert,
  formatJson,
  type LoadState,
  requestUUID,
  scrollElementIntoView,
  scrollToTop,
  ToneTag,
  tx,
} from "@/components/closed-loop/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  isChainRule,
  type RangeCycle,
  type RangeExplanation,
  type RangeStatus,
  rangeLoopApi,
} from "@/lib/closedloop-range-api";
import { cn } from "@/lib/utils";

export function ClosedLoopRangePanel({
  cycleId,
  onCycleChange,
}: {
  cycleId?: string | null;
  onCycleChange?: (id: string | null) => void;
}) {
  const t = useTranslations("RangeLoop");
  const [status, setStatus] = React.useState<RangeStatus | null>(null);
  const [records, setRecords] = React.useState<RangeCycle[]>([]);
  const [historyState, setHistoryState] = React.useState<LoadState>("loading");
  const [selected, setSelected] = React.useState<RangeCycle | null>(null);
  const [createOpen, setCreateOpen] = React.useState(true);
  const [name, setName] = React.useState("");
  const [scenarioIDs, setScenarioIDs] = React.useState<string[]>([]);
  const [selectionInitialized, setSelectionInitialized] = React.useState(false);
  const [candidateText, setCandidateText] = React.useState("");
  const [candidateNote, setCandidateNote] = React.useState("");
  const [candidateDirty, setCandidateDirty] = React.useState(false);
  const [warnings, setWarnings] = React.useState<string[]>([]);
  const [suggestionExplanation, setSuggestionExplanation] = React.useState<RangeExplanation | null>(null);
  const [errors, setErrors] = React.useState<string[]>([]);
  const [notice, setNotice] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>("load");

  const requestSeq = React.useRef(0);
  const selectedID = React.useRef<string | null>(null);
  const attemptedCycleRef = React.useRef<string | null>(null);
  const pendingCreate = React.useRef<{ key: string; id: string } | null>(null);
  const detailRef = React.useRef<HTMLDivElement | null>(null);

  const ready = Boolean(status?.configured && status.ready);
  const active = Boolean(selected && RANGE_ACTIVE_STATUSES.has(selected.status));
  const pairLocked = Boolean(selected?.current);
  const currentRun = selected?.current ?? selected?.baseline;
  const scenarios = status?.scenarios ?? [];
  const chain = selected?.kind === "scheduled_task_chain" || isChainRule(selected?.baseline_rule);
  const baselineReady =
    Boolean(selected?.baseline.evidence) &&
    (!chain ||
      Boolean(
        selected?.baseline.evidence?.complete &&
          selected.comparison.baseline_metrics &&
          selected.comparison.baseline_metrics.unknown === 0,
      ));

  React.useEffect(() => {
    if (!selectionInitialized && status?.scenarios?.some((scenario) => scenario.id === "ps_task_chain")) {
      setSelectionInitialized(true);
      setScenarioIDs(["ps_task_chain"]);
      setName((value) => value || t("chain.defaultName"));
    }
  }, [selectionInitialized, status?.scenarios, t]);

  const statusLabel = (value: string, rerun = false) => {
    if (value === "completed" && !rerun) return t("status.baseline_collected");
    if (value === "running" && rerun) return t("status.rerunning");
    return t.has(`status.${value}`) ? t(`status.${value}`) : value;
  };

  const adopt = React.useCallback(
    (cycle: RangeCycle, resetDraft = false, syncUrl = true) => {
      selectedID.current = cycle.id;
      setSelected(cycle);
      setRecords((rows) => [cycle, ...rows.filter((row) => row.id !== cycle.id)]);
      if (resetDraft) {
        setCandidateText(cycle.candidate_rule ? formatJson(cycle.candidate_rule) : "");
        setCandidateNote(cycle.candidate_note ?? "");
        setCandidateDirty(false);
        setWarnings([]);
        setSuggestionExplanation(cycle.candidate_explanation ?? null);
      }
      if (syncUrl && cycleId !== cycle.id) {
        onCycleChange?.(cycle.id);
      }
    },
    [cycleId, onCycleChange],
  );

  // A deployment can finish after the POST response. Preserve unsaved edits.
  const appliedCandidate = selected?.candidate_rule;
  React.useEffect(() => {
    if (!candidateDirty && appliedCandidate) setCandidateText(formatJson(appliedCandidate));
  }, [appliedCandidate, candidateDirty]);
  React.useEffect(() => {
    if (!candidateDirty && selected?.candidate_explanation) setSuggestionExplanation(selected.candidate_explanation);
  }, [selected?.candidate_explanation, candidateDirty]);

  const load = React.useCallback(async () => {
    const seq = ++requestSeq.current;
    setBusy("load");
    setHistoryState("loading");
    setErrors([]);
    const results = await Promise.allSettled([rangeLoopApi.status(), rangeLoopApi.list()]);
    if (seq !== requestSeq.current) return;
    const nextErrors: string[] = [];
    if (results[0].status === "fulfilled") {
      setStatus(results[0].value);
    } else {
      setStatus(null);
      nextErrors.push((results[0].reason as Error).message);
    }
    if (results[1].status === "fulfilled") {
      setRecords(asArray(results[1].value.cycles));
      setHistoryState("loaded");
    } else {
      setHistoryState("error");
      nextErrors.push((results[1].reason as Error).message);
    }
    if (nextErrors.length) setErrors(nextErrors);
    setBusy(null);
  }, []);

  React.useEffect(() => {
    void load();
    return () => {
      requestSeq.current++;
    };
  }, [load]);

  React.useEffect(() => {
    if (!cycleId || cycleId === selectedID.current || cycleId === attemptedCycleRef.current) return;
    attemptedCycleRef.current = cycleId;
    let alive = true;
    rangeLoopApi
      .get(cycleId)
      .then((cycle) => {
        if (!alive) return;
        adopt(cycle, true, false);
        setCreateOpen(false);
      })
      .catch((caught: Error) => {
        if (!alive) return;
        setErrors((prev) => [...prev, `${t("unknownCycle")} ${caught.message}`]);
      });
    return () => {
      alive = false;
    };
  }, [cycleId, adopt, t]);

  const activeCycleId = selected?.id;
  React.useEffect(() => {
    if (!activeCycleId || !active || busy) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const cycle = await rangeLoopApi.get(activeCycleId);
        if (disposed || selectedID.current !== cycle.id) return;
        adopt(cycle, false, false);
        setErrors([]);
        if (RANGE_ACTIVE_STATUSES.has(cycle.status)) timer = setTimeout(() => void poll(), 3000);
      } catch (caught) {
        if (!disposed) {
          setErrors([(caught as Error).message]);
          timer = setTimeout(() => void poll(), 5000);
        }
      }
    };
    timer = setTimeout(() => void poll(), 3000);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [activeCycleId, active, busy, adopt]);

  const action = async (kind: string, work: () => Promise<void>) => {
    if (busy) return;
    setBusy(kind);
    setErrors([]);
    setNotice("");
    try {
      await work();
    } catch (caught) {
      // A timeout may leave a durable asynchronous job. Read its actual state.
      if (selectedID.current) {
        try {
          adopt(await rangeLoopApi.get(selectedID.current), false, false);
        } catch {
          /* Preserve last confirmed state. */
        }
      }
      setErrors([(caught as Error).message]);
    } finally {
      setBusy(null);
    }
  };

  const toggleScenario = (scenarioId: string, checked: boolean) => {
    setSelectionInitialized(true);
    setScenarioIDs((ids) => {
      if (!checked) return ids.filter((id) => id !== scenarioId);
      if (scenarioId === "ps_task_chain") return [scenarioId];
      return [...ids.filter((id) => id !== scenarioId && id !== "ps_task_chain"), scenarioId];
    });
  };

  const create = () =>
    action("create", async () => {
      const input = { name: name.trim(), scenario_ids: [...scenarioIDs].sort() };
      const key = JSON.stringify(input);
      if (pendingCreate.current?.key !== key) pendingCreate.current = { key, id: requestUUID() };
      adopt(await rangeLoopApi.create({ ...input, request_id: pendingCreate.current.id }), true);
      pendingCreate.current = null;
      setCreateOpen(false);
      setNotice(t("started"));
    });

  const openCycle = (id: string) =>
    void action("open", async () => {
      adopt(await rangeLoopApi.get(id), true);
      setCreateOpen(false);
      requestAnimationFrame(() => scrollElementIntoView(detailRef.current));
    });

  const startNextVerification = () => {
    if (!selected) return;
    setScenarioIDs(["ps_task_chain"]);
    setName(t("chain.nextName", { name: selected.name }).slice(0, 120));
    selectedID.current = null;
    attemptedCycleRef.current = null;
    setSelected(null);
    setCreateOpen(true);
    onCycleChange?.(null);
    setNotice("");
    setErrors([]);
    scrollToTop();
  };

  const historyItems: ClosedLoopHistoryItem[] = records.map((record) => ({
    id: record.id,
    displayId: record.id,
    title: record.name,
    status: record.status,
    statusLabel: statusLabel(record.status, Boolean(record.current)),
    revisionLabel: t("revision", { n: record.revision }),
    createdAt: record.created_at,
  }));

  let environmentContent: React.ReactNode;
  if (busy === "load" && !status) {
    environmentContent = <Skeleton className="h-14 w-full rounded-[6px]" />;
  } else if (status?.environment) {
    environmentContent = (
      <dl className="grid gap-3 text-xs md:grid-cols-3">
        {(["name", "host", "telemetry_source"] as const).map((key) => (
          <div key={key} className="border-border bg-secondary space-y-1 rounded-[6px] border p-3">
            <dt className="text-muted-foreground text-[11px]">{t(`environmentFields.${key}`)}</dt>
            <dd className="text-foreground font-mono font-medium [overflow-wrap:anywhere]">
              {status.environment?.[key] || "—"}
            </dd>
          </div>
        ))}
      </dl>
    );
  } else {
    environmentContent = <p className="text-muted-foreground text-xs">{t("connectionHelp")}</p>;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground max-w-4xl text-sm leading-relaxed">{t("description")}</p>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => void load()}>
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
        disabled={!!busy}
      />

      {notice ? (
        <Alert className="border-input border-l-2 border-l-[var(--tone-blue)]">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}

      <Card size="sm">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <span>{t("environment")}</span>
            <ToneTag tone={ready ? "green" : "amber"} dot label={t(ready ? "ready" : "notReady")} />
          </CardTitle>
          <CardDescription>{(status?.message ?? "") || t("connectionHelp")}</CardDescription>
        </CardHeader>
        <CardContent>{environmentContent}</CardContent>
      </Card>

      <RangePrepareCard
        createOpen={createOpen}
        setCreateOpen={setCreateOpen}
        disabled={!!busy || active || !ready}
        busy={busy}
        isPrimaryCta={!selected}
        name={name}
        setName={setName}
        scenarios={scenarios}
        scenarioIDs={scenarioIDs}
        onToggleScenario={toggleScenario}
        onCreate={create}
      />

      <ClosedLoopHistoryCard
        title={t("history")}
        description={t("historyHelp")}
        state={historyState}
        items={historyItems}
        selectedId={selected?.id ?? null}
        disabled={!!busy}
        emptyText={t("emptyHistory")}
        errorText={tx(
          t,
          "historyError",
          "演習ループの実行記録を読み込めませんでした。接続を確認して再試行してください。",
        )}
        retryLabel={tx(t, "retry", "再試行")}
        onRetry={() => void load()}
        onSelect={openCycle}
      />

      {selected ? (
        <RangeCycleDetail
          detailRef={detailRef}
          selected={selected}
          chain={chain}
          ready={ready}
          active={active}
          pairLocked={pairLocked}
          baselineReady={baselineReady}
          currentRun={currentRun}
          scenarios={scenarios}
          busy={busy}
          statusLabel={statusLabel}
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
          onAction={action}
          onStartNextVerification={startNextVerification}
        />
      ) : null}
    </div>
  );
}
