"use client";

import * as React from "react";

import {
  CheckCircle2Icon,
  ChevronRightIcon,
  DownloadIcon,
  MonitorIcon,
  PlayIcon,
  RefreshCwIcon,
  Repeat2Icon,
  SaveIcon,
  SearchIcon,
  WandSparklesIcon,
  WorkflowIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  type ChainRule,
  isChainRule,
  type RangeCase,
  type RangeCycle,
  type RangeEvidence,
  type RangeExplanation,
  type RangeMetrics,
  type RangeRule,
  type RangeRun,
  type RangeStatus,
  rangeLoopApi,
} from "@/lib/closedloop-range-api";
import { downloadSecurityJSON } from "@/lib/security-api";
import {
  ChainComparison,
  ChainProfile,
  ChainWorkflow,
  evidenceVerdict,
  RangeRunView,
} from "@/components/closed-loop-range-views";

const ACTIVE = new Set(["queued", "running", "rerunning", "collecting", "deploying"]);
const json = (value: unknown) => JSON.stringify(value, null, 2);
const time = (value?: string | null) => (value ? new Date(value).toLocaleString() : "—");

function requestUUID() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function ClosedLoopRangePanel() {
  const t = useTranslations("RangeLoop");
  const [status, setStatus] = React.useState<RangeStatus | null>(null);
  const [records, setRecords] = React.useState<RangeCycle[]>([]);
  const [recordsLoaded, setRecordsLoaded] = React.useState(false);
  const [selected, setSelected] = React.useState<RangeCycle | null>(null);
  const [name, setName] = React.useState("");
  const [scenarioIDs, setScenarioIDs] = React.useState<string[]>([]);
  const [candidateText, setCandidateText] = React.useState("");
  const [candidateNote, setCandidateNote] = React.useState("");
  const [candidateDirty, setCandidateDirty] = React.useState(false);
  const [warnings, setWarnings] = React.useState<string[]>([]);
  const [suggestionExplanation, setSuggestionExplanation] = React.useState<RangeExplanation | null>(null);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>("load");
  const requestSeq = React.useRef(0);
  const selectedID = React.useRef<string | null>(null);
  const pendingCreate = React.useRef<{ key: string; id: string } | null>(null);
  const selectionInitialized = React.useRef(false);
  const ready = Boolean(status?.configured && status.ready);
  const active = Boolean(selected && ACTIVE.has(selected.status));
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
  let chainDraft: ChainRule | null = null;
  try {
    const draft = JSON.parse(candidateText) as RangeRule;
    if (isChainRule(draft)) chainDraft = draft;
  } catch {
    /* A draft is optional until the user reviews a candidate. */
  }

  React.useEffect(() => {
    if (!selectionInitialized.current && status?.scenarios?.some((scenario) => scenario.id === "ps_task_chain")) {
      selectionInitialized.current = true;
      setScenarioIDs(["ps_task_chain"]);
      setName((value) => value || t("chain.defaultName"));
    }
  }, [status?.scenarios, t]);
  const label = (value: string, rerun = false) =>
    value === "completed" && !rerun
      ? t("status.baseline_collected")
      : value === "running" && rerun
        ? t("status.rerunning")
        : t.has(`status.${value}`)
          ? t(`status.${value}`)
          : value;

  const adopt = React.useCallback((cycle: RangeCycle, resetDraft = false) => {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", "range");
    url.searchParams.set("cycle", cycle.id);
    window.history.replaceState(null, "", url);
    selectedID.current = cycle.id;
    setSelected(cycle);
    setRecords((rows) => [cycle, ...rows.filter((row) => row.id !== cycle.id)]);
    if (resetDraft) {
      setCandidateText(cycle.candidate_rule ? json(cycle.candidate_rule) : "");
      setCandidateNote(cycle.candidate_note ?? "");
      setCandidateDirty(false);
      setWarnings([]);
      setSuggestionExplanation(cycle.candidate_explanation ?? null);
    }
  }, []);

  // A deployment can finish after the POST response. Preserve unsaved edits.
  const appliedCandidate = selected?.candidate_rule;
  React.useEffect(() => {
    if (!candidateDirty && appliedCandidate) setCandidateText(json(appliedCandidate));
  }, [appliedCandidate, candidateDirty]);
  React.useEffect(() => {
    if (!candidateDirty && selected?.candidate_explanation) setSuggestionExplanation(selected.candidate_explanation);
  }, [selected?.candidate_explanation, candidateDirty]);

  const load = React.useCallback(async () => {
    const seq = ++requestSeq.current;
    setBusy("load");
    setError("");
    const results = await Promise.allSettled([rangeLoopApi.status(), rangeLoopApi.list()]);
    if (seq !== requestSeq.current) return;
    if (results[0].status === "fulfilled") setStatus(results[0].value);
    else {
      setStatus(null);
      setError((results[0].reason as Error).message);
    }
    if (results[1].status === "fulfilled") {
      setRecords(results[1].value.cycles ?? []);
      setRecordsLoaded(true);
    } else {
      setRecordsLoaded(false);
      setError((results[1].reason as Error).message);
    }
    const requestedCycle = new URL(window.location.href).searchParams.get("cycle");
    if (requestedCycle) {
      try {
        const cycle = await rangeLoopApi.get(requestedCycle);
        if (seq !== requestSeq.current) return;
        adopt(cycle, selectedID.current !== cycle.id);
      } catch (caught) {
        if (seq !== requestSeq.current) return;
        setError(`${t("unknownCycle")} ${(caught as Error).message}`);
      }
    }
    setBusy(null);
  }, [adopt, t]);

  React.useEffect(() => {
    void load();
    return () => {
      requestSeq.current++;
    };
  }, [load]);

  const cycleID = selected?.id;
  React.useEffect(() => {
    if (!cycleID || !active || busy) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const cycle = await rangeLoopApi.get(cycleID);
        if (disposed || selectedID.current !== cycle.id) return;
        adopt(cycle);
        setError("");
        if (ACTIVE.has(cycle.status)) timer = setTimeout(() => void poll(), 3000);
      } catch (caught) {
        if (!disposed) {
          setError((caught as Error).message);
          timer = setTimeout(() => void poll(), 5000);
        }
      }
    };
    timer = setTimeout(() => void poll(), 3000);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [cycleID, active, busy, adopt]);

  const action = async (kind: string, work: () => Promise<void>) => {
    if (busy) return;
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (caught) {
      // A timeout may leave a durable asynchronous job. Read its actual state.
      if (selectedID.current) {
        try {
          adopt(await rangeLoopApi.get(selectedID.current));
        } catch {
          /* Preserve last confirmed state. */
        }
      }
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const parseRule = () => {
    try {
      const rule = JSON.parse(candidateText) as RangeRule;
      if (!rule || typeof rule.name !== "string") throw new Error();
      if (isChainRule(rule)) {
        if (!["powershell_broad", "task_behavior"].includes(rule.profile)) throw new Error();
      } else if (!Array.isArray(rule.any) || !rule.any.length) throw new Error();
      return rule;
    } catch {
      throw new Error(t("invalidRule"));
    }
  };

  const create = () =>
    action("create", async () => {
      const input = { name: name.trim(), scenario_ids: [...scenarioIDs].sort() };
      const key = JSON.stringify(input);
      if (pendingCreate.current?.key !== key) pendingCreate.current = { key, id: requestUUID() };
      adopt(await rangeLoopApi.create({ ...input, request_id: pendingCreate.current.id }), true);
      pendingCreate.current = null;
      setNotice(t("started"));
    });

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 p-4 lg:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <Badge variant="outline">
            <MonitorIcon className="mr-1 size-3" />
            {t("badge")}
          </Badge>
          <h1 className="font-semibold text-2xl tracking-tight">{t("title")}</h1>
          <p className="max-w-4xl text-muted-foreground text-sm leading-relaxed">{t("description")}</p>
        </div>
        <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void load()}>
          {busy === "load" ? <Spinner /> : <RefreshCwIcon />}
          {t("refresh")}
        </Button>
      </div>
      <Alert>
        <AlertDescription>{t("boundary")}</AlertDescription>
      </Alert>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {notice ? (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            {t("environment")}
            <Badge variant={ready ? "default" : "secondary"}>{t(ready ? "ready" : "notReady")}</Badge>
          </CardTitle>
          <CardDescription>{(status?.message ?? "") || t("connectionHelp")}</CardDescription>
        </CardHeader>
        <CardContent>
          {busy === "load" && !status ? (
            <Skeleton className="h-14 w-full" />
          ) : status?.environment ? (
            <dl className="grid gap-3 text-sm md:grid-cols-3">
              {(["name", "host", "telemetry_source"] as const).map((key) => (
                <div key={key} className="space-y-1 rounded-md bg-muted/30 p-3">
                  <dt className="text-muted-foreground text-xs">{t(`environmentFields.${key}`)}</dt>
                  <dd className="break-all font-medium">{status.environment?.[key] || "—"}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-muted-foreground text-sm">{t("connectionHelp")}</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("prepare")}</CardTitle>
          <CardDescription>{t("prepareHelp")}</CardDescription>
        </CardHeader>
        <CardContent>
          <fieldset disabled={!!busy || active || !ready} className="space-y-4">
            <div className="max-w-xl space-y-2">
              <Label htmlFor="range-name">{t("cycleName")}</Label>
              <Input id="range-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} />
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
              {scenarios.map((scenario) => (
                <div key={scenario.id} className="space-y-2 rounded-lg border p-4">
                  <div className="flex items-start gap-2">
                    <Checkbox
                      id={`range-scenario-${scenario.id}`}
                      checked={scenarioIDs.includes(scenario.id)}
                      onCheckedChange={(value) => {
                        selectionInitialized.current = true;
                        setScenarioIDs((ids) =>
                          value !== true
                            ? ids.filter((id) => id !== scenario.id)
                            : scenario.id === "ps_task_chain"
                              ? [scenario.id]
                              : [...ids.filter((id) => id !== scenario.id && id !== "ps_task_chain"), scenario.id],
                        );
                      }}
                    />
                    <Label htmlFor={`range-scenario-${scenario.id}`} className="font-medium leading-relaxed">
                      {scenario.name}
                    </Label>
                  </div>
                  <Badge variant="outline">{scenario.technique}</Badge>
                  {scenario.id === "ps_task_chain" ? <Badge>{t("chain.recommended")}</Badge> : null}
                  <p className="text-muted-foreground text-sm leading-relaxed">{scenario.description}</p>
                </div>
              ))}
            </div>
            {!scenarios.length ? <p className="text-muted-foreground text-sm">{t("noScenarios")}</p> : null}
            {scenarioIDs.includes("ps_task_chain") ? (
              <Alert>
                <AlertDescription>{t("chain.packHelp")}</AlertDescription>
              </Alert>
            ) : null}
            <Button
              disabled={
                !name.trim() || !scenarioIDs.length || !scenarioIDs.every((id) => scenarios.some((s) => s.id === id))
              }
              onClick={() => void create()}
            >
              {busy === "create" ? <Spinner /> : <PlayIcon />}
              {t("startBaseline")}
            </Button>
            <p className="text-muted-foreground text-xs leading-relaxed">{t("baselineDeployment")}</p>
          </fieldset>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("history")}</CardTitle>
          <CardDescription>{t("historyHelp")}</CardDescription>
        </CardHeader>
        <CardContent>
          {!records.length ? (
            <p className="text-muted-foreground text-sm">{t(recordsLoaded ? "emptyHistory" : "historyUnavailable")}</p>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {records.map((record) => (
                <button
                  key={record.id}
                  type="button"
                  disabled={!!busy}
                  onClick={() => void action("open", async () => adopt(await rangeLoopApi.get(record.id), true))}
                  className={`space-y-2 rounded-lg border p-4 text-left transition-colors hover:bg-muted/50 disabled:opacity-50 ${selected?.id === record.id ? "border-sky-500/50 bg-sky-500/5" : ""}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-sm">{record.name}</span>
                    <Badge variant="secondary">{label(record.status, Boolean(record.current))}</Badge>
                  </div>
                  <p className="break-all text-muted-foreground text-xs">
                    {record.id} · {t("revision", { n: record.revision })} · {time(record.created_at)}
                  </p>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      {selected ? (
        <>
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
              <div className="space-y-2">
                <CardTitle>{selected.name}</CardTitle>
                <CardDescription className="break-all">
                  {selected.id} · {t("revision", { n: selected.revision })}
                </CardDescription>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busy}
                  onClick={() => void action("get", async () => adopt(await rangeLoopApi.get(selected.id)))}
                >
                  <RefreshCwIcon />
                  {t("refresh")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busy}
                  onClick={() =>
                    void action("export", async () =>
                      downloadSecurityJSON(
                        await rangeLoopApi.export(selected.id),
                        `aegisloop-windows-${selected.id}.json`,
                      ),
                    )
                  }
                >
                  <DownloadIcon />
                  {t("export")}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {chain ? <ChainWorkflow cycle={selected} dirty={candidateDirty} /> : null}
              <Badge variant={active ? "default" : "secondary"}>
                {active ? <Spinner /> : null}
                {label(selected.status, Boolean(selected.current))}
              </Badge>
              {selected.error ? (
                <Alert variant="destructive">
                  <AlertDescription>{selected.error}</AlertDescription>
                </Alert>
              ) : null}
              <div className="grid gap-4 lg:grid-cols-2">
                <RangeRunView run={selected.baseline} phase="baseline" />
                {selected.current ? (
                  <RangeRunView run={selected.current} phase="rerun" />
                ) : (
                  <div className="flex items-center justify-center rounded-lg border border-dashed p-6 text-muted-foreground text-sm">
                    {t("rerunPending")}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="outline"
                  disabled={
                    !!busy ||
                    active ||
                    !ready ||
                    !currentRun?.finished_at ||
                    ["failed", "interrupted"].includes(currentRun.status)
                  }
                  onClick={() =>
                    void action("collect", async () => {
                      adopt(await rangeLoopApi.collect(selected.id));
                      setNotice(t("collectionStarted"));
                    })
                  }
                >
                  {busy === "collect" ? <Spinner /> : <SearchIcon />}
                  {t("collect")}
                </Button>
                <p className="max-w-3xl text-muted-foreground text-xs leading-relaxed">{t("collectionHelp")}</p>
              </div>
              {active ? <p className="text-muted-foreground text-xs">{t("pollHelp")}</p> : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("candidateTitle")}</CardTitle>
              <CardDescription>{t(chain ? "chain.candidateHelp" : "candidateHelp")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert>
                <AlertDescription>{t("managedDeployment")}</AlertDescription>
              </Alert>
              <Button
                variant="outline"
                disabled={!!busy || active || !ready || pairLocked || !baselineReady}
                onClick={() =>
                  void action("suggest", async () => {
                    const suggestion = await rangeLoopApi.suggest(selected.id);
                    setCandidateText(json(suggestion.candidate_rule));
                    setWarnings(suggestion.warnings ?? []);
                    setSuggestionExplanation(suggestion.explanation ?? null);
                    if (chain)
                      setCandidateNote((value) => value || suggestion.explanation?.summary || t("chain.defaultNote"));
                    setCandidateDirty(true);
                  })
                }
              >
                {busy === "suggest" ? <Spinner /> : <WandSparklesIcon />}
                {t("suggest")}
              </Button>
              <div className="grid gap-4 xl:grid-cols-2">
                <div className="space-y-2">
                  <h3 className="font-medium text-sm">{t("baselineRule")}</h3>
                  {isChainRule(selected.baseline_rule) ? (
                    <ChainProfile rule={selected.baseline_rule} />
                  ) : (
                    <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/20 p-3 text-xs">
                      {json(selected.baseline_rule)}
                    </pre>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor={chain ? undefined : "range-candidate"}>
                    {t(chain ? "chain.candidateRule" : "candidateRule")}
                  </Label>
                  {chain ? (
                    <div className="space-y-3">
                      {(["task_behavior"] as const).map((profile) => (
                        <button
                          key={profile}
                          type="button"
                          disabled={!!busy || active || pairLocked || !baselineReady}
                          aria-pressed={chainDraft?.profile === profile}
                          className={`w-full space-y-2 rounded-md border p-3 text-left text-sm transition-colors hover:bg-muted/50 disabled:opacity-50 ${chainDraft?.profile === profile ? "border-sky-500/60 bg-sky-500/5" : ""}`}
                          onClick={() => {
                            setCandidateText(
                              json({
                                kind: "scheduled_task_chain",
                                name: t(`chain.profiles.${profile}.title`),
                                profile,
                              }),
                            );
                            setCandidateDirty(true);
                          }}
                        >
                          <span className="flex items-center gap-2 font-medium">
                            {chainDraft?.profile === profile ? (
                              <CheckCircle2Icon className="size-4 text-sky-600" />
                            ) : null}
                            {t(`chain.profiles.${profile}.title`)}
                          </span>
                          <span className="block text-muted-foreground text-xs leading-relaxed">
                            {t(`chain.profiles.${profile}.description`)}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <Textarea
                      id="range-candidate"
                      className="font-mono text-xs"
                      rows={10}
                      value={candidateText}
                      disabled={!!busy || active || pairLocked}
                      onChange={(event) => {
                        setCandidateText(event.target.value);
                        setCandidateDirty(true);
                      }}
                    />
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="range-note">{t("candidateNote")}</Label>
                <Textarea
                  id="range-note"
                  rows={2}
                  maxLength={2000}
                  value={candidateNote}
                  disabled={!!busy || active || pairLocked}
                  onChange={(event) => {
                    setCandidateNote(event.target.value);
                    setCandidateDirty(true);
                  }}
                />
              </div>
              {warnings.length ? (
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground text-sm">
                  {warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              ) : null}
              {chain && suggestionExplanation ? (
                <div className="space-y-3 rounded-lg border bg-muted/20 p-4 text-sm">
                  <p className="font-medium">{suggestionExplanation.summary}</p>
                  {(["causes", "evidence", "improvements", "limitations"] as const).map((key) =>
                    suggestionExplanation[key]?.length ? (
                      <div key={key} className="space-y-1">
                        <h4 className="font-medium text-xs">{t(`chain.explanation.${key}`)}</h4>
                        <ul className="list-disc space-y-1 pl-4 text-muted-foreground text-xs">
                          {suggestionExplanation[key].map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null,
                  )}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-3">
                <Button
                  disabled={
                    !!busy ||
                    active ||
                    !ready ||
                    pairLocked ||
                    !baselineReady ||
                    !candidateText.trim() ||
                    !candidateNote.trim() ||
                    !candidateDirty
                  }
                  onClick={() =>
                    void action("candidate", async () => {
                      const rule = parseRule();
                      adopt(
                        await rangeLoopApi.candidate(selected.id, {
                          expected_revision: selected.revision,
                          rule,
                          note: candidateNote.trim(),
                        }),
                        true,
                      );
                      setNotice(t("deploymentStarted"));
                    })
                  }
                >
                  {busy === "candidate" ? <Spinner /> : <SaveIcon />}
                  {t("applyCandidate")}
                </Button>
                <Button
                  variant="outline"
                  disabled={
                    !!busy ||
                    active ||
                    !ready ||
                    pairLocked ||
                    !selected.candidate_rule ||
                    candidateDirty ||
                    selected.status !== "candidate_ready"
                  }
                  onClick={() =>
                    void action("rerun", async () => {
                      adopt(await rangeLoopApi.rerun(selected.id, selected.revision));
                      setNotice(t("rerunStarted"));
                    })
                  }
                >
                  {busy === "rerun" ? <Spinner /> : <Repeat2Icon />}
                  {t("rerun")}
                </Button>
              </div>
              {candidateDirty ? <p className="text-amber-700 text-sm dark:text-amber-300">{t("dirty")}</p> : null}
              {chain && selected.baseline.evidence && !baselineReady ? (
                <p className="text-amber-700 text-sm dark:text-amber-300">{t("chain.needComplete")}</p>
              ) : null}
              {pairLocked ? <p className="text-muted-foreground text-sm">{t("pairLocked")}</p> : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("comparisonTitle")}</CardTitle>
              <CardDescription>{t("comparisonHelp")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {chain ? (
                <ChainComparison cycle={selected} />
              ) : (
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
                        <TableCell>{scenarios.find((s) => s.id === id)?.name ?? id}</TableCell>
                        <TableCell>{evidenceVerdict(selected.baseline.evidence, id, t)}</TableCell>
                        <TableCell>{evidenceVerdict(selected.current?.evidence, id, t)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableCell className="font-medium">{t("detectedCount")}</TableCell>
                      <TableCell>
                        {selected.baseline.evidence
                          ? `${selected.comparison.baseline_detected} / ${selected.comparison.total_scenarios}`
                          : t("notCollected")}
                      </TableCell>
                      <TableCell>
                        {selected.current?.evidence
                          ? `${selected.comparison.current_detected} / ${selected.comparison.total_scenarios}`
                          : t("notCollected")}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              )}
              <Badge variant={selected.comparison.comparable ? "default" : "secondary"}>
                {t(selected.comparison.comparable ? "comparable" : "notComparable")}
              </Badge>
              {(selected.comparison.reasons ?? []).length ? (
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground text-sm">
                  {selected.comparison.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              ) : null}
              <p className="text-muted-foreground text-xs leading-relaxed">
                {t(chain ? "chain.metricBoundary" : "metricBoundary")}
              </p>
              {chain && selected.current?.evidence ? (
                <Button
                  variant="outline"
                  disabled={!!busy || active}
                  onClick={() => {
                    setScenarioIDs(["ps_task_chain"]);
                    setName(t("chain.nextName", { name: selected.name }).slice(0, 120));
                    selectedID.current = null;
                    setSelected(null);
                    const url = new URL(window.location.href);
                    url.searchParams.delete("cycle");
                    window.history.replaceState(null, "", url);
                    setNotice("");
                    setError("");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <Repeat2Icon />
                  {t("chain.nextVerification")}
                </Button>
              ) : null}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
