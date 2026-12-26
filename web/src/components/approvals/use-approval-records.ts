"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { api } from "@/lib/api";
import type { InterceptApprovalFilter, InterceptApprovalRow, InterceptPending } from "@/lib/types";

import type { Decide } from "./approval-primitives";

const VALID_STATUSES = new Set<NonNullable<InterceptApprovalFilter["status"]>>([
  "pending",
  "allowed",
  "denied",
  "timeout",
]);
const VALID_SOURCES = new Set<NonNullable<InterceptApprovalFilter["decision_source"]>>([
  "model",
  "rule",
  "policy",
  "unknown",
]);
const VALID_PAGE_SIZES = new Set([10, 20, 50]);

export interface ApprovalQueryState {
  filter: InterceptApprovalFilter;
  page: number;
  pageSize: number;
  focusId: number | null;
}

export interface ApprovalRecordsState {
  rows: InterceptApprovalRow[];
  pending: InterceptApprovalRow[];
  page: number;
  pageSize: number;
  total: number;
  filter: InterceptApprovalFilter;
  focusId: number | null;
  loading: boolean;
  refreshing: boolean;
  error: string;
  pendingError: string;
  decidingId: number | null;
  deciding: boolean;
  revision: number;
  filtered: boolean;
  load: (manual?: boolean) => Promise<void>;
  changePage: (next: number) => void;
  changePageSize: (next: number) => void;
  changeFilter: (next: InterceptApprovalFilter) => void;
  changeFocusId: (next: number | null) => void;
  decide: Decide;
}

function parsePositiveInt(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function parseApprovalQuery(params: URLSearchParams): ApprovalQueryState {
  const rawStatus = params.get("status") ?? "";
  const rawSource = params.get("source") ?? "";
  const status = VALID_STATUSES.has(rawStatus as NonNullable<InterceptApprovalFilter["status"]>)
    ? (rawStatus as InterceptApprovalFilter["status"])
    : undefined;
  const decision_source = VALID_SOURCES.has(rawSource as NonNullable<InterceptApprovalFilter["decision_source"]>)
    ? (rawSource as InterceptApprovalFilter["decision_source"])
    : undefined;
  const page = parsePositiveInt(params.get("page")) ?? 1;
  const rawSize = parsePositiveInt(params.get("size"));
  const pageSize = rawSize && VALID_PAGE_SIZES.has(rawSize) ? rawSize : 20;
  const focusId = parsePositiveInt(params.get("focus"));
  return {
    filter: {
      ...(status ? { status } : {}),
      ...(decision_source ? { decision_source } : {}),
    },
    page,
    pageSize,
    focusId,
  };
}

export function buildApprovalQueryString(state: ApprovalQueryState, base?: URLSearchParams): string {
  const params = new URLSearchParams(base ? base.toString() : "");
  if (state.filter.status) params.set("status", state.filter.status);
  else params.delete("status");
  if (state.filter.decision_source) params.set("source", state.filter.decision_source);
  else params.delete("source");
  if (state.page > 1) params.set("page", String(state.page));
  else params.delete("page");
  if (state.pageSize !== 20) params.set("size", String(state.pageSize));
  else params.delete("size");
  if (state.focusId) params.set("focus", String(state.focusId));
  else params.delete("focus");
  return params.toString();
}

function useApprovalRecordsCore({
  taskId,
  initialQuery,
  onQueryChange,
}: {
  taskId?: string;
  initialQuery: ApprovalQueryState;
  onQueryChange?: (next: ApprovalQueryState) => void;
}): ApprovalRecordsState & { applyExternalQuery: (next: ApprovalQueryState) => void } {
  const t = useTranslations("approval");
  const [rows, setRows] = React.useState<InterceptApprovalRow[]>([]);
  const [pendingRows, setPendingRows] = React.useState<InterceptPending[]>([]);
  const [page, setPage] = React.useState(initialQuery.page);
  const [pageSize, setPageSize] = React.useState(initialQuery.pageSize);
  const [total, setTotal] = React.useState(0);
  const [filter, setFilter] = React.useState<InterceptApprovalFilter>(initialQuery.filter);
  const [focusId, setFocusId] = React.useState<number | null>(initialQuery.focusId);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState("");
  const [pendingError, setPendingError] = React.useState("");
  const [decidingId, setDecidingId] = React.useState<number | null>(null);
  const [revision, setRevision] = React.useState(0);

  const request = React.useRef(0);
  const decisionLock = React.useRef<boolean>(false);
  const onQueryChangeRef = React.useRef(onQueryChange);
  onQueryChangeRef.current = onQueryChange;

  const filtered = Boolean(filter.status || filter.decision_source);

  // Sync query state outward when standalone URL synchronization is enabled.
  React.useEffect(() => {
    onQueryChangeRef.current?.({ filter, page, pageSize, focusId });
  }, [filter, page, pageSize, focusId]);

  // A task can stay mounted while the user switches between task details.
  // Reset the cursor so the new scope always starts at its newest records.
  React.useEffect(() => {
    if (taskId) setPage(1);
  }, [taskId]);

  const load = React.useCallback(
    async (manual = false) => {
      const id = ++request.current;
      if (manual) setRefreshing(true);
      try {
        // The approval queue is independent of the current history page and its
        // filter. Older requests must remain actionable even when newer decisions
        // fill the page or a filter would hide them.
        const [history, pending] = await Promise.allSettled([
          taskId
            ? api.interceptTaskPage(taskId, page, pageSize, filter)
            : api.interceptHistoryPage(page, pageSize, filter),
          api.interceptPending(),
        ]);
        if (id !== request.current) return;
        if (history.status === "fulfilled") {
          setRows(history.value.items);
          setTotal(history.value.total);
          setError("");
        } else {
          setError((history.reason as Error).message || t("loadError"));
        }
        if (pending.status === "fulfilled") {
          setPendingRows(pending.value);
          setPendingError("");
        } else {
          setPendingError((pending.reason as Error).message || t("loadError"));
        }
        if (manual) setRevision((v) => v + 1);
      } catch (e) {
        if (id === request.current) setError((e as Error).message || t("loadError"));
      } finally {
        if (id === request.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [taskId, page, pageSize, filter, t],
  );
  const latestLoad = React.useRef(load);
  latestLoad.current = load;

  React.useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 5000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      request.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load]);

  const changePage = React.useCallback((next: number) => {
    setPage(next);
  }, []);

  const changePageSize = React.useCallback((next: number) => {
    setPageSize(next);
    setPage(1);
  }, []);

  const changeFilter = React.useCallback((next: InterceptApprovalFilter) => {
    // An in-flight response for the old filter must not repopulate the table.
    request.current++;
    setFilter(next);
    setPage(1);
    setRows([]);
    setTotal(0);
    setError("");
    setLoading(true);
  }, []);

  const changeFocusId = React.useCallback((next: number | null) => {
    setFocusId(next);
  }, []);

  const decide: Decide = React.useCallback(
    async (id, decision) => {
      if (decisionLock.current) return;
      decisionLock.current = true;
      setDecidingId(id);
      try {
        await api.interceptDecide(id, decision);
        // Invalidate a list request started before this decision.
        request.current++;
        // Optimistically drop the decided item from the independent pending queue
        // for instant feedback; the re-fetch below reconciles with server truth.
        setRows((prev) =>
          prev.map((row) => (row.id === id ? { ...row, status: decision, decided_at: new Date().toISOString() } : row)),
        );
        setPendingRows((prev) => prev.filter((row) => row.id !== id));
        setRevision((v) => v + 1);
        toast.success(decision === "allowed" ? t("allowedExecution") : t("deniedExecution"));
        // Re-fetch counts and rows: a decided item may no longer match the filter.
        await latestLoad.current(true);
      } catch (e) {
        toast.error((e as Error).message);
        await latestLoad.current(true);
      } finally {
        decisionLock.current = false;
        setDecidingId(null);
      }
    },
    [t],
  );

  const historyById = new Map(rows.map((row) => [row.id, row]));
  const pending: InterceptApprovalRow[] = pendingRows
    .filter((row) => !taskId || row.task_id === taskId)
    .map((row) => ({
      conv_title: "",
      conv_agent_key: "",
      rule_name: row.rule_id ? t("ruleRef", { id: row.rule_id }) : "",
      ...historyById.get(row.id),
      ...row,
    }));

  // Sync external URL navigation (e.g. browser back/forward) when standalone.
  const applyExternalQuery = React.useCallback((next: ApprovalQueryState) => {
    setFilter((prev) =>
      prev.status === next.filter.status && prev.decision_source === next.filter.decision_source ? prev : next.filter,
    );
    setPage((prev) => (prev === next.page ? prev : next.page));
    setPageSize((prev) => (prev === next.pageSize ? prev : next.pageSize));
    setFocusId((prev) => (prev === next.focusId ? prev : next.focusId));
  }, []);

  return {
    rows,
    pending,
    page,
    pageSize,
    total,
    filter,
    focusId,
    loading,
    refreshing,
    error,
    pendingError,
    decidingId,
    deciding: decidingId !== null,
    revision,
    filtered,
    load,
    changePage,
    changePageSize,
    changeFilter,
    changeFocusId,
    decide,
    applyExternalQuery,
  };
}

export function useStandaloneApprovalRecords(): ApprovalRecordsState {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const initialQueryRef = React.useRef<ApprovalQueryState | null>(null);
  initialQueryRef.current ??= parseApprovalQuery(searchParams);
  const searchParamsRef = React.useRef(searchParams);
  searchParamsRef.current = searchParams;
  const lastWrittenQsRef = React.useRef(searchParams.toString());

  const onQueryChange = React.useCallback(
    (next: ApprovalQueryState) => {
      const currentQs = searchParamsRef.current.toString();
      const nextQs = buildApprovalQueryString(next, searchParamsRef.current);
      if (nextQs === currentQs) return;
      lastWrittenQsRef.current = nextQs;
      router.replace(nextQs ? `${pathname}?${nextQs}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  const core = useApprovalRecordsCore({
    initialQuery: initialQueryRef.current,
    onQueryChange,
  });

  const currentQs = searchParams.toString();
  React.useEffect(() => {
    if (currentQs === lastWrittenQsRef.current) return;
    lastWrittenQsRef.current = currentQs;
    core.applyExternalQuery(parseApprovalQuery(new URLSearchParams(currentQs)));
  }, [currentQs, core.applyExternalQuery]);

  return core;
}

const DEFAULT_TASK_QUERY: ApprovalQueryState = {
  filter: {},
  page: 1,
  pageSize: 20,
  focusId: null,
};

export function useTaskApprovalRecords(taskId: string): ApprovalRecordsState {
  return useApprovalRecordsCore({
    taskId,
    initialQuery: DEFAULT_TASK_QUERY,
  });
}
