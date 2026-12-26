"use client";

import * as React from "react";

import Link from "next/link";

import { ArrowUpRightIcon, FileSearchIcon, RefreshCwIcon, SearchIcon, UploadIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { FindingInvestigationAgentPanel } from "@/components/finding-investigation-agent-panel";
import {
  InvestigationEvidenceNotice,
  InvestigationHistoryCard,
  InvestigationMappingDetails,
  InvestigationResult,
  localTime,
  PlanView,
  preferredScrollBehavior,
} from "@/components/finding-investigation-result";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { HttpError } from "@/lib/api";
import { fmtBytes } from "@/lib/format";
import {
  DEFAULT_INVESTIGATION_MAPPING,
  type FindingInvestigations,
  type InvestigationInput,
  type InvestigationMapping,
  type InvestigationPreview,
  type InvestigationRecord,
  investigationApi,
} from "@/lib/investigation-api";
import { investigationMappingForSource } from "@/lib/investigation-mapping";
import { downloadSecurityJSON, type SecuritySource, securityApi } from "@/lib/security-api";

const MAX_BYTES = 8 * 1024 * 1024;
type LoadedFile = { name: string; content: string; bytes: number };
const createInitialForm = () => ({
  title: "",
  question: "",
  target: "",
  pathPrefix: "",
  start: localTime(Date.now() - 7 * 86400000),
  end: localTime(Date.now()),
  fileLabel: "",
  sourcetypes: "",
  sourceId: "",
});
type FormState = ReturnType<typeof createInitialForm>;

export { InvestigationEvidenceNotice, InvestigationResult };

export function FindingInvestigationPanel({
  findingId,
  readOnly = false,
  onOpenDefense,
}: {
  findingId: string;
  readOnly?: boolean;
  onOpenDefense: () => void;
}) {
  const t = useTranslations("investigation");
  const ta = useTranslations("investigationAgent");
  const fieldId = React.useId();
  const [data, setData] = React.useState<FindingInvestigations | null>(null);
  const [sources, setSources] = React.useState<SecuritySource[]>([]);
  const [sourceError, setSourceError] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState<"load" | "read" | "preview" | "create" | "record" | null>("load");
  const [sourceKind, setSourceKind] = React.useState<"file" | "splunk">("file");
  const [form, setForm] = React.useState<FormState>(createInitialForm);
  const [mapping, setMapping] = React.useState<InvestigationMapping>({ ...DEFAULT_INVESTIGATION_MAPPING });
  const [files, setFiles] = React.useState<LoadedFile[]>([]);
  const [confirmations, setConfirmations] = React.useState({ coverage: false, target: false });
  const [preview, setPreview] = React.useState<{ key: string; result: InvestigationPreview } | null>(null);
  const [record, setRecord] = React.useState<InvestigationRecord | null>(null);
  const [pendingEvidence, setPendingEvidence] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const initialized = React.useRef(false);
  const requestSeq = React.useRef(0);
  const resultRef = React.useRef<HTMLDivElement>(null);

  const patchForm = React.useCallback((patch: Partial<FormState>) => {
    setForm((cur) => ({ ...cur, ...patch }));
  }, []);
  const resetConfirmations = (both = false) =>
    setConfirmations((cur) => ({ coverage: false, target: both ? false : cur.target }));

  const selectedSource = sources.find((s) => s.id === form.sourceId);
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  const previewKey = JSON.stringify({ ...form, sourceRevision: selectedSource?.revision, mapping });
  const validPreview = preview?.key === previewKey ? preview.result : null;
  const controlsDisabled = !!busy || readOnly;
  const prepareIsPrimary = !record || pendingEvidence || record.state === "stale";
  const scrollToResult = () =>
    requestAnimationFrame(() =>
      resultRef.current?.scrollIntoView({ behavior: preferredScrollBehavior(), block: "start" }),
    );

  const load = React.useCallback(async () => {
    const seq = ++requestSeq.current;
    setBusy("load");
    setError("");
    const [listRes, sourcesRes] = await Promise.allSettled([investigationApi.list(findingId), securityApi.sources()]);
    if (seq !== requestSeq.current) return;
    if (listRes.status === "fulfilled") {
      const loaded = listRes.value;
      setData(loaded);
      if (!initialized.current) {
        patchForm({ target: loaded.targets[0] ?? "", pathPrefix: loaded.recommended_path ?? "" });
        if (loaded.mapping) setMapping(loaded.mapping);
        initialized.current = true;
        const latest = loaded.investigations[0];
        if (latest) {
          try {
            const saved = await investigationApi.get(findingId, latest.id);
            if (seq === requestSeq.current) setRecord(saved);
          } catch (caught) {
            if (seq === requestSeq.current) setError((caught as Error).message);
          }
        }
      }
    } else setError((listRes.reason as Error).message);
    if (seq !== requestSeq.current) return;
    if (sourcesRes.status === "fulfilled") {
      setSources(sourcesRes.value.sources);
      setSourceError("");
    } else setSourceError((sourcesRes.reason as Error).message);
    setBusy(null);
  }, [findingId, patchForm]);

  React.useEffect(() => {
    void load();
    return () => {
      requestSeq.current++;
    };
  }, [load]);

  const buildInput = (): InvestigationInput | null => {
    if (!data) return null;
    const fail = (key: "invalidPeriod" | "targetRequired" | "sourceRequired") => {
      setError(t(key));
      return null;
    };
    const from = new Date(form.start);
    const until = new Date(form.end);
    const badRange =
      !Number.isFinite(from.getTime()) ||
      !Number.isFinite(until.getTime()) ||
      until <= from ||
      from.getUTCFullYear() < 1970 ||
      until.getTime() > Date.now() ||
      until.getTime() - from.getTime() > 31 * 86400000;
    if (badRange) return fail("invalidPeriod");
    if (!form.target.trim()) return fail("targetRequired");
    if (sourceKind === "splunk" && (!selectedSource?.enabled || !selectedSource.credential_set)) {
      return fail("sourceRequired");
    }
    const isFile = sourceKind === "file";
    const scope = {
      target: form.target.trim(),
      path_prefix: form.pathPrefix.trim(),
      start: from.toISOString(),
      end: until.toISOString(),
    };
    return {
      title: form.title.trim(),
      question: form.question.trim(),
      scope,
      mapping,
      source_kind: sourceKind,
      file_label: form.fileLabel.trim(),
      files: isFile ? files.map(({ name, content }) => ({ name, content })) : [],
      source_id: isFile ? "0" : form.sourceId,
      expected_source_revision: isFile ? 0 : (selectedSource?.revision ?? 0),
      sourcetypes: isFile
        ? []
        : form.sourcetypes
            .split(/[,\n]/)
            .map((v) => v.trim())
            .filter(Boolean),
      coverage_confirmed: isFile && confirmations.coverage,
      target_scope_confirmed: isFile && confirmations.target,
      expected_evidence_version: data.evidence_version,
      expected_source_fingerprint: data.source_fingerprint,
    };
  };

  const handleError = async (caught: unknown) => {
    if (caught instanceof HttpError && caught.status === 409) {
      setPreview(null);
      await load();
      setError(t("conflict"));
    } else setError((caught as Error).message);
  };

  const readFiles = async (chosen: FileList | null) => {
    if (!chosen?.length) return;
    const additions = Array.from(chosen);
    if (additions.reduce((sum, f) => sum + f.size, totalBytes) > MAX_BYTES) return setError(t("tooLarge"));
    const names = new Set([...files.map((f) => f.name), ...additions.map((f) => f.name)]);
    if (names.size !== files.length + additions.length) return setError(t("duplicateFile"));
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
      setFiles((cur) => [...cur, ...loaded]);
      setPendingEvidence(true);
      resetConfirmations(true);
    } catch {
      setError(t("fileError"));
    } finally {
      setBusy(null);
    }
  };

  const previewQuery = async () => {
    if (busy || readOnly) return;
    setError("");
    const input = buildInput();
    if (!input) return;
    setBusy("preview");
    setPreview(null);
    try {
      setPreview({ key: previewKey, result: await investigationApi.preview(findingId, input) });
    } catch (caught) {
      await handleError(caught);
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    if (busy || readOnly) return;
    setError("");
    const input = buildInput();
    if (!input) return;
    if (sourceKind === "file" && (!files.length || !form.fileLabel.trim())) return setError(t("fileRequired"));
    if (sourceKind === "splunk" && !validPreview) return setError(t("previewRequired"));
    if (validPreview && sourceKind === "splunk") input.expected_source_revision = validPreview.source_revision;
    setBusy("create");
    try {
      const saved = await investigationApi.create(findingId, input);
      setRecord(saved);
      setPendingEvidence(false);
      toast.success(t("saved"));
      try {
        setData(await investigationApi.list(findingId));
      } catch {
        setError(t("historyRefreshError"));
      }
      scrollToResult();
    } catch (caught) {
      await handleError(caught);
    } finally {
      setBusy(null);
    }
  };

  const openRecord = async (id: string) => {
    setBusy("record");
    setError("");
    try {
      setRecord(await investigationApi.get(findingId, id));
      setPendingEvidence(false);
      scrollToResult();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const exportRecord = async () => {
    if (!record || exporting) return;
    setExporting(true);
    try {
      downloadSecurityJSON(
        await investigationApi.export(findingId, record.id),
        `liminwall-investigation-${record.id}.json`,
      );
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const changeMode = (next: "file" | "splunk") => {
    setSourceKind(next);
    setPreview(null);
    setPendingEvidence(true);
    resetConfirmations(true);
    setMapping((current) => investigationMappingForSource(current, sourceKind, next));
  };

  const selectSplunkSource = (id: string) => {
    const source = sources.find((item) => item.id === id);
    const types = Array.from(
      new Set([source?.config.audit_sourcetype, source?.config.alert_sourcetype].filter(Boolean)),
    ).join(", ");
    patchForm({ sourceId: id, sourcetypes: types });
    setPendingEvidence(true);
  };

  return (
    <div className="flex w-full flex-col gap-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              <FileSearchIcon className="size-5 text-[var(--tone-blue)]" aria-hidden="true" />
              {t("title")}
            </CardTitle>
            <CardDescription>{t("description")}</CardDescription>
          </div>
          <Button variant="outline" size="sm" disabled={!!busy} onClick={() => void load()}>
            <RefreshCwIcon
              className={busy === "load" ? "animate-spin motion-reduce:animate-none" : undefined}
              aria-hidden="true"
            />
            {t("refresh")}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="border-border bg-secondary text-foreground rounded-[6px] border border-l-2 border-l-[var(--tone-blue)] px-3 py-2 text-xs leading-relaxed">
            {ta("workflow")}
          </p>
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
          {!data && busy ? <Skeleton className="h-32 w-full" /> : null}
          {data ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium">{ta("initialGuidance")}</summary>
              <div className="mt-4">
                <PlanView plan={data.plan} />
              </div>
            </details>
          ) : null}
          {!record ? <p className="text-muted-foreground text-sm">{ta("prepareHint")}</p> : null}
        </CardContent>
      </Card>

      {data ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("newInvestigation")}</CardTitle>
            <CardDescription>{t("newDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <fieldset
              disabled={controlsDisabled}
              onChangeCapture={() => setPendingEvidence(true)}
              className="space-y-5 disabled:opacity-70"
            >
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`${fieldId}-title`}>{t("caseTitle")}</Label>
                  <Input
                    id={`${fieldId}-title`}
                    value={form.title}
                    onChange={(e) => patchForm({ title: e.target.value })}
                    maxLength={200}
                    placeholder={t("titlePlaceholder")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${fieldId}-mode`}>{t("source")}</Label>
                  <Select
                    value={sourceKind}
                    disabled={controlsDisabled}
                    onValueChange={(v) => changeMode(v as "file" | "splunk")}
                  >
                    <SelectTrigger id={`${fieldId}-mode`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="file">{t("fileSource")}</SelectItem>
                      <SelectItem value="splunk">{t("splunkSource")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor={`${fieldId}-question`}>{t("question")}</Label>
                <Textarea
                  id={`${fieldId}-question`}
                  value={form.question}
                  onChange={(e) => patchForm({ question: e.target.value })}
                  maxLength={4000}
                  rows={2}
                  placeholder={t("questionPlaceholder")}
                />
                <p className="text-muted-foreground text-xs">{t("questionHelp")}</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`${fieldId}-target`}>{t("target")}</Label>
                  <Input
                    id={`${fieldId}-target`}
                    list={`${fieldId}-targets`}
                    value={form.target}
                    onChange={(e) => {
                      patchForm({ target: e.target.value });
                      resetConfirmations(true);
                    }}
                    placeholder={t("targetPlaceholder")}
                  />
                  <datalist id={`${fieldId}-targets`}>
                    {data.targets.map((value) => (
                      <option key={value} value={value} />
                    ))}
                  </datalist>
                  <p className="text-muted-foreground text-xs">{t("targetHelp")}</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${fieldId}-path`}>{t("pathPrefix")}</Label>
                  <Input
                    id={`${fieldId}-path`}
                    value={form.pathPrefix}
                    onChange={(e) => {
                      patchForm({ pathPrefix: e.target.value });
                      resetConfirmations();
                    }}
                    placeholder="/ftp"
                  />
                  <p className="text-muted-foreground text-xs">{t("pathHelp")}</p>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {(["start", "end"] as const).map((key) => (
                  <div key={key} className="space-y-2">
                    <Label htmlFor={`${fieldId}-${key}`}>{t(key)}</Label>
                    <Input
                      id={`${fieldId}-${key}`}
                      type="datetime-local"
                      step="1"
                      className="tabular-nums"
                      value={form[key]}
                      onChange={(e) => {
                        patchForm({ [key]: e.target.value });
                        resetConfirmations();
                      }}
                    />
                  </div>
                ))}
              </div>
              <p className="text-muted-foreground text-xs">{t("timeHelp")}</p>

              {sourceKind === "file" ? (
                <div className="border-border bg-secondary space-y-4 rounded-[8px] border p-4">
                  <div className="space-y-2">
                    <Label htmlFor={`${fieldId}-label`}>{t("fileLabel")}</Label>
                    <Input
                      id={`${fieldId}-label`}
                      value={form.fileLabel}
                      onChange={(e) => patchForm({ fileLabel: e.target.value })}
                      maxLength={120}
                      placeholder={t("fileLabelPlaceholder")}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`${fieldId}-files`}>{t("files")}</Label>
                    <Input
                      id={`${fieldId}-files`}
                      type="file"
                      multiple
                      accept=".json,.jsonl,.ndjson,.csv,application/json,text/csv"
                      onChange={(e) => {
                        void readFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    <p className="text-muted-foreground font-mono text-xs leading-relaxed tabular-nums">
                      {t("fileLimits", { n: Math.ceil(totalBytes / 1024) })}
                    </p>
                  </div>
                  {files.length ? (
                    <div className="border-border bg-card divide-border divide-y rounded-[6px] border">
                      {files.map((file) => (
                        <div key={file.name} className="flex items-center justify-between gap-2 px-3 py-2">
                          <span className="min-w-0 truncate font-mono text-xs tabular-nums">
                            {file.name} <span className="text-muted-foreground">({fmtBytes(file.bytes)})</span>
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("removeFile", { name: file.name })}
                            onClick={() => {
                              setPendingEvidence(true);
                              setFiles((cur) => cur.filter((item) => item.name !== file.name));
                              resetConfirmations(true);
                            }}
                          >
                            <XIcon aria-hidden="true" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {(
                    [
                      ["coverage", "confirmCoverage"],
                      ["target", "confirmTarget"],
                    ] as const
                  ).map(([key, labelKey]) => (
                    <div key={key} className="flex items-start gap-2.5">
                      <Checkbox
                        id={`${fieldId}-${key}`}
                        className="mt-0.5"
                        checked={confirmations[key]}
                        disabled={controlsDisabled}
                        onCheckedChange={(v) => {
                          setConfirmations((cur) => ({ ...cur, [key]: v === true }));
                          setPendingEvidence(true);
                        }}
                      />
                      <Label htmlFor={`${fieldId}-${key}`} className="text-sm leading-relaxed font-normal">
                        {t(labelKey)}
                      </Label>
                    </div>
                  ))}
                  <p className="text-muted-foreground text-xs leading-relaxed">{t("attestationHelp")}</p>
                </div>
              ) : (
                <div className="border-border bg-secondary space-y-4 rounded-[8px] border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor={`${fieldId}-splunk`}>{t("splunkConnection")}</Label>
                    <Link
                      href="/function/purple/sources/"
                      className="inline-flex items-center gap-1 text-xs underline underline-offset-2"
                    >
                      {t("manageSources")}
                      <ArrowUpRightIcon className="size-3" aria-hidden="true" />
                    </Link>
                  </div>
                  {sourceError ? (
                    <Alert variant="destructive">
                      <AlertDescription>{sourceError}</AlertDescription>
                    </Alert>
                  ) : null}
                  <Select
                    value={form.sourceId || undefined}
                    disabled={controlsDisabled || sources.length === 0}
                    onValueChange={selectSplunkSource}
                  >
                    <SelectTrigger id={`${fieldId}-splunk`} className="w-full">
                      <SelectValue placeholder={t("chooseSource")} />
                    </SelectTrigger>
                    <SelectContent>
                      {sources.map((source) => (
                        <SelectItem
                          key={source.id}
                          value={source.id}
                          disabled={!source.enabled || !source.credential_set}
                        >
                          {source.name}
                          {!source.enabled || !source.credential_set ? ` · ${t("unavailableSource")}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!sources.length ? <p className="text-muted-foreground text-sm">{t("noSources")}</p> : null}
                  <div className="space-y-2">
                    <Label htmlFor={`${fieldId}-sourcetypes`}>{t("sourcetypes")}</Label>
                    <Input
                      id={`${fieldId}-sourcetypes`}
                      value={form.sourcetypes}
                      onChange={(e) => patchForm({ sourcetypes: e.target.value })}
                    />
                    <p className="text-muted-foreground text-xs">{t("sourcetypesHelp")}</p>
                  </div>
                  <p className="text-muted-foreground text-xs leading-relaxed">{t("splunkHelp")}</p>
                  <p className="text-sm leading-relaxed">{t("splunkTargetMappingHelp", { field: mapping.target })}</p>
                </div>
              )}

              <InvestigationMappingDetails
                fieldId={fieldId}
                mapping={mapping}
                onChange={(key, value) => {
                  setMapping((cur) => ({ ...cur, [key]: value }));
                  resetConfirmations(true);
                }}
              />

              {sourceKind === "splunk" ? (
                <div className="space-y-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void previewQuery()}
                    disabled={!selectedSource?.enabled || !selectedSource.credential_set}
                  >
                    {busy === "preview" ? <Spinner aria-hidden="true" /> : <SearchIcon aria-hidden="true" />}
                    {t("preview")}
                  </Button>
                  {validPreview ? (
                    <div className="border-border bg-card space-y-2 rounded-[8px] border border-l-2 border-l-[var(--tone-blue)] p-4">
                      <p className="text-xs font-medium">{t("previewReady")}</p>
                      <pre className="border-border bg-secondary overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                        {validPreview.query}
                      </pre>
                      <p className="text-muted-foreground font-mono text-xs tabular-nums">
                        {t("previewHelp", { revision: validPreview.source_revision })}
                      </p>
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-xs">{t("previewRequired")}</p>
                  )}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant={prepareIsPrimary ? "default" : "outline"}
                  onClick={() => void create()}
                  disabled={sourceKind === "file" ? !files.length || !form.fileLabel.trim() : !validPreview}
                >
                  {busy === "create" ? <Spinner aria-hidden="true" /> : <UploadIcon aria-hidden="true" />}
                  {t(sourceKind === "file" ? "analyzeFile" : "analyzeSplunk")}
                </Button>
                <p className="text-muted-foreground text-xs">{t("privacy")}</p>
              </div>
            </fieldset>
            {busy === "create" ? (
              <p role="status" className="text-muted-foreground mt-4 flex items-center gap-2 text-sm">
                <Spinner aria-hidden="true" />
                {t(sourceKind === "splunk" ? "searching" : "analyzing")}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {record ? (
        <div ref={resultRef} className="scroll-mt-28 space-y-3">
          <InvestigationEvidenceNotice record={record} />
          <FindingInvestigationAgentPanel
            key={`agent-${record.id}`}
            findingId={findingId}
            record={record}
            readOnly={readOnly}
            pendingEvidence={pendingEvidence}
            isPrimaryAction={!prepareIsPrimary}
          />
          <InvestigationResult
            key={record.id}
            record={record}
            exporting={exporting}
            onExport={() => void exportRecord()}
          />
          <div className="border-border bg-card flex flex-wrap items-center gap-3 rounded-[8px] border p-4">
            <Button variant="outline" onClick={onOpenDefense}>
              {t("openDefense")}
              <ArrowUpRightIcon aria-hidden="true" />
            </Button>
            <p className="text-muted-foreground text-xs">{t("defenseHelp")}</p>
          </div>
        </div>
      ) : null}

      {data ? (
        <InvestigationHistoryCard
          data={data}
          activeId={record?.id}
          disabled={!!busy}
          onOpen={(id) => void openRecord(id)}
        />
      ) : null}
    </div>
  );
}
