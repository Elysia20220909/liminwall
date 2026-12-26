import { Bug, Compass, Flag, FlaskConical, Layers, Lightbulb, type LucideIcon, Target } from "lucide-react";

import type { Tone } from "@/lib/status";
import type { Edge, ExploreKind, TaskNode } from "@/lib/types";

export type ColorMode = "light" | "dark";

// Edge relation labels are translation keys (namespace "explorationGraph",
// sub-key "rel") resolved at render; an unknown relation falls back to its raw id.
export const relLabelKey: Record<string, string> = {
  spawns: "rel.spawns",
  derived_from: "rel.derived_from",
  yields: "rel.yields",
  proves: "rel.proves",
};

// Exported Light-mode token map kept for external compatibility; active edges resolve by colorMode.
export const relColor: Record<string, string> = {
  spawns: "#166534",
  derived_from: "#5b21b6",
  yields: "#92400e",
  proves: "#b91c3c",
};

const relColorDark: Record<string, string> = {
  spawns: "#4ade80",
  derived_from: "#c4b5fd",
  yields: "#fbbf24",
  proves: "#fb7185",
};

const fallbackEdgeColor: Record<ColorMode, string> = {
  light: "#475569",
  dark: "#cbd5e1",
};

export function resolveRelColor(rel: string, mode: ColorMode): string {
  const palette = mode === "dark" ? relColorDark : relColor;
  return palette[rel] ?? fallbackEdgeColor[mode];
}

export type TypeMeta = {
  labelKey: string;
  icon: LucideIcon;
  iconTone: string;
  hex: Record<ColorMode, string>;
};

// Node kind labels are translation keys (namespace "explorationGraph", sub-key
// "kind") resolved at render; styling tokens follow DESIGN.md §1 (--tone-* Light/Dark pairs).
export const typeMeta: Record<ExploreKind, TypeMeta> = {
  task: {
    labelKey: "kind.task",
    icon: Flag,
    iconTone: "text-[var(--tone-slate)]",
    hex: { light: "#475569", dark: "#cbd5e1" },
  },
  begin: {
    labelKey: "kind.begin",
    icon: Flag,
    iconTone: "text-[var(--tone-slate)]",
    hex: { light: "#475569", dark: "#cbd5e1" },
  },
  goal: {
    labelKey: "kind.goal",
    icon: Target,
    iconTone: "text-[var(--tone-green)]",
    hex: { light: "#166534", dark: "#4ade80" },
  },
  hint: {
    labelKey: "kind.hint",
    icon: Lightbulb,
    iconTone: "text-[var(--tone-violet)]",
    hex: { light: "#5b21b6", dark: "#c4b5fd" },
  },
  intent: {
    labelKey: "kind.intent",
    icon: Compass,
    iconTone: "text-[var(--tone-blue)]",
    hex: { light: "#1b4fd8", dark: "#7aa7ff" },
  },
  fact: {
    labelKey: "kind.fact",
    icon: FlaskConical,
    iconTone: "text-[var(--tone-amber)]",
    hex: { light: "#92400e", dark: "#fbbf24" },
  },
  finding: {
    labelKey: "kind.finding",
    icon: Bug,
    iconTone: "text-[var(--tone-rose)]",
    hex: { light: "#991b1b", dark: "#f87171" },
  },
  digest: {
    labelKey: "kind.digest",
    icon: Layers,
    iconTone: "text-[var(--tone-slate)]",
    hex: { light: "#475569", dark: "#cbd5e1" },
  },
};

export const LEGEND_KINDS: ExploreKind[] = ["begin", "goal", "intent", "fact", "finding", "hint", "digest"];

// The task root is an origin fact (kind='fact', state='origin'); map it to the "begin" kind.
export function viewKind(n: TaskNode): ExploreKind {
  return n.type === "fact" && n.state === "origin" ? "begin" : n.type;
}

export function prioTone(p: number): Tone {
  if (p >= 8) return "red";
  if (p >= 5) return "amber";
  return "slate";
}

const summaryFields: Record<ExploreKind, string[]> = {
  task: ["summary", "description"],
  begin: ["summary", "description"],
  goal: ["text"],
  hint: [],
  intent: ["summary"],
  fact: ["summary"],
  finding: ["name", "summary"],
  digest: ["body"],
};

export function nodeSummary(n: TaskNode): string {
  const raw = n.payload ?? "";
  const fields = summaryFields[viewKind(n)] ?? [];
  if (fields.length && raw.trim()) {
    try {
      const obj: unknown = JSON.parse(raw);
      if (obj && typeof obj === "object") {
        for (const f of fields) {
          const v = (obj as Record<string, unknown>)[f];
          if (typeof v === "string" && v.trim()) return v;
        }
      }
    } catch {
      /* 非 JSON はそのまま表示 */
    }
  }
  return raw;
}

// digestMemberIds reads the fact/intent ids a digest folds from its payload
// (member_ids.{facts,intents}); ids are numbers in JSON, node ids are strings.
export function digestMemberIds(n: TaskNode): string[] {
  if (n.type !== "digest" || !n.payload) return [];
  try {
    const p = JSON.parse(n.payload) as {
      member_ids?: { facts?: Array<string | number>; intents?: Array<string | number> };
    };
    return [...(p.member_ids?.facts ?? []), ...(p.member_ids?.intents ?? [])].map(String);
  } catch {
    return [];
  }
}

// collapseDigestGraph contracts each active digest's covered members into the
// digest super-node and dedupes rewired edges by src+rel+dst.
export function collapseDigestGraph(nodes: TaskNode[], edges: Edge[]): { viewNodes: TaskNode[]; viewEdges: Edge[] } {
  const activeDigests = new Set(nodes.filter((n) => n.type === "digest" && n.state === "active").map((n) => n.id));
  const memberToDigest = new Map<string, string>();
  for (const e of edges) {
    if (e.rel === "covers" && activeDigests.has(e.src)) memberToDigest.set(e.dst, e.src);
  }
  const viewNodes = nodes.filter((n) => (n.type === "digest" ? n.state === "active" : !memberToDigest.has(n.id)));
  const remap = (id: string) => memberToDigest.get(id) ?? id;
  const seen = new Set<string>();
  const rewired: Edge[] = [];
  const produced = new Set<string>();
  for (const e of edges) {
    if (e.rel === "covers") continue;
    const src = remap(e.src);
    const dst = remap(e.dst);
    if (src === dst) continue;
    const key = `${src}\u001f${e.rel}\u001f${dst}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (e.rel === "yields") produced.add(`${src}\u001f${dst}`);
    rewired.push(src === e.src && dst === e.dst ? e : { ...e, src, dst });
  }
  // Drop redundant reverse derived_from when folding collapses inverse yields/derived_from edges.
  const viewEdges = rewired.filter((e) => !(e.rel === "derived_from" && produced.has(`${e.dst}\u001f${e.src}`)));
  return { viewNodes, viewEdges };
}

const COL_W = 360;
const ROW_H = 176;

function pushMap(m: Map<string, string[]>, k: string, v: string) {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
}

// computeLayout auto-layers nodes by longest path along edges (cycle-safe DFS
// break + barycenter ordering), so origin -> ... -> finding reads left-to-right.
export function computeLayout(nodes: TaskNode[], edges: Edge[]): Map<string, { x: number; y: number }> {
  const order = nodes.map((n) => n.id);
  const idset = new Set(order);
  const valid = edges.filter((e) => idset.has(e.src) && idset.has(e.dst));
  const key = (s: string, d: string) => `${s}->${d}`;

  const out = new Map<string, string[]>();
  for (const e of valid) pushMap(out, e.src, e.dst);

  const seen = new Map<string, 0 | 1 | 2>();
  const back = new Set<string>();
  for (const root of order) {
    if ((seen.get(root) ?? 0) !== 0) continue;
    const stack: Array<{ u: string; i: number }> = [{ u: root, i: 0 }];
    seen.set(root, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const nbrs = out.get(top.u) ?? [];
      if (top.i >= nbrs.length) {
        seen.set(top.u, 2);
        stack.pop();
        continue;
      }
      const v = nbrs[top.i++];
      const s = seen.get(v) ?? 0;
      if (s === 1) back.add(key(top.u, v));
      else if (s === 0) {
        seen.set(v, 1);
        stack.push({ u: v, i: 0 });
      }
    }
  }

  const dagSucc = new Map<string, string[]>();
  const indeg = new Map<string, number>(order.map((id) => [id, 0]));
  for (const e of valid) {
    if (back.has(key(e.src, e.dst))) continue;
    pushMap(dagSucc, e.src, e.dst);
    indeg.set(e.dst, (indeg.get(e.dst) ?? 0) + 1);
  }
  const layer = new Map<string, number>(order.map((id) => [id, 0]));
  const queue = order.filter((id) => (indeg.get(id) ?? 0) === 0);
  for (let qi = 0; qi < queue.length; qi++) {
    const u = queue[qi];
    for (const v of dagSucc.get(u) ?? []) {
      layer.set(v, Math.max(layer.get(v) ?? 0, (layer.get(u) ?? 0) + 1));
      const d = (indeg.get(v) ?? 0) - 1;
      indeg.set(v, d);
      if (d === 0) queue.push(v);
    }
  }

  const maxLayer = Math.max(0, ...layer.values());
  const columns: string[][] = Array.from({ length: maxLayer + 1 }, () => []);
  for (const id of order) columns[layer.get(id) ?? 0].push(id);

  const colIndexOf = new Map<string, number>();
  columns.forEach((ids, c) => {
    ids.forEach((id) => {
      colIndexOf.set(id, c);
    });
  });
  const neighbors = new Map<string, string[]>();
  for (const e of valid) {
    const cs = colIndexOf.get(e.src);
    const cd = colIndexOf.get(e.dst);
    if (cs === undefined || cd === undefined || Math.abs(cs - cd) !== 1) continue;
    pushMap(neighbors, e.src, e.dst);
    pushMap(neighbors, e.dst, e.src);
  }
  const sweep = (dir: 1 | -1) => {
    const start = dir === 1 ? 1 : columns.length - 2;
    const end = dir === 1 ? columns.length : -1;
    for (let c = start; c !== end; c += dir) {
      const ref = c - dir;
      const refIndex = new Map(columns[ref].map((id, i) => [id, i]));
      const scored = columns[c].map((id, i) => {
        const ns = (neighbors.get(id) ?? [])
          .map((nid) => refIndex.get(nid))
          .filter((v): v is number => v !== undefined);
        const bary = ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : i;
        return { id, bary, i };
      });
      scored.sort((a, b) => a.bary - b.bary || a.i - b.i);
      columns[c] = scored.map((s) => s.id);
    }
  };
  for (let iter = 0; iter < 4; iter++) {
    sweep(1);
    sweep(-1);
  }

  const maxCount = Math.max(1, ...columns.map((c) => c.length));
  const midline = ((maxCount - 1) * ROW_H) / 2;
  const pos = new Map<string, { x: number; y: number }>();
  columns.forEach((ids, c) => {
    const startY = midline - ((ids.length - 1) * ROW_H) / 2;
    ids.forEach((id, i) => {
      pos.set(id, { x: c * COL_W, y: startY + i * ROW_H });
    });
  });
  return pos;
}
