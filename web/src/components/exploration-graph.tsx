"use client";
"use no memo";

import * as React from "react";

import {
  Background,
  BackgroundVariant,
  Controls,
  type FitViewOptions,
  Handle,
  MarkerType,
  MiniMap,
  type NodeProps,
  type OnNodeDrag,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  type Edge as RFEdge,
  type Node as RFNode,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DATE_LOCALE } from "@/i18n/config";
import { toneClasses } from "@/lib/status";
import type { Edge, ExploreKind, TaskNode } from "@/lib/types";
import { cn } from "@/lib/utils";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

import {
  type ColorMode,
  collapseDigestGraph,
  computeLayout,
  digestMemberIds,
  LEGEND_KINDS,
  nodeSummary,
  prioTone,
  relColor,
  relLabelKey,
  resolveRelColor,
  typeMeta,
  viewKind,
} from "./exploration-graph-layout";

export { relColor };

type ExploreNodeData = {
  node: TaskNode;
  summary: string;
  highlighted?: boolean;
  dimmed?: boolean;
};
type ExploreRFNode = RFNode<ExploreNodeData, "explore">;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

function edgeStrokeOpacity(touchesHighlight: boolean, isLiveEdge: boolean): number {
  if (!touchesHighlight) return 0.15;
  return isLiveEdge ? 0.9 : 0.65;
}

const ExploreNode = React.memo(function ExploreNode({ data, selected }: NodeProps<ExploreRFNode>) {
  const t = useTranslations("explorationGraph");
  const n = data.node;
  const kind = viewKind(n);
  const meta = typeMeta[kind] ?? typeMeta.intent;
  const label = t(meta.labelKey);
  const Icon = meta.icon;
  const showState = n.type === "goal" || n.type === "intent";
  const showPriority = (n.type === "goal" || n.type === "intent") && n.priority > 0;
  const isLive = !n.inherited && n.type === "intent" && n.state === "running";

  let borderClass = "border-border hover:border-input";
  if (selected) borderClass = "border-primary ring-1 ring-primary";
  else if (isLive || data.highlighted) borderClass = "border-primary";

  let footerLeft: React.ReactNode = <span className="text-[10px] text-muted-foreground">{label}</span>;
  if (n.inherited && n.source_task_id) {
    footerLeft = (
      <Badge
        variant="outline"
        className="max-w-32 truncate tabular-nums"
        title={t("detail.inheritedTooltip", { id: n.source_task_id })}
      >
        {t("detail.sourceBadge", { id: n.source_task_id })}
      </Badge>
    );
  } else if (showState) {
    footerLeft = (
      <StatusBadge
        domain={n.type === "goal" ? "goal" : "intent"}
        value={n.state}
        dot
        className="px-1.5 py-0 text-[10px]"
      />
    );
  }

  return (
    <div
      className={cn(
        "group relative w-[240px] cursor-pointer rounded-[8px] border bg-card transition-[border-color,opacity] duration-[120ms]",
        borderClass,
        data.dimmed && "opacity-35",
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!size-2 !border-2 !border-input !bg-card opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100"
      />
      <div className="flex items-center gap-2 px-3 pt-3 pb-1.5">
        <span
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-[6px] border border-border bg-secondary",
            meta.iconTone,
          )}
        >
          <Icon className="size-3.5" />
        </span>
        <span className="grow truncate text-[13px] font-semibold text-foreground">{label}</span>
        {showPriority && (
          <span
            className={cn(
              "shrink-0 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums",
              toneClasses[prioTone(n.priority)],
            )}
          >
            P{n.priority}
          </span>
        )}
      </div>
      <div className="line-clamp-3 px-3 pb-2 text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
        {data.summary || label}
      </div>
      <div className="flex items-center justify-between gap-2 px-3 pb-2.5">
        {footerLeft}
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">#{n.id}</span>
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!size-2 !border-2 !border-input !bg-card opacity-0 transition-opacity duration-[120ms] group-hover:opacity-100"
      />
    </div>
  );
});

const nodeTypes = { explore: ExploreNode };

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-1.5 text-sm">
      <span className="w-16 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 text-foreground [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
}

function NodeDetailSheet({
  node,
  nodesById,
  onSelect,
  onOpenChange,
}: {
  node: TaskNode | null;
  nodesById: Map<string, TaskNode>;
  onSelect: (n: TaskNode) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("explorationGraph");
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const copyTimerRef = React.useRef<number | null>(null);
  const meta = node ? (typeMeta[viewKind(node)] ?? typeMeta.intent) : null;
  const Icon = meta?.icon;
  const raw = node ? JSON.stringify(node, null, 2) : "";
  const digestSummary = node?.type === "digest" ? nodeSummary(node) : "";
  const memberIds = node ? digestMemberIds(node) : [];
  const members = memberIds.map((id) => nodesById.get(id)).filter((m): m is TaskNode => !!m);
  const copied = node !== null && copiedId === node.id;

  React.useEffect(
    () => () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    },
    [],
  );

  const copy = () => {
    if (!node || !navigator.clipboard) return;
    const targetId = node.id;
    void navigator.clipboard
      .writeText(raw)
      .then(() => {
        setCopiedId(targetId);
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => {
          setCopiedId(null);
          copyTimerRef.current = null;
        }, 1500);
      })
      .catch(() => {
        /* クリップボード権限拒否時は表示状態を維持 */
      });
  };

  return (
    <Sheet open={node !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 data-[side=right]:sm:max-w-md">
        {node && meta && Icon && (
          <>
            <SheetHeader className="border-b p-4">
              <div className="flex items-center gap-2.5 pr-8">
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-[6px] border border-border bg-secondary",
                    meta.iconTone,
                  )}
                >
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0">
                  <SheetTitle className="leading-tight">{t(meta.labelKey)}</SheetTitle>
                  <SheetDescription className="font-mono text-xs tabular-nums [overflow-wrap:anywhere]">
                    #{node.id}
                  </SheetDescription>
                </div>
                {node.inherited && node.source_task_id && (
                  <Badge variant="outline" className="ml-auto shrink-0 tabular-nums">
                    {t("detail.sourceTaskBadge", { id: node.source_task_id })}
                  </Badge>
                )}
              </div>
            </SheetHeader>

            <ScrollArea className="min-h-0 flex-1">
              <div className="flex w-full min-w-0 flex-col gap-4 p-4">
                <section>
                  <h4 className="mb-1 text-xs font-medium text-muted-foreground">{t("detail.attributes")}</h4>
                  <DetailRow label={t("detail.type")}>{t(meta.labelKey)}</DetailRow>
                  <DetailRow label={t("detail.state")}>
                    {node.type === "goal" || node.type === "intent" ? (
                      <StatusBadge
                        domain={node.type === "goal" ? "goal" : "intent"}
                        value={node.state}
                        dot
                        className="px-1.5 py-0 text-[10px]"
                      />
                    ) : (
                      <span className="font-mono text-xs">{node.state}</span>
                    )}
                  </DetailRow>
                  <DetailRow label={t("detail.priority")}>
                    <span className="tabular-nums">{node.priority}</span>
                  </DetailRow>
                  <DetailRow label={t("detail.origin")}>
                    <span className="font-mono text-xs">{node.origin}</span>
                  </DetailRow>
                  {node.inherited && node.source_task_id && (
                    <DetailRow label={t("detail.sourceTask")}>
                      <span className="font-mono text-xs tabular-nums">
                        {t("detail.inheritedReadOnly", { id: node.source_task_id })}
                      </span>
                    </DetailRow>
                  )}
                  <DetailRow label={t("detail.time")}>
                    <span className="tabular-nums">{new Date(node.ts).toLocaleString(DATE_LOCALE)}</span>
                  </DetailRow>
                </section>

                {node.type === "digest" && (
                  <>
                    {digestSummary && (
                      <section className="border-t pt-3">
                        <h4 className="mb-1.5 text-xs font-medium text-muted-foreground">
                          {t("detail.digestConclusion")}
                        </h4>
                        <p className="text-sm leading-relaxed whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">
                          {digestSummary}
                        </p>
                      </section>
                    )}
                    <section className="border-t pt-3">
                      <h4 className="mb-1.5 text-xs font-medium text-muted-foreground tabular-nums">
                        {t("detail.members", { count: memberIds.length })}
                      </h4>
                      <div className="flex flex-col gap-1.5">
                        {members.map((m) => {
                          const mMeta = typeMeta[viewKind(m)] ?? typeMeta.intent;
                          const MIcon = mMeta.icon;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => onSelect(m)}
                              className="flex items-start gap-2 rounded-[6px] border border-border p-2 text-left transition-colors duration-[120ms] hover:bg-accent"
                            >
                              <span
                                className={cn(
                                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-[4px] border border-border bg-secondary",
                                  mMeta.iconTone,
                                )}
                              >
                                <MIcon className="size-3" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="line-clamp-2 text-xs leading-snug text-foreground [overflow-wrap:anywhere]">
                                  {nodeSummary(m) || t(mMeta.labelKey)}
                                </span>
                                <span className="block font-mono text-[10px] text-muted-foreground tabular-nums">
                                  {t(mMeta.labelKey)} · #{m.id}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                        {members.length < memberIds.length && (
                          <span className="text-[10px] text-muted-foreground tabular-nums">
                            {t("detail.membersNotLoaded", { count: memberIds.length - members.length })}
                          </span>
                        )}
                      </div>
                    </section>
                  </>
                )}

                <section className="border-t pt-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <h4 className="text-xs font-medium text-muted-foreground">{t("detail.raw")}</h4>
                    <button
                      type="button"
                      onClick={copy}
                      className="text-xs text-muted-foreground transition-colors duration-[120ms] hover:text-foreground"
                    >
                      {copied ? t("detail.copied") : t("detail.copy")}
                    </button>
                  </div>
                  <pre className="max-w-full overflow-x-auto rounded-[6px] border border-border bg-muted/50 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">
                    {raw}
                  </pre>
                </section>
              </div>
            </ScrollArea>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

// Margin around the graph on the initial fit. @xyflow/react 13 reads a bare number as pixels,
// so the unit is spelled out.
const FIT_VIEW_PADDING = "8%" as const;
const FIT_VIEW_OPTIONS: FitViewOptions = { padding: FIT_VIEW_PADDING };
const PRO_OPTIONS = { hideAttribution: true };

function ExplorationGraphInner({ nodes, edges, emptyHint }: { nodes: TaskNode[]; edges: Edge[]; emptyHint?: string }) {
  const t = useTranslations("explorationGraph");
  const hint = emptyHint ?? t("emptyHint");
  const { fitView } = useReactFlow();
  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<ExploreRFNode>([]);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<RFEdge>([]);
  const [selected, setSelected] = React.useState<TaskNode | null>(null);
  const [legendOpen, setLegendOpen] = React.useState(true);
  const [highlightKind, setHighlightKind] = React.useState<ExploreKind | null>(null);
  const draggedRef = React.useRef<Set<string>>(new Set());
  const prevCountRef = React.useRef(0);
  const reducedMotion = usePrefersReducedMotion();
  const colorMode: ColorMode = usePreferencesStore((s) => s.resolvedThemeMode);
  const nodesById = React.useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const { viewNodes, viewEdges } = React.useMemo(() => collapseDigestGraph(nodes, edges), [nodes, edges]);
  const viewSummaries = React.useMemo(() => new Map(viewNodes.map((n) => [n.id, nodeSummary(n)])), [viewNodes]);
  const layout = React.useMemo(() => computeLayout(viewNodes, viewEdges), [viewNodes, viewEdges]);
  const isEmpty = viewNodes.length === 0;

  React.useEffect(() => {
    setSelected((cur) => (cur ? (nodesById.get(cur.id) ?? cur) : cur));
    if (viewNodes.length === 0) draggedRef.current.clear();
    const liveTargets = new Set(
      viewNodes.filter((n) => !n.inherited && n.type === "intent" && n.state === "running").map((n) => n.id),
    );

    setRfNodes((prev) => {
      const prevPos = new Map(prev.map((p) => [p.id, p.position]));
      return viewNodes.map((n) => {
        const kind = viewKind(n);
        const keepDragged = draggedRef.current.has(n.id) ? prevPos.get(n.id) : undefined;
        return {
          id: n.id,
          type: "explore" as const,
          position: keepDragged ?? layout.get(n.id) ?? prevPos.get(n.id) ?? { x: 0, y: 0 },
          data: {
            node: n,
            summary: viewSummaries.get(n.id) ?? "",
            highlighted: highlightKind !== null && kind === highlightKind,
            dimmed: highlightKind !== null && kind !== highlightKind,
          },
          sourcePosition: Position.Right,
          targetPosition: Position.Left,
        };
      });
    });

    setRfEdges(
      viewEdges.map((e) => {
        const color = resolveRelColor(e.rel, colorMode);
        const isLiveEdge = liveTargets.has(e.dst);
        const animated = !reducedMotion && isLiveEdge;
        const srcNode = nodesById.get(e.src);
        const dstNode = nodesById.get(e.dst);
        const touchesHighlight =
          highlightKind === null ||
          (srcNode !== undefined && viewKind(srcNode) === highlightKind) ||
          (dstNode !== undefined && viewKind(dstNode) === highlightKind);
        const strokeOpacity = edgeStrokeOpacity(touchesHighlight, isLiveEdge);
        return {
          id: `${e.src}-${e.rel}-${e.dst}`,
          source: e.src,
          target: e.dst,
          label: relLabelKey[e.rel] ? t(relLabelKey[e.rel]) : e.rel,
          type: "default",
          animated,
          labelShowBg: true,
          labelBgStyle: { fill: "var(--card)", stroke: "var(--border)", strokeWidth: 1 },
          labelBgPadding: [6, 2] as [number, number],
          labelBgBorderRadius: 4,
          labelStyle: { fontSize: 10, fontWeight: 600, fill: color, opacity: touchesHighlight ? 1 : 0.25 },
          style: { stroke: color, strokeWidth: 2, strokeOpacity },
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
        } satisfies RFEdge;
      }),
    );
  }, [
    viewNodes,
    viewEdges,
    viewSummaries,
    layout,
    nodesById,
    colorMode,
    reducedMotion,
    highlightKind,
    setRfNodes,
    setRfEdges,
    t,
  ]);

  const handleNodeDragStop = React.useCallback<OnNodeDrag<ExploreRFNode>>((_, node) => {
    draggedRef.current.add(node.id);
  }, []);

  const handleNodeClick = React.useCallback((_: React.MouseEvent, node: ExploreRFNode) => {
    setSelected(node.data.node);
  }, []);

  const miniMapNodeColor = React.useCallback(
    (node: RFNode) => {
      const data = node.data as ExploreNodeData | undefined;
      const k = data?.node ? viewKind(data.node) : "intent";
      return (typeMeta[k]?.hex ?? typeMeta.intent.hex)[colorMode];
    },
    [colorMode],
  );

  // Fit viewport once when data first arrives (0 -> N).
  React.useEffect(() => {
    const prev = prevCountRef.current;
    prevCountRef.current = viewNodes.length;
    if (prev === 0 && viewNodes.length > 0) {
      const raf = requestAnimationFrame(() => {
        void fitView({ padding: FIT_VIEW_PADDING, duration: reducedMotion ? 0 : 160 });
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [viewNodes.length, fitView, reducedMotion]);

  return (
    <>
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStop={handleNodeDragStop}
        onNodeClick={handleNodeClick}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={FIT_VIEW_OPTIONS}
        forceColorMode={colorMode}
        proOptions={PRO_OPTIONS}
        onlyRenderVisibleElements
        minZoom={0.1}
        className="!bg-background"
      >
        <Background variant={BackgroundVariant.Dots} gap={16} size={1} color="var(--border)" className="text-border" />
        <Controls
          showInteractive={false}
          className="!rounded-[8px] !border !border-border !shadow-xs [&>button]:!border-border [&>button]:!bg-card [&>button:hover]:!bg-accent [&_svg]:!fill-foreground"
        />
        <MiniMap
          pannable
          zoomable
          className="!rounded-[8px] !border !border-border !bg-card !shadow-xs"
          maskColor={colorMode === "dark" ? "rgba(9, 11, 14, 0.55)" : "rgba(20, 23, 31, 0.08)"}
          maskStrokeColor="var(--border)"
          nodeColor={miniMapNodeColor}
          nodeStrokeWidth={0}
          nodeBorderRadius={4}
        />
        <Panel position="top-left">
          <div className="flex flex-col gap-2 rounded-[8px] border border-border bg-popover p-2.5 text-xs shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setLegendOpen((v) => !v)}
                aria-expanded={legendOpen}
                aria-label={legendOpen ? t("legend.collapse") : t("legend.expand")}
                className="inline-flex items-center gap-1.5 font-medium text-foreground transition-colors duration-[120ms] hover:text-primary"
              >
                {legendOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                <span>{t("legend.title")}</span>
              </button>
              {highlightKind !== null && (
                <button
                  type="button"
                  onClick={() => setHighlightKind(null)}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-secondary px-1.5 py-0.5 text-[11px] text-foreground transition-colors duration-[120ms] hover:bg-accent"
                >
                  <X className="size-3" />
                  <span>{t("legend.filterClear")}</span>
                </button>
              )}
            </div>
            {isEmpty && <span className="text-muted-foreground">{hint}</span>}
            {legendOpen && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {LEGEND_KINDS.map((k) => {
                    const m = typeMeta[k];
                    const Icon = m.icon;
                    const active = highlightKind === k;
                    const muted = highlightKind !== null && !active;
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setHighlightKind((cur) => (cur === k ? null : k))}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-[4px] border px-1.5 py-0.5 text-foreground transition-colors duration-[120ms]",
                          active ? "border-primary bg-accent" : "border-transparent hover:bg-secondary",
                          muted && "opacity-50",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-4 items-center justify-center rounded-[4px] border border-border bg-secondary",
                            m.iconTone,
                          )}
                        >
                          <Icon className="size-2.5" />
                        </span>
                        {t(m.labelKey)}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1.5 border-t border-border pt-2 text-muted-foreground">
                  {Object.entries(relLabelKey).map(([k, keyName]) => (
                    <span key={k} className="inline-flex items-center gap-1.5">
                      <span
                        className="h-0.5 w-4 rounded-full"
                        style={{ backgroundColor: resolveRelColor(k, colorMode) }}
                      />
                      {t(keyName)}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        </Panel>
      </ReactFlow>
      <NodeDetailSheet
        node={selected}
        nodesById={nodesById}
        onSelect={setSelected}
        onOpenChange={(o) => !o && setSelected(null)}
      />
    </>
  );
}

// ExplorationGraph is the shared 探索経路 / 攻撃経路 canvas — used by the task graph
// tab (full graph, polled) and the finding lineage view (origin->finding subgraph).
export function ExplorationGraph({
  nodes,
  edges,
  className,
  emptyHint,
}: {
  nodes: TaskNode[];
  edges: Edge[];
  className?: string;
  emptyHint?: string;
}) {
  return (
    <div className={cn("w-full overflow-hidden rounded-[8px]", className)}>
      <ReactFlowProvider>
        <ExplorationGraphInner nodes={nodes} edges={edges} emptyHint={emptyHint} />
      </ReactFlowProvider>
    </div>
  );
}
