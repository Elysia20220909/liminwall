"use client";

import type * as React from "react";

import { DownloadIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { Finding } from "@/lib/types";
import { cn } from "@/lib/utils";

export type FindingsExportScope = "filtered" | "all" | "selected";
export type FindingsExportFormat = "md-single" | "md-zip" | "csv" | "json";

export function FindingsDialogs({
  deepenFinding,
  setDeepenFinding,
  deepenDescription,
  setDeepenDescription,
  deepening,
  submitDeepen,
  exportOpen,
  setExportOpen,
  exportScope,
  setExportScope,
  exportFormat,
  setExportFormat,
  filteredTotal,
  selectedIds,
  exporting,
  doExport,
}: {
  deepenFinding: Finding | null;
  setDeepenFinding: React.Dispatch<React.SetStateAction<Finding | null>>;
  deepenDescription: string;
  setDeepenDescription: React.Dispatch<React.SetStateAction<string>>;
  deepening: boolean;
  submitDeepen: () => void;
  exportOpen: boolean;
  setExportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  exportScope: FindingsExportScope;
  setExportScope: React.Dispatch<React.SetStateAction<FindingsExportScope>>;
  exportFormat: FindingsExportFormat;
  setExportFormat: React.Dispatch<React.SetStateAction<FindingsExportFormat>>;
  filteredTotal: number;
  selectedIds: Set<string>;
  exporting: boolean;
  doExport: () => void;
}) {
  const t = useTranslations("findings");
  return (
    <>
      <Dialog
        open={deepenFinding !== null}
        onOpenChange={(open) => {
          if (open || deepening) return;
          setDeepenFinding(null);
          setDeepenDescription("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("deepen.title")}</DialogTitle>
            <DialogDescription className="[overflow-wrap:anywhere]">
              {t("deepen.description", {
                id: deepenFinding?.task_id ?? "",
                name:
                  (deepenFinding?.name ?? "") ||
                  (deepenFinding?.vulnclass ?? "") ||
                  (deepenFinding?.summary ?? "") ||
                  "",
              })}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="finding-deepen-description">{t("deepen.label")}</FieldLabel>
              <Textarea
                id="finding-deepen-description"
                value={deepenDescription}
                onChange={(event) => setDeepenDescription(event.target.value)}
                maxLength={4000}
                placeholder={t("deepen.placeholder")}
                disabled={deepening}
              />
              <FieldDescription className="flex justify-between gap-3">
                <span>{t("deepen.hint")}</span>
                <span className="shrink-0 font-mono tabular-nums">{deepenDescription.length} / 4000</span>
              </FieldDescription>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setDeepenFinding(null);
                setDeepenDescription("");
              }}
              disabled={deepening}
            >
              {t("common.cancel")}
            </Button>
            <Button onClick={submitDeepen} disabled={deepening || !deepenDescription.trim()}>
              {deepening && <Spinner data-icon="inline-start" aria-hidden="true" />}
              {t("deepen.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("exportDialog.title")}</DialogTitle>
            <DialogDescription>{t("exportDialog.description")}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-5 py-1">
            <div className="flex flex-col gap-2">
              <span className="text-muted-foreground text-xs">{t("exportDialog.scopeLabel")}</span>
              <RadioGroup value={exportScope} onValueChange={(v) => setExportScope(v as typeof exportScope)}>
                <label htmlFor="export-scope-filtered" className="flex items-center gap-2 text-sm tabular-nums">
                  <RadioGroupItem id="export-scope-filtered" value="filtered" />{" "}
                  {t("exportDialog.scopeFiltered", { count: filteredTotal })}
                </label>
                <label htmlFor="export-scope-all" className="flex items-center gap-2 text-sm">
                  <RadioGroupItem id="export-scope-all" value="all" /> {t("exportDialog.scopeAll")}
                </label>
                <label
                  htmlFor="export-scope-selected"
                  className={cn(
                    "flex items-center gap-2 text-sm tabular-nums",
                    selectedIds.size === 0 && "text-muted-foreground",
                  )}
                >
                  <RadioGroupItem id="export-scope-selected" value="selected" disabled={selectedIds.size === 0} />
                  {t("exportDialog.scopeSelected", { count: selectedIds.size })}
                </label>
              </RadioGroup>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-muted-foreground text-xs">{t("exportDialog.formatLabel")}</span>
              <RadioGroup value={exportFormat} onValueChange={(v) => setExportFormat(v as typeof exportFormat)}>
                <label htmlFor="export-format-md-single" className="flex items-center gap-2 text-sm">
                  <RadioGroupItem id="export-format-md-single" value="md-single" /> {t("exportDialog.formatMdSingle")}
                </label>
                <label htmlFor="export-format-md-zip" className="flex items-center gap-2 text-sm">
                  <RadioGroupItem id="export-format-md-zip" value="md-zip" /> {t("exportDialog.formatMdZip")}
                </label>
                <label htmlFor="export-format-csv" className="flex items-center gap-2 text-sm">
                  <RadioGroupItem id="export-format-csv" value="csv" /> {t("exportDialog.formatCsv")}
                </label>
                <label htmlFor="export-format-json" className="flex items-center gap-2 text-sm">
                  <RadioGroupItem id="export-format-json" value="json" /> {t("exportDialog.formatJson")}
                </label>
              </RadioGroup>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setExportOpen(false)} disabled={exporting}>
              {t("common.cancel")}
            </Button>
            <Button onClick={doExport} disabled={exporting || (exportScope === "selected" && selectedIds.size === 0)}>
              <DownloadIcon aria-hidden="true" /> {exporting ? t("exportDialog.exporting") : t("exportDialog.submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
