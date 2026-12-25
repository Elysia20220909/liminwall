"use client";

import * as React from "react";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { api } from "@/lib/api";
import type { FindingStatus, Severity } from "@/lib/types";

import type { FindingsExportFormat, FindingsExportScope } from "./findings-dialogs";

export function useFindingsSelectionAndExport(filters: {
  severity: "all" | Severity;
  status: "all" | FindingStatus;
  vulnclass: string;
  task: string;
  query: string;
  sort: "severity" | "time";
}) {
  const t = useTranslations("findings");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());
  const [exportOpen, setExportOpen] = React.useState(false);
  const [exportScope, setExportScope] = React.useState<FindingsExportScope>("filtered");
  const [exportFormat, setExportFormat] = React.useState<FindingsExportFormat>("md-single");
  const [exporting, setExporting] = React.useState(false);

  const toggleSelected = React.useCallback((id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const toggleSelectedPage = React.useCallback((ids: string[], checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  function openExport() {
    setExportScope(selectedIds.size > 0 ? "selected" : "filtered");
    setExportOpen(true);
  }

  async function doExport() {
    setExporting(true);
    try {
      await api.exportFindings({
        format: exportFormat,
        scope: exportScope,
        filters,
        ids: [...selectedIds],
      });
      setExportOpen(false);
      toast.success(t("toast.exportStarted"));
    } catch (e) {
      toast.error(t("toast.exportFailed", { error: (e as Error).message }));
    } finally {
      setExporting(false);
    }
  }

  return {
    selectedIds,
    setSelectedIds,
    exportOpen,
    setExportOpen,
    exportScope,
    setExportScope,
    exportFormat,
    setExportFormat,
    exporting,
    toggleSelected,
    toggleSelectedPage,
    openExport,
    doExport,
  };
}
