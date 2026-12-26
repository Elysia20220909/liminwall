"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import {
  AlertCircleIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  Loader2Icon,
  RadioIcon,
  RefreshCwIcon,
  SearchIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { fmtDateTime, fmtDurationMs, fmtTokens } from "@/lib/format";
import type { LLMRecordDetail, LLMRecordItem, LLMTask } from "@/lib/types";
import { cn, copyText } from "@/lib/utils";

const PAGE_SIZES = [25, 50, 100] as const;

function fmtRecordTime(ts: string): string {
  return fmtDateTime(ts, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function tryFormatJSON(s: string): string {
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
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

// 今の枠の中のテキストをコピーする小さなボタン。コピーに成功すると、しばらくチェックを出す。
function CopyButton({ text, ariaLabel }: { text: string; ariaLabel?: string }) {
  const t = useTranslations("llmRecords");
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const disabled = !text;
  const label = copied ? t("copyCopied") : (ariaLabel ?? t("copyTooltip"));

  const copy = async () => {
    if (disabled) return;
    const ok = await copyText(text);
    if (!ok) {
      toast.error(t.has("copyFailed") ? t("copyFailed") : "コピーに失敗しました");
      return;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-6 shrink-0"
      disabled={disabled}
      title={label}
      aria-label={label}
      onClick={() => void copy()}
    >
      {copied ? (
        <CheckIcon className="size-3 text-[var(--tone-green)]" aria-hidden="true" />
      ) : (
        <CopyIcon className="size-3" aria-hidden="true" />
      )}
    </Button>
  );
}

function LLMRecordsPageContent() {
  const t = useTranslations("llmRecords");
  const tp = useTranslations("pagination");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialSession = searchParams.get("session") ?? "";
  const initialModel = searchParams.get("model") ?? "";
  const initialTask = searchParams.get("task") ?? "";

  const [page, setPage] = React.useState(() => parseNonNegInt(searchParams.get("page"), 0));
  const [size, setSize] = React.useState(() => parsePageSize(searchParams.get("size")));
  const [session, setSession] = React.useState(initialSession);
  const [sessionQ, setSessionQ] = React.useState(initialSession.trim());
  const [model, setModel] = React.useState(initialModel);
  const [modelQ, setModelQ] = React.useState(initialModel.trim());

  const [records, setRecords] = React.useState<LLMRecordItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");

  // Recording on/off toggle (settings.llm_record; default off).
  const [recEnabled, setRecEnabled] = React.useState(false);
  const [recBusy, setRecBusy] = React.useState(false);

  // Inline detail panel (Burp-style split)
  const [selected, setSelected] = React.useState<LLMRecordItem | null>(null);
  const [detail, setDetail] = React.useState<LLMRecordDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState("");
  const [rawView, setRawView] = React.useState(false);

  const hasRaw = Boolean(detail?.raw_request) || Boolean(detail?.raw_response);
  const showRaw = rawView && hasRaw;
  const reqText = showRaw
    ? detail?.raw_request && tryFormatJSON(detail.raw_request)
    : detail?.request_body && tryFormatJSON(detail.request_body);
  const respText = showRaw ? detail?.raw_response : detail?.response_body && tryFormatJSON(detail.response_body);

  // Per-task filter & delete
  const [tasks, setTasks] = React.useState<LLMTask[]>([]);
  const [pickedTask, setPickedTask] = React.useState(initialTask);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [reloadTick, setReloadTick] = React.useState(0);

  // Load recording toggle state on mount.
  React.useEffect(() => {
    let alive = true;
    api
      .settings()
      .then((s) => {
        if (alive) setRecEnabled(Boolean(s.llm_record));
      })
      .catch(() => {
        /* 取得失敗は無視し、既定の状態を保つ */
      });
    return () => {
      alive = false;
    };
  }, []);

  const toggleRecording = async (on: boolean) => {
    setRecBusy(true);
    setRecEnabled(on);
    try {
      const s = await api.setSettings({ llm_record: on });
      setRecEnabled(Boolean(s.llm_record));
    } catch (e) {
      setRecEnabled(!on);
      toast.error(
        t.has("recordingToggleFailed")
          ? t("recordingToggleFailed", { msg: (e as Error).message })
          : `記録設定の更新に失敗しました：${(e as Error).message}`,
      );
    } finally {
      setRecBusy(false);
    }
  };

  // Debounce session and model filters.
  React.useEffect(() => {
    const timer = setTimeout(() => setSessionQ(session.trim()), 300);
    return () => clearTimeout(timer);
  }, [session]);
  React.useEffect(() => {
    const timer = setTimeout(() => setModelQ(model.trim()), 300);
    return () => clearTimeout(timer);
  }, [model]);

  // Reset page only after initial mount when filters/size change.
  const filterKey = `${sessionQ}\0${modelQ}\0${size}\0${pickedTask}`;
  const prevFilterKeyRef = React.useRef(filterKey);
  React.useEffect(() => {
    if (prevFilterKeyRef.current !== filterKey) {
      prevFilterKeyRef.current = filterKey;
      setPage(0);
    }
  }, [filterKey]);

  // Sync filters & pagination to URL search params.
  const currentSearch = searchParams.toString();
  React.useEffect(() => {
    const sp = new URLSearchParams();
    if (sessionQ) sp.set("session", sessionQ);
    if (modelQ) sp.set("model", modelQ);
    if (pickedTask) sp.set("task", pickedTask);
    if (size !== 50) sp.set("size", String(size));
    if (page > 0) sp.set("page", String(page));
    const nextSearch = sp.toString();
    if (nextSearch !== currentSearch) {
      router.replace(nextSearch ? `${pathname}?${nextSearch}` : pathname, { scroll: false });
    }
  }, [currentSearch, modelQ, page, pathname, pickedTask, router, sessionQ, size]);

  // Load list.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadTick is an explicit manual-refetch trigger.
  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError("");
    api
      .llmRecords({
        model: modelQ || undefined,
        session: sessionQ || undefined,
        task: pickedTask || undefined,
        page,
        size,
      })
      .then((r) => {
        if (!alive) return;
        setRecords(r.records ?? []);
        setTotal(r.total ?? 0);
      })
      .catch((e: Error) => {
        if (!alive) return;
        setLoadError(e.message || (t.has("loadFailed") ? t("loadFailed") : "LLM 記録の読み込みに失敗しました"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    api
      .llmTasks()
      .then((r) => {
        if (alive) setTasks(r.tasks ?? []);
      })
      .catch(() => {
        /* 取得失敗は無視する */
      });
    return () => {
      alive = false;
    };
  }, [page, size, sessionQ, modelQ, pickedTask, reloadTick, t]);

  // Delete every LLM record for the picked task, then refetch.
  const confirmDelete = () => {
    setDeleting(true);
    api
      .llmRecordsDeleteTask(pickedTask)
      .then(() => {
        setDeleteOpen(false);
        setSelected(null);
        setDetail(null);
        setPickedTask("");
        setPage(0);
        setReloadTick((n) => n + 1);
      })
      .catch((e: Error) => {
        toast.error(t.has("deleteFailed") ? t("deleteFailed", { msg: e.message }) : `削除に失敗しました：${e.message}`);
      })
      .finally(() => setDeleting(false));
  };

  // Lazy-load full request/response when a row is selected.
  React.useEffect(() => {
    if (!selected) {
      setDetail(null);
      setDetailError("");
      return;
    }
    let alive = true;
    setDetailLoading(true);
    setDetail(null);
    setDetailError("");
    api
      .llmRecordDetail(selected.id)
      .then((d) => {
        if (alive) setDetail(d);
      })
      .catch((e: Error) => {
        if (alive) {
          setDetailError(
            e.message || (t.has("detailLoadFailed") ? t("detailLoadFailed") : "詳細の読み込みに失敗しました"),
          );
        }
      })
      .finally(() => {
        if (alive) setDetailLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selected, t]);

  const totalPages = Math.max(1, Math.ceil(total / size));
  const rangeStart = total === 0 ? 0 : page * size + 1;
  const rangeEnd = page * size + records.length;

  const allTasksLabel = t.has("allTasks") ? t("allTasks") : "すべてのタスク";
  const retryLabel = t.has("retry") ? t("retry") : "再試行";
  const closeDetailLabel = t.has("closeDetail") ? t("closeDetail") : "詳細パネルを閉じる";
  const modelPlaceholder = t.has("modelPlaceholder") ? t("modelPlaceholder") : "Model";
  const pageSizeAria = t.has("pageSizeAria") ? t("pageSizeAria") : "1ページあたりの表示件数";
  const loadFailedMessage = t.has("loadFailed") ? t("loadFailed") : "LLM 記録の読み込みに失敗しました";

  const renderTableRows = () => {
    if (loading && records.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={8} className="py-12 text-center">
            <Loader2Icon
              className="text-muted-foreground mx-auto size-5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          </TableCell>
        </TableRow>
      );
    }
    if (records.length === 0) {
      return (
        <TableRow>
          <TableCell colSpan={8} className="text-muted-foreground py-12 text-center text-sm">
            {loadError ? loadFailedMessage : t("empty")}
          </TableCell>
        </TableRow>
      );
    }
    return records.map((rec) => (
      <TableRow
        key={rec.id}
        tabIndex={0}
        aria-selected={selected?.id === rec.id}
        className={cn(
          "focus-visible:bg-accent focus-visible:ring-ring cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset",
          selected?.id === rec.id && "bg-accent hover:bg-accent",
        )}
        onClick={() => setSelected(rec)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setSelected(rec);
          }
        }}
      >
        <TableCell className="text-muted-foreground text-xs tabular-nums">{fmtRecordTime(rec.ts)}</TableCell>
        <TableCell className="text-muted-foreground font-mono text-xs tabular-nums">
          {rec.task_id ? `#${rec.task_id}` : "—"}
        </TableCell>
        <TableCell className="text-muted-foreground font-mono text-xs">{rec.worker || "—"}</TableCell>
        <TableCell className="max-w-32 truncate text-xs">{rec.profile_name || "—"}</TableCell>
        <TableCell className="max-w-52 truncate font-mono text-xs">{rec.model || "—"}</TableCell>
        <TableCell className="text-right">
          <span className={cn("font-mono text-xs tabular-nums", rec.latency_ms > 30000 && "text-[var(--tone-amber)]")}>
            {fmtDurationMs(rec.latency_ms)}
          </span>
        </TableCell>
        <TableCell className="text-right">
          <span className="font-mono text-xs tabular-nums">
            {fmtTokens(rec.input_tokens)} / {fmtTokens(rec.output_tokens)}
          </span>
        </TableCell>
        <TableCell>
          {rec.status === "ok" ? (
            <span className="font-mono text-xs font-medium text-[var(--tone-green)]">OK</span>
          ) : (
            <Badge variant="destructive" className="text-xs">
              Error
            </Badge>
          )}
        </TableCell>
      </TableRow>
    ));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <RadioIcon className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <span className="text-muted-foreground font-mono text-xs tabular-nums">({total})</span>
        </div>
        {/* Recording on/off — off means no LLM calls are recorded */}
        <div className="bg-card flex items-center gap-2 rounded-md border px-2.5 py-1">
          <Switch
            id="llm-rec-toggle"
            size="sm"
            checked={recEnabled}
            onCheckedChange={(on) => void toggleRecording(on)}
            disabled={recBusy}
          />
          <label
            htmlFor="llm-rec-toggle"
            className={cn(
              "cursor-pointer text-xs font-medium select-none",
              recEnabled ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {recEnabled ? t("recording") : t("recordingOff")}
          </label>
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
            value={session}
            onChange={(e) => setSession(e.target.value)}
            className="h-8 pl-8"
          />
        </div>
        <Input
          placeholder={modelPlaceholder}
          aria-label={modelPlaceholder}
          className="h-8 w-44 font-mono text-xs sm:w-48"
          value={model}
          onChange={(e) => setModel(e.target.value)}
        />
        <Select value={pickedTask || "all"} onValueChange={(v) => setPickedTask(v === "all" ? "" : v)}>
          <SelectTrigger size="sm" className="w-52 sm:w-56" aria-label={t("taskPlaceholder")}>
            <SelectValue placeholder={t("taskPlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{allTasksLabel}</SelectItem>
            {pickedTask && !tasks.some((task) => task.task_id === pickedTask) ? (
              <SelectItem value={pickedTask}>
                <span className="font-mono tabular-nums">#{pickedTask}</span>
              </SelectItem>
            ) : null}
            {tasks.length === 0 ? (
              <SelectItem value="__none__" disabled>
                {t("taskEmpty")}
              </SelectItem>
            ) : (
              tasks.map((task) => (
                <SelectItem key={task.task_id} value={task.task_id}>
                  <span className="font-mono tabular-nums">#{task.task_id}</span>
                  <span className="text-muted-foreground ml-2 tabular-nums">({task.count})</span>
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
        <Button
          variant="destructive"
          size="sm"
          className="h-8"
          disabled={!pickedTask || deleting}
          title={pickedTask ? undefined : t("selectTaskFirst")}
          onClick={() => setDeleteOpen(true)}
        >
          <Trash2Icon className="size-3.5" aria-hidden="true" />
          {t("deleteTaskConversations")}
        </Button>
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

      {/* History table + inline detail */}
      <div className="flex min-h-[26rem] flex-1 flex-col gap-3 lg:h-[calc(100vh-13rem)]">
        <Card className="flex min-h-[14rem] flex-1 flex-col overflow-hidden py-0">
          <div className="min-h-0 flex-1 overflow-auto">
            <Table>
              <TableHeader className="bg-card sticky top-0 z-10">
                <TableRow>
                  <TableHead className="w-[130px]">{t("colTime")}</TableHead>
                  <TableHead className="w-[68px]">{t("colTask")}</TableHead>
                  <TableHead className="w-[100px]">Worker</TableHead>
                  <TableHead className="w-[110px]">Profile</TableHead>
                  <TableHead className="min-w-[140px]">Model</TableHead>
                  <TableHead className="w-[80px] text-right">{t("colLatency")}</TableHead>
                  <TableHead className="w-[110px] text-right">Tokens</TableHead>
                  <TableHead className="w-[72px]">{t("colStatus")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>{renderTableRows()}</TableBody>
            </Table>
          </div>
        </Card>

        {/* Inline detail panel */}
        {selected ? (
          <Card className="flex min-h-[20rem] flex-col overflow-hidden py-0 lg:h-[42%] lg:min-h-0">
            {/* Detail header */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-2">
              <span className="font-mono text-xs font-semibold tabular-nums">#{selected.id}</span>
              <span className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere]">
                {selected.profile_name || "—"}
              </span>
              <span className="font-mono text-xs [overflow-wrap:anywhere]">{selected.model || "—"}</span>
              {selected.task_id ? (
                <span className="text-muted-foreground font-mono text-xs tabular-nums">
                  {t("taskBadge", { id: selected.task_id })}
                </span>
              ) : null}
              <span className="text-muted-foreground text-xs tabular-nums">{fmtRecordTime(selected.ts)}</span>
              <span
                className={cn(
                  "font-mono text-xs tabular-nums",
                  selected.latency_ms > 30000 && "text-[var(--tone-amber)]",
                )}
              >
                {fmtDurationMs(selected.latency_ms)}
              </span>
              {selected.status === "ok" ? (
                <span className="font-mono text-xs font-medium text-[var(--tone-green)]">OK</span>
              ) : (
                <Badge variant="destructive" className="text-xs">
                  Error
                </Badge>
              )}
              <div className="ml-auto flex items-center gap-1">
                <Button
                  variant={showRaw ? "secondary" : "ghost"}
                  size="sm"
                  className="h-7 shrink-0 text-xs"
                  disabled={!hasRaw}
                  title={hasRaw ? t("rawTooltipHas") : t("rawTooltipNone")}
                  onClick={() => setRawView((v) => !v)}
                >
                  {t("raw")}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0"
                  aria-label={closeDetailLabel}
                  onClick={() => setSelected(null)}
                >
                  <XIcon />
                </Button>
              </div>
            </div>

            {detailError ? (
              <div className="p-3">
                <Alert variant="destructive">
                  <AlertCircleIcon className="size-4" aria-hidden="true" />
                  <AlertDescription className="text-destructive/90 [overflow-wrap:anywhere]">
                    {detailError}
                  </AlertDescription>
                </Alert>
              </div>
            ) : (
              /* Request / Response split */
              <div className="grid min-h-0 flex-1 grid-cols-1 divide-y lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                <div className="flex min-h-[10rem] min-w-0 flex-col lg:min-h-0">
                  <div className="text-muted-foreground flex items-center gap-2 border-b py-1 pr-1.5 pl-3 text-[11px] font-medium">
                    <span>Request{showRaw && ` · ${t("raw")}`}</span>
                    <CopyButton text={reqText ?? ""} ariaLabel={`Request ${t("copyTooltip")}`} />
                  </div>
                  <div className="min-h-0 flex-1 overflow-auto">
                    {detailLoading ? (
                      <div className="text-muted-foreground flex items-center gap-2 p-3 text-xs">
                        <Loader2Icon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        {t("loading")}
                      </div>
                    ) : (
                      <pre className="p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                        {(reqText ?? "") || t("emptyContent")}
                      </pre>
                    )}
                  </div>
                </div>
                <div className="flex min-h-[10rem] min-w-0 flex-col lg:min-h-0">
                  <div className="text-muted-foreground flex items-center gap-2 border-b py-1 pr-1.5 pl-3 text-[11px] font-medium">
                    <span>Response{showRaw && ` · ${t("raw")}(SSE)`}</span>
                    <CopyButton text={respText ?? ""} ariaLabel={`Response ${t("copyTooltip")}`} />
                  </div>
                  <div className="min-h-0 flex-1 overflow-auto">
                    {detailLoading ? (
                      <div className="text-muted-foreground flex items-center gap-2 p-3 text-xs">
                        <Loader2Icon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        {t("loading")}
                      </div>
                    ) : (
                      <pre
                        className={cn(
                          "p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap",
                          selected.status !== "ok" && "text-[var(--tone-red)]",
                        )}
                      >
                        {(respText ?? "") || t("emptyContent")}
                      </pre>
                    )}
                  </div>
                </div>
              </div>
            )}
          </Card>
        ) : null}
      </div>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle", { taskId: pickedTask })}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? t("deleting") : t("confirmDelete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function LLMRecordsPage() {
  return (
    <React.Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <LLMRecordsPageContent />
    </React.Suspense>
  );
}
