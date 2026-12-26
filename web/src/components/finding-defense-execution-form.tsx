"use client";

import { PlayIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { fmtDateTime } from "@/lib/format";
import type { FindingDefense } from "@/lib/purple-api";
import type { DefenseExecution, DefenseFileConfig, SecuritySource } from "@/lib/security-api";

import { executionSourceKind } from "./finding-defense-execution-views";

export const DEFAULT_FILE_CONFIG: DefenseFileConfig = {
  label: "",
  timestamp_field: "timestamp",
  correlation_field: "liminwall_verification_id",
  action_field: "action",
  event_id_field: "id",
};

const FILE_MAPPING_FIELDS = ["timestamp_field", "correlation_field", "action_field", "event_id_field"] as const;
const NO_BASELINE = "__none__";

export interface FindingDefenseExecutionFormProps {
  fieldId: string;
  data: FindingDefense;
  dirty: boolean;
  disabled: boolean;
  starting: boolean;
  primaryAction: boolean;
  sourceKind: "file" | "splunk";
  onChangeSourceKind: (next: "file" | "splunk") => void;
  fileConfig: DefenseFileConfig;
  onChangeFileConfig: (next: DefenseFileConfig) => void;
  readySources: SecuritySource[];
  sourceId: string;
  onChangeSourceId: (next: string) => void;
  sourceReady: boolean;
  executions: DefenseExecution[] | null;
  baselineId: string;
  onChangeBaselineId: (next: string) => void;
  remediation: string;
  onChangeRemediation: (next: string) => void;
  notes: string;
  onChangeNotes: (next: string) => void;
  onSubmit: () => void;
}

export function FindingDefenseExecutionForm({
  fieldId,
  data,
  dirty,
  disabled,
  starting,
  primaryAction,
  sourceKind,
  onChangeSourceKind,
  fileConfig,
  onChangeFileConfig,
  readySources,
  sourceId,
  onChangeSourceId,
  sourceReady,
  executions,
  baselineId,
  onChangeBaselineId,
  remediation,
  onChangeRemediation,
  notes,
  onChangeNotes,
  onSubmit,
}: FindingDefenseExecutionFormProps) {
  const t = useTranslations("purple.execution");
  const tp = useTranslations("purple");
  const tu = useTranslations("purple.upload");

  const comparableBaselines =
    executions?.filter(
      (execution) =>
        execution.retest.status === "completed" &&
        execution.assessments.length > 0 &&
        executionSourceKind(execution) === sourceKind,
    ) ?? [];

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <fieldset className="flex flex-col gap-4" disabled={disabled}>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${fieldId}-kind`}>{tu("sourceKind")}</Label>
          <Select
            value={sourceKind}
            disabled={disabled}
            onValueChange={(value) => onChangeSourceKind(value as "file" | "splunk")}
          >
            <SelectTrigger id={`${fieldId}-kind`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="file">{tu("fileMode")}</SelectItem>
              <SelectItem value="splunk">{tu("splunkMode")}</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-muted-foreground text-xs">
            {sourceKind === "file" ? tu("fileModeHelp") : tu("splunkModeHelp")}
          </p>
        </div>

        {sourceKind === "file" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${fieldId}-file-label`}>{tu("label")}</Label>
              <Input
                id={`${fieldId}-file-label`}
                required
                maxLength={120}
                placeholder={tu("labelPlaceholder")}
                value={fileConfig.label}
                onChange={(event) => onChangeFileConfig({ ...fileConfig, label: event.target.value })}
              />
            </div>
            <details className="border-border bg-secondary rounded-[8px] border p-3">
              <summary className="cursor-pointer text-sm font-medium">{tu("advancedMapping")}</summary>
              <p className="text-muted-foreground mt-3 text-xs">{tu("mappingHelp")}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {FILE_MAPPING_FIELDS.map((key) => (
                  <div key={key} className="flex flex-col gap-2">
                    <Label htmlFor={`${fieldId}-${key}`}>{tu(key)}</Label>
                    <Input
                      id={`${fieldId}-${key}`}
                      required
                      maxLength={128}
                      value={fileConfig[key]}
                      onChange={(event) => onChangeFileConfig({ ...fileConfig, [key]: event.target.value })}
                    />
                    <p className="text-muted-foreground text-xs">{tu(`${key}_help`)}</p>
                  </div>
                ))}
              </div>
              <p className="text-muted-foreground mt-3 text-xs">{tu("formatExampleHelp")}</p>
              <pre className="border-border bg-card mt-2 overflow-x-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                {
                  '{"timestamp":"<ISO8601>","liminwall_verification_id":"<execution UUID>","action":"<blocked|allowed>","id":"<event ID>"}'
                }
              </pre>
            </details>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          {sourceKind === "splunk" ? (
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${fieldId}-source`}>{t("source")}</Label>
              <Select
                value={sourceId || undefined}
                disabled={disabled || readySources.length === 0}
                onValueChange={onChangeSourceId}
              >
                <SelectTrigger id={`${fieldId}-source`} className="w-full">
                  <SelectValue placeholder={t("chooseSource")} />
                </SelectTrigger>
                <SelectContent>
                  {readySources.map((source) => (
                    <SelectItem key={source.id} value={source.id}>
                      {source.name} · v{source.revision}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <Label htmlFor={`${fieldId}-baseline`}>{t("baselineChoice")}</Label>
            <Select
              value={baselineId || NO_BASELINE}
              disabled={disabled}
              onValueChange={(value) => onChangeBaselineId(value === NO_BASELINE ? "" : value)}
            >
              <SelectTrigger id={`${fieldId}-baseline`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_BASELINE}>{t("noBaseline")}</SelectItem>
                {comparableBaselines.map((execution) => (
                  <SelectItem key={execution.id} value={execution.id}>
                    #{execution.id} · {fmtDateTime(execution.created_at)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {baselineId ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${fieldId}-remediation`}>{t("remediation")}</Label>
            <Textarea
              id={`${fieldId}-remediation`}
              required
              rows={3}
              maxLength={8000}
              value={remediation}
              onChange={(event) => onChangeRemediation(event.target.value)}
            />
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${fieldId}-notes`}>{tp("notes")}</Label>
          <Textarea
            id={`${fieldId}-notes`}
            rows={2}
            maxLength={4000}
            value={notes}
            onChange={(event) => onChangeNotes(event.target.value)}
          />
        </div>

        <Button
          type="submit"
          variant={primaryAction ? "default" : "outline"}
          className="self-start"
          disabled={!data.plan || dirty || !sourceReady || (baselineId !== "" && !remediation.trim())}
        >
          {starting ? <Spinner aria-hidden="true" /> : <PlayIcon aria-hidden="true" />}
          {t("start")}
        </Button>
      </fieldset>
    </form>
  );
}
