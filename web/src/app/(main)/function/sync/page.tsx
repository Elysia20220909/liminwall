"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import {
  AlertCircleIcon,
  CheckCircle2Icon,
  DownloadIcon,
  Loader2Icon,
  PlugZapIcon,
  RefreshCwIcon,
  SearchIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import type { SSProject, SSTask } from "@/lib/types";
import { cn } from "@/lib/utils";

type SSStatus = {
  exists: boolean;
  configured: boolean;
  enabled: boolean;
  reachable: boolean;
  url?: string;
  tools: string[];
};

type Dimension = "project" | "task";

const ASSET_TYPES = ["subdomain", "service", "app"] as const;

function parseDimension(raw: string | null): Dimension {
  return raw === "task" ? "task" : "project";
}

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

function AssetSyncPageContent() {
  const t = useTranslations("assetSync");
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
      </div>
      <ScopeSentryPanel />
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function AssetSyncPage() {
  return (
    <React.Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <AssetSyncPageContent />
    </React.Suspense>
  );
}

function ScopeSentryPanel() {
  const t = useTranslations("assetSync");
  const [status, setStatus] = React.useState<SSStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = React.useState(true);
  const [statusError, setStatusError] = React.useState("");
  const statusSeqRef = React.useRef(0);

  const loadStatus = React.useCallback(() => {
    const seq = ++statusSeqRef.current;
    setLoadingStatus(true);
    setStatusError("");
    api
      .ssStatus()
      .then((res) => {
        if (seq === statusSeqRef.current) setStatus(res);
      })
      .catch((e: Error) => {
        if (seq !== statusSeqRef.current) return;
        const msg = t("statusLoadFailed", { msg: e.message });
        setStatusError(msg);
        toast.error(msg);
      })
      .finally(() => {
        if (seq === statusSeqRef.current) setLoadingStatus(false);
      });
  }, [t]);

  React.useEffect(() => {
    loadStatus();
    return () => {
      statusSeqRef.current++;
    };
  }, [loadStatus]);

  const ready = Boolean(status?.exists && status.configured && status.enabled);

  return (
    <div className="space-y-4">
      {statusError ? (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircleIcon className="size-4 shrink-0" aria-hidden="true" />
            <AlertDescription className="text-destructive/90 [overflow-wrap:anywhere]">{statusError}</AlertDescription>
          </div>
          <Button variant="outline" size="sm" className="h-7 shrink-0" disabled={loadingStatus} onClick={loadStatus}>
            <RefreshCwIcon className="size-3.5" aria-hidden="true" />
            {t("refresh")}
          </Button>
        </Alert>
      ) : null}
      <DataSourceCard status={status} loading={loadingStatus} ready={ready} onChanged={loadStatus} />
      {ready ? (
        <SyncWorkbench />
      ) : (
        <Card className="bg-card border-border">
          <CardContent className="text-muted-foreground py-8 text-center text-sm">{t("notReady")}</CardContent>
        </Card>
      )}
    </div>
  );
}

// ── データソース状態カード ─────────────────────────────────────────────────────

function DataSourceCard({
  status,
  loading,
  ready,
  onChanged,
}: {
  status: SSStatus | null;
  loading: boolean;
  ready: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations("assetSync");
  const fieldId = React.useId();
  const [url, setUrl] = React.useState("");
  const [apiKey, setApiKey] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (status?.url) setUrl(status.url);
  }, [status?.url]);

  const create = async () => {
    setBusy(true);
    try {
      await api.ssDatasource({});
      toast.success(t("created"));
      onChanged();
    } catch (e) {
      toast.error(t("createFailed", { msg: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!url.trim()) {
      toast.error(t("urlRequired"));
      return;
    }
    setBusy(true);
    try {
      const r = await api.ssDatasource({ url: url.trim(), api_key: apiKey.trim() });
      toast.success(r.enabled ? t("savedEnabled") : t("savedPending"));
      setApiKey("");
      onChanged();
    } catch (e) {
      toast.error(t("saveFailed", { msg: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="bg-card border-border">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <PlugZapIcon className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          <span>ScopeSentry · {t("dsTitle")}</span>
          <StatusBadge status={status} loading={loading} />
        </CardTitle>
        <Button variant="ghost" size="sm" onClick={onChanged} disabled={loading}>
          <RefreshCwIcon
            className={cn("size-4", loading && "animate-spin motion-reduce:animate-none")}
            aria-hidden="true"
          />
          {t("refresh")}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {!status?.exists ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-muted-foreground text-sm [overflow-wrap:anywhere]">{t("notCreatedDesc")}</p>
            <Button onClick={() => void create()} disabled={busy}>
              {t("createDs")}
            </Button>
          </div>
        ) : (
          <>
            {!status.configured ? (
              <p className="text-sm [overflow-wrap:anywhere] text-[var(--tone-amber)]">{t("notConfigured")}</p>
            ) : null}
            {status.configured && !status.enabled ? (
              <p className="text-sm [overflow-wrap:anywhere] text-[var(--tone-amber)]">{t("notEnabled")}</p>
            ) : null}
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`${fieldId}-url`}>{t("mcpUrl")}</Label>
                <Input
                  id={`${fieldId}-url`}
                  className="font-mono text-xs"
                  placeholder={t("mcpUrlPlaceholder")}
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${fieldId}-apikey`}>{t("apiKeyLabel")}</Label>
                <Input
                  id={`${fieldId}-apikey`}
                  type="password"
                  autoComplete="new-password"
                  className="font-mono text-xs"
                  placeholder="ssk_..."
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {/* When workbench is active, keep only the Sync button as Primary. */}
              <Button variant={ready ? "outline" : "default"} onClick={() => void save()} disabled={busy}>
                {t("saveEnable")}
              </Button>
              {status.enabled && status.tools.length > 0 ? (
                <span className="text-muted-foreground font-mono text-xs tabular-nums">
                  {t("toolsFound", { count: status.tools.length })}
                </span>
              ) : null}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status, loading }: { status: SSStatus | null; loading: boolean }) {
  const t = useTranslations("assetSync");
  if (loading || !status) return <Badge variant="secondary">{t("badgeChecking")}</Badge>;
  if (!status.exists) return <Badge variant="destructive">{t("badgeNotCreated")}</Badge>;
  if (!status.configured) return <Badge variant="outline">{t("badgeNotConfigured")}</Badge>;
  if (!status.enabled) return <Badge variant="outline">{t("badgeNotEnabled")}</Badge>;
  if (status.reachable) {
    return (
      <span className="border-input bg-card inline-flex items-center gap-1.5 rounded-[4px] border border-l-2 border-l-[var(--tone-green)] px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap text-[var(--tone-green)] tabular-nums">
        <CheckCircle2Icon className="size-3 shrink-0" aria-hidden="true" />
        {t("badgeConnected")}
      </span>
    );
  }
  return (
    <Badge variant="destructive">
      <AlertCircleIcon className="size-3" aria-hidden="true" />
      {t("badgeUnreachable")}
    </Badge>
  );
}

// ── 同期作業領域（プロジェクト／タスク基準） ──────────────────────────────────────

function SyncWorkbench() {
  const t = useTranslations("assetSync");
  const tp = useTranslations("pagination");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialDim = parseDimension(searchParams.get("dim"));
  const initialSearch = searchParams.get("q") ?? "";

  const [dimension, setDimension] = React.useState<Dimension>(initialDim);
  const [assetTypes, setAssetTypes] = React.useState<Record<string, boolean>>({
    subdomain: true,
    service: true,
    app: true,
  });
  const [createCompany, setCreateCompany] = React.useState(true);

  const [projects, setProjects] = React.useState<SSProject[]>([]);
  const [tasks, setTasks] = React.useState<SSTask[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");
  const [search, setSearch] = React.useState(initialSearch);
  const [searchQ, setSearchQ] = React.useState(initialSearch.trim());
  const [page, setPage] = React.useState(() => parsePositiveInt(searchParams.get("page"), 1));
  const [selected, setSelected] = React.useState<Set<string>>(() => new Set());
  const [reloadTick, setReloadTick] = React.useState(0);

  const [syncing, setSyncing] = React.useState(false);
  const [result, setResult] = React.useState<Awaited<ReturnType<typeof api.ssSync>> | null>(null);
  const listSeqRef = React.useRef(0);

  // Debounce search input (300ms).
  React.useEffect(() => {
    const timer = setTimeout(() => setSearchQ(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Reset to page 1 only after initial mount when dimension or debounced search changes.
  const filterKey = `${dimension}\0${searchQ}`;
  const prevFilterKeyRef = React.useRef(filterKey);
  React.useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      setPage(1);
    }
  }, [filterKey]);

  // Sync dimension, search, and page to URL search params.
  const currentSearch = searchParams.toString();
  React.useEffect(() => {
    const sp = new URLSearchParams();
    if (dimension !== "project") sp.set("dim", dimension);
    if (searchQ) sp.set("q", searchQ);
    if (page > 1) sp.set("page", String(page));
    const nextSearch = sp.toString();
    if (nextSearch !== currentSearch) {
      router.replace(nextSearch ? `${pathname}?${nextSearch}` : pathname, { scroll: false });
    }
  }, [currentSearch, dimension, page, pathname, router, searchQ]);

  // Load projects/tasks with race-condition guard.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadTick is an explicit manual-refetch trigger.
  React.useEffect(() => {
    const seq = ++listSeqRef.current;
    setLoading(true);
    setLoadError("");
    setSelected(new Set());
    const req =
      dimension === "project"
        ? api.ssProjects(page, 50, searchQ).then((r) => {
            if (seq === listSeqRef.current) setProjects(r.projects);
          })
        : api.ssTasks(page, 50, searchQ).then((items) => {
            if (seq === listSeqRef.current) setTasks(items);
          });
    req
      .catch((e: Error) => {
        if (seq !== listSeqRef.current) return;
        const msg = t("listLoadFailed", { msg: e.message });
        setLoadError(msg);
        toast.error(msg);
      })
      .finally(() => {
        if (seq === listSeqRef.current) setLoading(false);
      });
    return () => {
      listSeqRef.current++;
    };
  }, [dimension, page, searchQ, reloadTick, t]);

  const rows = dimension === "project" ? projects : tasks;
  const idOf = (row: SSProject | SSTask) => (dimension === "project" ? (row as SSProject).id : (row as SSTask).name);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleAll = () => {
    setSelected((prev) => (prev.size === rows.length ? new Set() : new Set(rows.map(idOf))));
  };

  const chosenTypes = ASSET_TYPES.filter((key) => assetTypes[key]);

  const runSync = async () => {
    if (selected.size === 0) {
      toast.error(t("selectAtLeastOneTarget", { dim: dimension }));
      return;
    }
    if (chosenTypes.length === 0) {
      toast.error(t("selectAtLeastOneType"));
      return;
    }
    setSyncing(true);
    setResult(null);
    try {
      const r = await api.ssSync({
        dimension,
        targets: [...selected],
        asset_types: chosenTypes,
        create_company: dimension === "project" ? createCompany : false,
      });
      setResult(r);
      const total = Object.values(r.synced ?? {}).reduce((a, b) => a + b, 0);
      toast.success(t("syncDone", { total }));
    } catch (e) {
      toast.error(t("syncFailed", { msg: (e as Error).message }));
    } finally {
      setSyncing(false);
    }
  };

  const selectAllAria = t.has("selectAllRows") ? t("selectAllRows") : "表示中の項目をすべて選択";
  const rowSelectAria = (name: string) => (t.has("selectRow") ? t("selectRow", { name }) : `${name} を選択`);

  const renderRows = () => {
    if (loading) {
      return (
        <TableRow>
          <TableCell colSpan={4} className="text-muted-foreground py-8 text-center text-sm">
            {t("loading")}
          </TableCell>
        </TableRow>
      );
    }
    if (rows.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={4} className="text-muted-foreground py-8 text-center text-sm">
            {loadError || t("noData")}
          </TableCell>
        </TableRow>
      );
    }
    if (dimension === "project") {
      return projects.map((p) => {
        const isSelected = selected.has(p.id);
        return (
          <TableRow
            key={p.id}
            tabIndex={0}
            aria-selected={isSelected}
            className={cn(
              "focus-visible:bg-accent focus-visible:ring-ring cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset",
              isSelected && "bg-accent hover:bg-accent",
            )}
            onClick={() => toggle(p.id)}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                toggle(p.id);
              }
            }}
          >
            <TableCell onClick={(e) => e.stopPropagation()}>
              <Checkbox aria-label={rowSelectAria(p.name)} checked={isSelected} onCheckedChange={() => toggle(p.id)} />
            </TableCell>
            <TableCell className="font-medium [overflow-wrap:anywhere] whitespace-normal">{p.name}</TableCell>
            <TableCell>{p.tag ? <Badge variant="secondary">{p.tag}</Badge> : "—"}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">{p.AssetCount ?? 0}</TableCell>
          </TableRow>
        );
      });
    }
    return tasks.map((task) => {
      const isSelected = selected.has(task.name);
      return (
        <TableRow
          key={task.id}
          tabIndex={0}
          aria-selected={isSelected}
          className={cn(
            "focus-visible:bg-accent focus-visible:ring-ring cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset",
            isSelected && "bg-accent hover:bg-accent",
          )}
          onClick={() => toggle(task.name)}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              toggle(task.name);
            }
          }}
        >
          <TableCell onClick={(e) => e.stopPropagation()}>
            <Checkbox
              aria-label={rowSelectAria(task.name)}
              checked={isSelected}
              onCheckedChange={() => toggle(task.name)}
            />
          </TableCell>
          <TableCell className="font-medium [overflow-wrap:anywhere] whitespace-normal">{task.name}</TableCell>
          <TableCell>
            <Badge variant={task.progress === 100 ? "secondary" : "outline"} className="tabular-nums">
              {task.progress != null ? `${task.progress}%` : "—"}
            </Badge>
          </TableCell>
          <TableCell className="text-muted-foreground font-mono text-xs tabular-nums">
            {task.endTime || task.creatTime || "—"}
          </TableCell>
        </TableRow>
      );
    });
  };

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-base">{t("workbenchTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* 基準の切り替え */}
        <Tabs
          value={dimension}
          onValueChange={(v) => {
            setDimension(v as Dimension);
          }}
        >
          <TabsList>
            <TabsTrigger value="project">{t("dimProject")}</TabsTrigger>
            <TabsTrigger value="task">{t("dimTask")}</TabsTrigger>
          </TabsList>
        </Tabs>

        {/* 資産種別 + オプション */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-sm font-medium">{t("syncAssetsLabel")}</span>
          {ASSET_TYPES.map((key) => (
            <label key={key} htmlFor={`at-${key}`} className="flex cursor-pointer items-center gap-1.5 text-sm">
              <Checkbox
                id={`at-${key}`}
                checked={Boolean(assetTypes[key])}
                onCheckedChange={(c) => setAssetTypes((prev) => ({ ...prev, [key]: c === true }))}
              />
              {t(`assetType.${key}`)}
            </label>
          ))}
          {dimension === "project" ? (
            <label htmlFor="create-company" className="flex cursor-pointer items-center gap-1.5 text-sm">
              <Checkbox
                id="create-company"
                checked={createCompany}
                onCheckedChange={(c) => setCreateCompany(c === true)}
              />
              {t("createCompany")}
            </label>
          ) : null}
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
              disabled={loading}
              onClick={() => setReloadTick((n) => n + 1)}
            >
              <RefreshCwIcon className="size-3.5" aria-hidden="true" />
              {t("refresh")}
            </Button>
          </Alert>
        ) : null}

        {/* 検索 + 操作 */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-44 flex-1 sm:max-w-xs">
            <SearchIcon
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
              aria-hidden="true"
            />
            <Input
              className="pl-8"
              placeholder={dimension === "project" ? t("searchProject") : t("searchTask")}
              aria-label={dimension === "project" ? t("searchProject") : t("searchTask")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setSearchQ(search.trim());
                  setPage(1);
                  setReloadTick((n) => n + 1);
                }
              }}
            />
          </div>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label={t("refresh")}
            onClick={() => setReloadTick((n) => n + 1)}
            disabled={loading}
          >
            <RefreshCwIcon
              className={cn("size-4", loading && "animate-spin motion-reduce:animate-none")}
              aria-hidden="true"
            />
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-xs tabular-nums">
              {t("selectedCount", { count: selected.size })}
            </span>
            <Button onClick={() => void runSync()} disabled={syncing || selected.size === 0}>
              {syncing ? (
                <Loader2Icon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <DownloadIcon className="size-4" aria-hidden="true" />
              )}
              {t("syncSelected")}
            </Button>
          </div>
        </div>

        {/* 一覧 */}
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label={selectAllAria}
                    checked={rows.length > 0 && selected.size === rows.length}
                    onCheckedChange={toggleAll}
                  />
                </TableHead>
                <TableHead>{dimension === "project" ? t("colProjectName") : t("colTaskName")}</TableHead>
                {dimension === "project" ? (
                  <>
                    <TableHead>{t("colTag")}</TableHead>
                    <TableHead className="text-right">{t("colAssetCount")}</TableHead>
                  </>
                ) : (
                  <>
                    <TableHead>{t("colStatus")}</TableHead>
                    <TableHead>{t("colTime")}</TableHead>
                  </>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>{renderRows()}</TableBody>
          </Table>
        </div>

        {/* ページ分割 */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
            {tp("prev")}
          </Button>
          <span className="text-muted-foreground text-xs tabular-nums">{t("pageNo", { page })}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={rows.length < 50 || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            {tp("next")}
          </Button>
        </div>

        {/* 結果 */}
        {result ? <SyncResult result={result} /> : null}
      </CardContent>
    </Card>
  );
}

function SyncResult({ result }: { result: Awaited<ReturnType<typeof api.ssSync>> }) {
  const t = useTranslations("assetSync");
  const synced = result.synced ?? {};
  return (
    <div className="bg-secondary/50 space-y-2 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {Object.entries(synced).map(([k, v]) => (
          <Badge key={k} variant="secondary" className="tabular-nums">
            {t.has(`assetType.${k}`) ? t(`assetType.${k}`) : k}: {v}
          </Badge>
        ))}
      </div>
      {result.companies && result.companies.length > 0 ? (
        <p className="text-muted-foreground [overflow-wrap:anywhere]">
          {t("resultCompanies", { names: result.companies.join(", ") })}
        </p>
      ) : null}
      {result.warnings && result.warnings.length > 0 ? (
        <ul className="list-inside list-disc [overflow-wrap:anywhere] text-[var(--tone-amber)]">
          {result.warnings.map((wm) => (
            <li key={wm}>{wm}</li>
          ))}
        </ul>
      ) : null}
      {result.errors && result.errors.length > 0 ? (
        <ul className="list-inside list-disc [overflow-wrap:anywhere] text-[var(--tone-red)]">
          {result.errors.slice(0, 20).map((em) => (
            <li key={em}>{em}</li>
          ))}
          {result.errors.length > 20 ? (
            <li className="tabular-nums">{t("moreErrors", { count: result.errors.length })}</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
