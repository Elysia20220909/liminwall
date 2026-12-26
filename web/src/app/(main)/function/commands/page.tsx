"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import {
  AlertCircleIcon,
  BarChart3Icon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Loader2Icon,
  RefreshCwIcon,
  SearchIcon,
  TerminalIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import type { CommandRecord, ToolStat } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE_SIZES = [25, 50, 100] as const;

function fmtCommandTime(ts: string): string {
  return fmtDateTime(ts, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

// toolInput renders a tool's raw input for display. Bash's {"command":"..."} is
// unwrapped to the bare command; other tools show their pretty-printed JSON args.
function toolInput(raw: string): string {
  try {
    const obj = JSON.parse(raw);
    if (obj && typeof obj.command === "string") return obj.command;
    return JSON.stringify(obj, null, 2);
  } catch {
    /* not JSON */
  }
  return raw;
}

function singleLinePreview(raw: string): string {
  return raw.split(/\r?\n/)[0] ?? "";
}

function parseNonNegInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function parsePageSize(raw: string | null): number {
  const n = parseNonNegInt(raw, 50);
  return (PAGE_SIZES as readonly number[]).includes(n) ? n : 50;
}

function CommandsPageContent() {
  const t = useTranslations("commands");
  const tp = useTranslations("pagination");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialQuery = searchParams.get("q") ?? "";
  const initialTask = (searchParams.get("task") ?? "").replace(/\D/g, "");

  const [page, setPage] = React.useState(() => parseNonNegInt(searchParams.get("page"), 0));
  const [size, setSize] = React.useState(() => parsePageSize(searchParams.get("size")));
  const [query, setQuery] = React.useState(initialQuery);
  const [queryQ, setQueryQ] = React.useState(initialQuery.trim());
  const [taskFilter, setTaskFilter] = React.useState(initialTask);
  const [taskFilterQ, setTaskFilterQ] = React.useState(initialTask);

  const [commands, setCommands] = React.useState<CommandRecord[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");
  const [reloadTick, setReloadTick] = React.useState(0);

  // ツールごとの呼び出し回数。ポップアップを開いたときだけ取る。
  const [statsOpen, setStatsOpen] = React.useState(false);
  const [stats, setStats] = React.useState<ToolStat[]>([]);
  const [statsLoading, setStatsLoading] = React.useState(false);
  const [statsError, setStatsError] = React.useState("");
  const [statsTick, setStatsTick] = React.useState(0);

  // Selected execution is rendered in a right-side detail sheet.
  const [selected, setSelected] = React.useState<CommandRecord | null>(null);

  // Debounce search and task ID filters.
  React.useEffect(() => {
    const timer = setTimeout(() => setQueryQ(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);
  React.useEffect(() => {
    const timer = setTimeout(() => setTaskFilterQ(taskFilter.trim()), 300);
    return () => clearTimeout(timer);
  }, [taskFilter]);

  // Reset page only after initial mount when filters/size change.
  const filterKey = `${queryQ}\0${taskFilterQ}\0${size}`;
  const prevFilterKeyRef = React.useRef(filterKey);
  React.useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      setPage(0);
    }
  }, [filterKey]);

  // Sync filters and pagination to URL search params.
  const currentSearch = searchParams.toString();
  React.useEffect(() => {
    const sp = new URLSearchParams();
    if (queryQ) sp.set("q", queryQ);
    if (taskFilterQ) sp.set("task", taskFilterQ);
    if (size !== 50) sp.set("size", String(size));
    if (page > 0) sp.set("page", String(page));
    const nextSearch = sp.toString();
    if (nextSearch !== currentSearch) {
      router.replace(nextSearch ? `${pathname}?${nextSearch}` : pathname, { scroll: false });
    }
  }, [currentSearch, page, pathname, queryQ, router, size, taskFilterQ]);

  // Load data.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadTick is an explicit manual-refetch trigger.
  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError("");
    api
      .commands({ task: taskFilterQ || undefined, q: queryQ || undefined, page, size })
      .then((r) => {
        if (!alive) return;
        setCommands(r.commands ?? []);
        setTotal(r.total ?? 0);
      })
      .catch((e: Error) => {
        if (!alive) return;
        setLoadError(e.message || (t.has("loadFailed") ? t("loadFailed") : "ツール実行記録の読み込みに失敗しました"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [page, size, queryQ, taskFilterQ, reloadTick, t]);

  // 統計はフィルタ条件に従い、表が見せているのと同じ記録のまとまりを対象にする（ただしページ分割はしない）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: statsTick is an explicit manual-refetch trigger.
  React.useEffect(() => {
    if (!statsOpen) return;
    let alive = true;
    setStatsLoading(true);
    setStatsError("");
    api
      .commandStats({ task: taskFilterQ || undefined, q: queryQ || undefined })
      .then((r) => {
        if (alive) setStats(r.stats ?? []);
      })
      .catch((e: Error) => {
        if (!alive) return;
        setStatsError(
          e.message || (t.has("statsLoadFailed") ? t("statsLoadFailed") : "統計データの読み込みに失敗しました"),
        );
      })
      .finally(() => {
        if (alive) setStatsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [statsOpen, queryQ, taskFilterQ, statsTick, t]);

  const statsTotal = stats.reduce((n, s) => n + s.total, 0);
  const statsErrors = stats.reduce((n, s) => n + s.errors, 0);
  const statsMax = stats.reduce((n, s) => Math.max(n, s.total), 0);
  const totalPages = Math.max(1, Math.ceil(total / size));
  const rangeStart = total === 0 ? 0 : page * size + 1;
  const rangeEnd = page * size + commands.length;
  const retryLabel = t.has("retry") ? t("retry") : "再試行";
  const pageSizeAria = t.has("pageSizeAria") ? t("pageSizeAria") : "1ページあたりの表示件数";
  const loadFailedMessage = t.has("loadFailed") ? t("loadFailed") : "ツール実行記録の読み込みに失敗しました";

  const renderTableRows = () => {
    if (loading && commands.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={6} className="py-12 text-center">
            <Loader2Icon
              className="text-muted-foreground mx-auto size-5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          </TableCell>
        </TableRow>
      );
    }
    if (commands.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={6} className="text-muted-foreground py-12 text-center text-sm">
            {loadError ? loadFailedMessage : t("empty")}
          </TableCell>
        </TableRow>
      );
    }
    return commands.map((cmd) => (
      <TableRow
        key={cmd.id}
        tabIndex={0}
        aria-selected={selected?.id === cmd.id}
        className={cn(
          "focus-visible:bg-accent focus-visible:ring-ring cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset",
          selected?.id === cmd.id && "bg-accent hover:bg-accent",
        )}
        onClick={() => setSelected(cmd)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setSelected(cmd);
          }
        }}
      >
        <TableCell className="text-muted-foreground text-xs tabular-nums">{fmtCommandTime(cmd.created_at)}</TableCell>
        <TableCell className="text-muted-foreground font-mono text-xs tabular-nums">#{cmd.exploration_id}</TableCell>
        <TableCell className="text-muted-foreground font-mono text-xs">{cmd.worker || "—"}</TableCell>
        <TableCell className="font-mono text-xs font-medium">{cmd.tool || "—"}</TableCell>
        <TableCell className="max-w-0 min-w-48">
          <code className="block truncate font-mono text-xs">{singleLinePreview(toolInput(cmd.command))}</code>
        </TableCell>
        <TableCell>
          {cmd.is_error ? (
            <Badge variant="destructive" className="text-xs">
              {t("failed")}
            </Badge>
          ) : (
            <span className="font-mono text-xs font-medium text-[var(--tone-green)]">{t("success")}</span>
          )}
        </TableCell>
      </TableRow>
    ));
  };

  const renderStatsContent = () => {
    if (statsError) {
      return (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircleIcon className="size-4 shrink-0" aria-hidden="true" />
            <AlertDescription className="text-destructive/90 [overflow-wrap:anywhere]">{statsError}</AlertDescription>
          </div>
          <Button variant="outline" size="sm" className="h-7 shrink-0" onClick={() => setStatsTick((n) => n + 1)}>
            <RefreshCwIcon className="size-3.5" aria-hidden="true" />
            {retryLabel}
          </Button>
        </Alert>
      );
    }
    if (statsLoading && stats.length === 0) {
      return (
        <div className="py-10 text-center">
          <Loader2Icon
            className="text-muted-foreground mx-auto size-5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        </div>
      );
    }
    if (stats.length === 0) {
      return <div className="text-muted-foreground py-10 text-center text-sm">{t("statsEmpty")}</div>;
    }
    return (
      <div className="-mr-2 max-h-[55vh] space-y-1 overflow-auto pr-2">
        {stats.map((s) => (
          <div key={s.tool} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md p-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate font-mono text-xs font-medium">{s.tool}</span>
                {s.errors > 0 && (
                  <span className="text-[11px] text-[var(--tone-red)] tabular-nums">
                    {t("failed")} {s.errors}
                  </span>
                )}
              </div>
              <div className="bg-muted mt-1.5 h-1.5 overflow-hidden rounded-full">
                <div
                  className="bg-primary h-full rounded-full"
                  style={{ width: `${statsMax > 0 ? (s.total / statsMax) * 100 : 0}%` }}
                />
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-semibold tabular-nums">{s.total}</div>
              <div className="text-muted-foreground text-[11px] tabular-nums">
                {statsTotal > 0 ? ((s.total / statsTotal) * 100).toFixed(1) : "0.0"}%
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <TerminalIcon className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <span className="text-muted-foreground font-mono text-xs tabular-nums">({total})</span>
        </div>
      </div>

      {loadError ? (
        <Alert variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircleIcon className="size-4 shrink-0" aria-hidden="true" />
            <AlertDescription className="text-destructive/90 [overflow-wrap:anywhere]">{loadError}</AlertDescription>
          </div>
          <Button variant="outline" size="sm" className="h-7 shrink-0" onClick={() => setReloadTick((n) => n + 1)}>
            <RefreshCwIcon className="size-3.5" aria-hidden="true" />
            {retryLabel}
          </Button>
        </Alert>
      ) : null}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-44 flex-1 sm:max-w-sm">
          <SearchIcon
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-8 pl-8"
          />
        </div>
        <Input
          placeholder={t("taskIdPlaceholder")}
          aria-label={t("taskIdPlaceholder")}
          inputMode="numeric"
          className="h-8 w-28 font-mono text-xs tabular-nums"
          value={taskFilter}
          onChange={(e) => setTaskFilter(e.target.value.replace(/\D/g, ""))}
        />
        <Select value={String(size)} onValueChange={(v) => setSize(Number(v))}>
          <SelectTrigger size="sm" className="w-28" aria-label={pageSizeAria}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZES.map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n}
                {tp("perPage")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button variant="outline" size="sm" className="h-8" onClick={() => setStatsOpen(true)}>
          <BarChart3Icon className="size-4" aria-hidden="true" />
          {t("stats")}
        </Button>

        <div className="text-muted-foreground ml-auto flex items-center gap-2 text-xs">
          <span className="tabular-nums">
            {rangeStart}–{rangeEnd} / {total}
          </span>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label={tp("prev")}
            disabled={page <= 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            <ChevronLeftIcon />
          </Button>
          <span className="tabular-nums">
            {page + 1} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label={tp("next")}
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      </div>

      {/* History table */}
      <div className="flex min-h-[24rem] flex-1 flex-col lg:h-[calc(100vh-13rem)]">
        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden py-0">
          <div className="min-h-0 flex-1 overflow-auto">
            <Table>
              <TableHeader className="bg-card sticky top-0 z-10">
                <TableRow>
                  <TableHead className="w-[130px]">{t("colTime")}</TableHead>
                  <TableHead className="w-[68px]">{t("colTask")}</TableHead>
                  <TableHead className="w-[100px]">Worker</TableHead>
                  <TableHead className="w-[120px]">{t("colTool")}</TableHead>
                  <TableHead>{t("colInput")}</TableHead>
                  <TableHead className="w-[72px]">{t("colStatus")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>{renderTableRows()}</TableBody>
            </Table>
          </div>
        </Card>
      </div>

      {/* ツール呼び出し統計 */}
      <Dialog open={statsOpen} onOpenChange={setStatsOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("statsTitle")}</DialogTitle>
            <DialogDescription>
              {taskFilterQ || queryQ ? t("statsDescFiltered") : t("statsDescAll")}
              {stats.length > 0 && (
                <>
                  {" · "}
                  <span className="tabular-nums">{stats.length}</span>
                  {t("unitTools")} · <span className="tabular-nums">{statsTotal}</span>
                  {t("unitCalls")}
                  {statsErrors > 0 && (
                    <>
                      {" · "}
                      {t("failed")} <span className="text-[var(--tone-red)] tabular-nums">{statsErrors}</span>
                    </>
                  )}
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          {renderStatsContent()}
        </DialogContent>
      </Dialog>

      <Sheet open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="w-full! max-w-none! gap-0 p-0 sm:w-[46rem]! sm:max-w-[46rem]!">
          {selected ? (
            <>
              <SheetHeader className="border-b px-5 py-4">
                <SheetTitle className="pr-8">{t("detailTitle")}</SheetTitle>
                <SheetDescription className="tabular-nums">{fmtCommandTime(selected.created_at)}</SheetDescription>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2">
                  <span className="text-muted-foreground font-mono text-xs tabular-nums">
                    #{selected.exploration_id}
                  </span>
                  <span className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere]">
                    {selected.worker || "—"}
                  </span>
                  <span className="font-mono text-xs font-medium [overflow-wrap:anywhere]">{selected.tool || "—"}</span>
                  {selected.is_error ? (
                    <Badge variant="destructive" className="text-xs">
                      {t("failed")}
                    </Badge>
                  ) : (
                    <span className="font-mono text-xs font-medium text-[var(--tone-green)]">{t("success")}</span>
                  )}
                </div>
              </SheetHeader>
              <div className="grid min-h-0 flex-1 grid-rows-2 divide-y">
                <div className="flex min-h-0 min-w-0 flex-col">
                  <div className="text-muted-foreground border-b px-5 py-2 text-xs font-medium">{t("inputLabel")}</div>
                  <div className="min-h-0 flex-1 overflow-auto">
                    <pre className="p-5 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                      {toolInput(selected.command)}
                    </pre>
                  </div>
                </div>
                <div className="flex min-h-0 min-w-0 flex-col">
                  <div className="text-muted-foreground border-b px-5 py-2 text-xs font-medium">{t("outputLabel")}</div>
                  <div className="min-h-0 flex-1 overflow-auto">
                    <pre
                      className={cn(
                        "p-5 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap",
                        selected.is_error && "text-[var(--tone-red)]",
                      )}
                    >
                      {selected.output || t("emptyOutput")}
                    </pre>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function CommandsPage() {
  return (
    <React.Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <CommandsPageContent />
    </React.Suspense>
  );
}
