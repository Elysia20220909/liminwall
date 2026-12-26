import type { Finding, FindingAssetNode, FindingGroup, FindingStats, FindingStatus, Severity } from "@/lib/types";

import { FINDING_STATUSES, SEVERITIES, UNASSIGNED_TASK } from "./findings-table";

export interface ParsedFindingPreferences {
  view?: FindingView;
  severity?: "all" | Severity;
  status?: "all" | FindingStatus;
  vulnclass?: string;
  task?: string;
  sort?: "severity" | "time";
}

export interface ParsedFindingQuery extends ParsedFindingPreferences {
  q?: string;
  asset?: string;
}

export function parseFindingPreferences(raw: string | null): ParsedFindingPreferences {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: ParsedFindingPreferences = {};
    if (FINDING_VIEWS.includes(parsed.view as FindingView)) out.view = parsed.view as FindingView;
    if (parsed.severity === "all" || SEVERITIES.includes(parsed.severity as Severity)) {
      out.severity = parsed.severity as "all" | Severity;
    }
    if (parsed.status === "all" || FINDING_STATUSES.includes(parsed.status as FindingStatus)) {
      out.status = parsed.status as "all" | FindingStatus;
    }
    if (typeof parsed.vulnclass === "string" && parsed.vulnclass) out.vulnclass = parsed.vulnclass;
    if (typeof parsed.task === "string" && parsed.task) out.task = parsed.task;
    if (parsed.sort === "severity" || parsed.sort === "time") out.sort = parsed.sort;
    return out;
  } catch {
    return {};
  }
}

export function parseFindingSearchParams(params: { get(name: string): string | null }): ParsedFindingQuery {
  const out: ParsedFindingQuery = {};
  const view = params.get("view");
  if (view && FINDING_VIEWS.includes(view as FindingView)) out.view = view as FindingView;
  const severity = params.get("severity");
  if (severity === "all" || (severity && SEVERITIES.includes(severity as Severity))) {
    out.severity = severity as "all" | Severity;
  }
  const status = params.get("status");
  if (status === "all" || (status && FINDING_STATUSES.includes(status as FindingStatus))) {
    out.status = status as "all" | FindingStatus;
  }
  const vulnclass = params.get("vulnclass");
  if (vulnclass) out.vulnclass = vulnclass;
  const task = params.get("task");
  if (task) out.task = task;
  const sort = params.get("sort");
  if (sort === "severity" || sort === "time") out.sort = sort;
  const q = params.get("q");
  if (q) out.q = q;
  const asset = params.get("asset");
  if (asset) out.asset = asset;
  return out;
}

export function serializeFindingSearchParams(state: {
  view: FindingView;
  severity: "all" | Severity;
  status: "all" | FindingStatus;
  vulnclass: string;
  task: string;
  sort: "severity" | "time";
  query: string;
  assetScope: string | null;
}): string {
  const params = new URLSearchParams();
  if (state.view !== "flat") params.set("view", state.view);
  if (state.severity !== "all") params.set("severity", state.severity);
  if (state.status !== "all") params.set("status", state.status);
  if (state.vulnclass !== "all") params.set("vulnclass", state.vulnclass);
  if (state.task !== "all") params.set("task", state.task);
  if (state.sort !== "severity") params.set("sort", state.sort);
  if (state.query) params.set("q", state.query);
  if (state.view === "asset" && state.assetScope) params.set("asset", state.assetScope);
  return params.toString();
}

export const FINDING_LIST_PREFERENCE_KEY = "liminwall_finding_list_preferences";

// 列表视图:flat = 跨任务平铺大表(默认);grouped = 按任务分组折叠;
// asset = 左侧资产树 + 右侧该子树下的发现。
export type FindingView = "flat" | "grouped" | "asset";

export const FINDING_VIEWS: FindingView[] = ["flat", "grouped", "asset"];

// 资产树的一次性快照。与另外两个视图不同,资产视图不轮询:进入视图、改筛选、
// 或本页改动了发现之后才重新查询。
export interface AssetTreeState {
  nodes: FindingAssetNode[];
  findingTotal: number;
  truncated: boolean;
  droppedKinds: string[];
  loaded: boolean;
  loading: boolean;
}

export const EMPTY_ASSET_TREE: AssetTreeState = {
  nodes: [],
  findingTotal: 0,
  truncated: false,
  droppedKinds: [],
  loaded: false,
  loading: false,
};

// 分组视图里每个已展开任务组自带一份分页状态,彼此独立。
export interface GroupFindingsState {
  items: Finding[];
  total: number;
  page: number;
  pageSize: number;
  loaded: boolean;
  loading: boolean;
}

// 平铺视图的页码单独放 state(而非塞进快照),筛选一变就能连带重置并触发重新加载。
export interface FlatFindingsState {
  items: Finding[];
  total: number;
  loaded: boolean;
  loading: boolean;
}

export const EMPTY_FLAT_STATE: FlatFindingsState = { items: [], total: 0, loaded: false, loading: false };

export function findingGroupKey(group: FindingGroup) {
  return group.task_id === null ? UNASSIGNED_TASK : String(group.task_id);
}

export const EMPTY_STATS: FindingStats = {
  total: 0,
  pending: 0,
  critical: 0,
  high: 0,
  medium: 0,
  low: 0,
  vulnclasses: [],
  tasks: [],
};
