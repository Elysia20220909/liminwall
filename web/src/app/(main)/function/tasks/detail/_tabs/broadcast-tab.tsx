"use client";

import * as React from "react";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowUpToLineIcon,
  BugIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CompassIcon,
  FlagIcon,
  FlaskConicalIcon,
  LayersIcon,
  LightbulbIcon,
  type LucideIcon,
  PauseIcon,
  PlayIcon,
  SearchIcon,
  TargetIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/status-badge";
import { TablePagination } from "@/components/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { DATE_LOCALE } from "@/i18n/config";
import { api } from "@/lib/api";
import { type Tone, toneClasses, toneDot } from "@/lib/status";
import type { Edge, ExploreKind, FindingAsset, TaskNode } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE_SIZES = [20, 50, 100];
const POLL_MS = 8000;
const SKELETON_ROWS = ["b0", "b1", "b2", "b3"] as const;

type KindMeta = { icon: LucideIcon; tone: Tone; marker: string };

// Solid --tone-* semantics shared across Light and Dark modes.
const KIND_META: Record<string, KindMeta> = {
  begin: { icon: FlagIcon, tone: "slate", marker: "border-[var(--tone-slate)] text-[var(--tone-slate)]" },
  task: { icon: FlagIcon, tone: "slate", marker: "border-[var(--tone-slate)] text-[var(--tone-slate)]" },
  goal: { icon: TargetIcon, tone: "green", marker: "border-[var(--tone-green)] text-[var(--tone-green)]" },
  intent: { icon: CompassIcon, tone: "blue", marker: "border-[var(--tone-blue)] text-[var(--tone-blue)]" },
  fact: { icon: FlaskConicalIcon, tone: "amber", marker: "border-[var(--tone-amber)] text-[var(--tone-amber)]" },
  finding: { icon: BugIcon, tone: "red", marker: "border-[var(--tone-red)] text-[var(--tone-red)]" },
  hint: { icon: LightbulbIcon, tone: "violet", marker: "border-[var(--tone-violet)] text-[var(--tone-violet)]" },
  digest: { icon: LayersIcon, tone: "green", marker: "border-[var(--tone-green)] text-[var(--tone-green)]" },
};

function kindKeyOf(kind: string): string {
  return kind in KIND_META ? kind : "fact";
}

const FILTER_KINDS: ExploreKind[] = ["goal", "intent", "fact", "finding", "hint", "digest"];

const STATE_TONE: Record<string, Record<string, Tone>> = {
  fact: { origin: "slate", confirmed: "green", dismissed: "slate" },
  finding: { confirmed: "red", dismissed: "slate" },
  hint: { active: "violet", consumed: "slate" },
  digest: { active: "green", superseded: "slate" },
};

function viewKind(n: TaskNode): string {
  return n.type === "fact" && n.state === "origin" ? "begin" : n.type;
}

const SUMMARY_FIELDS: Record<string, string[]> = {
  begin: ["summary", "description"],
  task: ["summary", "description"],
  goal: ["text"],
  intent: ["summary"],
  fact: ["summary"],
  finding: ["name", "summary"],
  hint: ["text", "summary"],
  digest: ["body", "summary"],
};

function summaryOf(n: TaskNode): string {
  const raw = n.payload ?? "";
  if (!raw.trim()) return "";
  for (const field of SUMMARY_FIELDS[viewKind(n)] ?? []) {
    try {
      const obj: unknown = JSON.parse(raw);
      if (obj && typeof obj === "object") {
        const v = (obj as Record<string, unknown>)[field];
        if (typeof v === "string" && v.trim()) return v;
      }
    } catch {
      return raw;
    }
  }
  return raw;
}

function prettyPayload(raw: string | undefined, emptyLabel: string): string {
  if (!raw?.trim()) return emptyLabel;
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

const dayFmt = new Intl.DateTimeFormat(DATE_LOCALE, { month: "long", day: "numeric", weekday: "short" });
const clockFmt = new Intl.DateTimeFormat(DATE_LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function NodeStateBadge({ node }: { node: TaskNode }) {
  const t = useTranslations("taskDetail.broadcastTab");
  if (node.type === "goal") return <StatusBadge domain="goal" value={node.state} dot />;
  if (node.type === "intent") return <StatusBadge domain="intent" value={node.state} dot />;
  const tone = STATE_TONE[node.type]?.[node.state];
  if (!tone) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums",
        toneClasses[tone],
      )}
    >
      <span className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot[tone])} aria-hidden="true" />
      {t(`state.${node.type}.${node.state}`)}
    </span>
  );
}

function KindChip({ kind }: { kind: string }) {
  const t = useTranslations("taskDetail.broadcastTab");
  const key = kindKeyOf(kind);
  const meta = KIND_META[key];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap",
        toneClasses[meta.tone],
      )}
    >
      {t(`kind.${key}`)}
    </span>
  );
}

function AssetList({ assets, dense = false }: { assets: FindingAsset[]; dense?: boolean }) {
  const t = useTranslations("taskDetail.broadcastTab");
  if (assets.length === 0) return null;
  return (
    <div>
      <div className="text-muted-foreground mb-1.5 text-xs font-medium tabular-nums">
        {t("assets", { count: assets.length })}
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {assets.map((a) => {
          const typeLabel = t.has(`assetType.${a.type}`) ? t(`assetType.${a.type}`) : a.type;
          return (
            <li
              key={a.id}
              className={cn(
                "bg-background inline-flex max-w-full items-center gap-1.5 rounded-[4px] border px-2 py-0.5",
                dense && "text-xs",
              )}
              title={`${typeLabel} · ${a.label}`}
            >
              <span className="bg-muted text-muted-foreground shrink-0 rounded-[4px] px-1 text-[10px]">
                {typeLabel}
              </span>
              <code className="truncate font-mono text-xs">{a.label}</code>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RelatedNodeCard({ node, assets }: { node: TaskNode; assets: FindingAsset[] }) {
  const t = useTranslations("taskDetail.broadcastTab");
  const kind = viewKind(node);
  const ts = Date.parse(node.ts);
  const summary = summaryOf(node);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <KindChip kind={kind} />
        <code className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 font-mono text-xs tabular-nums">
          #{node.id}
        </code>
        <NodeStateBadge node={node} />
        {node.priority > 0 && (kind === "goal" || kind === "intent") && (
          <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 font-mono text-xs tabular-nums">
            P{node.priority}
          </span>
        )}
      </div>
      <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums">
        <span>{t("fieldType", { label: t(`kind.${kindKeyOf(kind)}`) })}</span>
        <span>{t("fieldSource", { origin: node.origin || "system" })}</span>
        <span>{Number.isNaN(ts) ? node.ts : new Date(ts).toLocaleString(DATE_LOCALE)}</span>
      </div>
      <p className="line-clamp-4 text-xs [overflow-wrap:anywhere]">{summary || t("noSummary")}</p>
      <AssetList assets={assets} dense />
      <pre className="bg-secondary max-h-40 overflow-auto rounded border p-2 font-mono text-[11px] [overflow-wrap:anywhere] whitespace-pre-wrap">
        {prettyPayload(node.payload, t("noPayload"))}
      </pre>
    </div>
  );
}

function RelatedList({
  title,
  rows,
  refs,
  assets,
}: {
  title: string;
  rows: Array<{ rel: string; id: string }>;
  refs: Record<string, TaskNode>;
  assets: Record<string, FindingAsset[]>;
}) {
  const t = useTranslations("taskDetail.broadcastTab");
  if (rows.length === 0) return null;
  return (
    <div className="min-w-0 flex-1">
      <div className="text-muted-foreground mb-1.5 text-xs font-medium">{title}</div>
      <ul className="flex flex-col gap-1.5">
        {rows.map((row) => {
          const node = refs[row.id];
          return (
            <li key={`${row.rel}-${row.id}`} className="flex min-w-0 items-center gap-2 text-xs">
              <span className="bg-muted text-muted-foreground shrink-0 rounded-[4px] px-1.5 py-0.5">
                {t.has(`rel.${row.rel}`) ? t(`rel.${row.rel}`) : row.rel}
              </span>
              {node ? (
                <HoverCard openDelay={150} closeDelay={100}>
                  <HoverCardTrigger asChild>
                    <button
                      type="button"
                      className="flex min-w-0 cursor-help items-center gap-2 text-left hover:underline"
                    >
                      <KindChip kind={viewKind(node)} />
                      <span className="truncate">{summaryOf(node) || t("nodeRef", { id: node.id })}</span>
                    </button>
                  </HoverCardTrigger>
                  <HoverCardContent align="start" className="w-96">
                    <RelatedNodeCard node={node} assets={assets[node.id] ?? []} />
                  </HoverCardContent>
                </HoverCard>
              ) : (
                <span className="text-muted-foreground tabular-nums">{t("nodeRef", { id: row.id })}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function BroadcastRow({
  node,
  edges,
  refs,
  assets,
  now,
  fresh,
}: {
  node: TaskNode;
  edges: Edge[];
  refs: Record<string, TaskNode>;
  assets: Record<string, FindingAsset[]>;
  now: number;
  fresh: boolean;
}) {
  const t = useTranslations("taskDetail.broadcastTab");
  const [open, setOpen] = React.useState(false);
  const kind = viewKind(node);
  const meta = KIND_META[kindKeyOf(kind)];
  const Icon = meta.icon;
  const ts = Date.parse(node.ts);
  const summary = summaryOf(node);
  const upstream = edges.filter((e) => e.dst === node.id).map((e) => ({ rel: e.rel, id: e.src }));
  const downstream = edges.filter((e) => e.src === node.id).map((e) => ({ rel: e.rel, id: e.dst }));

  const relTime = (tsMs: number, nowMs: number): string => {
    if (!nowMs || !tsMs) return "";
    const sec = Math.max(0, (nowMs - tsMs) / 1000);
    if (sec < 60) return t("relTime.now");
    if (sec < 3600) return t("relTime.minutes", { count: Math.floor(sec / 60) });
    if (sec < 86400) return t("relTime.hours", { count: Math.floor(sec / 3600) });
    return t("relTime.days", { count: Math.floor(sec / 86400) });
  };

  return (
    <div
      className={cn(
        "relative grid grid-cols-[4.5rem_1.75rem_1fr] gap-x-2",
        fresh && "bg-secondary border-l-2 border-l-[var(--tone-blue)]",
      )}
    >
      <div className="text-muted-foreground py-3 text-right font-mono text-xs tabular-nums">
        <div>{Number.isNaN(ts) ? "--:--:--" : clockFmt.format(ts)}</div>
        <div className="text-[11px] opacity-70">{relTime(ts, now)}</div>
      </div>

      <div className="relative flex justify-center">
        <span className="bg-border absolute inset-y-0 w-px" />
        <span
          className={cn(
            "bg-card ring-card relative mt-3.5 flex size-6 items-center justify-center rounded-full border ring-4",
            meta.marker,
          )}
        >
          <Icon className="size-3.5" />
        </span>
      </div>

      <div className="min-w-0 border-b py-3 pr-1 last:border-b-0">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex w-full min-w-0 items-start gap-2 text-left"
        >
          <ChevronRightIcon
            className={cn("text-muted-foreground mt-0.5 size-3.5 shrink-0 transition-transform", open && "rotate-90")}
          />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <KindChip kind={kind} />
              <code className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 font-mono text-xs tabular-nums">
                #{node.id}
              </code>
              <NodeStateBadge node={node} />
              {node.priority > 0 && (kind === "goal" || kind === "intent") && (
                <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 font-mono text-xs tabular-nums">
                  P{node.priority}
                </span>
              )}
              {fresh && (
                <span
                  className={cn(
                    "rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                    toneClasses.blue,
                  )}
                >
                  {t("fresh")}
                </span>
              )}
              <span className="text-muted-foreground ml-auto shrink-0 text-xs">{node.origin || "system"}</span>
            </div>
            <p className={cn("mt-1 text-sm [overflow-wrap:anywhere]", !open && "line-clamp-2")}>
              {summary || t("nodeRef", { id: node.id })}
            </p>
          </div>
        </button>

        {open && (
          <div className="bg-secondary mt-2 ml-5 flex flex-col gap-3 rounded-[6px] border p-3">
            <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
              <span>
                {t("node")} <code className="font-mono">#{node.id}</code>
              </span>
              <span>{t("fieldType", { label: t(`kind.${kindKeyOf(kind)}`) })}</span>
              <span>{t("fieldSource", { origin: node.origin || "system" })}</span>
              <span>{Number.isNaN(ts) ? node.ts : new Date(ts).toLocaleString(DATE_LOCALE)}</span>
            </div>
            {node.state === "deleted" && node.delete_reason && (
              <div className="border-border bg-card rounded-[4px] border border-l-2 border-l-[var(--tone-red)] px-3 py-2 text-xs">
                <span className="font-medium text-[var(--tone-red)]">{t("deleteReason")}</span>
                <span className="text-muted-foreground ml-2 [overflow-wrap:anywhere]">{node.delete_reason}</span>
              </div>
            )}
            <AssetList assets={assets[node.id] ?? []} />
            {(upstream.length > 0 || downstream.length > 0) && (
              <div className="flex flex-col gap-3 sm:flex-row">
                <RelatedList title={t("upstream")} rows={upstream} refs={refs} assets={assets} />
                <RelatedList title={t("downstream")} rows={downstream} refs={refs} assets={assets} />
              </div>
            )}
            <div>
              <div className="text-muted-foreground mb-1.5 text-xs font-medium">payload</div>
              <pre className="bg-background max-h-64 overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                {prettyPayload(node.payload, t("noPayload"))}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function BroadcastTab({ taskId }: { taskId: string }) {
  const t = useTranslations("taskDetail.broadcastTab");
  const [kinds, setKinds] = React.useState<ExploreKind[]>([]);
  const [queryInput, setQueryInput] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [order, setOrder] = React.useState<"asc" | "desc">("desc");
  const [page, setPage] = React.useState(1);
  const [size, setSize] = React.useState(20);
  const [live, setLive] = React.useState(true);

  const [items, setItems] = React.useState<TaskNode[]>([]);
  const [edges, setEdges] = React.useState<Edge[]>([]);
  const [refs, setRefs] = React.useState<Record<string, TaskNode>>({});
  const [assets, setAssets] = React.useState<Record<string, FindingAsset[]>>({});
  const [total, setTotal] = React.useState(0);
  const [loaded, setLoaded] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [freshIDs, setFreshIDs] = React.useState<Set<string>>(new Set());
  const [pending, setPending] = React.useState(0);
  const [now, setNow] = React.useState(0);

  const seenRef = React.useRef<Set<string>>(new Set());
  const baselineRef = React.useRef<number | null>(null);
  const streamRef = React.useRef("");
  const atLive = page === 1 && order === "desc";

  React.useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(queryInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [queryInput]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshTick is an explicit manual-retry trigger.
  React.useEffect(() => {
    let alive = true;
    let rendered = false;
    const stream = `${taskId}|${kinds.join(",")}|${query}|${order}`;
    if (streamRef.current !== stream) {
      streamRef.current = stream;
      seenRef.current = new Set();
      baselineRef.current = null;
      setPending(0);
    }
    const load = () =>
      api
        .explorationNodes(taskId, { page, size, kinds, q: query, order })
        .then((r) => {
          if (!alive) return;
          if (atLive || !rendered) {
            rendered = true;
            setItems(r.items);
            setEdges(r.edges);
            setRefs(r.refs);
            setAssets(r.assets);
          }
          setTotal(r.total);
          setLoadError("");
          if (atLive) {
            const seen = seenRef.current;
            setFreshIDs(seen.size === 0 ? new Set() : new Set(r.items.filter((n) => !seen.has(n.id)).map((n) => n.id)));
            seenRef.current = new Set(r.items.map((n) => n.id));
            baselineRef.current = r.total;
            setPending(0);
          } else {
            const base = baselineRef.current;
            setPending(base === null ? 0 : Math.max(0, r.total - base));
          }
          setLoaded(true);
        })
        .catch((error: unknown) => {
          if (!alive) return;
          setLoadError(error instanceof Error ? error.message : String(error));
          setLoaded(true);
        });
    void load();
    if (!live) {
      return () => {
        alive = false;
      };
    }
    const timer = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [taskId, page, size, kinds, query, order, live, atLive, refreshTick]);

  const toggleKind = (kind: ExploreKind) => {
    setKinds((cur) => (cur.includes(kind) ? cur.filter((k) => k !== kind) : [...cur, kind]));
    setPage(1);
  };

  const backToLive = () => {
    setPage(1);
    setOrder("desc");
    setPending(0);
  };

  const nodeIndex = React.useMemo(() => {
    const idx: Record<string, TaskNode> = { ...refs };
    for (const n of items) idx[n.id] = n;
    return idx;
  }, [refs, items]);

  const groups: Array<{ day: string; rows: TaskNode[] }> = [];
  for (const node of items) {
    const ts = Date.parse(node.ts);
    const day = Number.isNaN(ts) ? t("unknownDay") : dayFmt.format(ts);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.rows.push(node);
    else groups.push({ day, rows: [node] });
  }

  const retryLabel = t.has("retry") ? t("retry") : "再試行";
  const loadErrorText = t.has("loadError")
    ? t("loadError", { message: loadError })
    : `中継を読み込めませんでした：${loadError}`;

  return (
    <Card className="overflow-hidden py-0">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <div className="relative w-full sm:w-64">
          <SearchIcon className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
          <Input
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder={t("toolbar.searchPlaceholder")}
            className="h-8 pl-8"
            aria-label={t("toolbar.searchAria")}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {FILTER_KINDS.map((kind) => {
            const meta = KIND_META[kind];
            const active = kinds.includes(kind);
            return (
              <button
                key={kind}
                type="button"
                onClick={() => toggleKind(kind)}
                aria-pressed={active}
                className={cn(
                  "rounded-[4px] border px-2 py-0.5 text-xs font-medium transition-colors",
                  active ? toneClasses[meta.tone] : "text-muted-foreground hover:bg-accent border-transparent",
                )}
              >
                {t(`kind.${kind}`)}
              </button>
            );
          })}
          {kinds.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => {
                setKinds([]);
                setPage(1);
              }}
            >
              {t("toolbar.clear")}
            </Button>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8"
            onClick={() => {
              setOrder((o) => (o === "desc" ? "asc" : "desc"));
              setPage(1);
            }}
            aria-label={order === "desc" ? t("toolbar.orderDescAria") : t("toolbar.orderAscAria")}
          >
            {order === "desc" ? <ArrowDownIcon /> : <ArrowUpIcon />}
            {order === "desc" ? t("toolbar.newest") : t("toolbar.oldest")}
          </Button>
          <Button
            variant={live ? "outline" : "secondary"}
            size="sm"
            className="h-8"
            onClick={() => setLive((v) => !v)}
            aria-label={live ? t("toolbar.pauseAria") : t("toolbar.resumeAria")}
          >
            {live ? <PauseIcon /> : <PlayIcon />}
            {live ? t("toolbar.live") : t("toolbar.paused")}
          </Button>
        </div>
      </div>

      {!atLive && pending > 0 && (
        <button
          type="button"
          onClick={backToLive}
          className="border-border bg-secondary hover:bg-accent flex w-full items-center justify-center gap-1.5 border-b border-l-2 border-l-[var(--tone-blue)] py-1.5 text-xs font-medium text-[var(--tone-blue)] tabular-nums"
        >
          <ArrowUpToLineIcon className="size-3.5" />
          {t("pending", { count: pending > 99 ? "99+" : pending })}
        </button>
      )}

      {loadError && (
        <div className="border-b p-4">
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
              <span>{loadErrorText}</span>
              <Button size="sm" variant="outline" onClick={() => setRefreshTick((n) => n + 1)}>
                {retryLabel}
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      )}

      <CardContent className="px-4 py-0">
        {!loaded ? (
          <div className="flex flex-col gap-3 py-4">
            {SKELETON_ROWS.map((key) => (
              <Skeleton key={key} className="h-12 w-full" />
            ))}
          </div>
        ) : items.length === 0 && !loadError ? (
          <p className="text-muted-foreground py-10 text-center text-sm">
            {query || kinds.length > 0 ? t("emptyFiltered") : t("emptyNoNodes")}
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.day}>
              <div className="text-muted-foreground py-2 pl-[6.25rem] text-xs font-medium">{group.day}</div>
              {group.rows.map((node) => (
                <BroadcastRow
                  key={node.id}
                  node={node}
                  edges={edges}
                  refs={nodeIndex}
                  assets={assets}
                  now={now}
                  fresh={freshIDs.has(node.id)}
                />
              ))}
            </div>
          ))
        )}
      </CardContent>

      <TablePagination
        page={page}
        pageSize={size}
        total={total}
        pageSizeOptions={PAGE_SIZES}
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => {
          setSize(nextSize);
          setPage(1);
        }}
      />
    </Card>
  );
}
