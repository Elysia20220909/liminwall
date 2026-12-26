"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { AlertCircleIcon, RadioTowerIcon, RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { LinkTrafficDialog } from "@/components/link-traffic-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { fmtBytes } from "@/lib/format";
import { useStoredSortPreference } from "@/lib/sort-preference";
import type { TrafficDetail, TrafficExchange, TrafficHost, TrafficResp } from "@/lib/types";
import { cn } from "@/lib/utils";

import { TrafficDeleteDialog } from "./_components/traffic-delete-dialog";
import { TrafficDetailSheet } from "./_components/traffic-detail-sheet";
import {
  METHODS,
  parseNonNegInt,
  parseOption,
  parsePageSize,
  SORT_FIELDS,
  SORT_STORAGE_KEY,
  type SortField,
  STATUS_BUCKETS,
  type TrafficDeleteMode,
} from "./_components/traffic-helpers";
import { TrafficTable } from "./_components/traffic-table";
import { TrafficToolbar } from "./_components/traffic-toolbar";

function TrafficPageContent() {
  const t = useTranslations("traffic");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialHost = searchParams.get("host") ?? "";
  const initialQuery = searchParams.get("q") ?? "";
  const initialBody = searchParams.get("body") ?? "";
  const initialPath = searchParams.get("path") ?? "";
  const initialStatus = parseOption(searchParams.get("status"), STATUS_BUCKETS);
  const initialRespMin = searchParams.get("resp_min") ?? "";
  const initialRespMax = searchParams.get("resp_max") ?? "";

  const [selectedFlows, setSelectedFlows] = React.useState<Set<string>>(() => new Set());
  const [linking, setLinking] = React.useState(false);
  const [page, setPage] = React.useState(() => parseNonNegInt(searchParams.get("page"), 0));
  const [size, setSize] = React.useState(() => parsePageSize(searchParams.get("size")));
  const [host, setHost] = React.useState(initialHost);
  const [hostQ, setHostQ] = React.useState(initialHost.trim());
  const [query, setQuery] = React.useState(initialQuery);
  const [queryQ, setQueryQ] = React.useState(initialQuery.trim());
  const [method, setMethod] = React.useState(() => parseOption(searchParams.get("method"), METHODS));

  const [body, setBody] = React.useState(initialBody);
  const [bodyQ, setBodyQ] = React.useState(initialBody.trim());
  const [path, setPath] = React.useState(initialPath);
  const [pathQ, setPathQ] = React.useState(initialPath.trim());
  const [statusFilter, setStatusFilter] = React.useState(initialStatus);
  const [respMin, setRespMin] = React.useState(initialRespMin);
  const [respMinQ, setRespMinQ] = React.useState(initialRespMin.trim());
  const [respMax, setRespMax] = React.useState(initialRespMax);
  const [respMaxQ, setRespMaxQ] = React.useState(initialRespMax.trim());
  const [advancedOpen, setAdvancedOpen] = React.useState(
    () => Boolean(initialBody || initialPath || initialRespMin || initialRespMax) || initialStatus !== "all",
  );
  const [sort, setSort] = useStoredSortPreference<SortField>(SORT_STORAGE_KEY, SORT_FIELDS, "ts", "desc");

  const [traffic, setTraffic] = React.useState<TrafficResp | null>(null);
  const [loadError, setLoadError] = React.useState("");
  const [selected, setSelected] = React.useState<TrafficExchange | null>(null);
  const [detail, setDetail] = React.useState<TrafficDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);

  const [hosts, setHosts] = React.useState<TrafficHost[]>([]);
  const [selectedHosts, setSelectedHosts] = React.useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = React.useState(false);

  const [deleteMode, setDeleteMode] = React.useState<TrafficDeleteMode | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [reloadTick, setReloadTick] = React.useState(0);

  React.useEffect(() => {
    const timer = setTimeout(() => setHostQ(host.trim()), 300);
    return () => clearTimeout(timer);
  }, [host]);
  React.useEffect(() => {
    const timer = setTimeout(() => setQueryQ(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);
  React.useEffect(() => {
    const timer = setTimeout(() => setBodyQ(body.trim()), 300);
    return () => clearTimeout(timer);
  }, [body]);
  React.useEffect(() => {
    const timer = setTimeout(() => setPathQ(path.trim()), 300);
    return () => clearTimeout(timer);
  }, [path]);
  React.useEffect(() => {
    const timer = setTimeout(() => setRespMinQ(respMin.trim()), 300);
    return () => clearTimeout(timer);
  }, [respMin]);
  React.useEffect(() => {
    const timer = setTimeout(() => setRespMaxQ(respMax.trim()), 300);
    return () => clearTimeout(timer);
  }, [respMax]);

  const activeAdvancedCount =
    Number(Boolean(bodyQ)) +
    Number(Boolean(pathQ)) +
    Number(statusFilter !== "all") +
    Number(Boolean(respMinQ || respMaxQ));

  const resetAdvancedFilters = () => {
    setBody("");
    setBodyQ("");
    setPath("");
    setPathQ("");
    setStatusFilter("all");
    setRespMin("");
    setRespMinQ("");
    setRespMax("");
    setRespMaxQ("");
  };

  // Reset to page 0 only after initial mount when any filter/size/sort changes.
  const filterKey = `${hostQ}\0${queryQ}\0${method}\0${size}\0${bodyQ}\0${pathQ}\0${statusFilter}\0${respMinQ}\0${respMaxQ}\0${sort.field}\0${sort.direction}`;
  const prevFilterKeyRef = React.useRef(filterKey);
  React.useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      setPage(0);
    }
  }, [filterKey]);

  // Sync active filters and pagination to URL search params.
  const currentSearch = searchParams.toString();
  React.useEffect(() => {
    const sp = new URLSearchParams();
    if (hostQ) sp.set("host", hostQ);
    if (queryQ) sp.set("q", queryQ);
    if (method !== "all") sp.set("method", method);
    if (bodyQ) sp.set("body", bodyQ);
    if (pathQ) sp.set("path", pathQ);
    if (statusFilter !== "all") sp.set("status", statusFilter);
    if (respMinQ) sp.set("resp_min", respMinQ);
    if (respMaxQ) sp.set("resp_max", respMaxQ);
    if (size !== 50) sp.set("size", String(size));
    if (page > 0) sp.set("page", String(page));
    const nextSearch = sp.toString();
    if (nextSearch !== currentSearch) {
      router.replace(nextSearch ? `${pathname}?${nextSearch}` : pathname, { scroll: false });
    }
  }, [
    bodyQ,
    currentSearch,
    hostQ,
    method,
    page,
    pathQ,
    pathname,
    queryQ,
    respMaxQ,
    respMinQ,
    router,
    size,
    statusFilter,
  ]);

  // Load current page. Auto-refresh only on page 0 so history paging stays stable.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadTick is an explicit manual-refetch trigger.
  React.useEffect(() => {
    let alive = true;
    const load = () => {
      api
        .traffic(page, size, hostQ, method, queryQ, {
          body: bodyQ,
          path: pathQ,
          status: statusFilter,
          respMin: respMinQ,
          respMax: respMaxQ,
          sort: sort.field,
          order: sort.direction,
        })
        .then((r) => {
          if (!alive) return;
          setTraffic(r);
          setLoadError("");
        })
        .catch((e: Error) => {
          if (!alive) return;
          setLoadError(
            e.message || (t.has("error.loadFailed") ? t("error.loadFailed") : "トラフィックの読み込みに失敗しました"),
          );
        });
      api
        .trafficHosts()
        .then((r) => {
          if (alive) setHosts(r.hosts ?? []);
        })
        .catch(() => {
          // Keep the last successful host list during transient refresh failures.
        });
    };
    load();
    const timer = setInterval(() => {
      if (page !== 0) return;
      load();
    }, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [page, size, hostQ, method, queryQ, bodyQ, pathQ, statusFilter, respMinQ, respMaxQ, sort, reloadTick, t]);

  const requestDelete = (mode: TrafficDeleteMode): Promise<{ deleted: number; reclaimed?: number }> => {
    if (mode === "all") return api.trafficDeleteAll();
    if (mode === "selected") return api.trafficDeleteHosts(selectedHosts);
    return api.trafficDeleteHost(hostQ);
  };

  const confirmDelete = () => {
    if (!deleteMode) return;
    setDeleting(true);
    const mode = deleteMode;
    requestDelete(mode)
      .then((r) => {
        setDeleteMode(null);
        setSelected(null);
        setDetail(null);
        if (mode !== "filter") {
          setSelectedHosts([]);
          setPickerOpen(false);
        }
        if (mode === "all") {
          const reclaimed = r.reclaimed ?? 0;
          toast.success(
            reclaimed > 0
              ? t("toast.purgedWithSpace", { deleted: r.deleted, space: fmtBytes(reclaimed) })
              : t("toast.purged", { deleted: r.deleted }),
          );
        } else {
          toast.success(
            t.has("toast.deleted")
              ? t("toast.deleted", { deleted: r.deleted })
              : `トラフィック ${r.deleted}件を削除しました`,
          );
        }
        setPage(0);
        setReloadTick((n) => n + 1);
      })
      .catch((e: Error) => {
        if (mode === "all") {
          toast.error(t("toast.purgeFailed", { msg: e.message }));
        } else {
          toast.error(
            t.has("toast.deleteFailed")
              ? t("toast.deleteFailed", { msg: e.message })
              : `削除に失敗しました：${e.message}`,
          );
        }
      })
      .finally(() => setDeleting(false));
  };

  React.useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    let alive = true;
    setDetailLoading(true);
    setDetail(null);
    api
      .trafficExchange(selected.id)
      .then((d) => {
        if (alive) setDetail(d);
      })
      .catch(() => {
        if (alive) setDetail({ req: t("detail.loadFailed"), resp: "" });
      })
      .finally(() => {
        if (alive) setDetailLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selected, t]);

  const toggleSort = (field: SortField) =>
    setSort((prev) =>
      prev.field === field
        ? { field, direction: prev.direction === "asc" ? "desc" : "asc" }
        : { field, direction: "desc" },
    );

  const exchanges = React.useMemo(() => traffic?.exchanges ?? [], [traffic]);
  const total = traffic?.total ?? exchanges.length;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const rangeStart = total === 0 ? 0 : page * size + 1;
  const rangeEnd = page * size + exchanges.length;
  const retryLabel = t.has("error.retry") ? t("error.retry") : "再試行";

  const emptyMessage = React.useMemo(() => {
    if (traffic === null && loadError) {
      return t.has("error.loadFailed") ? t("error.loadFailed") : "トラフィックの読み込みに失敗しました";
    }
    if (traffic === null) return t("table.loading");
    return t("table.empty");
  }, [loadError, t, traffic]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-xs font-medium",
              traffic?.enabled
                ? "border-input bg-card border-l-2 border-l-[var(--tone-green)] text-[var(--tone-green)]"
                : "border-border bg-secondary text-muted-foreground",
            )}
          >
            <RadioTowerIcon className="size-3.5" aria-hidden="true" />
            {traffic?.enabled ? t("recording") : t("stopped")}
          </span>
          {traffic?.proxy ? (
            <span className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere]">{traffic.proxy}</span>
          ) : null}
          <span className="text-muted-foreground text-xs tabular-nums">
            {t.rich("total", {
              n: () => <span className="tabular-nums">{traffic?.count ?? 0}</span>,
            })}
          </span>
        </div>
      </div>

      {loadError ? (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircleIcon className="size-4 shrink-0" aria-hidden="true" />
            <AlertDescription className="text-destructive/90 [overflow-wrap:anywhere]">{loadError}</AlertDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-7 shrink-0"
            onClick={() => {
              setLoadError("");
              setReloadTick((n) => n + 1);
            }}
          >
            <RefreshCwIcon className="size-3.5" aria-hidden="true" />
            {retryLabel}
          </Button>
        </Alert>
      ) : null}

      <TrafficToolbar
        pickerOpen={pickerOpen}
        onPickerOpenChange={setPickerOpen}
        hosts={hosts}
        selectedHosts={selectedHosts}
        onSelectedHostsChange={setSelectedHosts}
        onDeleteSelectedHosts={() => setDeleteMode("selected")}
        host={host}
        onHostChange={setHost}
        hostQ={hostQ}
        deleting={deleting}
        totalCount={traffic?.count ?? 0}
        onDeleteHostFilter={() => setDeleteMode("filter")}
        onPurgeAll={() => setDeleteMode("all")}
        query={query}
        onQueryChange={setQuery}
        method={method}
        onMethodChange={setMethod}
        advancedOpen={advancedOpen}
        onAdvancedOpenChange={setAdvancedOpen}
        activeAdvancedCount={activeAdvancedCount}
        body={body}
        onBodyChange={setBody}
        path={path}
        onPathChange={setPath}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        respMin={respMin}
        onRespMinChange={setRespMin}
        respMax={respMax}
        onRespMaxChange={setRespMax}
        onResetAdvanced={resetAdvancedFilters}
        size={size}
        onSizeChange={setSize}
        page={page}
        pageCount={pageCount}
        rangeStart={rangeStart}
        rangeEnd={rangeEnd}
        total={total}
        onPrevPage={() => setPage((p) => Math.max(0, p - 1))}
        onNextPage={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
      />

      {selectedFlows.size > 0 ? (
        <div className="bg-card flex flex-wrap items-center gap-2 rounded-md border px-3 py-2">
          <span className="text-sm tabular-nums">{t("selection.selected", { count: selectedFlows.size })}</span>
          <Button variant="outline" size="sm" onClick={() => setLinking(true)}>
            {t("selection.linkToVuln")}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSelectedFlows(new Set())}>
            {t("selection.clear")}
          </Button>
        </div>
      ) : null}

      <TrafficTable
        exchanges={exchanges}
        selected={selected}
        selectedFlows={selectedFlows}
        onSelectedFlowsChange={setSelectedFlows}
        onSelectExchange={setSelected}
        sort={sort}
        onToggleSort={toggleSort}
        emptyMessage={emptyMessage}
      />

      {linking ? (
        <LinkTrafficDialog
          trafficIds={[...selectedFlows]}
          onClose={() => setLinking(false)}
          onBound={() => setSelectedFlows(new Set())}
        />
      ) : null}

      <TrafficDetailSheet
        selected={selected}
        detail={detail}
        loading={detailLoading}
        onClose={() => setSelected(null)}
      />

      <TrafficDeleteDialog
        mode={deleteMode}
        deleting={deleting}
        totalCount={traffic?.count ?? 0}
        selectedHosts={selectedHosts}
        hostFilter={hostQ}
        onClose={() => setDeleteMode(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function TrafficPage() {
  return (
    <React.Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <TrafficPageContent />
    </React.Suspense>
  );
}
