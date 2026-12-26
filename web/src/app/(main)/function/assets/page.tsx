"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { KeyRoundIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { AssetDslSearch } from "@/components/asset-dsl-search";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { TableCell, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import type { Asset, Company } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  AssetCard,
  Chips,
  CompanyDialog,
  CompanyTabPanel,
  MethodBadge,
  statusTone,
  TABS,
} from "./_components/asset-dialogs";

const VALID_TABS = new Set(TABS.map((item) => item.key));

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function parseTabParam(raw: string | null): string {
  return raw && VALID_TABS.has(raw) ? raw : "company";
}

function buildAssetsSearch(tab: string, query: string): string {
  const params = new URLSearchParams();
  if (tab !== "company") params.set("tab", tab);
  const trimmed = query.trim();
  if (tab !== "company" && trimmed) params.set("q", trimmed);
  return params.toString();
}

function AssetsPageInner() {
  const t = useTranslations("assets");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const deleteAssetsOptId = React.useId();

  const initialTab = parseTabParam(searchParams.get("tab"));
  const initialQuery = initialTab === "company" ? "" : (searchParams.get("q") ?? "");

  const [rows, setRows] = React.useState<Asset[]>([]);
  const [total, setTotal] = React.useState(0);
  const [companies, setCompanies] = React.useState<Company[]>([]);
  const [companiesLoaded, setCompaniesLoaded] = React.useState(false);
  const [companiesLoading, setCompaniesLoading] = React.useState(false);
  const [companiesError, setCompaniesError] = React.useState("");
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [tab, setTab] = React.useState(initialTab);
  const [query, setQuery] = React.useState(initialQuery);
  const [loaded, setLoaded] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [page, setPage] = React.useState(0);
  const [size, setSize] = React.useState(50);
  const [dslError, setDslError] = React.useState("");
  const [fetchError, setFetchError] = React.useState("");
  const [refreshKey, setRefreshKey] = React.useState(0);
  const assetsRequestRef = React.useRef(0);
  const metaRequestRef = React.useRef(0);
  const [rowsTab, setRowsTab] = React.useState("");
  const lastUrlQsRef = React.useRef(searchParams.toString());

  // asset selection & delete
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  const [deleteIds, setDeleteIds] = React.useState<number[]>([]);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  // company delete
  const [companyDeleteTarget, setCompanyDeleteTarget] = React.useState<Company | null>(null);
  const [companyDeleteAssets, setCompanyDeleteAssets] = React.useState(false);
  const [companyDeleting, setCompanyDeleting] = React.useState(false);

  const replaceUrl = React.useCallback(
    (nextTab: string, nextQuery: string) => {
      const nextQs = buildAssetsSearch(nextTab, nextQuery);
      if (nextQs === lastUrlQsRef.current) return;
      lastUrlQsRef.current = nextQs;
      router.replace(nextQs ? `${pathname}?${nextQs}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  // Sync external URL navigation (e.g. Back/Forward) into local state.
  React.useEffect(() => {
    const currentQs = searchParams.toString();
    if (currentQs === lastUrlQsRef.current) return;
    lastUrlQsRef.current = currentQs;
    const urlTab = parseTabParam(searchParams.get("tab"));
    const urlQuery = urlTab === "company" ? "" : (searchParams.get("q") ?? "");
    setTab((prevTab) => {
      if (prevTab !== urlTab) {
        setSelected(new Set());
        setRows([]);
        setRowsTab("");
        setTotal(0);
        setLoaded(false);
        setDslError("");
        setFetchError("");
        setPage(0);
      }
      return urlTab;
    });
    setQuery(urlQuery);
  }, [searchParams]);

  // Debounce URL query updates while typing in the DSL search box.
  React.useEffect(() => {
    const tid = window.setTimeout(() => {
      replaceUrl(tab, query);
    }, 300);
    return () => window.clearTimeout(tid);
  }, [tab, query, replaceUrl]);

  const handleTabChange = (nextTab: string) => {
    if (nextTab === tab) return;
    setTab(nextTab);
    setQuery("");
    setDslError("");
    setFetchError("");
    setSelected(new Set());
    setRows([]);
    setRowsTab("");
    setTotal(0);
    setLoaded(false);
    setPage(0);
    replaceUrl(nextTab, "");
  };

  // Companies + per-type counts (tab badges) — loaded on demand, no background polling.
  const loadMeta = React.useCallback(() => {
    const req = ++metaRequestRef.current;
    setCompaniesLoading(true);
    setCompaniesError("");
    void api
      .companies()
      .then((list) => {
        if (metaRequestRef.current !== req) return;
        setCompanies(list);
        setCompaniesError("");
      })
      .catch((e) => {
        if (metaRequestRef.current !== req) return;
        setCompaniesError(errorMessage(e));
      })
      .finally(() => {
        if (metaRequestRef.current === req) {
          setCompaniesLoading(false);
          setCompaniesLoaded(true);
        }
      });
    void api
      .assetCounts()
      .then(setCounts)
      .catch(() => {
        /* Keep the last successful counters on a transient failure. */
      });
  }, []);

  // Manual refresh: reload counts/companies and re-fetch the current page.
  const refresh = React.useCallback(() => {
    loadMeta();
    setRefreshKey((k) => k + 1);
    setSelected(new Set());
  }, [loadMeta]);

  const toggleSelect = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = (ids: number[]) => {
    setSelected((prev) => {
      const allSelected = ids.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) {
        ids.forEach((id) => {
          next.delete(id);
        });
      } else {
        ids.forEach((id) => {
          next.add(id);
        });
      }
      return next;
    });
  };

  const openDelete = (ids: number[]) => {
    setDeleteIds(ids);
    setDeleteOpen(true);
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      const res = await api.deleteAssets(deleteIds);
      toast.success(t("toast.deleted", { count: res.deleted }));
      setSelected(new Set());
      refresh();
    } catch (e) {
      toast.error(t("toast.deleteFailed", { msg: errorMessage(e) }));
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  const confirmDeleteCompany = async () => {
    if (!companyDeleteTarget) return;
    setCompanyDeleting(true);
    try {
      const res = await api.deleteCompany(companyDeleteTarget.id, companyDeleteAssets);
      const msg =
        companyDeleteAssets && res.assets_deleted > 0
          ? t("toast.companyDeletedWithAssets", { count: res.assets_deleted })
          : t("toast.companyDeleted");
      toast.success(msg);
      refresh();
    } catch (e) {
      toast.error(t("toast.deleteFailed", { msg: errorMessage(e) }));
    } finally {
      setCompanyDeleting(false);
      setCompanyDeleteTarget(null);
      setCompanyDeleteAssets(false);
    }
  };

  React.useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: these controls intentionally reset server pagination.
  React.useEffect(() => setPage(0), [tab, size, query]);

  const dslMode = query.trim() !== "";

  // Server-side paginated page loader for the active data tab (company tab excluded).
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey is an explicit manual-reload trigger.
  React.useEffect(() => {
    if (tab === "company") return;
    const request = ++assetsRequestRef.current;
    const dsl = query.trim();
    setLoading(true);
    setFetchError("");
    const offset = page * size;
    const run = async () => {
      try {
        const r = dsl ? await api.searchAssets(dsl, tab, size, offset) : await api.assets(tab, size, offset);
        if (assetsRequestRef.current !== request) return;
        setRows(r.assets);
        setRowsTab(tab);
        setTotal(r.total);
        setDslError("");
        setFetchError("");
      } catch (e) {
        if (assetsRequestRef.current !== request) return;
        const msg = errorMessage(e);
        setFetchError(msg);
        setDslError(dsl ? msg : "");
        setRows([]);
        setRowsTab(tab);
        setTotal(0);
      } finally {
        if (assetsRequestRef.current === request) {
          setLoading(false);
          setLoaded(true);
        }
      }
    };
    const tid = window.setTimeout(
      () => {
        void run();
      },
      dsl ? 400 : 0,
    );
    return () => {
      window.clearTimeout(tid);
      if (assetsRequestRef.current === request) assetsRequestRef.current++;
    };
  }, [tab, page, size, query, refreshKey]);

  React.useEffect(() => {
    if (tab === "company") return;
    const lastPage = Math.max(0, Math.ceil(total / size) - 1);
    if (page > lastPage) setPage(lastPage);
  }, [page, size, tab, total]);

  const companyById = React.useMemo(() => {
    const m = new Map<number, string>();
    for (const c of companies) m.set(c.id, c.name);
    return m;
  }, [companies]);

  const companyName = (id?: number) => (id ? (companyById.get(id) ?? "") : "");

  const tabCounts: Record<string, number> = { ...counts, company: companies.length };
  const totalAssets = Object.values(counts).reduce((a, b) => a + b, 0);

  const tabData = (type: string): Asset[] => (rowsTab === type ? rows : []);
  const currentRows = tabData(tab);

  const cardProps = {
    loaded,
    loading,
    error: fetchError,
    onRetry: refresh,
    total,
    page,
    size,
    onSize: setSize,
    onPage: setPage,
    rows: currentRows,
    selected,
    onToggleAll: toggleSelectAll,
  };

  const renderSelectCell = (id: number, target: string | number) => (
    <TableCell className="w-8 pr-0">
      <Checkbox
        checked={selected.has(id)}
        onCheckedChange={() => toggleSelect(id)}
        aria-label={t("selectRowAria", { target })}
      />
    </TableCell>
  );

  const renderDeleteCell = (id: number, target: string | number) => (
    <TableCell className="w-8 pl-0">
      <Button
        variant="ghost"
        size="icon"
        className="size-7 text-muted-foreground hover:text-destructive"
        onClick={() => openDelete([id])}
        aria-label={t("deleteAssetAria", { target })}
      >
        <Trash2Icon className="size-3.5" />
      </Button>
    </TableCell>
  );

  const searchBox = (
    <AssetDslSearch
      query={query}
      onChange={setQuery}
      loading={loading}
      error={dslMode ? dslError : ""}
      count={dslMode ? total : undefined}
    />
  );

  const isRefreshing = tab === "company" ? companiesLoading : loading;

  return (
    <div className="flex h-[calc(100vh-6rem)] min-h-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted-foreground">
            {t.rich("totalAssets", {
              count: totalAssets,
              n: (chunks) => <span className="tabular-nums">{chunks}</span>,
            })}
          </span>
          {selected.size > 0 && (
            <Button variant="destructive" size="sm" onClick={() => openDelete(Array.from(selected))}>
              <Trash2Icon className="size-3.5" /> {t("deleteSelected", { count: selected.size })}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={refresh} disabled={isRefreshing}>
            <RefreshCwIcon className={cn("size-4", isRefreshing && "animate-spin")} /> {t("refresh")}
          </Button>
          <CompanyDialog onSaved={refresh} />
        </div>
      </div>

      <Tabs value={tab} onValueChange={handleTabChange} className="flex min-h-0 flex-1 flex-col gap-4">
        <div className="overflow-x-auto overflow-y-hidden">
          <TabsList variant="default">
            {TABS.map((tt) => (
              <TabsTrigger key={tt.key} value={tt.key}>
                <tt.icon className="size-3.5" />
                {t(`tab.${tt.labelKey}`)}
                <span className="ml-1 tabular-nums text-muted-foreground">{tabCounts[tt.key]}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {/* 企業 */}
        <TabsContent value="company" className="mt-0 flex min-h-0 flex-1 flex-col gap-2">
          <CompanyTabPanel
            companies={companies}
            loaded={companiesLoaded}
            loading={companiesLoading}
            error={companiesError}
            onRetry={refresh}
            onSaved={refresh}
            onDelete={(c) => {
              setCompanyDeleteTarget(c);
              setCompanyDeleteAssets(false);
            }}
          />
        </TabsContent>

        {/* ルートドメイン */}
        <TabsContent value="root_domain" className="mt-0 flex min-h-0 flex-1 flex-col gap-2">
          {searchBox}
          <AssetCard cols={["", t("col.domain"), t("col.icp"), t("col.ownerCompany"), ""]} {...cardProps}>
            {tabData("root_domain").map((a) => (
              <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                {renderSelectCell(a.id, a.domain || a.id)}
                <TableCell className="font-mono text-xs font-medium [overflow-wrap:anywhere]">{a.domain}</TableCell>
                <TableCell className="text-xs [overflow-wrap:anywhere]">{a.icp || "—"}</TableCell>
                <TableCell className="text-xs">
                  {companyName(a.company_id) || <span className="text-muted-foreground">{t("unassigned")}</span>}
                </TableCell>
                {renderDeleteCell(a.id, a.domain || a.id)}
              </TableRow>
            ))}
          </AssetCard>
        </TabsContent>

        {/* IP */}
        <TabsContent value="ip" className="mt-0 flex min-h-0 flex-1 flex-col gap-2">
          {searchBox}
          <AssetCard cols={["", "IP", t("col.cSegment"), t("col.boundDomains"), t("col.openPorts"), ""]} {...cardProps}>
            {tabData("ip").map((a) => (
              <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                {renderSelectCell(a.id, a.ip || a.id)}
                <TableCell className="font-mono text-xs font-medium [overflow-wrap:anywhere]">{a.ip}</TableCell>
                <TableCell className="font-mono text-xs [overflow-wrap:anywhere]">{a.c_segment || "—"}</TableCell>
                <TableCell>
                  <Chips items={a.bound_domains ?? []} mono />
                </TableCell>
                <TableCell>
                  <Chips
                    items={(a.open_ports ?? []).map((p) => (p.service ? `${p.port}/${p.service}` : String(p.port)))}
                    mono
                  />
                </TableCell>
                {renderDeleteCell(a.id, a.ip || a.id)}
              </TableRow>
            ))}
          </AssetCard>
        </TabsContent>

        {/* サブドメイン */}
        <TabsContent value="subdomain" className="mt-0 flex min-h-0 flex-1 flex-col gap-2">
          {searchBox}
          <AssetCard
            cols={["", t("col.domain"), t("col.rootDomain"), t("col.recordType"), t("col.recordValue"), ""]}
            {...cardProps}
          >
            {tabData("subdomain").map((a) => {
              const recordVal = Array.isArray(a.record_value) ? a.record_value.join(", ") : (a.record_value ?? "");
              return (
                <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                  {renderSelectCell(a.id, a.domain || a.id)}
                  <TableCell className="font-mono text-xs font-medium [overflow-wrap:anywhere]">{a.domain}</TableCell>
                  <TableCell className="font-mono text-xs [overflow-wrap:anywhere]">{a.root_domain || "—"}</TableCell>
                  <TableCell className="text-xs">{a.record_type || "—"}</TableCell>
                  <TableCell className="max-w-xs font-mono text-xs [overflow-wrap:anywhere]">
                    {recordVal || "—"}
                  </TableCell>
                  {renderDeleteCell(a.id, a.domain || a.id)}
                </TableRow>
              );
            })}
          </AssetCard>
        </TabsContent>

        {/* アプリケーション */}
        <TabsContent value="app" className="mt-0 flex min-h-0 flex-1 flex-col gap-2">
          {searchBox}
          <AssetCard cols={["", t("col.appName"), "Bundle ID", t("col.category"), t("col.icp"), ""]} {...cardProps}>
            {tabData("app").map((a) => (
              <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                {renderSelectCell(a.id, a.app_name || a.id)}
                <TableCell className="text-xs font-medium [overflow-wrap:anywhere]">{a.app_name || "—"}</TableCell>
                <TableCell className="font-mono text-xs [overflow-wrap:anywhere]">{a.bundle_id || "—"}</TableCell>
                <TableCell className="text-xs">{a.category || "—"}</TableCell>
                <TableCell className="text-xs [overflow-wrap:anywhere]">{a.app_icp || "—"}</TableCell>
                {renderDeleteCell(a.id, a.app_name || a.id)}
              </TableRow>
            ))}
          </AssetCard>
        </TabsContent>

        {/* サービス */}
        <TabsContent value="service" className="mt-0 flex min-h-0 flex-1 flex-col gap-2">
          {searchBox}
          <AssetCard
            cols={[
              "",
              t("col.service"),
              t("col.domain"),
              "IP",
              t("col.port"),
              t("col.statusCode"),
              t("col.pageTitle"),
              t("col.fingerprint"),
              t("col.auth"),
              "",
            ]}
            {...cardProps}
          >
            {tabData("service").map((a) => {
              const isHttp = a.service_type === "http";
              const svc = a.service_name || (isHttp ? "http" : "") || a.service_type || "";
              let domainCell: React.ReactNode = "—";
              if (isHttp && a.url) {
                domainCell = (
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary hover:underline [overflow-wrap:anywhere]"
                  >
                    {a.domain || a.url}
                  </a>
                );
              } else if (a.domain) {
                domainCell = a.domain;
              }
              return (
                <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                  {renderSelectCell(a.id, a.url || a.domain || a.id)}
                  <TableCell className="text-xs">
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {svc || "—"}
                    </Badge>
                  </TableCell>
                  <TableCell
                    className="max-w-[14rem] font-mono text-xs [overflow-wrap:anywhere]"
                    title={a.domain || a.url}
                  >
                    {domainCell}
                  </TableCell>
                  <TableCell className="font-mono text-xs [overflow-wrap:anywhere]">{a.ip || "—"}</TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {a.port != null && a.port !== 0 ? a.port : "—"}
                  </TableCell>
                  <TableCell>
                    {a.status_code != null ? (
                      <span className={cn("font-mono text-xs font-semibold tabular-nums", statusTone(a.status_code))}>
                        {a.status_code}
                      </span>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="max-w-[12rem] truncate text-xs" title={a.page_title}>
                    {a.page_title || "—"}
                  </TableCell>
                  <TableCell>
                    <Chips items={a.technologies ?? []} />
                  </TableCell>
                  <TableCell>
                    {(a.auth ?? []).length === 0 ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      (() => {
                        const seenAuth = new Map<string, number>();
                        return (a.auth ?? []).map((authItem) => {
                          const item = authItem as Record<string, string>;
                          const label = item.type || item.username || t("authFallback");
                          const n = (seenAuth.get(label) ?? 0) + 1;
                          seenAuth.set(label, n);
                          return (
                            <span key={`${label}#${n}`} className="inline-flex items-center gap-1 text-[11px]">
                              <KeyRoundIcon className="size-3 text-muted-foreground" />
                              <span className="font-mono [overflow-wrap:anywhere]">{label}</span>
                            </span>
                          );
                        });
                      })()
                    )}
                  </TableCell>
                  {renderDeleteCell(a.id, a.url || a.id)}
                </TableRow>
              );
            })}
          </AssetCard>
        </TabsContent>

        {/* エンドポイント */}
        <TabsContent value="endpoint" className="mt-0 flex min-h-0 flex-1 flex-col gap-2">
          {searchBox}
          <AssetCard cols={["", t("col.method"), t("col.fullUrl"), t("col.params"), ""]} {...cardProps}>
            {tabData("endpoint").map((a) => (
              <TableRow key={a.id} className={selected.has(a.id) ? "bg-muted/40" : undefined}>
                {renderSelectCell(a.id, a.url || a.id)}
                <TableCell className="w-16">
                  <MethodBadge method={a.method || ""} />
                </TableCell>
                <TableCell className="max-w-sm font-mono text-xs [overflow-wrap:anywhere]" title={a.url}>
                  {a.url || "—"}
                </TableCell>
                <TableCell>
                  <Chips
                    items={(a.params ?? []).map((p) => {
                      const item = p as Record<string, string>;
                      return item.name ? `${item.name}(${item.location || "?"})` : "?";
                    })}
                    mono
                  />
                </TableCell>
                {renderDeleteCell(a.id, a.url || a.id)}
              </TableRow>
            ))}
          </AssetCard>
        </TabsContent>
      </Tabs>

      <AlertDialog open={deleteOpen} onOpenChange={(o) => !deleting && setDeleteOpen(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t.rich("deleteDialog.body", {
                count: deleteIds.length,
                n: (chunks) => <span className="font-semibold tabular-nums">{chunks}</span>,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
              disabled={deleting}
            >
              {deleting ? t("deleting") : t("deleteDialog.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!companyDeleteTarget}
        onOpenChange={(o) => {
          if (!o && !companyDeleting) {
            setCompanyDeleteTarget(null);
            setCompanyDeleteAssets(false);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("deleteCompanyDialog.title", { name: companyDeleteTarget?.name ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("deleteCompanyDialog.body")}</AlertDialogDescription>
          </AlertDialogHeader>
          <label
            htmlFor={deleteAssetsOptId}
            className="flex cursor-pointer items-center gap-2.5 rounded-[6px] border border-border p-3 transition-colors duration-[120ms] hover:bg-muted/50"
          >
            <Checkbox
              id={deleteAssetsOptId}
              checked={companyDeleteAssets}
              disabled={companyDeleting}
              onCheckedChange={(v) => setCompanyDeleteAssets(!!v)}
            />
            <span className="text-sm leading-snug">
              {t("deleteCompanyDialog.alsoDeleteAssets")}
              <span className="block text-xs text-muted-foreground">{t("deleteCompanyDialog.alsoDeleteHint")}</span>
            </span>
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={companyDeleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={(e) => {
                e.preventDefault();
                void confirmDeleteCompany();
              }}
              disabled={companyDeleting}
            >
              {companyDeleting ? t("deleting") : t("deleteDialog.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function AssetsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex flex-col gap-4">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-10 w-full max-w-xl" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <AssetsPageInner />
    </React.Suspense>
  );
}
