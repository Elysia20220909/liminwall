"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { api } from "@/lib/api";
import { getLocalStorageValue, setLocalStorageValue } from "@/lib/local-storage.client";
import type { ActiveFindingRetest, Finding, FindingGroup, FindingStats, FindingStatus, Severity } from "@/lib/types";

import { assetPathOf } from "./asset-tree";
import {
  type AssetTreeState,
  EMPTY_ASSET_TREE,
  EMPTY_FLAT_STATE,
  EMPTY_STATS,
  FINDING_LIST_PREFERENCE_KEY,
  type FindingView,
  type FlatFindingsState,
  findingGroupKey,
  type GroupFindingsState,
  parseFindingPreferences,
  parseFindingSearchParams,
  serializeFindingSearchParams,
} from "./findings-helpers";
import { UNASSIGNED_TASK } from "./findings-table";
import { useFindingsSelectionAndExport } from "./use-findings-export";
import { useFindingsMutations } from "./use-findings-mutations";

export function useFindingsState() {
  const t = useTranslations("findings");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [view, setView] = React.useState<FindingView>("flat");
  const [severity, setSeverity] = React.useState<"all" | Severity>("all");
  const [status, setStatus] = React.useState<"all" | FindingStatus>("all");
  const [vulnclass, setVulnclass] = React.useState<string>("all");
  const [task, setTask] = React.useState<string>("all");
  const [sort, setSort] = React.useState<"severity" | "time">("severity");
  const [search, setSearch] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const [flat, setFlat] = React.useState<FlatFindingsState>(EMPTY_FLAT_STATE);
  const [flatPage, setFlatPage] = React.useState(1);
  const [flatPageSize, setFlatPageSize] = React.useState(20);
  const [assetTree, setAssetTree] = React.useState<AssetTreeState>(EMPTY_ASSET_TREE);
  const [assetScope, setAssetScope] = React.useState<string | null>(null);
  const [groups, setGroups] = React.useState<FindingGroup[]>([]);
  const [groupTotal, setGroupTotal] = React.useState(0);
  const [expandedGroups, setExpandedGroups] = React.useState<Set<string>>(() => new Set());
  const [groupFindings, setGroupFindings] = React.useState<Record<string, GroupFindingsState>>({});
  const [total, setTotal] = React.useState(0);
  const [stats, setStats] = React.useState<FindingStats>(EMPTY_STATS);
  const [statsLoaded, setStatsLoaded] = React.useState(false);
  const [preferencesHydrated, setPreferencesHydrated] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [loadError, setLoadError] = React.useState("");
  const [retestFinding, setRetestFinding] = React.useState<Finding | null>(null);
  const [activeRetests, setActiveRetests] = React.useState<Record<string, ActiveFindingRetest>>({});

  const activeRetestFingerprint = Object.values(activeRetests)
    .map((item) => item.id)
    .join(",");
  const retestRefreshVersion = React.useRef(0);
  const filterFingerprint = JSON.stringify([severity, status, vulnclass, task, sort, query]);
  const activeFilterFingerprint = React.useRef(filterFingerprint);
  activeFilterFingerprint.current = filterFingerprint;
  const hydratedInitialFilter = React.useRef<string | null>(null);

  React.useEffect(() => {
    let disposed = false;
    let failed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refreshRetests() {
      const version = retestRefreshVersion.current;
      try {
        const rows = await api.activeFindingRetests();
        if (disposed || version !== retestRefreshVersion.current) return;
        setActiveRetests(Object.fromEntries(rows.map((item) => [item.finding_id, item])));
        failed = false;
      } catch (error) {
        if (!disposed && !failed) toast.error(t("toast.retestStatusFailed", { error: (error as Error).message }));
        failed = true;
      } finally {
        if (!disposed) timer = setTimeout(() => void refreshRetests(), 3000);
      }
    }
    void refreshRetests();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [t]);

  // Hydrate filters: URL query params take precedence over localStorage fallback.
  // biome-ignore lint/correctness/useExhaustiveDependencies: hydrate once on initial mount from URL + localStorage.
  React.useEffect(() => {
    const localPrefs = parseFindingPreferences(getLocalStorageValue(FINDING_LIST_PREFERENCE_KEY));
    const urlPrefs = parseFindingSearchParams(searchParams);
    const nextView = urlPrefs.view ?? localPrefs.view ?? "flat";
    const nextSeverity = urlPrefs.severity ?? localPrefs.severity ?? "all";
    const nextStatus = urlPrefs.status ?? localPrefs.status ?? "all";
    const nextVulnclass = urlPrefs.vulnclass ?? localPrefs.vulnclass ?? "all";
    const nextTask = urlPrefs.task ?? localPrefs.task ?? "all";
    const nextSort = urlPrefs.sort ?? localPrefs.sort ?? "severity";
    const nextQuery = urlPrefs.q ?? "";
    const nextAsset = urlPrefs.asset ?? null;

    setView(nextView);
    setSeverity(nextSeverity);
    setStatus(nextStatus);
    setVulnclass(nextVulnclass);
    setTask(nextTask);
    setSort(nextSort);
    if (nextQuery) {
      setSearch(nextQuery);
      setQuery(nextQuery);
    }
    if (nextView === "asset" && nextAsset) setAssetScope(nextAsset);
    hydratedInitialFilter.current = JSON.stringify([
      nextSeverity,
      nextStatus,
      nextVulnclass,
      nextTask,
      nextSort,
      nextQuery,
    ]);
    setPreferencesHydrated(true);
  }, []);

  // Persist to localStorage and sync URL query params whenever hydrated filters change.
  React.useEffect(() => {
    if (!preferencesHydrated) return;
    setLocalStorageValue(
      FINDING_LIST_PREFERENCE_KEY,
      JSON.stringify({ view, severity, status, vulnclass, task, sort }),
    );
    const nextQs = serializeFindingSearchParams({
      view,
      severity,
      status,
      vulnclass,
      task,
      sort,
      query,
      assetScope,
    });
    const parsed = parseFindingSearchParams(searchParams);
    const currentQs = serializeFindingSearchParams({
      view: parsed.view ?? "flat",
      severity: parsed.severity ?? "all",
      status: parsed.status ?? "all",
      vulnclass: parsed.vulnclass ?? "all",
      task: parsed.task ?? "all",
      sort: parsed.sort ?? "severity",
      query: parsed.q ?? "",
      assetScope: parsed.asset ?? null,
    });
    if (nextQs !== currentQs) {
      router.replace(nextQs ? `${pathname}?${nextQs}` : pathname, { scroll: false });
    }
  }, [
    assetScope,
    pathname,
    preferencesHydrated,
    query,
    router,
    searchParams,
    severity,
    sort,
    status,
    task,
    view,
    vulnclass,
  ]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const setFindings = React.useCallback((update: (current: Finding[]) => Finding[]) => {
    setFlat((current) => ({ ...current, items: update(current.items) }));
    setGroupFindings((current) => {
      const next: Record<string, GroupFindingsState> = {};
      for (const [key, state] of Object.entries(current)) {
        next[key] = { ...state, items: update(state.items) };
      }
      return next;
    });
  }, []);

  const exportState = useFindingsSelectionAndExport({ severity, status, vulnclass, task, query, sort });

  const flatRequest = React.useRef(0);
  const assetTreeRequest = React.useRef(0);
  const groupRequests = React.useRef<Record<string, number>>({});
  const groupsRequest = React.useRef(0);
  const flatStateRef = React.useRef(flat);
  const expandedGroupsRef = React.useRef(expandedGroups);
  const groupFindingsRef = React.useRef(groupFindings);
  const visibleGroupKeysRef = React.useRef<Set<string>>(new Set());
  flatStateRef.current = flat;
  expandedGroupsRef.current = expandedGroups;
  groupFindingsRef.current = groupFindings;
  visibleGroupKeysRef.current = new Set(groups.map(findingGroupKey));

  const activeAssetScope = view === "asset" ? assetScope : null;

  const loadFlat = React.useCallback(async () => {
    const requestFilter = filterFingerprint;
    if (activeFilterFingerprint.current !== requestFilter) return;
    const request = ++flatRequest.current;
    setFlat((current) => ({ ...current, loading: true }));
    try {
      const result = await api.findingsPage({
        page: flatPage,
        pageSize: flatPageSize,
        severity,
        status,
        vulnclass,
        task,
        query,
        sort,
        assetScope: activeAssetScope ?? undefined,
      });
      if (request !== flatRequest.current || activeFilterFingerprint.current !== requestFilter) return;
      setFlat({ items: result.items, total: result.total, loaded: true, loading: false });
      setLoadError("");
    } catch (error) {
      if (request !== flatRequest.current || activeFilterFingerprint.current !== requestFilter) return;
      setFlat((current) => ({ ...current, loading: false }));
      setLoadError((error as Error).message || "Unknown error");
    }
  }, [activeAssetScope, filterFingerprint, flatPage, flatPageSize, severity, status, vulnclass, task, query, sort]);

  const loadAssetTree = React.useCallback(async () => {
    const requestFilter = filterFingerprint;
    if (activeFilterFingerprint.current !== requestFilter) return;
    const request = ++assetTreeRequest.current;
    setAssetTree((current) => ({ ...current, loading: true }));
    try {
      const result = await api.findingAssetTree({ severity, status, vulnclass, task, query, sort });
      if (request !== assetTreeRequest.current || activeFilterFingerprint.current !== requestFilter) return;
      setAssetTree({
        nodes: result.nodes ?? [],
        findingTotal: result.finding_total ?? 0,
        truncated: Boolean(result.truncated),
        droppedKinds: result.dropped_kinds ?? [],
        loaded: true,
        loading: false,
      });
      setLoadError("");
    } catch (e) {
      if (request !== assetTreeRequest.current || activeFilterFingerprint.current !== requestFilter) return;
      setAssetTree((current) => ({ ...current, loading: false }));
      const msg = (e as Error).message || "Unknown error";
      setLoadError(msg);
      toast.error(t("toast.assetTreeFailed", { error: msg }));
    }
  }, [filterFingerprint, severity, status, vulnclass, task, query, sort, t]);

  const refreshGroups = React.useCallback(async () => {
    const requestFilter = filterFingerprint;
    if (activeFilterFingerprint.current !== requestFilter) return;
    const request = ++groupsRequest.current;
    try {
      const result = await api.findingGroups({ page, pageSize, severity, status, vulnclass, task, query, sort });
      if (request !== groupsRequest.current || activeFilterFingerprint.current !== requestFilter) return;
      setGroups(result.items);
      setGroupTotal(result.total);
      setTotal(result.finding_total);
      setLoadError("");
    } catch (error) {
      if (request !== groupsRequest.current || activeFilterFingerprint.current !== requestFilter) return;
      setLoadError((error as Error).message || "Unknown error");
    }
  }, [filterFingerprint, page, pageSize, severity, status, vulnclass, task, query, sort]);

  const loadGroup = React.useCallback(
    async (key: string, groupPage: number, groupPageSize: number) => {
      const request = (groupRequests.current[key] ?? 0) + 1;
      const requestFilter = filterFingerprint;
      if (activeFilterFingerprint.current !== requestFilter) return;
      groupRequests.current[key] = request;
      setGroupFindings((current) => ({
        ...current,
        [key]: {
          items: current[key]?.items ?? [],
          total: current[key]?.total ?? 0,
          page: groupPage,
          pageSize: groupPageSize,
          loaded: current[key]?.loaded ?? false,
          loading: true,
        },
      }));
      try {
        const result = await api.findingsPage({
          page: groupPage,
          pageSize: groupPageSize,
          severity,
          status,
          vulnclass,
          task: key,
          query,
          sort,
        });
        if (groupRequests.current[key] !== request || activeFilterFingerprint.current !== requestFilter) return;
        setGroupFindings((current) => ({
          ...current,
          [key]: {
            items: result.items,
            total: result.total,
            page: result.page,
            pageSize: result.page_size,
            loaded: true,
            loading: false,
          },
        }));
      } catch (error) {
        if (groupRequests.current[key] !== request || activeFilterFingerprint.current !== requestFilter) return;
        setGroupFindings((current) => ({
          ...current,
          [key]: {
            ...(current[key] ?? { items: [], total: 0, page: groupPage, pageSize: groupPageSize, loaded: false }),
            loading: false,
          },
        }));
        setLoadError((error as Error).message || "Unknown error");
      }
    },
    [filterFingerprint, severity, status, vulnclass, query, sort],
  );

  React.useEffect(() => {
    for (const [key, state] of Object.entries(groupFindings)) {
      if (!state.loaded || state.loading) continue;
      const lastPage = Math.max(1, Math.ceil(state.total / state.pageSize));
      if (state.page > lastPage) void loadGroup(key, lastPage, state.pageSize);
    }
  }, [groupFindings, loadGroup]);

  const toggleGroup = React.useCallback(
    (key: string) => {
      const opening = !expandedGroups.has(key);
      const next = new Set(expandedGroups);
      if (opening) next.add(key);
      else next.delete(key);
      setExpandedGroups(next);
      const state = groupFindings[key];
      if (opening && !state?.loaded && !state?.loading) {
        void loadGroup(key, state?.page ?? 1, state?.pageSize ?? 10);
      }
    },
    [expandedGroups, groupFindings, loadGroup],
  );

  const retryLoad = React.useCallback(() => {
    setLoadError("");
    if (view === "asset") {
      void loadFlat();
      void loadAssetTree();
      return;
    }
    if (view === "flat") {
      void loadFlat();
      return;
    }
    void refreshGroups();
    for (const key of expandedGroupsRef.current) {
      const state = groupFindingsRef.current[key];
      if (state) void loadGroup(key, state.page, state.pageSize);
    }
  }, [loadAssetTree, loadFlat, loadGroup, refreshGroups, view]);

  const refreshAfterMutation = React.useCallback(
    (finding: Finding, removed = false) => {
      if (view === "asset") {
        void loadFlat();
        void loadAssetTree();
        return;
      }
      if (view === "flat") {
        void loadFlat();
        return;
      }
      void refreshGroups();
      const key = finding.task_id ?? UNASSIGNED_TASK;
      const state = groupFindingsRef.current[key];
      if (state?.loaded) {
        const nextTotal = Math.max(0, state.total - (removed ? 1 : 0));
        const lastPage = Math.max(1, Math.ceil(nextTotal / state.pageSize));
        void loadGroup(key, Math.min(state.page, lastPage), state.pageSize);
      }
    },
    [loadAssetTree, loadFlat, loadGroup, refreshGroups, view],
  );

  const mutations = useFindingsMutations({
    status,
    expanded,
    setExpanded,
    setFindings,
    setSelectedIds: exportState.setSelectedIds,
    setTotal,
    setFlat,
    setStats,
    refreshAfterMutation,
  });

  React.useEffect(() => {
    void filterFingerprint;
    setPage(1);
    setExpanded(null);
    setExpandedGroups(new Set());
    setGroupFindings({});
    setFlatPage(1);
    setFlat(EMPTY_FLAT_STATE);
    if (hydratedInitialFilter.current === filterFingerprint) hydratedInitialFilter.current = null;
    else setAssetScope(null);
    setAssetTree(EMPTY_ASSET_TREE);
  }, [filterFingerprint]);

  React.useEffect(() => {
    void assetScope;
    setFlatPage(1);
  }, [assetScope]);

  React.useEffect(() => {
    if (!preferencesHydrated || view !== "asset") return;
    void activeRetestFingerprint;
    void loadAssetTree();
  }, [activeRetestFingerprint, loadAssetTree, preferencesHydrated, view]);

  React.useEffect(() => {
    if (!preferencesHydrated) return;
    void activeRetestFingerprint;
    const refresh = () => {
      if (view === "flat" || view === "asset") {
        if (!flatStateRef.current.loading) void loadFlat();
        return;
      }
      void refreshGroups();
      for (const key of expandedGroupsRef.current) {
        if (!visibleGroupKeysRef.current.has(key)) continue;
        const state = groupFindingsRef.current[key];
        if (state?.loaded && !state.loading) void loadGroup(key, state.page, state.pageSize);
      }
    };
    refresh();
    if (view === "asset") return;
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [activeRetestFingerprint, loadFlat, loadGroup, preferencesHydrated, refreshGroups, view]);

  React.useEffect(() => {
    const lastPage = Math.max(1, Math.ceil(groupTotal / pageSize));
    if (page > lastPage) setPage(lastPage);
  }, [groupTotal, page, pageSize]);

  React.useEffect(() => {
    if (!flat.loaded) return;
    const lastPage = Math.max(1, Math.ceil(flat.total / flatPageSize));
    if (flatPage > lastPage) setFlatPage(lastPage);
  }, [flat.loaded, flat.total, flatPage, flatPageSize]);

  React.useEffect(() => {
    let alive = true;
    const load = () => {
      api
        .findingStats()
        .then((s) => {
          if (alive) {
            setStats(s);
            setStatsLoaded(true);
          }
        })
        .catch(() => {
          // Keep the previous aggregate snapshot until the next poll.
        });
    };
    load();
    const timer = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  React.useEffect(() => {
    if (!statsLoaded) return;
    if (vulnclass !== "all" && !stats.vulnclasses.includes(vulnclass)) setVulnclass("all");
    if (
      task !== "all" &&
      task !== UNASSIGNED_TASK &&
      !(stats.tasks ?? []).some((option) => String(option.id) === task)
    ) {
      setTask("all");
    }
  }, [stats, statsLoaded, task, vulnclass]);

  const registerStartedRetest = React.useCallback(
    (findingId: string, retest: { id: number; conversation_id?: number | null; status: string }) => {
      if (!findingId || retest.conversation_id == null || !["pending", "running"].includes(retest.status)) return;
      retestRefreshVersion.current++;
      const active: ActiveFindingRetest = {
        id: retest.id,
        finding_id: findingId,
        conversation_id: retest.conversation_id,
        status: retest.status === "pending" ? "pending" : "running",
      };
      setActiveRetests((current) => ({ ...current, [findingId]: active }));
    },
    [],
  );

  const filteredTotal = view === "grouped" ? total : flat.total;
  const assetPath = React.useMemo(
    () => (view === "asset" ? assetPathOf(assetTree.nodes, assetScope) : []),
    [assetScope, assetTree.nodes, view],
  );

  return {
    view,
    setView,
    severity,
    setSeverity,
    status,
    setStatus,
    vulnclass,
    setVulnclass,
    task,
    setTask,
    sort,
    setSort,
    search,
    setSearch,
    expanded,
    flat,
    flatPage,
    setFlatPage,
    flatPageSize,
    setFlatPageSize,
    assetTree,
    assetScope,
    setAssetScope,
    assetPath,
    loadAssetTree,
    groups,
    groupTotal,
    expandedGroups,
    groupFindings,
    toggleGroup,
    loadGroup,
    page,
    setPage,
    pageSize,
    setPageSize,
    stats,
    filteredTotal,
    loadError,
    retryLoad,
    activeRetests,
    retestFinding,
    setRetestFinding,
    registerStartedRetest,
    ...mutations,
    ...exportState,
  };
}
