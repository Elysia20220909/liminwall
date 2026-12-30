"use client";

import * as React from "react";

import Link from "next/link";

import { ArrowUpRightIcon, SearchIcon, UploadIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import {
  DETECTION_PRESET_OPTIONS,
  type DetectionPreset,
  fromDetectionPresetSelectValue,
  toDetectionPresetSelectValue,
} from "@/lib/defensive-preset";
import type { InvestigationMapping, InvestigationPreview } from "@/lib/investigation-api";
import type { SecuritySource } from "@/lib/security-api";

export type LoadedFile = { name: string; content: string; bytes: number };

export function DefensiveCaseForm({
  busy,
  hasCases,
  sourceKind,
  onChangeMode,
  detectionPreset,
  onChangeDetectionPreset,
  sourceId,
  onSelectSource,
  sources,
  selectedSource,
  sourceError,
  sourcetypes,
  setSourcetypes,
  title,
  setTitle,
  question,
  setQuestion,
  target,
  onChangeTarget,
  pathPrefix,
  onChangePathPrefix,
  start,
  onChangeStart,
  end,
  onChangeEnd,
  mapping,
  onChangeMapping,
  fileLabel,
  setFileLabel,
  files,
  totalBytes,
  onReadFiles,
  onRemoveFile,
  coverageConfirmed,
  onChangeCoverageConfirmed,
  targetScopeConfirmed,
  onChangeTargetScopeConfirmed,
  validPreview,
  onPreviewQuery,
  onCreate,
  onClose,
  onMarkPending,
}: {
  busy: "load" | "read" | "preview" | "create" | "record" | null;
  hasCases: boolean;
  sourceKind: "file" | "splunk";
  onChangeMode: (next: "file" | "splunk") => void;
  detectionPreset: DetectionPreset;
  onChangeDetectionPreset: (next: DetectionPreset) => void;
  sourceId: string;
  onSelectSource: (id: string) => void;
  sources: SecuritySource[];
  selectedSource: SecuritySource | undefined;
  sourceError: string;
  sourcetypes: string;
  setSourcetypes: (value: string) => void;
  title: string;
  setTitle: (value: string) => void;
  question: string;
  setQuestion: (value: string) => void;
  target: string;
  onChangeTarget: (value: string) => void;
  pathPrefix: string;
  onChangePathPrefix: (value: string) => void;
  start: string;
  onChangeStart: (value: string) => void;
  end: string;
  onChangeEnd: (value: string) => void;
  mapping: InvestigationMapping;
  onChangeMapping: (key: keyof InvestigationMapping, value: string) => void;
  fileLabel: string;
  setFileLabel: (value: string) => void;
  files: LoadedFile[];
  totalBytes: number;
  onReadFiles: (chosen: FileList | null) => Promise<void>;
  onRemoveFile: (name: string) => void;
  coverageConfirmed: boolean;
  onChangeCoverageConfirmed: (checked: boolean) => void;
  targetScopeConfirmed: boolean;
  onChangeTargetScopeConfirmed: (checked: boolean) => void;
  validPreview: InvestigationPreview | null;
  onPreviewQuery: () => Promise<void>;
  onCreate: () => Promise<void>;
  onClose: () => void;
  onMarkPending: () => void;
}) {
  const t = useTranslations("investigation");
  const ta = useTranslations("Aegis");
  const fieldId = React.useId();

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <UploadIcon className="size-4 shrink-0 text-[var(--accent-brand)]" aria-hidden="true" />
            {ta("defensive.prepareTitle")}
          </CardTitle>
          <CardDescription>{ta("defensive.prepareHelp")}</CardDescription>
        </div>
        {hasCases ? (
          <Button size="icon" variant="ghost" onClick={onClose} aria-label={ta("close")}>
            <XIcon aria-hidden="true" />
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        <fieldset disabled={!!busy} onChangeCapture={onMarkPending} className="min-w-0 space-y-5 disabled:opacity-70">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${fieldId}-title`}>{t("caseTitle")}</Label>
              <Input
                id={`${fieldId}-title`}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={200}
                placeholder={t("titlePlaceholder")}
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${fieldId}-mode`}>{t("source")}</Label>
              <Select
                value={sourceKind}
                disabled={!!busy}
                onValueChange={(value) => onChangeMode(value as "file" | "splunk")}
              >
                <SelectTrigger id={`${fieldId}-mode`} className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="file">{t("fileSource")}</SelectItem>
                  <SelectItem value="splunk">{t("splunkSource")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="min-w-0 space-y-2">
            <Label htmlFor={`${fieldId}-preset`}>{t("detectionPreset")}</Label>
            <Select
              value={toDetectionPresetSelectValue(detectionPreset)}
              disabled={!!busy}
              onValueChange={(value) => onChangeDetectionPreset(fromDetectionPresetSelectValue(value))}
            >
              <SelectTrigger id={`${fieldId}-preset`} className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DETECTION_PRESET_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`detectionPresetOptions.${option}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-2">
            <Label htmlFor={`${fieldId}-question`}>{t("question")}</Label>
            <Textarea
              id={`${fieldId}-question`}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={4000}
              rows={2}
              placeholder={t("questionPlaceholder")}
            />
            <p className="text-muted-foreground text-xs">{t("questionHelp")}</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${fieldId}-target`}>{t("target")}</Label>
              <Input
                id={`${fieldId}-target`}
                value={target}
                onChange={(event) => onChangeTarget(event.target.value)}
                placeholder={t("targetPlaceholder")}
              />
              <p className="text-muted-foreground text-xs">{t("targetHelp")}</p>
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${fieldId}-path`}>{t("pathPrefix")}</Label>
              <Input
                id={`${fieldId}-path`}
                value={pathPrefix}
                onChange={(event) => onChangePathPrefix(event.target.value)}
                placeholder="/ftp"
              />
              <p className="text-muted-foreground text-xs">{t("pathHelp")}</p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${fieldId}-start`}>{t("start")}</Label>
              <Input
                id={`${fieldId}-start`}
                type="datetime-local"
                step="1"
                value={start}
                onChange={(event) => onChangeStart(event.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${fieldId}-end`}>{t("end")}</Label>
              <Input
                id={`${fieldId}-end`}
                type="datetime-local"
                step="1"
                value={end}
                onChange={(event) => onChangeEnd(event.target.value)}
                className="font-mono tabular-nums"
              />
            </div>
          </div>
          <p className="text-muted-foreground text-xs">{t("timeHelp")}</p>

          {sourceKind === "file" ? (
            <div className="min-w-0 space-y-4 rounded-[8px] border p-4">
              <div className="space-y-2">
                <Label htmlFor={`${fieldId}-label`}>{t("fileLabel")}</Label>
                <Input
                  id={`${fieldId}-label`}
                  value={fileLabel}
                  onChange={(event) => setFileLabel(event.target.value)}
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
                  onChange={(event) => {
                    void onReadFiles(event.target.files);
                    event.target.value = "";
                  }}
                />
                <p className="text-muted-foreground text-xs leading-relaxed tabular-nums">
                  {t("fileLimits", { n: Math.ceil(totalBytes / 1024) })}
                </p>
              </div>
              {files.length ? (
                <div className="space-y-2">
                  {files.map((file) => (
                    <div
                      key={file.name}
                      className="border-border bg-secondary flex min-w-0 items-center justify-between gap-2 rounded-[6px] border px-3 py-2"
                    >
                      <span className="min-w-0 text-sm [overflow-wrap:anywhere]">
                        {file.name}{" "}
                        <span className="text-muted-foreground font-mono text-xs tabular-nums">
                          ({Math.ceil(file.bytes / 1024)} KiB)
                        </span>
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t("removeFile", { name: file.name })}
                        onClick={() => onRemoveFile(file.name)}
                      >
                        <XIcon aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="flex items-start gap-2.5">
                <Checkbox
                  id={`${fieldId}-coverage`}
                  className="mt-0.5"
                  checked={coverageConfirmed}
                  disabled={!!busy}
                  onCheckedChange={(checked) => onChangeCoverageConfirmed(checked === true)}
                />
                <Label htmlFor={`${fieldId}-coverage`} className="text-sm leading-relaxed font-normal">
                  {t("confirmCoverage")}
                </Label>
              </div>
              <div className="flex items-start gap-2.5">
                <Checkbox
                  id={`${fieldId}-target-scope`}
                  className="mt-0.5"
                  checked={targetScopeConfirmed}
                  disabled={!!busy}
                  onCheckedChange={(checked) => onChangeTargetScopeConfirmed(checked === true)}
                />
                <Label htmlFor={`${fieldId}-target-scope`} className="text-sm leading-relaxed font-normal">
                  {t("confirmTarget")}
                </Label>
              </div>
              <p className="text-muted-foreground text-xs leading-relaxed">{t("attestationHelp")}</p>
            </div>
          ) : (
            <div className="min-w-0 space-y-4 rounded-[8px] border p-4">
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
                  <AlertDescription className="[overflow-wrap:anywhere]">{sourceError}</AlertDescription>
                </Alert>
              ) : null}
              <Select value={sourceId || undefined} disabled={!!busy} onValueChange={onSelectSource}>
                <SelectTrigger id={`${fieldId}-splunk`} className="h-9 w-full">
                  <SelectValue placeholder={t("chooseSource")} />
                </SelectTrigger>
                <SelectContent>
                  {sources.map((source) => (
                    <SelectItem key={source.id} value={source.id} disabled={!source.enabled || !source.credential_set}>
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
                  value={sourcetypes}
                  onChange={(event) => setSourcetypes(event.target.value)}
                />
                <p className="text-muted-foreground text-xs">{t("sourcetypesHelp")}</p>
              </div>
              <p className="text-muted-foreground text-xs leading-relaxed">{t("splunkHelp")}</p>
              <p className="text-sm leading-relaxed [overflow-wrap:anywhere]">
                {t("splunkTargetMappingHelp", { field: mapping.target })}
              </p>
            </div>
          )}

          <details className="min-w-0 rounded-[8px] border p-4">
            <summary className="cursor-pointer text-sm font-medium">{t("mapping")}</summary>
            <p className="text-muted-foreground mt-3 text-xs leading-relaxed">{t("mappingHelp")}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(Object.keys(mapping) as (keyof InvestigationMapping)[]).map((key) => (
                <div key={key} className="min-w-0 space-y-1.5">
                  <Label htmlFor={`${fieldId}-map-${key}`}>{t(`fields.${key}`)}</Label>
                  <Input
                    id={`${fieldId}-map-${key}`}
                    value={mapping[key]}
                    onChange={(event) => onChangeMapping(key, event.target.value)}
                    maxLength={128}
                  />
                </div>
              ))}
            </div>
            <p className="text-muted-foreground mt-3 text-xs leading-relaxed">{t("actionHelp")}</p>
          </details>

          {sourceKind === "splunk" ? (
            <div className="min-w-0 space-y-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => void onPreviewQuery()}
                disabled={!selectedSource?.enabled || !selectedSource.credential_set}
              >
                {busy === "preview" ? <Spinner /> : <SearchIcon aria-hidden="true" />}
                {t("preview")}
              </Button>
              {validPreview ? (
                <div className="border-input bg-card space-y-2 rounded-[8px] border border-l-2 border-l-[var(--accent-brand)] p-4">
                  <p className="text-xs font-medium">{t("previewReady")}</p>
                  <pre className="bg-secondary overflow-auto rounded-[6px] p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                    {validPreview.query}
                  </pre>
                  <p className="text-muted-foreground text-xs tabular-nums">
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
              onClick={() => void onCreate()}
              disabled={sourceKind === "file" ? !files.length || !fileLabel.trim() : !validPreview}
            >
              {busy === "create" ? <Spinner /> : <UploadIcon aria-hidden="true" />}
              {t(sourceKind === "file" ? "analyzeFile" : "analyzeSplunk")}
            </Button>
            <p className="text-muted-foreground text-xs">{t("privacy")}</p>
          </div>
        </fieldset>
        {busy === "create" ? (
          <p role="status" className="text-muted-foreground mt-4 flex items-center gap-2 text-sm">
            <Spinner />
            {t(sourceKind === "splunk" ? "searching" : "analyzing")}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
