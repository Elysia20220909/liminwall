"use client";

import * as React from "react";

import { CircleAlertIcon, RotateCwIcon, SearchIcon, Trash2Icon, Undo2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { StatusBadge } from "@/components/status-badge";
import { TablePagination } from "@/components/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, HttpError } from "@/lib/api";
import { fmtBytes, fmtDateTime } from "@/lib/format";
import type { TaskArchive, TaskArchiveState } from "@/lib/types";

import type { Translator } from "./task-helpers";

const SKELETON_ROWS = ["a0", "a1", "a2", "a3", "a4"] as const;

export const ARCHIVE_PROCESSING_STATES = new Set<TaskArchiveState>([
  "archive_queued",
  "archiving",
  "restore_queued",
  "restoring",
  "delete_queued",
  "deleting",
]);

export const ARCHIVE_FAILED_STATES = new Set<TaskArchiveState>(["archive_failed", "restore_failed", "delete_failed"]);

export function archiveStateLabel(t: Translator, state: TaskArchiveState): string {
  return t(`archive.state.${state}`);
}

export function ArchiveStateBadge({ state }: { state: TaskArchiveState }) {
  const t = useTranslations("tasksPage");
  return <StatusBadge domain="archiveState" value={state} label={archiveStateLabel(t, state)} dot />;
}

export function formatArchiveBytes(bytes: number): string {
  if (bytes <= 0) return "—";
  return fmtBytes(bytes);
}

export function archiveCompressionLabel(t: Translator, archive: TaskArchive): string {
  if (archive.original_size <= 0 || archive.compressed_size <= 0) return "—";
  const saved = Math.max(0, 100 - (archive.compressed_size / archive.original_size) * 100);
  return t("archive.compression", { size: formatArchiveBytes(archive.compressed_size), percent: saved.toFixed(0) });
}

export function archiveDataTotal(archive: TaskArchive): number {
  return Object.values(archive.data_counts).reduce((sum, value) => sum + (Number(value) || 0), 0);
}

export function archiveDate(value?: string): string {
  return fmtDateTime(value);
}

function retryActionLabel(t: Translator, state: TaskArchiveState): string {
  if (state === "restore_failed" && t.has("archive.retryRestoreAria")) return t("archive.retryRestoreAria");
  if (state === "delete_failed" && t.has("archive.retryDeleteAria")) return t("archive.retryDeleteAria");
  if (state === "archive_failed" && t.has("archive.retryArchiveAria")) return t("archive.retryArchiveAria");
  return t("archive.retryAria");
}

function ArchiveDeleteConfirmDialog({
  archives,
  onOpenChange,
  onConfirm,
}: {
  archives: TaskArchive[] | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (items: TaskArchive[]) => Promise<void>;
}) {
  const t = useTranslations("tasksPage");
  const [pending, setPending] = React.useState(false);
  const items = archives ?? [];
  const rows = items.reduce((sum, archive) => sum + archiveDataTotal(archive), 0);
  const bytes = items.reduce((sum, archive) => sum + archive.compressed_size, 0);

  return (
    <AlertDialog open={archives !== null} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("archive.deleteTitle", { count: items.length })}</AlertDialogTitle>
          <AlertDialogDescription className="[overflow-wrap:anywhere]">
            {t("archive.deleteDescription", { size: formatArchiveBytes(bytes), rows: rows.toLocaleString() })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{t("archive.deleteCancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending || items.length === 0}
            onClick={(event) => {
              event.preventDefault();
              if (items.length === 0) return;
              setPending(true);
              void onConfirm(items)
                .then(() => onOpenChange(false))
                .finally(() => setPending(false));
            }}
          >
            {pending && <Spinner data-icon="inline-start" />}
            {t("archive.deleteConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function TaskArchivesPanel({ onChanged }: { onChanged: () => void }) {
  const t = useTranslations("tasksPage");
  const [archives, setArchives] = React.useState<TaskArchive[]>([]);
  const [query, setQuery] = React.useState("");
  const [stateFilter, setStateFilter] = React.useState("all");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [total, setTotal] = React.useState(0);
  const [selected, setSelected] = React.useState<Set<number>>(() => new Set());
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [deleteTarget, setDeleteTarget] = React.useState<TaskArchive[] | null>(null);
  const pendingRestoreIDs = React.useRef(new Set<number>());

  const load = React.useCallback(async () => {
    try {
      const result = await api.taskArchives({
        page,
        size: pageSize,
        q: query.trim(),
        state: stateFilter === "all" ? undefined : stateFilter,
      });
      setArchives(result.items);
      setTotal(result.total);
      setLoadError("");
      setSelected((current) => {
        const visible = new Set(result.items.map((archive) => archive.id));
        return new Set([...current].filter((id) => visible.has(id)));
      });
      const pending = [...pendingRestoreIDs.current];
      if (pending.length > 0) {
        const states = await Promise.allSettled(pending.map((id) => api.taskArchive(id)));
        let restored = false;
        states.forEach((state, index) => {
          if (state.status !== "rejected") return;
          if (!(state.reason instanceof HttpError) || state.reason.status !== 404) return;
          pendingRestoreIDs.current.delete(pending[index]);
          restored = true;
        });
        if (restored) onChanged();
      }
    } catch (error) {
      // Surface polling failures inline instead of spamming toasts every 2s.
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, [onChanged, page, pageSize, query, stateFilter]);

  React.useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 2_000);
    return () => clearInterval(timer);
  }, [load]);

  const selectable = React.useMemo(
    () => archives.filter((archive) => !ARCHIVE_PROCESSING_STATES.has(archive.state)),
    [archives],
  );
  const selectedArchives = React.useMemo(
    () => archives.filter((archive) => selected.has(archive.id)),
    [archives, selected],
  );
  const restorable = selectedArchives.filter(
    (archive) => archive.state === "ready" || archive.state === "restore_failed",
  );
  const deletable = selectedArchives.filter(
    (archive) => archive.state === "ready" || archive.state === "delete_failed",
  );
  const selectedAll = selectable.length > 0 && selectable.every((archive) => selected.has(archive.id));
  const selectedSome = selectable.some((archive) => selected.has(archive.id));

  const afterAction = React.useCallback(() => {
    setSelected(new Set());
    void load();
    onChanged();
  }, [load, onChanged]);

  async function restoreMany(items: TaskArchive[]) {
    try {
      const result =
        items.length === 1
          ? {
              items: [
                {
                  id: String(items[0].id),
                  ok: true,
                  queued: true,
                  archive_id: (await api.restoreTaskArchive(items[0].id)).id,
                },
              ],
            }
          : await api.restoreTaskArchives(items.map((archive) => archive.id));
      const succeeded = result.items.filter((item) => item.ok).length;
      const failed = result.items.length - succeeded;
      for (const item of result.items) {
        const archiveID = Number(item.archive_id ?? item.id);
        if (item.ok && Number.isSafeInteger(archiveID) && archiveID > 0) pendingRestoreIDs.current.add(archiveID);
      }
      if (succeeded > 0) toast.success(t("archive.restoreQueued", { count: succeeded }));
      if (failed > 0) toast.error(t("archive.restoreRejected", { count: failed }));
      afterAction();
    } catch (error) {
      toast.error(t("archive.restoreFailed", { msg: (error as Error).message }));
    }
  }

  async function deleteMany(items: TaskArchive[]) {
    try {
      const result =
        items.length === 1
          ? {
              items: [
                {
                  id: String(items[0].id),
                  ok: true,
                  queued: true,
                  archive_id: (await api.deleteTaskArchive(items[0].id)).id,
                },
              ],
            }
          : await api.deleteTaskArchives(items.map((archive) => archive.id));
      const succeeded = result.items.filter((item) => item.ok).length;
      const failed = result.items.length - succeeded;
      if (succeeded > 0) toast.success(t("archive.deleteQueued", { count: succeeded }));
      if (failed > 0) toast.error(t("archive.deleteRejected", { count: failed }));
      afterAction();
    } catch (error) {
      toast.error(t("archive.permDeleteFailed", { msg: (error as Error).message }));
      throw error;
    }
  }

  async function retry(archive: TaskArchive) {
    try {
      if (archive.state === "archive_failed") {
        await api.archiveTask(String(archive.task_id));
      } else if (archive.state === "restore_failed") {
        await api.restoreTaskArchive(archive.id);
        pendingRestoreIDs.current.add(archive.id);
      } else if (archive.state === "delete_failed") {
        await api.deleteTaskArchive(archive.id);
      }
      toast.success(t("archive.retryQueued"));
      afterAction();
    } catch (error) {
      toast.error(t("archive.retryFailed", { msg: (error as Error).message }));
    }
  }

  const retryBtnLabel = t.has("retry") ? t("retry") : "再試行";

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 px-0 pt-6">
        <div className="flex flex-wrap items-center gap-2 px-4 lg:px-6">
          <div className="relative w-full sm:max-w-xs">
            <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
            <Input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder={t("archive.searchPlaceholder")}
              className="pl-8"
            />
          </div>
          <Select
            value={stateFilter}
            onValueChange={(value) => {
              setStateFilter(value);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-36" aria-label={t("archive.statePlaceholder")}>
              <SelectValue placeholder={t("archive.statePlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">{t("archive.allStates")}</SelectItem>
                <SelectItem value="archive_queued">{t("archive.state.archive_queued")}</SelectItem>
                <SelectItem value="archiving">{t("archive.state.archiving")}</SelectItem>
                <SelectItem value="ready">{t("archive.state.ready")}</SelectItem>
                <SelectItem value="restore_queued">{t("archive.state.restore_queued")}</SelectItem>
                <SelectItem value="restoring">{t("archive.state.restoring")}</SelectItem>
                <SelectItem value="delete_queued">{t("archive.state.delete_queued")}</SelectItem>
                <SelectItem value="deleting">{t("archive.state.deleting")}</SelectItem>
                <SelectItem value="archive_failed">{t("archive.state.archive_failed")}</SelectItem>
                <SelectItem value="restore_failed">{t("archive.state.restore_failed")}</SelectItem>
                <SelectItem value="delete_failed">{t("archive.state.delete_failed")}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          <span className="text-muted-foreground text-xs tabular-nums">{t("archive.total", { count: total })}</span>
          {selectedArchives.length > 0 && (
            <>
              <span className="text-xs tabular-nums">{t("archive.selected", { count: selectedArchives.length })}</span>
              {restorable.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => void restoreMany(restorable)}>
                  <Undo2Icon data-icon="inline-start" />
                  {t("archive.restore", { count: restorable.length })}
                </Button>
              )}
              {deletable.length > 0 && (
                <Button size="sm" variant="destructive" onClick={() => setDeleteTarget(deletable)}>
                  <Trash2Icon data-icon="inline-start" />
                  {t("archive.deleteSelected", { count: deletable.length })}
                </Button>
              )}
            </>
          )}
        </div>

        {loadError && (
          <div className="px-4 lg:px-6">
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
                <span>{t("archive.loadFailed", { msg: loadError })}</span>
                <Button size="sm" variant="outline" onClick={() => void load()}>
                  {retryBtnLabel}
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        )}

        {loading ? (
          <Table className="**:data-[slot='table-cell']:px-4 **:data-[slot='table-head']:px-4">
            <TableBody>
              {SKELETON_ROWS.map((key) => (
                <TableRow key={key}>
                  <TableCell colSpan={9}>
                    <Skeleton className="h-8 w-full" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : archives.length === 0 && !loadError ? (
          <Empty className="mx-4 border border-dashed lg:mx-6">
            <EmptyHeader>
              <EmptyTitle>{t("archive.emptyTitle")}</EmptyTitle>
              <EmptyDescription>{t("archive.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : archives.length > 0 ? (
          <Table className="**:data-[slot='table-cell']:px-4 **:data-[slot='table-head']:px-4">
            <TableHeader className="[&_tr]:border-t">
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={selectedAll || (selectedSome ? "indeterminate" : false)}
                    onCheckedChange={(checked) =>
                      setSelected(checked === true ? new Set(selectable.map((archive) => archive.id)) : new Set())
                    }
                    aria-label={t("archive.selectPageAria")}
                  />
                </TableHead>
                <TableHead>{t("archive.colTask")}</TableHead>
                <TableHead>{t("archive.colOriginalStatus")}</TableHead>
                <TableHead>{t("archive.colCategory")}</TableHead>
                <TableHead>{t("archive.colArchivedAt")}</TableHead>
                <TableHead>{t("archive.colCompressedSize")}</TableHead>
                <TableHead>{t("archive.colDataCount")}</TableHead>
                <TableHead className="min-w-44">{t("archive.colProcessingState")}</TableHead>
                <TableHead className="text-right">{t("archive.colActions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {archives.map((archive) => {
                const processing = ARCHIVE_PROCESSING_STATES.has(archive.state);
                const isFailed = ARCHIVE_FAILED_STATES.has(archive.state);
                // When restore_failed, only show the single retry button to avoid duplicate restore icons.
                const canRestore = archive.state === "ready";
                const canDelete = archive.state === "ready" || archive.state === "delete_failed";
                return (
                  <TableRow key={archive.id} data-state={selected.has(archive.id) ? "selected" : undefined}>
                    <TableCell>
                      <Checkbox
                        checked={selected.has(archive.id)}
                        disabled={processing}
                        onCheckedChange={(checked) =>
                          setSelected((current) => {
                            const next = new Set(current);
                            if (checked === true) next.add(archive.id);
                            else next.delete(archive.id);
                            return next;
                          })
                        }
                        aria-label={t("archive.selectRowAria", { id: archive.task_id })}
                      />
                    </TableCell>
                    <TableCell className="max-w-sm">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate font-medium">
                          {archive.task_name || archive.task_description || t("taskRef", { id: archive.task_id })}
                        </span>
                        <span className="text-muted-foreground truncate text-xs tabular-nums">
                          #{archive.task_id} · {archive.task_description}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge domain="task" value={archive.original_status} dot />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {archive.category_name || t("archive.uncategorized")}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-nowrap tabular-nums">
                      {archiveDate(archive.archived_at || archive.requested_at)}
                    </TableCell>
                    <TableCell
                      className="font-mono text-xs whitespace-nowrap tabular-nums"
                      title={t("archive.originalSizeTitle", { size: formatArchiveBytes(archive.original_size) })}
                    >
                      {archiveCompressionLabel(t, archive)}
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {archiveDataTotal(archive).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <ArchiveStateBadge state={archive.state} />
                        {processing && <Progress value={archive.progress} />}
                        {archive.error && (
                          <p className="text-xs [overflow-wrap:anywhere] text-[var(--tone-red)]">{archive.error}</p>
                        )}
                        {[...new Set(archive.warnings ?? [])].map((warning) => (
                          <p key={warning} className="text-xs [overflow-wrap:anywhere] text-[var(--tone-amber)]">
                            {warning}
                          </p>
                        ))}
                        <span className="text-muted-foreground font-mono text-xs tabular-nums">
                          {archive.phase} · {archive.progress}%
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-0.5">
                        {isFailed && (
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => void retry(archive)}
                            aria-label={retryActionLabel(t, archive.state)}
                            title={t("archive.retryTitle")}
                          >
                            <RotateCwIcon />
                          </Button>
                        )}
                        {canRestore && (
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => void restoreMany([archive])}
                            aria-label={t("archive.restoreAria")}
                            title={t("archive.restoreTitle")}
                          >
                            <Undo2Icon />
                          </Button>
                        )}
                        {canDelete && (
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => setDeleteTarget([archive])}
                            aria-label={t("archive.permDeleteAria")}
                            title={t("archive.permDeleteTitle")}
                          >
                            <Trash2Icon className="text-destructive" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : null}
        <TablePagination
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </CardContent>
      <ArchiveDeleteConfirmDialog
        archives={deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        onConfirm={deleteMany}
      />
    </Card>
  );
}
