"use client";

import * as React from "react";

import {
  DownloadIcon,
  RefreshCwIcon,
  SearchIcon,
  ShieldCheckIcon,
  SquareIcon,
  WorkflowIcon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import {
  AgentCitations,
  type AgentCitedEvent,
  AgentObservationGroup,
  BulletTextList,
  preferredScrollBehavior,
} from "@/components/finding-investigation-result";
import { ExecutionStatusLine } from "@/components/instruments";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { fmtDateTime } from "@/lib/format";
import {
  type InvestigationAgentProgress,
  type InvestigationAgentRun,
  type InvestigationAgentRunEvent,
  type InvestigationAgentRunSummary,
  type InvestigationAgentStatus,
  investigationAgentApi,
} from "@/lib/investigation-agent-api";
import type { InvestigationCollection, InvestigationEvidenceRecord } from "@/lib/investigation-api";
import { downloadSecurityJSON } from "@/lib/security-api";
import { cn } from "@/lib/utils";

const active = (status: InvestigationAgentStatus) => status === "queued" || status === "running";
const stageLabel = (stage: string) => (stage === "planner" || stage === "worker" ? stage : "runtime");
const progress = (event: InvestigationAgentRunEvent): InvestigationAgentProgress | null =>
  "summary" in event.payload ? event.payload : null;

const SEARCH_FIELDS = [
  ["source_ip", "sourceIP"],
  ["user", "account"],
  ["session", "session"],
  ["path_contains", "pathContains"],
  ["event_kind", "eventKind"],
] as const;

export function FindingInvestigationAgentPanel({
  findingId,
  record,
  readOnly = false,
  pendingEvidence = false,
  apiClient = investigationAgentApi,
  standalone = false,
  isPrimaryAction = true,
}: {
  findingId: string;
  record: InvestigationEvidenceRecord;
  readOnly?: boolean;
  pendingEvidence?: boolean;
  apiClient?: typeof investigationAgentApi;
  standalone?: boolean;
  isPrimaryAction?: boolean;
}) {
  const t = useTranslations("investigationAgent");
  const ta = useTranslations("Aegis");
  const fieldId = React.useId();
  const [question, setQuestion] = React.useState(record.question);
  const [runs, setRuns] = React.useState<InvestigationAgentRunSummary[]>([]);
  const [run, setRun] = React.useState<InvestigationAgentRun | null>(null);
  const [busy, setBusy] = React.useState<"load" | "start" | "cancel" | "open" | null>("load");
  const [error, setError] = React.useState("");
  const [exporting, setExporting] = React.useState(false);
  const [truncated, setTruncated] = React.useState(false);
  const [selectedEvidence, setSelectedEvidence] = React.useState<AgentCitedEvent | null>(null);
  const mounted = React.useRef(true);
  const selectedRun = React.useRef<string | null>(null);
  const generation = React.useRef(0);
  const evidenceRef = React.useRef<HTMLDivElement>(null);

  const adopt = React.useCallback((next: InvestigationAgentRun) => {
    setRun(next);
    selectedRun.current = next.id;
    setRuns((current) =>
      [next, ...current.filter((item) => item.id !== next.id)].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    );
  }, []);

  const refresh = React.useCallback(async () => {
    const request = ++generation.current;
    setBusy("load");
    setError("");
    try {
      const response = await apiClient.list(findingId, record.id);
      if (!mounted.current || request !== generation.current) return;
      setRuns(response.runs ?? []);
      setTruncated(response.history_truncated ?? false);
      const id = selectedRun.current ?? response.runs?.[0]?.id;
      if (id) {
        const detail = await apiClient.get(findingId, record.id, id);
        if (mounted.current && request === generation.current) adopt(detail);
      }
    } catch (caught) {
      if (mounted.current && request === generation.current) setError((caught as Error).message);
    } finally {
      if (mounted.current && request === generation.current) setBusy(null);
    }
  }, [findingId, record.id, adopt, apiClient]);

  React.useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, [refresh]);

  const runId = run?.id;
  const runStatus = run?.status;
  React.useEffect(() => {
    if (!runId || !runStatus || !active(runStatus) || busy) return;
    const id = runId;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await apiClient.get(findingId, record.id, id);
        if (disposed || !mounted.current || selectedRun.current !== id) return;
        adopt(next);
        setError("");
        if (active(next.status)) timer = setTimeout(() => void poll(), 3000);
      } catch (caught) {
        if (disposed || !mounted.current || selectedRun.current !== id) return;
        setError((caught as Error).message);
        timer = setTimeout(() => void poll(), 5000);
      }
    };
    timer = setTimeout(() => void poll(), 2000);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [runId, runStatus, busy, findingId, record.id, adopt, apiClient]);

  const start = async () => {
    if (busy || readOnly || pendingEvidence || record.state === "stale" || runs.some((item) => active(item.status))) {
      return;
    }
    generation.current++;
    setBusy("start");
    setError("");
    try {
      const next = await apiClient.create(findingId, record.id, { question: question.trim() });
      if (mounted.current) {
        adopt(next);
        setSelectedEvidence(null);
      }
    } catch (caught) {
      if (mounted.current) setError((caught as Error).message);
    } finally {
      if (mounted.current) setBusy(null);
    }
  };

  const open = async (id: string) => {
    const request = ++generation.current;
    setBusy("open");
    setError("");
    selectedRun.current = id;
    try {
      const next = await apiClient.get(findingId, record.id, id);
      if (mounted.current && request === generation.current) {
        adopt(next);
        setSelectedEvidence(null);
      }
    } catch (caught) {
      if (mounted.current && request === generation.current) setError((caught as Error).message);
    } finally {
      if (mounted.current && request === generation.current) setBusy(null);
    }
  };

  const cancel = async () => {
    if (!run || busy || readOnly) return;
    generation.current++;
    setBusy("cancel");
    setError("");
    try {
      const next = await apiClient.cancel(findingId, record.id, run.id);
      if (mounted.current) adopt(next);
    } catch (caught) {
      if (mounted.current) setError((caught as Error).message);
    } finally {
      if (mounted.current) setBusy(null);
    }
  };

  const exportRun = async () => {
    if (!run || exporting) return;
    setExporting(true);
    try {
      downloadSecurityJSON(
        await apiClient.export(findingId, record.id, run.id),
        `${standalone ? "aegisloop" : "liminwall"}-agent-investigation-${run.id}.json`,
      );
    } catch (caught) {
      if (mounted.current) setError((caught as Error).message);
    } finally {
      if (mounted.current) setExporting(false);
    }
  };

  const evidence = React.useMemo(() => {
    const index = new Map<string, AgentCitedEvent>();
    const add = (collection: InvestigationCollection) => {
      for (const event of collection.events ?? []) index.set(event.ref, { event, query: collection.query });
    };
    add(record.collection);
    for (const entry of run?.events ?? []) if ("collection" in entry.payload) add(entry.payload.collection);
    for (const collection of run?.result?.collections ?? []) add(collection);
    return index;
  }, [record.collection, run?.events, run?.result?.collections]);

  const selectEvidence = (item: AgentCitedEvent) => {
    setSelectedEvidence(item);
    requestAnimationFrame(() =>
      evidenceRef.current?.scrollIntoView({ behavior: preferredScrollBehavior(), block: "nearest" }),
    );
  };

  const trace = (run?.events ?? []).flatMap((entry) => {
    const item = progress(entry);
    return item ? [{ ...item, sequence: entry.sequence, created_at: entry.created_at }] : [];
  });
  const observations = run?.result?.observations ?? [
    ...new Map(trace.flatMap((i) => (i.observation ? [[i.observation.id, i.observation] as const] : []))).values(),
  ];
  const intents = run?.result?.intents ?? [
    ...new Map(trace.flatMap((i) => (i.intent ? [[i.intent.id, i.intent] as const] : []))).values(),
  ];
  const searches =
    run?.result?.searches ?? (run?.events ?? []).flatMap((e) => ("search" in e.payload ? [e.payload.search] : []));
  const usage = run?.result?.usage ?? run?.usage;
  const anyActive = runs.some((item) => active(item.status));
  const partial = run && ["budget_exhausted", "cancelled", "model_error", "interrupted"].includes(run.status);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <WorkflowIcon className="size-5 text-[var(--tone-blue)]" aria-hidden="true" />
            {standalone ? ta("defensive.aiTitle") : t("title")}
          </CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={!!busy}>
          <RefreshCwIcon
            className={busy === "load" ? "animate-spin motion-reduce:animate-none" : undefined}
            aria-hidden="true"
          />
          {t("refresh")}
        </Button>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="border-border bg-secondary text-foreground rounded-[6px] border border-l-2 border-l-[var(--tone-blue)] px-3 py-2 text-xs leading-relaxed">
          {t("flow")}
        </p>

        <div className="border-border bg-secondary space-y-1.5 rounded-[8px] border p-4 text-sm">
          <p className="font-medium [overflow-wrap:anywhere]">{t("record", { title: record.title || record.id })}</p>
          <p className="text-muted-foreground font-mono text-xs tabular-nums">
            {t("recordSavedAt", { at: fmtDateTime(record.created_at) })}
          </p>
          <p className="font-mono text-xs [overflow-wrap:anywhere]">
            {t("scope")}: {record.scope.target}
            {record.scope.path_prefix}
          </p>
          <p className="text-muted-foreground font-mono text-xs tabular-nums">
            {fmtDateTime(record.scope.start)} → {fmtDateTime(record.scope.end)}
          </p>
          <p className="text-muted-foreground text-xs leading-relaxed">{t("scopeHelp")}</p>
          <p className="text-muted-foreground text-xs leading-relaxed">
            {t(record.source_kind === "splunk" ? "splunkHelp" : "fileHelp")}
          </p>
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {readOnly ? (
          <Alert>
            <AlertDescription>{t("readOnly")}</AlertDescription>
          </Alert>
        ) : null}
        {record.state === "stale" ? (
          <Alert className="border-l-2 border-l-[var(--tone-amber)]">
            <AlertDescription>{t("stale")}</AlertDescription>
          </Alert>
        ) : null}
        {pendingEvidence && !readOnly ? (
          <Alert className="border-l-2 border-l-[var(--tone-amber)]">
            <AlertDescription>{t("pendingEvidence")}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-3">
          <Label htmlFor={`${fieldId}-question`}>{t("question")}</Label>
          <Textarea
            id={`${fieldId}-question`}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={t("questionPlaceholder")}
            maxLength={4000}
            rows={2}
            disabled={!!busy || anyActive || readOnly || record.state === "stale"}
          />
          <p className="text-muted-foreground text-xs leading-relaxed">
            {standalone ? ta("defensive.aiDisclosure") : t("disclosure")}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant={isPrimaryAction ? "default" : "outline"}
              onClick={() => void start()}
              disabled={!!busy || anyActive || readOnly || pendingEvidence || record.state === "stale"}
            >
              {busy === "start" ? <Spinner aria-hidden="true" /> : <SearchIcon aria-hidden="true" />}
              {t(runs.length ? "again" : "start")}
            </Button>
            {run && active(run.status) ? (
              <Button variant="outline" onClick={() => void cancel()} disabled={!!busy || readOnly}>
                {busy === "cancel" ? <Spinner aria-hidden="true" /> : <SquareIcon aria-hidden="true" />}
                {t("cancel")}
              </Button>
            ) : null}
          </div>
          <p className="text-muted-foreground text-xs">{t("budget")}</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${fieldId}-history`}>{t("history")}</Label>
          {runs.length ? (
            <Select value={run?.id ?? undefined} onValueChange={(value) => void open(value)} disabled={!!busy}>
              <SelectTrigger id={`${fieldId}-history`} className="w-full font-mono text-xs tabular-nums">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {runs.map((item) => (
                  <SelectItem key={item.id} value={item.id} className="font-mono text-xs tabular-nums">
                    {fmtDateTime(item.created_at)} · {t(`status.${item.status}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-muted-foreground text-sm">{t("emptyHistory")}</p>
          )}
          {truncated ? <p className="text-muted-foreground text-xs">{t("historyTruncated")}</p> : null}
        </div>

        {run ? (
          <div className="border-border space-y-5 border-t pt-5">
            {active(run.status) ? (
              <ExecutionStatusLine
                state={run.status === "queued" ? "waiting" : "active"}
                phaseLabel={t(`status.${run.status}`)}
                startedAt={run.created_at}
                onStop={!readOnly && !busy ? () => void cancel() : undefined}
                stopLabel={t("cancel")}
                stopDisabled={!!busy || readOnly}
                compact
              />
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2" role="status">
                <StatusBadge domain="agentStatus" value={run.status} label={t(`status.${run.status}`)} dot />
                <span className="text-muted-foreground font-mono text-xs tabular-nums">
                  {fmtDateTime(run.updated_at)}
                </span>
              </div>
              <Button variant="outline" size="sm" onClick={() => void exportRun()} disabled={exporting}>
                {exporting ? <Spinner aria-hidden="true" /> : <DownloadIcon aria-hidden="true" />}
                {t("export")}
              </Button>
            </div>

            {run.options.question ? (
              <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">{run.options.question}</p>
            ) : null}

            {usage ? (
              <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs tabular-nums">
                <span>{t("usage", { models: usage.model_calls ?? 0, queries: usage.queries ?? 0 })}</span>
                <span>{t("tokens", { input: usage.input_tokens ?? 0, output: usage.output_tokens ?? 0 })}</span>
              </div>
            ) : null}

            {run.error ? (
              <Alert variant="destructive">
                <AlertDescription>{run.error}</AlertDescription>
              </Alert>
            ) : null}
            {partial ? (
              <Alert className="border-l-2 border-l-[var(--tone-amber)]">
                <AlertDescription>{t("partial")}</AlertDescription>
              </Alert>
            ) : null}

            {intents.length ? (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">{t("plan")}</h3>
                <div className="border-border divide-border divide-y rounded-[8px] border">
                  {intents.map((item) => (
                    <div key={item.id} className="space-y-1.5 p-3.5 text-sm">
                      <p className="font-medium [overflow-wrap:anywhere]">{item.hypothesis}</p>
                      <p className="[overflow-wrap:anywhere]">{item.objective}</p>
                      <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">{item.reason}</p>
                      <AgentCitations refs={item.evidence_refs} evidence={evidence} onSelect={selectEvidence} />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <details className="border-border rounded-[8px] border p-4" open={active(run.status)}>
              <summary className="cursor-pointer text-sm font-medium">{t("progress")}</summary>
              {!trace.length ? (
                <p className="text-muted-foreground mt-3 text-sm">{t(active(run.status) ? "waiting" : "noProgress")}</p>
              ) : null}
              <ol className="mt-3 space-y-3">
                {trace.map((item) => (
                  <li
                    key={item.sequence}
                    className={cn(
                      "space-y-2 border-l-2 pl-3",
                      item.is_error ? "border-l-[var(--tone-red)]" : "border-l-[var(--tone-blue)]",
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge variant="outline">{t(stageLabel(item.stage))}</Badge>
                      <span className="text-muted-foreground font-mono tabular-nums">
                        {fmtDateTime(item.created_at, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                      </span>
                    </div>
                    <p
                      className={cn(
                        "text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap",
                        item.is_error && "text-[var(--tone-red)]",
                      )}
                    >
                      {item.summary}
                    </p>
                    <AgentCitations
                      refs={
                        item.evidence_refs ??
                        item.observation?.evidence_refs ??
                        item.decision?.evidence_refs ??
                        item.intent?.evidence_refs
                      }
                      evidence={evidence}
                      onSelect={selectEvidence}
                    />
                    {item.detail ? (
                      <details>
                        <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs">
                          {t("stepDetails")}
                        </summary>
                        <pre className="border-border bg-secondary mt-2 max-h-64 overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                          {item.detail}
                        </pre>
                      </details>
                    ) : null}
                  </li>
                ))}
              </ol>
            </details>

            {run.result || observations.length ? (
              <div className="space-y-4">
                <h3 className="text-sm font-semibold">{t("result")}</h3>
                {run.result?.summary ? (
                  <p className="text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                    {run.result.summary}
                  </p>
                ) : null}
                <div className="border-border bg-secondary text-foreground rounded-[6px] border border-l-2 border-l-[var(--tone-amber)] px-3 py-2 text-xs leading-relaxed">
                  {t("assessmentBoundary")}
                </div>
                <div className="space-y-3">
                  {(["observed", "inferred", "insufficient_data"] as const).map((kind) => (
                    <AgentObservationGroup
                      key={kind}
                      kind={kind}
                      observations={observations}
                      evidence={evidence}
                      onSelect={selectEvidence}
                    />
                  ))}
                </div>
                {run.result?.gaps?.length ? (
                  <div className="space-y-2">
                    <h4 className="text-sm font-medium">{t("neededLogs")}</h4>
                    <BulletTextList items={run.result.gaps} />
                  </div>
                ) : null}
                {run.result?.next_steps?.length ? (
                  <div className="space-y-2">
                    <h4 className="text-sm font-medium">{t("nextSteps")}</h4>
                    <BulletTextList items={run.result.next_steps} />
                  </div>
                ) : null}
              </div>
            ) : null}

            {searches.length ? (
              <details className="border-border rounded-[8px] border p-4">
                <summary className="cursor-pointer text-sm font-medium">{t("queries")}</summary>
                <div className="border-border bg-secondary divide-border mt-3 divide-y rounded-[6px] border">
                  {searches.map((search) => (
                    <div key={JSON.stringify(search)} className="space-y-1.5 p-3 text-xs">
                      <Badge variant="outline">{t(search.remote ? "remoteQuery" : "localQuery")}</Badge>
                      <p className="font-mono [overflow-wrap:anywhere]">
                        {search.scope.target}
                        {search.scope.path_prefix}
                      </p>
                      <p className="text-muted-foreground font-mono tabular-nums">
                        {fmtDateTime(search.scope.start)} → {fmtDateTime(search.scope.end)}
                      </p>
                      {SEARCH_FIELDS.map(([field, labelKey]) =>
                        search[field] ? (
                          <p key={field} className="font-mono [overflow-wrap:anywhere]">
                            {t(labelKey)}: {search[field]}
                          </p>
                        ) : null,
                      )}
                      {search.offset ? (
                        <p className="font-mono tabular-nums">{t("offset", { n: search.offset })}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </details>
            ) : null}

            {selectedEvidence ? (
              <div
                ref={evidenceRef}
                className="border-border bg-card scroll-mt-28 overflow-hidden rounded-[8px] border border-l-2 border-l-[var(--tone-green)]"
              >
                <div className="lw-spec-bar">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <ShieldCheckIcon className="size-3.5 shrink-0 text-[var(--tone-green)]" aria-hidden="true" />
                    <span className="text-foreground font-semibold [overflow-wrap:anywhere] tabular-nums">
                      {t("evidence")}: {selectedEvidence.event.file_name} ·{" "}
                      {t("line", { n: selectedEvidence.event.line })}
                    </span>
                    <span className="tabular-nums">{fmtDateTime(selectedEvidence.event.timestamp)}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => setSelectedEvidence(null)}
                    aria-label={t("closeEvidence")}
                  >
                    <XIcon aria-hidden="true" />
                  </Button>
                </div>
                <div className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere]">
                      {selectedEvidence.event.ref}
                    </span>
                    {selectedEvidence.event.known_liminwall ? (
                      <Badge variant="secondary">{t("knownLiminwall")}</Badge>
                    ) : null}
                  </div>
                  <pre className="border-border bg-secondary max-h-80 overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                    {(selectedEvidence.event.raw ?? "") || t("noRaw")}
                  </pre>
                  {selectedEvidence.query ? (
                    <div className="space-y-1.5">
                      <p className="text-muted-foreground font-mono text-xs font-medium">{t("sourceQuery")}</p>
                      <pre className="border-border bg-secondary max-h-48 overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                        {selectedEvidence.query}
                      </pre>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
