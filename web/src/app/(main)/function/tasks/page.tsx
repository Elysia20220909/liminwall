"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { CircleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { TablePagination } from "@/components/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { getLocalStorageValue, setLocalStorageValue } from "@/lib/local-storage.client";
import { useStoredSortPreference } from "@/lib/sort-preference";
import type { Task, TaskCategory, TaskStatus } from "@/lib/types";

import { TaskArchivesPanel } from "./_components/task-archives-panel";
import { DeleteTaskDialog, SingleArchiveConfirmDialog } from "./_components/task-dialogs";
import {
  ARCHIVABLE_STATUSES,
  buildTasksSearch,
  compareTasks,
  POLL_MS,
  parseCategoryParam,
  parsePageParam,
  parseStatusParam,
  parseViewParam,
  STATUS_OPTIONS,
  TASK_FILTER_PREFERENCE_KEY,
  TASK_SORT_FIELDS,
  TASK_SORT_PREFERENCE_KEY,
  type TaskSortField,
  type TaskView,
  taskControlAction,
  UNCATEGORIZED_VALUE,
} from "./_components/task-helpers";
import { TaskListToolbar, TaskTableHeader } from "./_components/task-list-toolbar";
import { TaskRow } from "./_components/task-row-actions";
import { useTaskActions } from "./_components/use-task-actions";

const SKELETON_ROWS = ["r0", "r1", "r2", "r3", "r4", "r5"] as const;

function TasksPageInner() {
  const t = useTranslations("tasksPage");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialUrlRef = React.useRef({
    status: parseStatusParam(searchParams.get("status")),
    category: parseCategoryParam(searchParams.get("category")),
  });

  const [activeTab, setActiveTab] = React.useState<TaskView>(() => parseViewParam(searchParams.get("view")));
  const [tasks, setTasks] = React.useState<Task[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");
  const [categories, setCategories] = React.useState<TaskCategory[]>([]);
  const [categoriesLoaded, setCategoriesLoaded] = React.useState(false);
  const [query, setQuery] = React.useState(() => searchParams.get("q") ?? "");
  const [statusFilter, setStatusFilter] = React.useState<TaskStatus | "all">(
    () => initialUrlRef.current.status ?? "all",
  );
  const [categoryFilter, setCategoryFilter] = React.useState(() => initialUrlRef.current.category ?? "all");
  const [filtersHydrated, setFiltersHydrated] = React.useState(false);
  const [sortPreference, setSortPreference] = useStoredSortPreference(
    TASK_SORT_PREFERENCE_KEY,
    TASK_SORT_FIELDS,
    "id",
    "desc",
  );
  const { field: sortField, direction: sortDirection } = sortPreference;
  const [page, setPage] = React.useState(() => parsePageParam(searchParams.get("page")));
  const [pageSize, setPageSize] = React.useState(20);
  const [nowSec, setNowSec] = React.useState(() => Math.floor(Date.now() / 1000));
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());
  const [deleteTarget, setDeleteTarget] = React.useState<Task | null>(null);
  const [archiveTarget, setArchiveTarget] = React.useState<Task | null>(null);
  const lastUrlQsRef = React.useRef(searchParams.toString());
  const lastRef = React.useRef<string>("");

  // Hydrate saved filter defaults only when not explicitly overridden by URL params.
  React.useEffect(() => {
    const raw = getLocalStorageValue(TASK_FILTER_PREFERENCE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { status?: unknown; category?: unknown };
        if (
          initialUrlRef.current.status === null &&
          (parsed.status === "all" || STATUS_OPTIONS.some((s) => s === parsed.status))
        ) {
          setStatusFilter(parsed.status as TaskStatus | "all");
        }
        if (
          initialUrlRef.current.category === null &&
          typeof parsed.category === "string" &&
          (parsed.category === "all" || parsed.category === UNCATEGORIZED_VALUE || /^\d+$/.test(parsed.category))
        ) {
          setCategoryFilter(parsed.category);
        }
      } catch {
        // Ignore malformed or legacy preferences and retain the defaults.
      }
    }
    setFiltersHydrated(true);
  }, []);

  React.useEffect(() => {
    if (!filtersHydrated) return;
    setLocalStorageValue(
      TASK_FILTER_PREFERENCE_KEY,
      JSON.stringify({ status: statusFilter, category: categoryFilter }),
    );
  }, [categoryFilter, filtersHydrated, statusFilter]);

  const replaceUrl = React.useCallback(
    (nextView: TaskView, nextQuery: string, nextStatus: TaskStatus | "all", nextCategory: string, nextPage: number) => {
      const nextQs = buildTasksSearch(nextView, nextQuery, nextStatus, nextCategory, nextPage);
      if (nextQs === lastUrlQsRef.current) return;
      lastUrlQsRef.current = nextQs;
      router.replace(nextQs ? `${pathname}?${nextQs}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  React.useEffect(() => {
    const currentQs = searchParams.toString();
    if (currentQs === lastUrlQsRef.current) return;
    lastUrlQsRef.current = currentQs;
    setActiveTab(parseViewParam(searchParams.get("view")));
    setQuery(searchParams.get("q") ?? "");
    setStatusFilter(parseStatusParam(searchParams.get("status")) ?? "all");
    setCategoryFilter(parseCategoryParam(searchParams.get("category")) ?? "all");
    setPage(parsePageParam(searchParams.get("page")));
  }, [searchParams]);

  React.useEffect(() => {
    if (!filtersHydrated) return;
    const tid = window.setTimeout(() => {
      replaceUrl(activeTab, query, statusFilter, categoryFilter, page);
    }, 250);
    return () => window.clearTimeout(tid);
  }, [activeTab, query, statusFilter, categoryFilter, page, filtersHydrated, replaceUrl]);

  const handleTabChange = React.useCallback(
    (value: string) => {
      const next: TaskView = value === "archived" ? "archived" : "current";
      setActiveTab(next);
      replaceUrl(next, query, statusFilter, categoryFilter, page);
    },
    [categoryFilter, page, query, replaceUrl, statusFilter],
  );

  const switchToArchived = React.useCallback(() => handleTabChange("archived"), [handleTabChange]);

  const handleQueryChange = React.useCallback((value: string) => {
    setQuery(value);
    setPage(1);
  }, []);

  const handleStatusFilterChange = React.useCallback((value: TaskStatus | "all") => {
    setStatusFilter(value);
    setPage(1);
  }, []);

  const handleCategoryFilterChange = React.useCallback((value: string) => {
    setCategoryFilter(value);
    setPage(1);
  }, []);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((task) => {
      if (statusFilter !== "all" && task.status !== statusFilter) return false;
      if (categoryFilter === UNCATEGORIZED_VALUE && task.category_id != null) return false;
      if (
        categoryFilter !== "all" &&
        categoryFilter !== UNCATEGORIZED_VALUE &&
        String(task.category_id) !== categoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (task.name ?? "").toLowerCase().includes(q) ||
        (task.category_name ?? "").toLowerCase().includes(q) ||
        task.description.toLowerCase().includes(q) ||
        task.goal.toLowerCase().includes(q) ||
        task.id.toLowerCase().includes(q)
      );
    });
  }, [tasks, query, statusFilter, categoryFilter]);

  const sortNowSec = sortField === "duration" ? nowSec : 0;
  const ordered = React.useMemo(() => {
    return [...filtered].sort((left, right) => compareTasks(left, right, sortField, sortDirection, sortNowSec));
  }, [filtered, sortDirection, sortField, sortNowSec]);

  const sortTasksBy = React.useCallback(
    (field: TaskSortField) => {
      setSortPreference((current) => {
        if (current.field !== field) return { field, direction: "desc" };
        return { field, direction: current.direction === "asc" ? "desc" : "asc" };
      });
      setPage(1);
    },
    [setSortPreference],
  );

  const paginated = React.useMemo(
    () => ordered.slice((page - 1) * pageSize, page * pageSize),
    [ordered, page, pageSize],
  );

  React.useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const live = new Set(tasks.map((task) => task.id));
      const next = new Set([...prev].filter((id) => live.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [tasks]);

  const toggleSelected = React.useCallback((id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const pageIds = React.useMemo(() => paginated.map((task) => task.id), [paginated]);
  const pageSelectedCount = React.useMemo(
    () => pageIds.filter((id) => selectedIds.has(id)).length,
    [pageIds, selectedIds],
  );
  let headerChecked: boolean | "indeterminate" = false;
  if (pageIds.length > 0 && pageSelectedCount === pageIds.length) {
    headerChecked = true;
  } else if (pageSelectedCount > 0) {
    headerChecked = "indeterminate";
  }

  const toggleSelectedPage = React.useCallback(
    (checked: boolean) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of pageIds) {
          if (checked) next.add(id);
          else next.delete(id);
        }
        return next;
      });
    },
    [pageIds],
  );

  const load = React.useCallback(() => {
    api
      .tasks()
      .then((r) => {
        const next = r.tasks.map((task) => (task.id === r.active ? { ...task, active: true } : task));
        setLoadError("");
        setLoaded(true);
        const sig = JSON.stringify(next);
        if (sig === lastRef.current) return;
        lastRef.current = sig;
        setTasks(next);
      })
      .catch((error: unknown) => {
        setLoadError(error instanceof Error ? error.message : String(error));
        setLoaded(true);
      });
  }, []);

  const loadCategories = React.useCallback(() => {
    api
      .taskCategories()
      .then((next) => {
        setCategories(next);
        setCategoriesLoaded(true);
      })
      .catch(() => {
        // Category management remains retryable without blocking the task list.
      });
  }, []);

  React.useEffect(() => {
    load();
    loadCategories();
    const i = setInterval(load, POLL_MS);
    return () => clearInterval(i);
  }, [load, loadCategories]);

  const refreshCategoriesAndTasks = React.useCallback(() => {
    lastRef.current = "";
    loadCategories();
    load();
  }, [load, loadCategories]);

  const applyTaskCategoryMove = React.useCallback(
    (taskID: string, category: TaskCategory | null) => {
      setTasks((current) => {
        const next = current.map((task) =>
          task.id === taskID ? { ...task, category_id: category?.id, category_name: category?.name } : task,
        );
        lastRef.current = JSON.stringify(next);
        return next;
      });
      loadCategories();
    },
    [loadCategories],
  );

  React.useEffect(() => {
    if (!categoriesLoaded) return;
    if (categoryFilter === "all" || categoryFilter === UNCATEGORIZED_VALUE) return;
    if (!categories.some((category) => String(category.id) === categoryFilter)) setCategoryFilter("all");
  }, [categories, categoriesLoaded, categoryFilter]);

  const hasRunning = React.useMemo(() => tasks.some((task) => task.status === "running"), [tasks]);

  React.useEffect(() => {
    if (!hasRunning) return;
    setNowSec(Math.floor(Date.now() / 1000));
    const i = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(i);
  }, [hasRunning]);

  const selectedTasks = React.useMemo(() => tasks.filter((task) => selectedIds.has(task.id)), [tasks, selectedIds]);
  const pausableTaskIDs = React.useMemo(
    () => selectedTasks.filter((task) => taskControlAction(task.status) === "pause").map((task) => task.id),
    [selectedTasks],
  );
  const resumableTaskIDs = React.useMemo(
    () => selectedTasks.filter((task) => taskControlAction(task.status) === "resume").map((task) => task.id),
    [selectedTasks],
  );
  const archivableTaskIDs = React.useMemo(
    () => selectedTasks.filter((task) => ARCHIVABLE_STATUSES.has(task.status) && !task.queued).map((task) => task.id),
    [selectedTasks],
  );

  const actions = useTaskActions({
    load,
    refreshCategoriesAndTasks,
    lastRef,
    selectedIds,
    setSelectedIds,
    archivableTaskIDs,
    onSwitchToArchived: switchToArchived,
  });

  const clearSelection = React.useCallback(() => setSelectedIds(new Set()), []);
  const retryLabel = t.has("retry") ? t("retry") : "再試行";
  const loadErrorText = t.has("loadError")
    ? t("loadError", { msg: loadError })
    : `タスク一覧を読み込めませんでした：${loadError}`;

  let listContent: React.ReactNode = null;
  if (!loaded) {
    listContent = (
      <Table className="**:data-[slot='table-cell']:px-4 **:data-[slot='table-head']:px-4">
        <TableBody>
          {SKELETON_ROWS.map((key) => (
            <TableRow key={key}>
              <TableCell colSpan={13}>
                <Skeleton className="h-8 w-full" />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  } else if (tasks.length === 0 && !loadError) {
    listContent = (
      <div className="text-muted-foreground mx-4 flex items-center justify-center rounded-lg border border-dashed py-20 text-sm lg:mx-6">
        {t("empty.noTasks")}
      </div>
    );
  } else if (filtered.length === 0 && !loadError) {
    listContent = (
      <div className="text-muted-foreground mx-4 flex items-center justify-center rounded-lg border border-dashed py-20 text-sm lg:mx-6">
        {t("empty.noMatch")}
      </div>
    );
  } else if (tasks.length > 0) {
    listContent = (
      <Table className="**:data-[slot='table-cell']:px-4 **:data-[slot='table-head']:px-4">
        <TaskTableHeader
          headerChecked={headerChecked}
          onTogglePage={toggleSelectedPage}
          sortField={sortField}
          sortDirection={sortDirection}
          onSort={sortTasksBy}
        />
        <TableBody>
          {paginated.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              nowSec={task.status === "running" ? nowSec : 0}
              onRequestDelete={setDeleteTarget}
              onRequestArchive={setArchiveTarget}
              onControl={actions.controlTask}
              onRename={actions.renameTask}
              onTogglePinned={actions.toggleTaskPinned}
              selected={selectedIds.has(task.id)}
              onSelectedChange={toggleSelected}
            />
          ))}
        </TableBody>
      </Table>
    );
  }

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange} className="gap-4">
      <TabsList className="mx-4 lg:mx-6">
        <TabsTrigger value="current">{t("tab.current")}</TabsTrigger>
        <TabsTrigger value="archived">{t("tab.archived")}</TabsTrigger>
      </TabsList>
      <TabsContent value="current">
        <Card>
          <CardContent className="flex flex-col gap-4 px-0 pt-6">
            <TaskListToolbar
              query={query}
              onQueryChange={handleQueryChange}
              statusFilter={statusFilter}
              onStatusFilterChange={handleStatusFilterChange}
              categoryFilter={categoryFilter}
              onCategoryFilterChange={handleCategoryFilterChange}
              categories={categories}
              tasks={tasks}
              filteredCount={filtered.length}
              selectedIds={selectedIds}
              onClearSelection={clearSelection}
              pausableTaskIDs={pausableTaskIDs}
              resumableTaskIDs={resumableTaskIDs}
              archivableTaskIDs={archivableTaskIDs}
              batchControlling={actions.batchControlling}
              movingCategory={actions.movingCategory}
              onControlSelected={actions.controlSelectedTasks}
              onArchiveSelected={actions.archiveSelectedTasks}
              onMoveCategory={actions.moveSelectedTasksCategory}
              onDeleteSelected={actions.deleteTasks}
              onRefreshAll={refreshCategoriesAndTasks}
              onTaskMoved={applyTaskCategoryMove}
            />

            {loadError && (
              <div className="px-4 lg:px-6">
                <Alert variant="destructive">
                  <CircleAlertIcon />
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
                    <span>{loadErrorText}</span>
                    <Button size="sm" variant="outline" onClick={refreshCategoriesAndTasks}>
                      {retryLabel}
                    </Button>
                  </AlertDescription>
                </Alert>
              </div>
            )}

            {listContent}

            <TablePagination
              page={page}
              pageSize={pageSize}
              total={filtered.length}
              onPageChange={setPage}
              onPageSizeChange={(nextPageSize) => {
                setPageSize(nextPageSize);
                setPage(1);
              }}
            />
          </CardContent>
        </Card>
        <DeleteTaskDialog
          task={deleteTarget}
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null);
          }}
          onDelete={actions.deleteTask}
        />
        <SingleArchiveConfirmDialog
          task={archiveTarget}
          onOpenChange={(open) => {
            if (!open) setArchiveTarget(null);
          }}
          onConfirm={actions.queueTaskArchive}
        />
      </TabsContent>
      <TabsContent value="archived">
        <TaskArchivesPanel onChanged={load} />
      </TabsContent>
    </Tabs>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function TasksPage() {
  return (
    <React.Suspense fallback={null}>
      <TasksPageInner />
    </React.Suspense>
  );
}
