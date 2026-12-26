"use client";

import * as React from "react";

import { AppWindow, Building2, Globe, Link2, type LucideIcon, Radio, Server, Waypoints } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { api } from "@/lib/api";
import type { CoverageAssetRef, CoverageAssetRefs, CoverageGraphEdge, CoverageGraphNode } from "@/lib/types";
import { cn } from "@/lib/utils";

export const FOLD_LIMIT = 20;
export const FOLD_STEP = 20;

export type Kind = CoverageGraphNode["kind"];

export type KindMeta = {
  icon: LucideIcon;
  iconBg: string;
  toneVar: string;
  fallbackHex: string;
  size: number;
};

export const kindMeta: Record<Kind, KindMeta> = {
  company: {
    icon: Building2,
    iconBg: "bg-[var(--tone-slate)]",
    toneVar: "--tone-slate",
    fallbackHex: "#475569",
    size: 46,
  },
  root_domain: {
    icon: Globe,
    iconBg: "bg-[var(--tone-violet)]",
    toneVar: "--tone-violet",
    fallbackHex: "#5b21b6",
    size: 38,
  },
  subdomain: {
    icon: Waypoints,
    iconBg: "bg-[var(--tone-blue)]",
    toneVar: "--tone-blue",
    fallbackHex: "#1b4fd8",
    size: 30,
  },
  ip: {
    icon: Server,
    iconBg: "bg-[var(--tone-blue)]",
    toneVar: "--tone-blue",
    fallbackHex: "#1b4fd8",
    size: 28,
  },
  service: {
    icon: Radio,
    iconBg: "bg-[var(--tone-amber)]",
    toneVar: "--tone-amber",
    fallbackHex: "#92400e",
    size: 26,
  },
  app: {
    icon: AppWindow,
    iconBg: "bg-[var(--tone-violet)]",
    toneVar: "--tone-violet",
    fallbackHex: "#5b21b6",
    size: 26,
  },
  endpoint: {
    icon: Link2,
    iconBg: "bg-[var(--tone-rose)]",
    toneVar: "--tone-rose",
    fallbackHex: "#991b1b",
    size: 20,
  },
};

export type FoldNode = {
  fold: true;
  key: string;
  groupId: string;
  parentKey: string;
  kind: Kind;
  hidden: CoverageGraphNode[];
};
export type AssetRenderNode = { fold: false; key: string; kind: Kind; node: CoverageGraphNode };
export type RenderNode = AssetRenderNode | FoldNode;

function sortChildren(a: CoverageGraphNode, b: CoverageGraphNode): number {
  if (a.tested !== b.tested) return a.tested ? -1 : 1;
  return (a.label || "").localeCompare(b.label || "");
}

export function computeVisible(
  nodes: CoverageGraphNode[],
  edges: CoverageGraphEdge[],
  expanded: Map<string, number>,
): { renderNodes: RenderNode[]; renderEdges: CoverageGraphEdge[] } {
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const parentOf = new Map<string, string>();
  const childrenOf = new Map<string, string[]>();
  for (const e of edges) {
    if (!byKey.has(e.src) || !byKey.has(e.dst)) continue;
    if (!parentOf.has(e.src)) parentOf.set(e.src, e.dst);
    const arr = childrenOf.get(e.dst);
    if (arr) arr.push(e.src);
    else childrenOf.set(e.dst, [e.src]);
  }

  const renderNodes: RenderNode[] = [];
  const visible = new Set<string>();
  const foldNodes: FoldNode[] = [];

  const queue: string[] = [];
  for (const n of nodes) {
    if (!parentOf.has(n.key)) {
      queue.push(n.key);
      visible.add(n.key);
    }
  }

  for (let qi = 0; qi < queue.length; qi++) {
    const parent = queue[qi];
    const kids = childrenOf.get(parent) ?? [];
    if (kids.length === 0) continue;
    const groups = new Map<Kind, CoverageGraphNode[]>();
    for (const ck of kids) {
      const child = byKey.get(ck);
      if (!child) continue;
      const g = groups.get(child.kind);
      if (g) g.push(child);
      else groups.set(child.kind, [child]);
    }
    for (const [kind, arr] of groups) {
      arr.sort(sortChildren);
      const groupId = `${parent}::${kind}`;
      const shown = expanded.get(groupId) ?? FOLD_LIMIT;
      const visibleChildren = arr.slice(0, shown);
      const hidden = arr.slice(shown);
      for (const c of visibleChildren) {
        if (!visible.has(c.key)) {
          visible.add(c.key);
          queue.push(c.key);
        }
      }
      if (hidden.length > 0) {
        foldNodes.push({ fold: true, key: `fold:${groupId}`, groupId, parentKey: parent, kind, hidden });
      }
    }
  }

  for (const n of nodes) {
    if (visible.has(n.key)) renderNodes.push({ fold: false, key: n.key, kind: n.kind, node: n });
  }
  const renderEdges: CoverageGraphEdge[] = edges.filter((e) => visible.has(e.src) && visible.has(e.dst));
  for (const f of foldNodes) {
    renderNodes.push(f);
    renderEdges.push({ src: f.key, dst: f.parentKey });
  }
  return { renderNodes, renderEdges };
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  if (children === undefined || children === null || children === "") return null;
  return (
    <div className="flex items-start gap-3 py-1 text-sm">
      <span className="text-muted-foreground w-16 shrink-0">{label}</span>
      <span className="text-foreground min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
}

function RefList({ title, items }: { title: string; items: CoverageAssetRef[] }) {
  const t = useTranslations("taskDetail.coverageGraph");
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="text-muted-foreground mb-1 text-xs font-medium tabular-nums">
        {title} ({items.length})
      </h4>
      <div className="flex flex-col gap-1">
        {items.map((r) => (
          <div
            key={`${r.kind}-${r.id}`}
            className="bg-secondary flex flex-wrap items-start gap-2 rounded-[4px] px-2 py-1.5 text-xs"
          >
            <span className="text-muted-foreground shrink-0 font-mono tabular-nums">#{r.id}</span>
            {r.state && <span className="text-muted-foreground shrink-0">{r.state}</span>}
            <span className="text-foreground min-w-32 flex-1 [overflow-wrap:anywhere]">{r.summary || "—"}</span>
            {r.inherited && r.source_task_id && (
              <Badge variant="outline" className="shrink-0">
                {t("sheet.refSource", { id: r.source_task_id })}
              </Badge>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AssetSheet({
  node,
  taskId,
  onOpenChange,
}: {
  node: CoverageGraphNode | null;
  taskId: string;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("taskDetail.coverageGraph");
  const meta = node ? kindMeta[node.kind] : null;
  const Icon = meta?.icon;
  const kindLabel = node ? t(`kind.${node.kind}`) : "";
  const raw = node ? JSON.stringify(node, null, 2) : "";
  const [refs, setRefs] = React.useState<CoverageAssetRefs | null>(null);

  React.useEffect(() => {
    setRefs(null);
    if (!node?.asset_id) return;
    let cancelled = false;
    api
      .taskAssetRefs(taskId, node.asset_id)
      .then((r) => {
        if (!cancelled) setRefs(r);
      })
      .catch(() => {
        // 無関連またはエラー時は参照ブロックを表示しない
      });
    return () => {
      cancelled = true;
    };
  }, [node, taskId]);

  let testStateNode: React.ReactNode = <span className="text-muted-foreground">{t("sheet.outOfScope")}</span>;
  if (node?.in_scope) {
    testStateNode = node.tested ? (
      <span className="font-medium text-[var(--tone-green)]">{t("sheet.tested")}</span>
    ) : (
      <span className="text-muted-foreground">{t("sheet.untested")}</span>
    );
  }

  return (
    <Sheet open={node !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 data-[side=right]:sm:max-w-md">
        {node && meta && Icon && (
          <>
            <SheetHeader className="border-b p-4">
              <div className="flex items-center gap-2.5 pr-8">
                <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-[6px]", meta.iconBg)}>
                  <Icon className="size-4 text-[var(--accent-ink)]" />
                </span>
                <div className="min-w-0">
                  <SheetTitle className="leading-tight">{kindLabel}</SheetTitle>
                  <SheetDescription className="truncate font-mono text-xs" title={node.label}>
                    {node.label}
                  </SheetDescription>
                </div>
              </div>
            </SheetHeader>
            <ScrollArea className="min-h-0 flex-1">
              <div className="flex w-full min-w-0 flex-col gap-4 p-4">
                <section>
                  <h4 className="text-muted-foreground mb-1 text-xs font-medium">{t("sheet.attributes")}</h4>
                  <DetailRow label={t("sheet.attrType")}>{kindLabel}</DetailRow>
                  <DetailRow label={t("sheet.attrTestState")}>{testStateNode}</DetailRow>
                  <DetailRow label={t("sheet.attrDomain")}>{node.domain}</DetailRow>
                  <DetailRow label={t("sheet.attrRootDomain")}>{node.root_domain}</DetailRow>
                  <DetailRow label="IP">{node.ip}</DetailRow>
                  <DetailRow label={t("sheet.attrPort")}>
                    {node.port ? <span className="font-mono tabular-nums">{node.port}</span> : undefined}
                  </DetailRow>
                  <DetailRow label="URL">
                    {node.url ? <span className="font-mono text-xs break-all">{node.url}</span> : undefined}
                  </DetailRow>
                  <DetailRow label={t("sheet.attrTitle")}>{node.page_title}</DetailRow>
                  <DetailRow label={t("sheet.attrStatusCode")}>
                    {node.status_code ? <span className="font-mono tabular-nums">{node.status_code}</span> : undefined}
                  </DetailRow>
                  <DetailRow label={t("sheet.attrApp")}>{node.app_name}</DetailRow>
                  <DetailRow label={t("sheet.attrAssetId")}>
                    {node.asset_id ? (
                      <span className="font-mono text-xs tabular-nums">{node.asset_id}</span>
                    ) : undefined}
                  </DetailRow>
                </section>
                {refs && (refs.intents.length > 0 || refs.facts.length > 0 || refs.findings.length > 0) && (
                  <section className="flex flex-col gap-3 border-t pt-3">
                    <RefList title={t("sheet.refIntents")} items={refs.intents} />
                    <RefList title={t("sheet.refFacts")} items={refs.facts} />
                    <RefList title={t("sheet.refFindings")} items={refs.findings} />
                  </section>
                )}
                <section className="border-t pt-3">
                  <h4 className="text-muted-foreground mb-1.5 text-xs font-medium">{t("sheet.rawData")}</h4>
                  <pre className="bg-secondary text-foreground max-w-full overflow-hidden rounded-[6px] border p-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap">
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

export function FoldSheet({
  fold,
  onOpenChange,
  onShowMore,
  onPick,
}: {
  fold: FoldNode | null;
  onOpenChange: (open: boolean) => void;
  onShowMore: (groupId: string) => void;
  onPick: (n: CoverageGraphNode) => void;
}) {
  const t = useTranslations("taskDetail.coverageGraph");
  const meta = fold ? kindMeta[fold.kind] : null;
  const Icon = meta?.icon;
  const kindLabel = fold ? t(`kind.${fold.kind}`) : "";
  return (
    <Sheet open={fold !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 data-[side=right]:sm:max-w-md">
        {fold && meta && Icon && (
          <>
            <SheetHeader className="border-b p-4">
              <SheetTitle className="text-base tabular-nums">
                {t("sheet.foldTitle", { kind: kindLabel, count: fold.hidden.length })}
              </SheetTitle>
              <SheetDescription className="text-xs">{t("sheet.foldHint")}</SheetDescription>
            </SheetHeader>
            <ScrollArea className="min-h-0 flex-1">
              <div className="flex flex-col gap-1 p-3">
                {fold.hidden.map((n) => (
                  <button
                    key={n.key}
                    type="button"
                    onClick={() => onPick(n)}
                    className="hover:bg-accent flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm"
                  >
                    <span
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-[4px]",
                        n.tested ? meta.iconBg : "bg-muted-foreground",
                      )}
                    >
                      <Icon className="size-3 text-[var(--accent-ink)]" />
                    </span>
                    <span className="min-w-0 flex-1 truncate font-mono text-xs" title={n.label}>
                      {n.label}
                    </span>
                    {n.tested && (
                      <span className="size-1.5 shrink-0 rounded-[1px] bg-[var(--tone-green)]" aria-hidden="true" />
                    )}
                  </button>
                ))}
              </div>
            </ScrollArea>
            <div className="border-t p-3">
              <Button className="w-full" variant="outline" onClick={() => onShowMore(fold.groupId)}>
                {t("sheet.showMore", { step: FOLD_STEP })}
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
