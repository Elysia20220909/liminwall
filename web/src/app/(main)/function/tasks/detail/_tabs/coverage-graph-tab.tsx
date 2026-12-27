"use client";

import * as React from "react";

import type { Graph as G6Graph } from "@antv/g6";
import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { CoverageGraphEdge, CoverageGraphNode } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  AssetSheet,
  computeVisible,
  FOLD_LIMIT,
  FOLD_STEP,
  type FoldNode,
  FoldSheet,
  type Kind,
  kindMeta,
  type RenderNode,
} from "./_components/coverage-graph-sheets";

type GraphPalette = {
  background: string;
  card: string;
  secondary: string;
  border: string;
  input: string;
  foreground: string;
  mutedForeground: string;
  accentInk: string;
  toneGreen: string;
  kindHex: Record<Kind, string>;
};

function readCssVar(style: CSSStyleDeclaration, name: string, fallback: string): string {
  const val = style.getPropertyValue(name).trim();
  return val || fallback;
}

function readGraphPalette(): GraphPalette {
  const style = getComputedStyle(document.documentElement);
  return {
    background: readCssVar(style, "--background", "#f6f7f9"),
    card: readCssVar(style, "--card", "#ffffff"),
    secondary: readCssVar(style, "--secondary", "#eceff4"),
    border: readCssVar(style, "--border", "#dce1e8"),
    input: readCssVar(style, "--input", "#bfc7d4"),
    foreground: readCssVar(style, "--foreground", "#14171f"),
    mutedForeground: readCssVar(style, "--muted-foreground", "#525b6b"),
    accentInk: readCssVar(style, "--accent-ink", "#ffffff"),
    toneGreen: readCssVar(style, "--tone-green", "#166534"),
    kindHex: {
      company: readCssVar(style, kindMeta.company.toneVar, kindMeta.company.fallbackHex),
      root_domain: readCssVar(style, kindMeta.root_domain.toneVar, kindMeta.root_domain.fallbackHex),
      subdomain: readCssVar(style, kindMeta.subdomain.toneVar, kindMeta.subdomain.fallbackHex),
      ip: readCssVar(style, kindMeta.ip.toneVar, kindMeta.ip.fallbackHex),
      service: readCssVar(style, kindMeta.service.toneVar, kindMeta.service.fallbackHex),
      app: readCssVar(style, kindMeta.app.toneVar, kindMeta.app.fallbackHex),
      endpoint: readCssVar(style, kindMeta.endpoint.toneVar, kindMeta.endpoint.fallbackHex),
    },
  };
}

function svgUri(inner: string, color: string, filled = false): string {
  const attrs = filled
    ? `fill="${color}" stroke="none"`
    : `fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ${attrs}>${inner}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const KIND_ICON_PATHS: Record<Kind, string> = {
  company:
    '<path d="M10 12h4"/><path d="M10 8h4"/><path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"/><path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"/>',
  root_domain:
    '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  subdomain:
    '<path d="m10.586 5.414-5.172 5.172"/><path d="m18.586 13.414-5.172 5.172"/><path d="M6 12h12"/><circle cx="12" cy="20" r="2"/><circle cx="12" cy="4" r="2"/><circle cx="20" cy="12" r="2"/><circle cx="4" cy="12" r="2"/>',
  ip: '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>',
  service:
    '<path d="M16.247 7.761a6 6 0 0 1 0 8.478"/><path d="M19.075 4.933a10 10 0 0 1 0 14.134"/><path d="M4.925 19.067a10 10 0 0 1 0-14.134"/><path d="M7.753 16.239a6 6 0 0 1 0-8.478"/><circle cx="12" cy="12" r="2"/>',
  app: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M10 4v4"/><path d="M2 8h20"/><path d="M6 4v4"/>',
  endpoint:
    '<path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/>',
};

const FOLD_ICON_PATH =
  '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>';

type G6NodeDatum = {
  id: string;
  kind: Kind;
  fold: boolean;
  tested: boolean;
  inScope: boolean;
  lbl: string;
  size: number;
};

function trunc(s: string, n = 26): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function graphLabel(n: CoverageGraphNode): string {
  if (n.kind === "service") {
    const parts: string[] = [];
    if (n.port) parts.push(`:${n.port}`);
    if (n.page_title) parts.push(n.page_title);
    if (n.status_code) parts.push(String(n.status_code));
    // biome-ignore lint/nursery/useNullishCoalescing: empty string should fall through to ip/label.
    return parts.length ? parts.join(" · ") : n.domain || n.ip || n.label;
  }
  if (n.kind === "endpoint" && n.url) {
    try {
      return new URL(n.url).pathname || "/";
    } catch {
      /* fallback to full label */
    }
  }
  return n.label;
}

function toG6Nodes(
  renderNodes: RenderNode[],
  kindLabel: (k: Kind) => string,
  moreLabel: (count: number, k: Kind) => string,
): G6NodeDatum[] {
  return renderNodes.map((rn) => {
    if (rn.fold) {
      return {
        id: rn.key,
        kind: rn.kind,
        fold: true,
        tested: false,
        inScope: false,
        lbl: moreLabel(rn.hidden.length, rn.kind),
        size: 24,
      };
    }
    return {
      id: rn.key,
      kind: rn.kind,
      fold: false,
      tested: rn.node.tested,
      inScope: rn.node.in_scope,
      lbl: trunc(graphLabel(rn.node) || kindLabel(rn.kind)),
      size: kindMeta[rn.kind].size,
    };
  });
}

const nd = (d: unknown) => d as G6NodeDatum;

function nodeFill(d: G6NodeDatum, palette: GraphPalette): string {
  if (d.fold) return palette.secondary;
  if (!d.inScope) return palette.card;
  if (d.tested) return palette.kindHex[d.kind];
  return palette.mutedForeground;
}

function nodeStroke(d: G6NodeDatum, palette: GraphPalette): string {
  if (d.fold) return palette.mutedForeground;
  if (!d.inScope) return palette.input;
  if (d.tested) return palette.toneGreen;
  return palette.border;
}

function GraphInner({ taskId, coverageEnabled = true }: { taskId: string; coverageEnabled?: boolean }) {
  const [data, setData] = React.useState<{
    nodes: CoverageGraphNode[];
    edges: CoverageGraphEdge[];
  } | null>(null);
  const [expanded, setExpanded] = React.useState<Map<string, number>>(new Map());
  const [selectedAsset, setSelectedAsset] = React.useState<CoverageGraphNode | null>(null);
  const [selectedFoldId, setSelectedFoldId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [fetchError, setFetchError] = React.useState("");
  const [themeVersion, setThemeVersion] = React.useState(0);

  const t = useTranslations("taskDetail.coverageGraph");
  const kindLabel = React.useCallback((k: Kind) => t(`kind.${k}`), [t]);
  const moreLabel = React.useCallback(
    (count: number, k: Kind) => t("graph.moreCount", { kind: t(`kind.${k}`), count }),
    [t],
  );

  const containerRef = React.useRef<HTMLDivElement>(null);
  const graphRef = React.useRef<G6Graph | null>(null);
  const renderMapRef = React.useRef<Map<string, RenderNode>>(new Map());
  const gDataRef = React.useRef<{ nodes: G6NodeDatum[]; edges: { source: string; target: string }[] }>({
    nodes: [],
    edges: [],
  });

  // Watch .dark / theme-preset class and attribute mutations so G6 re-resolves CSS tokens.
  React.useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setThemeVersion((v) => v + 1);
    });
    observer.observe(root, { attributes: true, attributeFilter: ["class", "data-theme-preset"] });
    return () => observer.disconnect();
  }, []);

  const fetchGraph = React.useCallback(() => {
    setLoading(true);
    api
      .taskCoverageGraph(taskId)
      .then((g) => {
        const nodes = coverageEnabled ? (g.nodes ?? []) : (g.nodes ?? []).map((n) => ({ ...n, tested: false }));
        setData({ nodes, edges: g.edges ?? [] });
        setFetchError("");
      })
      .catch((error: unknown) => {
        setFetchError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => setLoading(false));
  }, [taskId, coverageEnabled]);

  React.useEffect(() => {
    fetchGraph();
  }, [fetchGraph]);

  const { renderNodes, renderEdges } = React.useMemo(
    () =>
      data
        ? computeVisible(data.nodes, data.edges, expanded)
        : { renderNodes: [] as RenderNode[], renderEdges: [] as CoverageGraphEdge[] },
    [data, expanded],
  );

  const sig = React.useMemo(
    () =>
      `${renderNodes
        .map((n) => {
          let flag = "u";
          if (n.fold) flag = "f";
          else if (n.node.tested) flag = "t";
          return `${n.key}:${flag}`;
        })
        .sort()
        .join(",")}|${renderEdges.length}`,
    [renderNodes, renderEdges],
  );

  const gData = React.useMemo(
    () => ({
      nodes: toG6Nodes(renderNodes, kindLabel, moreLabel),
      edges: renderEdges.map((e) => ({ source: e.src, target: e.dst })),
    }),
    [renderNodes, renderEdges, kindLabel, moreLabel],
  );
  const renderMap = React.useMemo(() => {
    const rmap = new Map<string, RenderNode>();
    for (const rn of renderNodes) rmap.set(rn.key, rn);
    return rmap;
  }, [renderNodes]);
  gDataRef.current = gData;
  renderMapRef.current = renderMap;

  const applyData = React.useCallback(() => {
    const graph = graphRef.current;
    if (!graph || graph.destroyed) return;
    graph.setData(gDataRef.current);
    void graph.render().catch((err) => {
      if (!graph.destroyed) console.error("[coverage-graph] render:", err);
    });
  }, []);

  // Build G6 graph with resolved CSS variables; rebuild cleanly when themeVersion changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: themeVersion triggers G6 palette re-resolution.
  React.useEffect(() => {
    let destroyed = false;
    let graph: G6Graph | null = null;
    void (async () => {
      const { Graph } = await import("@antv/g6");
      if (destroyed || !containerRef.current) return;
      const palette = readGraphPalette();
      const iconByKind = (Object.keys(KIND_ICON_PATHS) as Kind[]).reduce(
        (acc, key) => {
          acc[key] = svgUri(KIND_ICON_PATHS[key], palette.accentInk);
          return acc;
        },
        {} as Record<Kind, string>,
      );
      const outOfScopeIconByKind = (Object.keys(KIND_ICON_PATHS) as Kind[]).reduce(
        (acc, key) => {
          acc[key] = svgUri(KIND_ICON_PATHS[key], palette.mutedForeground);
          return acc;
        },
        {} as Record<Kind, string>,
      );
      const foldIcon = svgUri(FOLD_ICON_PATH, palette.mutedForeground, true);

      graph = new Graph({
        container: containerRef.current,
        autoResize: true,
        autoFit: "view",
        background: palette.background,
        node: {
          style: {
            size: (d: unknown) => nd(d).size,
            fill: (d: unknown) => nodeFill(nd(d), palette),
            stroke: (d: unknown) => nodeStroke(nd(d), palette),
            lineWidth: (d: unknown) => (nd(d).fold || !nd(d).inScope ? 1 : 1.5),
            lineDash: (d: unknown) => (nd(d).fold || !nd(d).inScope ? [3, 3] : [0]),
            iconSrc: (d: unknown) => {
              const item = nd(d);
              if (item.fold) return foldIcon;
              if (!item.inScope) return outOfScopeIconByKind[item.kind];
              return iconByKind[item.kind];
            },
            iconWidth: (d: unknown) => Math.max(12, nd(d).size * 0.55),
            iconHeight: (d: unknown) => Math.max(12, nd(d).size * 0.55),
            labelText: (d: unknown) => nd(d).lbl,
            labelFontSize: 10,
            labelPlacement: "bottom",
            labelFill: palette.foreground,
            labelBackground: true,
            labelBackgroundFill: palette.card,
            labelBackgroundRadius: 3,
            labelPadding: [1, 3],
          },
        },
        edge: {
          style: { stroke: palette.border, lineWidth: 1, endArrow: false },
        },
        layout: {
          type: "d3-force",
          collide: { radius: (d: unknown) => (nd(d).size ? nd(d).size : 20) + 8 },
          link: {
            distance: (edge: unknown) => {
              const s = (edge as { source: string | { id?: string } }).source;
              const srcId = typeof s === "string" ? s : (s?.id ?? "");
              const src = renderMapRef.current.get(srcId);
              const k = src && !src.fold ? src.kind : "endpoint";
              return k === "company" || k === "root_domain" ? 120 : 60;
            },
          },
          manyBody: {
            strength: (d: unknown) => (nd(d).kind === "endpoint" || nd(d).fold ? -60 : -200),
          },
        },
        behaviors: ["drag-element-force", "drag-canvas", "zoom-canvas"],
      });
      graph.on("node:click", (evt: unknown) => {
        const id = (evt as { target?: { id?: string } }).target?.id;
        if (!id) return;
        const rn = renderMapRef.current.get(id);
        if (!rn) return;
        if (rn.fold) setSelectedFoldId(rn.key);
        else setSelectedAsset(rn.node);
      });
      graphRef.current = graph;
      applyData();
    })();
    return () => {
      destroyed = true;
      try {
        graph?.stopLayout();
      } catch {
        /* graph may not have started layout */
      }
      graph?.destroy();
      graphRef.current = null;
    };
  }, [applyData, themeVersion]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: sig intentionally triggers re-layout on graph changes.
  React.useEffect(() => {
    applyData();
  }, [sig, applyData]);

  const showMore = React.useCallback((groupId: string) => {
    setExpanded((prev) => {
      const m = new Map(prev);
      m.set(groupId, (m.get(groupId) ?? FOLD_LIMIT) + FOLD_STEP);
      return m;
    });
  }, []);

  const selectedFold = React.useMemo(() => {
    if (selectedFoldId == null) return null;
    const rn = renderMap.get(selectedFoldId);
    return rn?.fold ? (rn as FoldNode) : null;
  }, [selectedFoldId, renderMap]);
  React.useEffect(() => {
    if (selectedFoldId != null && !selectedFold) setSelectedFoldId(null);
  }, [selectedFoldId, selectedFold]);

  const { total, tested, inScope } = React.useMemo(() => {
    const nodes = data?.nodes ?? [];
    let inScopeCount = 0;
    let testedCount = 0;
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].in_scope) {
        inScopeCount++;
        if (nodes[i].tested) testedCount++;
      }
    }
    return { total: nodes.length, tested: testedCount, inScope: inScopeCount };
  }, [data]);
  const loadErrorText = t.has("graph.loadError")
    ? t("graph.loadError", { message: fetchError })
    : `カバレッジグラフを読み込めませんでした：${fetchError}`;
  const retryLabel = t.has("graph.retry") ? t("graph.retry") : "再試行";

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />

      {/* Legend + stats + refresh overlay (opaque bg-card surface) */}
      <div className="border-border bg-card pointer-events-auto absolute top-3 left-3 flex max-w-[340px] flex-col gap-2.5 rounded-[8px] border p-3 text-xs shadow-sm">
        <div className="flex items-center justify-between gap-3">
          {total > 0 ? (
            <span className="text-muted-foreground">
              {t("graph.scopeIn")}{" "}
              <span className="text-foreground font-mono font-semibold tabular-nums">{inScope}</span>
              {coverageEnabled && (
                <>
                  {" "}
                  · {t("graph.tested")}{" "}
                  <span className="font-mono font-semibold text-[var(--tone-green)] tabular-nums">{tested}</span>
                </>
              )}
            </span>
          ) : fetchError ? (
            <span className="[overflow-wrap:anywhere] text-[var(--tone-red)]">{loadErrorText}</span>
          ) : (
            <span className="text-muted-foreground">{loading ? t("graph.loading") : t("graph.empty")}</span>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="size-6 shrink-0"
            onClick={fetchGraph}
            aria-label={t("graph.refresh")}
            title={t("graph.refresh")}
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          </Button>
        </div>
        {fetchError && total > 0 && (
          <div className="border-border bg-secondary flex items-center justify-between gap-2 rounded-[4px] border border-l-2 border-l-[var(--tone-red)] px-2 py-1 text-[var(--tone-red)]">
            <span className="min-w-0 [overflow-wrap:anywhere]">{loadErrorText}</span>
            <Button size="sm" variant="ghost" className="h-6 shrink-0 px-1.5 text-xs" onClick={fetchGraph}>
              {retryLabel}
            </Button>
          </div>
        )}
        <div className="flex flex-wrap gap-x-3 gap-y-1.5">
          {(Object.keys(kindMeta) as Kind[]).map((k) => {
            const m = kindMeta[k];
            const Icon = m.icon;
            return (
              <span key={k} className="text-foreground inline-flex items-center gap-1.5">
                <span className={cn("flex size-4 items-center justify-center rounded-[4px]", m.iconBg)}>
                  <Icon className="size-2.5 text-[var(--accent-ink)]" />
                </span>
                {t(`kind.${k}`)}
              </span>
            );
          })}
        </div>
        <div className="border-border/60 text-muted-foreground flex flex-wrap gap-x-3 gap-y-1.5 border-t pt-2">
          {coverageEnabled && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-[var(--tone-green)]" aria-hidden="true" />{" "}
                {t("graph.legendTested")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="bg-muted-foreground size-2.5 rounded-full" aria-hidden="true" />{" "}
                {t("graph.legendUntested")}
              </span>
            </>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="border-input bg-card size-2.5 rounded-full border border-dashed" aria-hidden="true" />{" "}
            {t("graph.legendOutOfScope")}
          </span>
        </div>
        <p className="border-border/60 text-muted-foreground/80 border-t pt-2 leading-relaxed">{t("graph.hint")}</p>
      </div>

      <AssetSheet node={selectedAsset} taskId={taskId} onOpenChange={(o) => !o && setSelectedAsset(null)} />
      <FoldSheet
        fold={selectedFold}
        onOpenChange={(o) => !o && setSelectedFoldId(null)}
        onShowMore={showMore}
        onPick={(n) => {
          setSelectedFoldId(null);
          setSelectedAsset(n);
        }}
      />
    </div>
  );
}

export function CoverageGraphTab({ taskId, coverageEnabled = true }: { taskId: string; coverageEnabled?: boolean }) {
  return (
    <Card>
      <CardContent className="p-0">
        <div className="h-[72vh] w-full overflow-hidden rounded-[8px]">
          <GraphInner taskId={taskId} coverageEnabled={coverageEnabled} />
        </div>
      </CardContent>
    </Card>
  );
}
