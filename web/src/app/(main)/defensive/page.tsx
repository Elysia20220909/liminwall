"use client";

import * as React from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { ArrowUpRightIcon, FileSearchIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { FindingInvestigationAgentPanel } from "@/components/finding-investigation-agent-panel";
import { InvestigationEvidenceNotice, InvestigationResult } from "@/components/finding-investigation-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { OFFENSIVE } from "@/config/app-config";
import { HttpError } from "@/lib/api";
import {
  type DefensiveCase,
  type DefensiveCaseInput,
  type DefensiveCaseSummary,
  defensiveAgentApi,
  defensiveApi,
} from "@/lib/defensive-api";
import { type DetectionPreset, serializeDetectionPreset } from "@/lib/defensive-preset";
import {
  DEFAULT_INVESTIGATION_MAPPING,
  type InvestigationMapping,
  type InvestigationPreview,
} from "@/lib/investigation-api";
import { investigationMappingForSource } from "@/lib/investigation-mapping";
import { downloadSecurityJSON, type SecuritySource, securityApi } from "@/lib/security-api";
import { cn } from "@/lib/utils";

import { DefensiveCaseForm, type LoadedFile } from "./_components/defensive-case-form";

const MAX_BYTES = 8 * 1024 * 1024;

function localTime(time: number) {
  const date = new Date(time);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

function preferredScrollBehavior(): ScrollBehavior {
  if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return "auto";
  }
  return "smooth";
}

function DefensivePageContent() {
  const t = useTranslations("investigation");
  const ta = useTranslations("Aegis");
  const params = useSearchParams();
  const queryCase = params.get("case");
  const [cases, setCases] = React.useState<DefensiveCaseSummary[]>([]);
  const [total, setTotal] = React.useState<number | null>(null);
  const [truncated, setTruncated] = React.useState(false);
  const [sources, setSources] = React.useState<SecuritySource[]>([]);
  const [sourceError, setSourceError] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState<"load" | "read" | "preview" | "create" | "record" | null>("load");
  const [newMode, setNewMode] = React.useState(params.get("new") === "1");
  const [sourceKind, setSourceKind] = React.useState<"file" | "splunk">("file");
  const [detectionPreset, setDetectionPreset] = React.useState<DetectionPreset>("");
  const [sourceId, setSourceId] = React.useState("");
  const [sourcetypes, setSourcetypes] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [question, setQuestion] = React.useState("");
  const [target, setTarget] = React.useState("");
  const [pathPrefix, setPathPrefix] = React.useState("");
  const [start, setStart] = React.useState(() => localTime(Date.now() - 86400000));
  const [end, setEnd] = React.useState(() => localTime(Date.now()));
  const [mapping, setMapping] = React.useState<InvestigationMapping>({ ...DEFAULT_INVESTIGATION_MAPPING });
  const [fileLabel, setFileLabel] = React.useState("");
  const [files, setFiles] = React.useState<LoadedFile[]>([]);
  const [coverageConfirmed, setCoverageConfirmed] = React.useState(false);
  const [targetScopeConfirmed, setTargetScopeConfirmed] = React.useState(false);
  const [preview, setPreview] = React.useState<{ key: string; result: InvestigationPreview } | null>(null);
  const [record, setRecord] = React.useState<DefensiveCase | null>(null);
  const [pendingEvidence, setPendingEvidence] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [filter, setFilter] = React.useState("");
  const requestSeq = React.useRef(0);
  const openedQueryCase = React.useRef<string | null>(null);
  const resultRef = React.useRef<HTMLDivElement>(null);
  const selectedSource = sources.find((source) => source.id === sourceId);
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  const previewKey = JSON.stringify({
    sourceId,
    sourceRevision: selectedSource?.revision,
    sourcetypes,
    target,
    pathPrefix,
    start,
    end,
    mapping,
  });
  const validPreview = preview?.key === previewKey ? preview.result : null;

  const load = React.useCallback(async () => {
    const seq = ++requestSeq.current;
    setBusy("load");
    setError("");
    const results = await Promise.allSettled([defensiveApi.list(), securityApi.sources()]);
    if (seq !== requestSeq.current) return;
    if (results[0].status === "fulfilled") {
      const response = results[0].value;
      setCases(response.cases ?? []);
      setTotal(response.total);
      setTruncated(response.history_truncated ?? false);
      if (!response.cases?.length && !queryCase) setNewMode(true);
      if (queryCase && openedQueryCase.current !== queryCase) {
        try {
          const detail = await defensiveApi.get(queryCase);
          if (seq === requestSeq.current) {
            openedQueryCase.current = queryCase;
            setRecord(detail);
            setNewMode(false);
            setPendingEvidence(false);
          }
        } catch (caught) {
          if (seq === requestSeq.current) setError((caught as Error).message);
        }
      }
    } else setError((results[0].reason as Error).message);
    if (seq !== requestSeq.current) return;
    if (results[1].status === "fulfilled") {
      setSources(results[1].value.sources ?? []);
      setSourceError("");
    } else setSourceError((results[1].reason as Error).message);
    setBusy(null);
  }, [queryCase]);

  React.useEffect(() => {
    void load();
    return () => {
      requestSeq.current++;
    };
  }, [load]);

  const buildInput = (): DefensiveCaseInput | null => {
    const from = new Date(start);
    const until = new Date(end);
    if (
      !Number.isFinite(from.getTime()) ||
      !Number.isFinite(until.getTime()) ||
      until <= from ||
      from.getUTCFullYear() < 1970 ||
      until.getTime() > Date.now() ||
      until.getTime() - from.getTime() > 31 * 86400000
    ) {
      setError(t("invalidPeriod"));
      return null;
    }
    if (!target.trim()) {
      setError(t("targetRequired"));
      return null;
    }
    if (sourceKind === "splunk" && (!selectedSource?.enabled || !selectedSource.credential_set)) {
      setError(t("sourceRequired"));
      return null;
    }
    const activePreset = serializeDetectionPreset(detectionPreset);
    return {
      title: title.trim(),
      question: question.trim(),
      scope: {
        target: target.trim(),
        path_prefix: pathPrefix.trim(),
        start: from.toISOString(),
        end: until.toISOString(),
      },
      mapping,
      source_kind: sourceKind,
      file_label: fileLabel.trim(),
      files: sourceKind === "file" ? files.map(({ name, content }) => ({ name, content })) : [],
      source_id: sourceKind === "splunk" ? sourceId : "0",
      expected_source_revision: sourceKind === "splunk" ? (selectedSource?.revision ?? 0) : 0,
      sourcetypes:
        sourceKind === "splunk"
          ? sourcetypes
              .split(/[,\n]/)
              .map((value) => value.trim())
              .filter(Boolean)
          : [],
      coverage_confirmed: sourceKind === "file" && coverageConfirmed,
      target_scope_confirmed: sourceKind === "file" && targetScopeConfirmed,
      ...(activePreset ? { detection_preset: activePreset } : {}),
    };
  };

  const handleError = async (caught: unknown) => {
    if (caught instanceof HttpError && caught.status === 409) {
      setPreview(null);
      await load();
      setError(ta("defensive.conflict"));
    } else setError((caught as Error).message);
  };

  const readFiles = async (chosen: FileList | null) => {
    if (!chosen?.length) return;
    const additions = Array.from(chosen);
    if (additions.reduce((sum, file) => sum + file.size, totalBytes) > MAX_BYTES) {
      setError(t("tooLarge"));
      return;
    }
    if (
      new Set([...files.map((file) => file.name), ...additions.map((file) => file.name)]).size !==
      files.length + additions.length
    ) {
      setError(t("duplicateFile"));
      return;
    }
    setBusy("read");
    setError("");
    try {
      const loaded = await Promise.all(
        additions.map(async (file) => ({
          name: file.name,
          bytes: file.size,
          content: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()),
        })),
      );
      setFiles((current) => [...current, ...loaded]);
      setPendingEvidence(true);
      setCoverageConfirmed(false);
      setTargetScopeConfirmed(false);
    } catch {
      setError(t("fileError"));
    } finally {
      setBusy(null);
    }
  };

  const previewQuery = async () => {
    if (busy) return;
    setError("");
    const input = buildInput();
    if (!input) return;
    setBusy("preview");
    setPreview(null);
    try {
      setPreview({ key: previewKey, result: await defensiveApi.preview(input) });
    } catch (caught) {
      await handleError(caught);
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    if (busy) return;
    setError("");
    const input = buildInput();
    if (!input) return;
    if (sourceKind === "file" && (!files.length || !fileLabel.trim())) {
      setError(t("fileRequired"));
      return;
    }
    if (sourceKind === "splunk" && !validPreview) {
      setError(t("previewRequired"));
      return;
    }
    if (validPreview && sourceKind === "splunk") input.expected_source_revision = validPreview.source_revision;
    setBusy("create");
    try {
      const saved = await defensiveApi.create(input);
      setRecord(saved);
      setPendingEvidence(false);
      setNewMode(false);
      toast.success(ta("defensive.saved"));
      try {
        const response = await defensiveApi.list();
        setCases(response.cases ?? []);
        setTotal(response.total);
        setTruncated(response.history_truncated ?? false);
      } catch {
        setError(t("historyRefreshError"));
      }
      requestAnimationFrame(() =>
        resultRef.current?.scrollIntoView({ behavior: preferredScrollBehavior(), block: "start" }),
      );
    } catch (caught) {
      await handleError(caught);
    } finally {
      setBusy(null);
    }
  };

  const openRecord = async (id: string) => {
    const seq = ++requestSeq.current;
    setBusy("record");
    setError("");
    try {
      const next = await defensiveApi.get(id);
      if (seq !== requestSeq.current) return;
      setRecord(next);
      setNewMode(false);
      setPendingEvidence(false);
      requestAnimationFrame(() =>
        resultRef.current?.scrollIntoView({ behavior: preferredScrollBehavior(), block: "start" }),
      );
    } catch (caught) {
      if (seq === requestSeq.current) setError((caught as Error).message);
    } finally {
      if (seq === requestSeq.current) setBusy(null);
    }
  };

  const exportRecord = async () => {
    if (!record || exporting) return;
    setExporting(true);
    try {
      downloadSecurityJSON(await defensiveApi.export(record.id), `aegisloop-case-${record.id}.json`);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const changeMode = (next: "file" | "splunk") => {
    setSourceKind(next);
    setPreview(null);
    setCoverageConfirmed(false);
    setTargetScopeConfirmed(false);
    setPendingEvidence(true);
    setMapping((current) => investigationMappingForSource(current, sourceKind, next));
  };

  const selectSource = (id: string) => {
    setSourceId(id);
    setPendingEvidence(true);
    const source = sources.find((item) => item.id === id);
    setSourcetypes(
      Array.from(new Set([source?.config.audit_sourcetype, source?.config.alert_sourcetype].filter(Boolean))).join(
        ", ",
      ),
    );
  };

  const visibleCases = cases.filter((item) =>
    `${item.title} ${item.summary} ${item.scope.target}`.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5">
      {/* Build Boundary Spec Bar */}
      <div className="lw-spec-bar border-border rounded-[8px] border">
        <span className="text-foreground inline-flex items-center gap-2 font-semibold">
          <span
            aria-hidden="true"
            className="lw-pip"
            style={{ ["--badge-accent" as string]: OFFENSIVE ? "var(--ice-black)" : "var(--accent-brand)" }}
          />
          <span>{OFFENSIVE ? "FULL BUILD · RFC 0004" : "DEFENSE-ONLY · RFC 0003"}</span>
        </span>
        <span>DEFENSIVE_INVESTIGATION · RFC 0001</span>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">{ta("defensive.title")}</h1>
          <p className="text-muted-foreground max-w-3xl text-sm leading-relaxed">{ta("defensive.description")}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="outline" onClick={() => void load()} disabled={!!busy}>
            <RefreshCwIcon className={busy === "load" ? "animate-spin" : ""} aria-hidden="true" />
            {ta("refresh")}
          </Button>
          <Button
            size="sm"
            variant={newMode ? "outline" : "default"}
            onClick={() => setNewMode(true)}
            disabled={!!busy}
          >
            <PlusIcon aria-hidden="true" />
            {ta("defensive.newCase")}
          </Button>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription className="[overflow-wrap:anywhere]">{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="border-border bg-card rounded-[8px] border p-4">
        <p className="text-foreground text-sm font-medium">{ta("defensive.flow")}</p>
        <p className="text-muted-foreground mt-1 text-xs leading-relaxed">{ta("defensive.boundary")}</p>
      </div>

      {newMode ? (
        <DefensiveCaseForm
          busy={busy}
          hasCases={cases.length > 0}
          sourceKind={sourceKind}
          onChangeMode={changeMode}
          detectionPreset={detectionPreset}
          onChangeDetectionPreset={(next) => {
            setDetectionPreset(next);
            setPendingEvidence(true);
          }}
          sourceId={sourceId}
          onSelectSource={selectSource}
          sources={sources}
          selectedSource={selectedSource}
          sourceError={sourceError}
          sourcetypes={sourcetypes}
          setSourcetypes={setSourcetypes}
          title={title}
          setTitle={setTitle}
          question={question}
          setQuestion={setQuestion}
          target={target}
          onChangeTarget={(value) => {
            setTarget(value);
            setTargetScopeConfirmed(false);
            setCoverageConfirmed(false);
          }}
          pathPrefix={pathPrefix}
          onChangePathPrefix={(value) => {
            setPathPrefix(value);
            setCoverageConfirmed(false);
          }}
          start={start}
          onChangeStart={(value) => {
            setStart(value);
            setCoverageConfirmed(false);
          }}
          end={end}
          onChangeEnd={(value) => {
            setEnd(value);
            setCoverageConfirmed(false);
          }}
          mapping={mapping}
          onChangeMapping={(key, value) => {
            setMapping((current) => ({ ...current, [key]: value }));
            setCoverageConfirmed(false);
            setTargetScopeConfirmed(false);
          }}
          fileLabel={fileLabel}
          setFileLabel={setFileLabel}
          files={files}
          totalBytes={totalBytes}
          onReadFiles={readFiles}
          onRemoveFile={(name) => {
            setPendingEvidence(true);
            setFiles((current) => current.filter((item) => item.name !== name));
            setCoverageConfirmed(false);
            setTargetScopeConfirmed(false);
          }}
          coverageConfirmed={coverageConfirmed}
          onChangeCoverageConfirmed={(checked) => {
            setCoverageConfirmed(checked);
            setPendingEvidence(true);
          }}
          targetScopeConfirmed={targetScopeConfirmed}
          onChangeTargetScopeConfirmed={(checked) => {
            setTargetScopeConfirmed(checked);
            setPendingEvidence(true);
          }}
          validPreview={validPreview}
          onPreviewQuery={previewQuery}
          onCreate={create}
          onClose={() => setNewMode(false)}
          onMarkPending={() => setPendingEvidence(true)}
        />
      ) : null}

      <Card className="min-w-0">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              <span>{ta("defensive.history")}</span>
              {total !== null ? (
                <Badge variant="secondary" className="tabular-nums">
                  {total}
                </Badge>
              ) : null}
            </CardTitle>
            <CardDescription>{ta("defensive.historyHelp")}</CardDescription>
          </div>
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder={ta("defensive.filter")}
            aria-label={ta("defensive.filter")}
            className="w-full sm:w-64"
          />
        </CardHeader>
        <CardContent className="space-y-3">
          {busy === "load" && total === null ? (
            <div className="grid gap-3 md:grid-cols-2">
              <Skeleton className="h-28 w-full rounded-[8px]" />
              <Skeleton className="h-28 w-full rounded-[8px]" />
            </div>
          ) : null}
          {truncated ? <p className="text-muted-foreground text-xs">{ta("defensive.truncated")}</p> : null}
          {!visibleCases.length && total !== null ? (
            <div className="rounded-[8px] border border-dashed p-6 text-center">
              <FileSearchIcon className="text-muted-foreground mx-auto mb-2 size-6" aria-hidden="true" />
              <p className="text-muted-foreground text-sm">{ta(filter ? "defensive.noMatches" : "defensive.empty")}</p>
            </div>
          ) : null}
          <div className="grid gap-3 md:grid-cols-2">
            {visibleCases.map((item) => {
              const isSelected = record?.id === item.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  disabled={!!busy}
                  onClick={() => void openRecord(item.id)}
                  className={cn(
                    "min-w-0 space-y-2 rounded-[8px] border p-4 text-left transition-colors duration-[120ms] disabled:opacity-50",
                    isSelected
                      ? "border-input bg-secondary border-l-2 border-l-[var(--accent-brand)]"
                      : "border-border bg-card hover:bg-secondary",
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 text-sm font-medium [overflow-wrap:anywhere]">
                      {item.title || item.id}
                    </span>
                    <Badge variant="outline">{item.source_kind === "splunk" ? "Splunk" : ta("defensive.file")}</Badge>
                    <Badge
                      variant="outline"
                      className={
                        item.complete
                          ? "border-input bg-card border-l-2 border-l-[var(--tone-green)] text-[var(--tone-green)]"
                          : "border-input bg-card border-l-2 border-l-[var(--tone-amber)] text-[var(--tone-amber)]"
                      }
                    >
                      {ta(item.complete ? "defensive.complete" : "defensive.partial")}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground line-clamp-2 text-sm [overflow-wrap:anywhere]">{item.summary}</p>
                  <p className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
                    {item.scope.target}
                    {item.scope.path_prefix} · {new Date(item.created_at).toLocaleString()}
                  </p>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {record ? (
        <div ref={resultRef} className="min-w-0 scroll-mt-24 space-y-5">
          <div className="border-border bg-secondary flex flex-wrap items-center justify-between gap-3 rounded-[8px] border p-4">
            <div className="min-w-0">
              <p className="font-medium [overflow-wrap:anywhere]">{record.title}</p>
              <p className="text-muted-foreground mt-1 text-xs tabular-nums">
                {ta("defensive.evidenceSaved", { n: record.collection.stats.selected })}
              </p>
            </div>
            {record.finding_id && OFFENSIVE ? (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/function/findings/detail/?id=${encodeURIComponent(record.finding_id)}`}>
                  {ta("defensive.relatedFinding")}
                  <ArrowUpRightIcon aria-hidden="true" />
                </Link>
              </Button>
            ) : record.finding_id ? (
              <Badge
                variant="outline"
                className="border-input bg-card border-l-2 border-l-[var(--tone-slate)] text-[var(--tone-slate)]"
              >
                {ta.has("defensive.relatedFindingReadOnly")
                  ? ta("defensive.relatedFindingReadOnly", { id: record.finding_id })
                  : `${ta("defensive.relatedFinding")} #${record.finding_id}`}
              </Badge>
            ) : (
              <Badge variant="secondary">{ta("defensive.independent")}</Badge>
            )}
          </div>
          <InvestigationEvidenceNotice record={record} />
          <FindingInvestigationAgentPanel
            key={record.id}
            findingId=""
            record={record}
            apiClient={defensiveAgentApi}
            standalone
            pendingEvidence={newMode && pendingEvidence}
          />
          <InvestigationResult
            key={`evidence-${record.id}`}
            record={record}
            standalone
            exporting={exporting}
            onExport={() => void exportRecord()}
          />
        </div>
      ) : null}
    </div>
  );
}

export default function DefensivePage() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5">
          <Skeleton className="h-9 w-full rounded-[8px]" />
          <div className="grid gap-3 md:grid-cols-2">
            <Skeleton className="h-28 w-full rounded-[8px]" />
            <Skeleton className="h-28 w-full rounded-[8px]" />
          </div>
        </div>
      }
    >
      <DefensivePageContent />
    </React.Suspense>
  );
}
