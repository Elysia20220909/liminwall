"use client";

import { ArchiveIcon, PauseIcon, PlayIcon, SearchIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SortDirection } from "@/lib/sort-preference";
import type { DeleteTaskOptions, Task, TaskCategory, TaskStatus } from "@/lib/types";

import { CategoryManagementSheet } from "./category-management-sheet";
import { CreateTaskSheet } from "./create-task-sheet";
import { BulkDeleteTasksDialog, MoveTasksCategoryDialog } from "./task-dialogs";
import { STATUS_OPTIONS, type TaskSortField, UNCATEGORIZED_VALUE } from "./task-helpers";
import { ArchiveConfirmDialog, ConcurrencySettingsDialog, SortableTaskHead } from "./task-row-actions";

export function TaskListToolbar({
  query,
  onQueryChange,
  statusFilter,
  onStatusFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  categories,
  tasks,
  filteredCount,
  selectedIds,
  onClearSelection,
  pausableTaskIDs,
  resumableTaskIDs,
  archivableTaskIDs,
  batchControlling,
  movingCategory,
  onControlSelected,
  onArchiveSelected,
  onMoveCategory,
  onDeleteSelected,
  onRefreshAll,
  onTaskMoved,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  statusFilter: TaskStatus | "all";
  onStatusFilterChange: (value: TaskStatus | "all") => void;
  categoryFilter: string;
  onCategoryFilterChange: (value: string) => void;
  categories: TaskCategory[];
  tasks: Task[];
  filteredCount: number;
  selectedIds: Set<string>;
  onClearSelection: () => void;
  pausableTaskIDs: string[];
  resumableTaskIDs: string[];
  archivableTaskIDs: string[];
  batchControlling: "pause" | "resume" | null;
  movingCategory: boolean;
  onControlSelected: (action: "pause" | "resume", ids: string[]) => Promise<void>;
  onArchiveSelected: () => Promise<void>;
  onMoveCategory: (categoryID?: number) => Promise<void>;
  onDeleteSelected: (ids: string[], options: DeleteTaskOptions, onProgress: (done: number) => void) => Promise<void>;
  onRefreshAll: () => void;
  onTaskMoved: (taskID: string, category: TaskCategory | null) => void;
}) {
  const t = useTranslations("tasksPage");
  const ts = useTranslations("status");

  return (
    <div className="flex flex-wrap items-center gap-2 px-4 lg:px-6">
      <div className="relative w-full sm:max-w-xs">
        <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input
          placeholder={t("filter.searchPlaceholder")}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          className="pl-8"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label={t("filter.clearSearch")}
            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2"
          >
            <XIcon className="size-4" />
          </button>
        )}
      </div>
      <Select value={statusFilter} onValueChange={(v) => onStatusFilterChange(v as TaskStatus | "all")}>
        <SelectTrigger className="w-36" aria-label={t("filter.statusPlaceholder")}>
          <SelectValue placeholder={t("filter.statusPlaceholder")} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="all">{t("filter.allStatus")}</SelectItem>
            {STATUS_OPTIONS.map((status) => (
              <SelectItem key={status} value={status}>
                {ts(`task.${status}`)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <Select value={categoryFilter} onValueChange={onCategoryFilterChange}>
        <SelectTrigger className="w-40" aria-label={t("filter.categoryPlaceholder")}>
          <SelectValue placeholder={t("filter.categoryPlaceholder")} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="all">{t("filter.allCategory")}</SelectItem>
            <SelectItem value={UNCATEGORIZED_VALUE}>{t("filter.uncategorized")}</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category.id} value={String(category.id)}>
                {category.name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <span className="text-muted-foreground text-xs tabular-nums">
        {t("count", { shown: filteredCount, total: tasks.length })}
      </span>
      {selectedIds.size > 0 && (
        <>
          <span className="text-xs tabular-nums">{t("selected", { count: selectedIds.size })}</span>
          <Button size="sm" variant="ghost" onClick={onClearSelection}>
            {t("clearSelection")}
          </Button>
          {pausableTaskIDs.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={batchControlling !== null}
              onClick={() => void onControlSelected("pause", pausableTaskIDs)}
            >
              {batchControlling === "pause" ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <PauseIcon data-icon="inline-start" />
              )}
              {t("batchPause", { count: pausableTaskIDs.length })}
            </Button>
          )}
          {resumableTaskIDs.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={batchControlling !== null}
              onClick={() => void onControlSelected("resume", resumableTaskIDs)}
            >
              {batchControlling === "resume" ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <PlayIcon data-icon="inline-start" />
              )}
              {t("batchResume", { count: resumableTaskIDs.length })}
            </Button>
          )}
          {archivableTaskIDs.length > 0 && (
            <ArchiveConfirmDialog
              count={archivableTaskIDs.length}
              onConfirm={onArchiveSelected}
              trigger={
                <Button size="sm" variant="outline">
                  <ArchiveIcon data-icon="inline-start" />
                  {t("batchArchive", { count: archivableTaskIDs.length })}
                </Button>
              }
            />
          )}
          <MoveTasksCategoryDialog
            categories={categories}
            count={selectedIds.size}
            moving={movingCategory}
            onMove={onMoveCategory}
          />
          <BulkDeleteTasksDialog ids={[...selectedIds]} onDelete={onDeleteSelected} />
        </>
      )}
      <ConcurrencySettingsDialog />
      <CategoryManagementSheet
        categories={categories}
        tasks={tasks}
        onChanged={onRefreshAll}
        onTaskMoved={onTaskMoved}
      />
      <CreateTaskSheet
        tasks={tasks}
        categories={categories}
        onCreated={onRefreshAll}
        onCategoriesChanged={onRefreshAll}
      />
    </div>
  );
}

export function TaskTableHeader({
  headerChecked,
  onTogglePage,
  sortField,
  sortDirection,
  onSort,
}: {
  headerChecked: boolean | "indeterminate";
  onTogglePage: (checked: boolean) => void;
  sortField: TaskSortField;
  sortDirection: SortDirection;
  onSort: (field: TaskSortField) => void;
}) {
  const t = useTranslations("tasksPage");
  return (
    <TableHeader className="[&_tr]:border-t">
      <TableRow>
        <TableHead className="w-10">
          <Checkbox
            checked={headerChecked}
            onCheckedChange={(checked) => onTogglePage(checked === true)}
            aria-label={t("table.selectAllAria")}
          />
        </TableHead>
        <SortableTaskHead
          field="id"
          label="ID"
          activeField={sortField}
          direction={sortDirection}
          className="font-mono"
          onSort={onSort}
        />
        <TableHead>{t("table.name")}</TableHead>
        <TableHead>{t("table.description")}</TableHead>
        <TableHead>{t("table.target")}</TableHead>
        <SortableTaskHead
          field="status"
          label={t("table.status")}
          activeField={sortField}
          direction={sortDirection}
          onSort={onSort}
        />
        <TableHead className="text-center">{t("table.goalProgress")}</TableHead>
        <TableHead className="text-center" title={t("table.findingsTitle")}>
          {t("table.findings")} <span className="text-muted-foreground font-normal">{t("table.findingsSub")}</span>
        </TableHead>
        <TableHead className="text-center">{t("table.runningWorker")}</TableHead>
        <SortableTaskHead
          field="created"
          label={t("table.created")}
          activeField={sortField}
          direction={sortDirection}
          align="right"
          onSort={onSort}
        />
        <SortableTaskHead
          field="duration"
          label={t("table.duration")}
          activeField={sortField}
          direction={sortDirection}
          align="right"
          onSort={onSort}
        />
        <TableHead className="text-right">Token</TableHead>
        <TableHead className="bg-card sticky right-0 z-10 text-right shadow-[-1px_0_0_0_var(--border)]">
          {t("table.actions")}
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}
