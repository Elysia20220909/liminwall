"use client";

import * as React from "react";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { api } from "@/lib/api";
import type { Finding, FindingStats, FindingStatus } from "@/lib/types";

import type { FlatFindingsState } from "./findings-helpers";
import { type FindingEdit, type FindingReport, findingRowKey, isSameFinding } from "./findings-table";

export function useFindingsMutations({
  status,
  expanded,
  setExpanded,
  setFindings,
  setSelectedIds,
  setTotal,
  setFlat,
  setStats,
  refreshAfterMutation,
}: {
  status: "all" | FindingStatus;
  expanded: string | null;
  setExpanded: React.Dispatch<React.SetStateAction<string | null>>;
  setFindings: (update: (current: Finding[]) => Finding[]) => void;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setTotal: React.Dispatch<React.SetStateAction<number>>;
  setFlat: React.Dispatch<React.SetStateAction<FlatFindingsState>>;
  setStats: React.Dispatch<React.SetStateAction<FindingStats>>;
  refreshAfterMutation: (finding: Finding, removed?: boolean) => void;
}) {
  const t = useTranslations("findings");
  const tStatus = useTranslations("status");
  const [reports, setReports] = React.useState<Record<string, FindingReport>>({});
  const [edit, setEdit] = React.useState<FindingEdit | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deepenFinding, setDeepenFinding] = React.useState<Finding | null>(null);
  const [deepenDescription, setDeepenDescription] = React.useState("");
  const [deepening, setDeepening] = React.useState(false);

  const refreshStatsQuietly = React.useCallback(() => {
    api
      .findingStats()
      .then(setStats)
      .catch(() => {
        // Keep the local mutation even if the aggregate refresh fails.
      });
  }, [setStats]);

  const updateStatus = React.useCallback(
    async (f: Finding, next: FindingStatus) => {
      if (!f.finding_id || next === f.status) return;
      const prev = f.status;
      setFindings((cur) => cur.map((x) => (isSameFinding(x, f) ? { ...x, status: next } : x)));
      try {
        await api.setFindingStatus(f.finding_id, next);
        toast.success(t("toast.marked", { label: tStatus(`finding.${next}`) }));
        refreshStatsQuietly();
        if (status !== "all" && next !== status) {
          setFindings((cur) => cur.filter((x) => !isSameFinding(x, f)));
          setTotal((current) => Math.max(0, current - 1));
          setFlat((cur) => ({ ...cur, total: Math.max(0, cur.total - 1) }));
        }
        refreshAfterMutation(f);
      } catch (e) {
        setFindings((cur) => cur.map((x) => (isSameFinding(x, f) ? { ...x, status: prev } : x)));
        toast.error(t("toast.updateFailed", { error: (e as Error).message }));
      }
    },
    [refreshAfterMutation, refreshStatsQuietly, setFindings, setFlat, setTotal, status, t, tStatus],
  );

  const toggleRow = React.useCallback(
    (f: Finding) => {
      const key = findingRowKey(f);
      const willOpen = expanded !== key;
      setExpanded(willOpen ? key : null);
      if (!willOpen) {
        setEdit(null);
        return;
      }
      setEdit({ name: f.name ?? "", vulnclass: f.vulnclass, severity: f.severity });
      if (!f.finding_id || reports[key]) return;
      const fid = f.finding_id;
      setReports((r) => ({ ...r, [key]: { status: "loading", text: "" } }));
      api
        .getFinding(fid)
        .then((full) => setReports((r) => ({ ...r, [key]: { status: "done", text: full.report ?? "" } })))
        .catch(() => setReports((r) => ({ ...r, [key]: { status: "error", text: "" } })));
    },
    [expanded, reports, setExpanded],
  );

  const saveEdit = React.useCallback(
    async (f: Finding) => {
      if (!f.finding_id || !edit) return;
      setSaving(true);
      try {
        const updated = await api.updateFinding(f.finding_id, {
          name: edit.name.trim(),
          vulnclass: edit.vulnclass.trim(),
          severity: edit.severity,
        });
        setFindings((cur) =>
          cur.map((x) =>
            isSameFinding(x, f)
              ? { ...x, name: updated.name, vulnclass: updated.vulnclass, severity: updated.severity }
              : x,
          ),
        );
        toast.success(t("toast.saved"));
        refreshStatsQuietly();
        refreshAfterMutation(f);
      } catch (e) {
        toast.error(t("toast.saveFailed", { error: (e as Error).message }));
      } finally {
        setSaving(false);
      }
    },
    [edit, refreshAfterMutation, refreshStatsQuietly, setFindings, t],
  );

  const deleteFinding = React.useCallback(
    async (f: Finding) => {
      if (!f.finding_id) return;
      try {
        await api.deleteFinding(f.finding_id);
        setFindings((cur) => cur.filter((x) => !isSameFinding(x, f)));
        setSelectedIds((current) => {
          const next = new Set(current);
          next.delete(f.finding_id as string);
          return next;
        });
        setTotal((current) => Math.max(0, current - 1));
        setFlat((cur) => ({ ...cur, total: Math.max(0, cur.total - 1) }));
        const rowKey = findingRowKey(f);
        setExpanded((cur) => (cur === rowKey ? null : cur));
        toast.success(t("toast.deleted"));
        refreshStatsQuietly();
        refreshAfterMutation(f, true);
      } catch (e) {
        toast.error(t("toast.deleteFailed", { error: (e as Error).message }));
      }
    },
    [refreshAfterMutation, refreshStatsQuietly, setExpanded, setFindings, setFlat, setSelectedIds, setTotal, t],
  );

  const openDeepen = React.useCallback((f: Finding) => {
    setDeepenFinding(f);
    setDeepenDescription("");
  }, []);

  const submitDeepen = React.useCallback(async () => {
    if (!deepenFinding?.finding_id || !deepenDescription.trim() || deepening) return;
    setDeepening(true);
    try {
      const result = await api.deepenFinding(deepenFinding.finding_id, deepenDescription.trim());
      toast.success(
        result.queued
          ? t("toast.deepenQueued", { id: result.intent_id })
          : t("toast.deepenCreated", { id: result.intent_id }),
      );
      refreshAfterMutation(deepenFinding);
      setDeepenFinding(null);
      setDeepenDescription("");
    } catch (error) {
      toast.error(t("toast.deepenFailed", { error: (error as Error).message }));
    } finally {
      setDeepening(false);
    }
  }, [deepenDescription, deepenFinding, deepening, refreshAfterMutation, t]);

  return {
    reports,
    edit,
    setEdit,
    saving,
    updateStatus,
    toggleRow,
    saveEdit,
    deleteFinding,
    deepenFinding,
    setDeepenFinding,
    deepenDescription,
    setDeepenDescription,
    deepening,
    openDeepen,
    submitDeepen,
  };
}
