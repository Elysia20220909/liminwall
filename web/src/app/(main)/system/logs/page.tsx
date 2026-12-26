"use client";

import * as React from "react";

import { useSearchParams } from "next/navigation";

import { RefreshCwIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { openSse } from "@/lib/api";
import { MOCK } from "@/lib/mock/enabled";
import { toneDot } from "@/lib/status";
import type { LogLine } from "@/lib/types";
import { cn } from "@/lib/utils";

type LevelFilter = "all" | LogLine["level"];

// Mock デモ: バックエンドの SSE がないので、例のログを数行入れておく。
const MOCK_LOGS: LogLine[] = [
  {
    seq: 1,
    ts: "2026-07-26T03:55:00Z",
    level: "info",
    tag: "engine",
    text: "Liminwall v0.1.0 backend listening on :8787 (workers=3)",
  },
  {
    seq: 2,
    ts: "2026-07-26T03:55:01Z",
    level: "info",
    tag: "config",
    text: "LLM configured from DB: anthropic / claude-opus-4-8",
  },
  {
    seq: 3,
    ts: "2026-07-26T03:56:10Z",
    level: "info",
    tag: "planner",
    text: "task t-acme-web: 計画 3 ラウンド、意図 i-4 を作成",
  },
  {
    seq: 4,
    ts: "2026-07-26T03:57:00Z",
    level: "warn",
    tag: "guard",
    text: "block bash: 範囲外、out.evil.example は scope の外",
  },
  {
    seq: 5,
    ts: "2026-07-26T03:57:30Z",
    level: "info",
    tag: "work#1",
    text: "report_finding: Default Credentials (high) を保存しました",
  },
  {
    seq: 6,
    ts: "2026-07-26T03:58:20Z",
    level: "error",
    tag: "work#3",
    text: "intercept: mysqldump が破壊的ルールに一致、人の承認待ち",
  },
];

const levelTone: Record<LogLine["level"], string> = {
  info: "text-foreground/80",
  warn: "text-[var(--tone-amber)]",
  error: "text-[var(--tone-red)]",
};

const levelDot: Record<LogLine["level"], string> = {
  info: toneDot.neutral,
  warn: toneDot.amber,
  error: toneDot.red,
};

function parseLevel(raw: string | null): LevelFilter {
  if (raw === "info" || raw === "warn" || raw === "error") return raw;
  return "all";
}

function syncLogsUrl(level: LevelFilter, q: string) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (level === "all") url.searchParams.delete("level");
  else url.searchParams.set("level", level);
  if (q.trim() === "") url.searchParams.delete("q");
  else url.searchParams.set("q", q);
  window.history.replaceState(window.history.state, "", url);
}

function fmtTime(ts: string) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function LogsPageInner() {
  const t = useTranslations("logsPage");
  const searchParams = useSearchParams();
  const initialLevel = parseLevel(searchParams.get("level"));
  const initialQ = searchParams.get("q") ?? "";

  const [lines, setLines] = React.useState<LogLine[]>([]);
  const [q, setQState] = React.useState(initialQ);
  const [level, setLevelState] = React.useState<LevelFilter>(initialLevel);
  const [paused, setPaused] = React.useState(false);
  const [loadingHistory, setLoadingHistory] = React.useState(false);
  const [hasMore, setHasMore] = React.useState(false);
  const [streamError, setStreamError] = React.useState(false);
  const [reconnectNonce, setReconnectNonce] = React.useState(0);

  const bottom = React.useRef<HTMLDivElement>(null);
  const stick = React.useRef<boolean>(true);
  const pausedRef = React.useRef<boolean>(false);
  pausedRef.current = paused;
  const lastUrlRef = React.useRef({ level: initialLevel, q: initialQ });

  const updateFilterUrl = React.useCallback((nextLevel: LevelFilter, nextQ: string) => {
    lastUrlRef.current = { level: nextLevel, q: nextQ };
    syncLogsUrl(nextLevel, nextQ);
  }, []);

  const changeLevel = React.useCallback(
    (next: LevelFilter) => {
      setLevelState(next);
      updateFilterUrl(next, lastUrlRef.current.q);
    },
    [updateFilterUrl],
  );

  const changeQ = React.useCallback(
    (next: string) => {
      setQState(next);
      updateFilterUrl(lastUrlRef.current.level, next);
    },
    [updateFilterUrl],
  );

  React.useEffect(() => {
    const paramLevel = parseLevel(searchParams.get("level"));
    const paramQ = searchParams.get("q") ?? "";
    if (paramLevel === lastUrlRef.current.level && paramQ === lastUrlRef.current.q) return;
    lastUrlRef.current = { level: paramLevel, q: paramQ };
    setLevelState(paramLevel);
    setQState(paramQ);
  }, [searchParams]);

  // Minimum db_id seen — used as the cursor for loading older history.
  const minDbId = React.useMemo(() => {
    let min = 0;
    for (const l of lines) {
      if (l.db_id && (min === 0 || l.db_id < min)) min = l.db_id;
    }
    return min;
  }, [lines]);

  // Live tail via SSE. on connect, replays whatever is in the ring (includes
  // DB-restored history from the last 100 rows written before restart).
  // biome-ignore lint/correctness/useExhaustiveDependencies: reconnectNonce explicitly forces EventSource re-creation on manual reconnect.
  React.useEffect(() => {
    if (MOCK) {
      setLines(MOCK_LOGS);
      setStreamError(false);
      return;
    }
    setStreamError(false);
    const es = openSse("/api/logs/stream?since=0");
    es.onopen = () => {
      setStreamError(false);
    };
    es.onmessage = (e) => {
      setStreamError(false);
      if (pausedRef.current) return;
      try {
        const l = JSON.parse(e.data) as LogLine;
        setLines((prev) => (prev.some((x) => x.seq === l.seq) ? prev : [...prev, l].slice(-3000)));
      } catch {
        /* ignore malformed frame */
      }
    };
    es.onerror = () => {
      setStreamError(true);
    };
    return () => es.close();
  }, [reconnectNonce]);

  // Mark "has more" once we have any db_id in view.
  React.useEffect(() => {
    if (minDbId > 1) setHasMore(true);
  }, [minDbId]);

  async function loadOlderHistory() {
    if (loadingHistory) return;
    setLoadingHistory(true);
    try {
      const params = minDbId > 0 ? `?before=${minDbId}&limit=200` : `?limit=200`;
      const res = await fetch(`/api/logs/history${params}`);
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(body.trim() || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { items?: LogLine[]; has_more?: boolean };
      if (data.items?.length) {
        const items = data.items;
        // Assign synthetic seq numbers below current minimum to keep dedup working.
        setLines((prev) => {
          const minSeq = prev.reduce((m, l) => Math.min(m, l.seq ?? 0), 0);
          const older = items.map((l, i) => ({
            ...l,
            seq: minSeq - items.length + i,
          }));
          // Prepend, dedup by db_id, cap at 5000.
          const merged = [...older, ...prev];
          const seen = new Set<number>();
          const deduped = merged.filter((l) => {
            if (!l.db_id) return true;
            if (seen.has(l.db_id)) return false;
            seen.add(l.db_id);
            return true;
          });
          return deduped.slice(-5000);
        });
      }
      setHasMore(data.has_more ?? false);
    } catch (e) {
      toast.error(t("loadHistoryFailed", { error: (e as Error).message }));
    } finally {
      setLoadingHistory(false);
    }
  }

  const filtered = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    return lines.filter(
      (l) =>
        (level === "all" || l.level === level) &&
        (!needle || l.text.toLowerCase().includes(needle) || l.tag.toLowerCase().includes(needle)),
    );
  }, [lines, q, level]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: filtered changes intentionally re-run the auto-scroll to the newest line.
  React.useEffect(() => {
    if (stick.current && !paused) bottom.current?.scrollIntoView();
  }, [filtered, paused]);

  const counts = React.useMemo(() => {
    let warn = 0;
    let error = 0;
    for (const l of lines) {
      if (l.level === "warn") warn++;
      else if (l.level === "error") error++;
    }
    return { warn, error, total: lines.length };
  }, [lines]);

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
      </div>

      {streamError && (
        <Alert className="border-input border-l-2 border-l-[var(--tone-amber)]">
          <TriangleAlertIcon className="text-[var(--tone-amber)]" />
          <AlertTitle className="text-[var(--tone-amber)]">{t("streamErrorTitle")}</AlertTitle>
          <AlertDescription>{t("streamErrorDesc")}</AlertDescription>
          <AlertAction>
            <Button type="button" size="sm" variant="outline" onClick={() => setReconnectNonce((n) => n + 1)}>
              <RefreshCwIcon className="size-3.5" />
              {t("reconnect")}
            </Button>
          </AlertAction>
        </Alert>
      )}

      <div className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder={t("filterPlaceholder")}
            aria-label={t("filterPlaceholder")}
            value={q}
            onChange={(e) => changeQ(e.target.value)}
            className="h-8 w-full sm:max-w-xs"
          />
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={level}
            onValueChange={(v) => {
              if (v) changeLevel(v as LevelFilter);
            }}
          >
            {(["all", "info", "warn", "error"] as const).map((lv) => {
              const label = lv === "all" ? t("all") : lv;
              return (
                <ToggleGroupItem
                  key={lv}
                  value={lv}
                  aria-label={t("levelAria", { level: label })}
                  className="h-8 data-[state=on]:bg-secondary data-[state=on]:font-semibold data-[state=on]:text-foreground"
                >
                  {label}
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
          <Button
            type="button"
            size="sm"
            variant={paused ? "secondary" : "outline"}
            className="h-8"
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? t("paused") : t("pause")}
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => setLines([])}>
            {t("clear")}
          </Button>
          <span className="text-muted-foreground ml-auto text-xs tabular-nums">
            {t("totalLines", { count: counts.total })} ·{" "}
            <span className="text-[var(--tone-amber)]">{t("warnCount", { count: counts.warn })}</span> ·{" "}
            <span className="text-[var(--tone-red)]">{t("errorCount", { count: counts.error })}</span>
          </span>
        </div>

        <div
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
          className="bg-card h-[calc(100vh-14rem)] overflow-auto rounded-[8px] border p-2 font-mono text-xs leading-relaxed"
        >
          {hasMore && (
            <div className="flex justify-center py-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                disabled={loadingHistory}
                onClick={loadOlderHistory}
              >
                {loadingHistory ? t("loading") : t("loadOlder")}
              </Button>
            </div>
          )}
          {filtered.length === 0 ? (
            <p className="text-muted-foreground py-10 text-center">{t("empty")}</p>
          ) : (
            filtered.map((l) => {
              const body =
                l.tag && l.text.startsWith(`[${l.tag}]`) ? l.text.slice(l.tag.length + 2).trimStart() : l.text;
              return (
                <div key={l.seq} className="hover:bg-muted/40 flex items-start gap-2 px-1 py-0.5">
                  <span aria-hidden="true" className={cn("mt-1.5 size-1.5 shrink-0", levelDot[l.level])} />
                  <span className="text-muted-foreground shrink-0 tabular-nums">{fmtTime(l.ts)}</span>
                  {l.tag && (
                    <span className="bg-secondary text-foreground/80 shrink-0 rounded-[4px] px-1 text-[10px]">
                      {l.tag}
                    </span>
                  )}
                  <span className={cn("min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]", levelTone[l.level])}>
                    {body}
                  </span>
                </div>
              );
            })
          )}
          <div ref={bottom} />
        </div>
      </div>
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function LogsPage() {
  return (
    <React.Suspense fallback={null}>
      <LogsPageInner />
    </React.Suspense>
  );
}
