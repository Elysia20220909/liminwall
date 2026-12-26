"use client";

import * as React from "react";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { api } from "@/lib/api";
import type { DeleteTaskOptions, Task } from "@/lib/types";

import { type DeleteCounts, deleteDetails, deleteSummary, taskIsPinned } from "./task-helpers";

export function useTaskActions({
  load,
  refreshCategoriesAndTasks,
  lastRef,
  selectedIds,
  setSelectedIds,
  archivableTaskIDs,
  onSwitchToArchived,
}: {
  load: () => void;
  refreshCategoriesAndTasks: () => void;
  lastRef: React.MutableRefObject<string>;
  selectedIds: Set<string>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  archivableTaskIDs: string[];
  onSwitchToArchived: () => void;
}) {
  const t = useTranslations("tasksPage");
  const [batchControlling, setBatchControlling] = React.useState<"pause" | "resume" | null>(null);
  const [movingCategory, setMovingCategory] = React.useState(false);

  const deleteTask = React.useCallback(
    async (id: string, options: DeleteTaskOptions) => {
      try {
        const result = await api.deleteTask(id, options);
        if (result.cleanup_warning) {
          toast.warning(t("toast.deleteWarn", { summary: deleteSummary(t, result), warning: result.cleanup_warning }));
        } else {
          toast.success(deleteSummary(t, result));
        }
        lastRef.current = "";
        load();
      } catch (e) {
        toast.error(t("toast.deleteFailed", { msg: (e as Error).message }));
        throw e;
      }
    },
    [lastRef, load, t],
  );

  const controlTask = React.useCallback(
    async (id: string, action: "pause" | "resume") => {
      try {
        const result = await api.controlTask(id, action);
        toast.success(
          action === "pause"
            ? t("toast.paused", { id })
            : t("toast.resumed", { id, queued: result.queued ? "yes" : "no" }),
        );
      } catch (e) {
        toast.error(t("toast.controlFailed", { action, msg: (e as Error).message }));
      } finally {
        lastRef.current = "";
        load();
      }
    },
    [lastRef, load, t],
  );

  const renameTask = React.useCallback(
    async (task: Task, name: string) => {
      try {
        await api.renameTask(task.id, name);
        toast.success(t("toast.renamed", { id: task.id }));
        lastRef.current = "";
        load();
      } catch (error) {
        toast.error(t("toast.renameFailed", { msg: (error as Error).message }));
        throw error;
      }
    },
    [lastRef, load, t],
  );

  const toggleTaskPinned = React.useCallback(
    async (task: Task) => {
      const pinned = taskIsPinned(task);
      try {
        await api.pinTask(task.id, !pinned);
        toast.success(pinned ? t("toast.unpinned", { id: task.id }) : t("toast.pinned", { id: task.id }));
        lastRef.current = "";
        load();
      } catch (error) {
        toast.error(t("toast.pinFailed", { pinned: pinned ? "yes" : "no", msg: (error as Error).message }));
        throw error;
      }
    },
    [lastRef, load, t],
  );

  const queueTaskArchive = React.useCallback(
    async (task: Task) => {
      try {
        await api.archiveTask(task.id);
        toast.success(t("toast.archiveQueued", { id: task.id }));
        onSwitchToArchived();
        lastRef.current = "";
        load();
      } catch (error) {
        toast.error(t("toast.archiveFailed", { msg: (error as Error).message }));
        throw error;
      }
    },
    [lastRef, load, onSwitchToArchived, t],
  );

  const deleteTasks = React.useCallback(
    async (ids: string[], options: DeleteTaskOptions, onProgress: (done: number) => void) => {
      const total: DeleteCounts = {
        assets_deleted: 0,
        assets_detached: 0,
        traffic_deleted: 0,
        files_deleted: false,
        findings_deleted: 0,
        llm_records_deleted: 0,
      };
      const deleted: string[] = [];
      const failed: { id: string; message: string }[] = [];
      const warnings: string[] = [];

      for (const id of ids) {
        try {
          const r = await api.deleteTask(id, options);
          total.assets_deleted += r.assets_deleted;
          total.assets_detached += r.assets_detached;
          total.traffic_deleted += r.traffic_deleted;
          total.files_deleted = total.files_deleted || r.files_deleted;
          total.findings_deleted += r.findings_deleted;
          total.llm_records_deleted += r.llm_records_deleted;
          if (r.cleanup_warning) warnings.push(`#${id}: ${r.cleanup_warning}`);
          deleted.push(id);
        } catch (e) {
          failed.push({ id, message: (e as Error).message });
        }
        onProgress(deleted.length + failed.length);
      }

      if (deleted.length > 0) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (const id of deleted) next.delete(id);
          return next;
        });
        const details = deleteDetails(t, total);
        const summary =
          details.length > 0
            ? t("batch.deletedDetails", { count: deleted.length, details: details.join(", ") })
            : t("batch.deleted", { count: deleted.length });
        if (warnings.length > 0) {
          toast.warning(t("batch.deleteWarn", { summary, warnings: warnings.join(", ") }));
        } else {
          toast.success(summary);
        }
      }
      if (failed.length > 0) {
        const items = failed
          .slice(0, 3)
          .map((f) => `#${f.id} (${f.message})`)
          .join(", ");
        toast.error(
          t("batch.deleteFailed", { count: failed.length, items, truncated: failed.length > 3 ? "yes" : "no" }),
        );
      }
      lastRef.current = "";
      load();
    },
    [lastRef, load, setSelectedIds, t],
  );

  const archiveSelectedTasks = React.useCallback(async () => {
    if (archivableTaskIDs.length === 0) return;
    const result = await api.archiveTasks(archivableTaskIDs);
    const succeeded = result.items.filter((item) => item.ok);
    const failed = result.items.filter((item) => !item.ok);
    if (succeeded.length > 0) toast.success(t("batch.archiveQueued", { count: succeeded.length }));
    if (failed.length > 0) {
      const items = failed
        .slice(0, 3)
        .map((item) => `#${item.id} (${item.error || t("batch.statusChanged")})`)
        .join(", ");
      toast.error(t("batch.archiveFailed", { count: failed.length, items }));
    }
    setSelectedIds(new Set());
    onSwitchToArchived();
    lastRef.current = "";
    load();
  }, [archivableTaskIDs, lastRef, load, onSwitchToArchived, setSelectedIds, t]);

  const controlSelectedTasks = React.useCallback(
    async (action: "pause" | "resume", ids: string[]) => {
      if (ids.length === 0 || batchControlling) return;
      if (ids.length > 100) {
        toast.error(t("batch.controlLimit"));
        return;
      }
      setBatchControlling(action);
      try {
        const result = await api.controlTasksBatch(ids, action);
        const succeeded = result.items.filter((item) => item.ok);
        const failed = result.items.filter((item) => !item.ok);
        if (succeeded.length > 0) {
          toast.success(
            action === "pause"
              ? t("batch.paused", { count: succeeded.length })
              : t("batch.resumed", {
                  count: succeeded.length,
                  queued: succeeded.some((item) => item.queued) ? "yes" : "no",
                }),
          );
        }
        if (failed.length > 0) {
          const items = failed
            .slice(0, 3)
            .map((item) => `#${item.id} (${item.error || t("batch.statusChanged")})`)
            .join(", ");
          toast.error(
            t("batch.controlFailed", { count: failed.length, items, truncated: failed.length > 3 ? "yes" : "no" }),
          );
        }
        lastRef.current = "";
        load();
      } catch (error) {
        toast.error(t("batch.controlBatchFailed", { action, msg: (error as Error).message }));
      } finally {
        setBatchControlling(null);
      }
    },
    [batchControlling, lastRef, load, t],
  );

  const moveSelectedTasksCategory = React.useCallback(
    async (categoryID?: number) => {
      const ids = [...selectedIds];
      if (ids.length === 0 || movingCategory) return;
      if (ids.length > 100) {
        toast.error(t("batch.moveLimit"));
        return;
      }
      setMovingCategory(true);
      try {
        const result = await api.updateTasksCategory(ids, categoryID);
        const succeeded = result.items.filter((item) => item.ok);
        const failed = result.items.filter((item) => !item.ok);
        const target = result.category?.name ?? t("filter.uncategorized");
        if (succeeded.length > 0) {
          toast.success(t("batch.moved", { count: succeeded.length, target }));
          setSelectedIds(new Set());
        }
        if (failed.length > 0) {
          const items = failed
            .slice(0, 3)
            .map((item) => `#${item.id} (${item.error || t("batch.taskGone")})`)
            .join(", ");
          toast.error(
            t("batch.moveFailed", { count: failed.length, items, truncated: failed.length > 3 ? "yes" : "no" }),
          );
        }
        refreshCategoriesAndTasks();
      } catch (error) {
        toast.error(t("batch.moveCategoryFailed", { msg: (error as Error).message }));
      } finally {
        setMovingCategory(false);
      }
    },
    [movingCategory, refreshCategoriesAndTasks, selectedIds, setSelectedIds, t],
  );

  return {
    batchControlling,
    movingCategory,
    deleteTask,
    controlTask,
    renameTask,
    toggleTaskPinned,
    queueTaskArchive,
    deleteTasks,
    archiveSelectedTasks,
    controlSelectedTasks,
    moveSelectedTasksCategory,
  };
}
