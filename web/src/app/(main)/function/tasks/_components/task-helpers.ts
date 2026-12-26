import type { useTranslations } from "next-intl";

import { fmtBytes as formatBytes, fmtDateTime as formatDateTime, fmtTokens as formatTokens } from "@/lib/format";
import type { SortDirection } from "@/lib/sort-preference";
import type { ChatAttachment, DeleteTaskResult, Task, TaskStatus } from "@/lib/types";

export const fmtBytes = formatBytes;
export const fmtTokens = formatTokens;

// appendUploads folds newly-uploaded files' ABSOLUTE paths into the description as a
// Read/Bash-friendly manifest — the worker opens them by path. Keeps one marked block
// (tasksPage.upload.marker): first upload adds the header, later uploads append bullets
// under it. The marker/hint come from the active locale so the description seed matches
// the UI language; the includes() check reuses the same translated marker.
export function appendUploads(desc: string, atts: ChatAttachment[], t: Translator): string {
  const marker = t("upload.marker");
  const bullets = atts.map((a) => `- ${a.abs ?? a.path} (${fmtBytes(a.size)})`).join("\n");
  if (desc.includes(marker)) {
    return `${desc.replace(/\s*$/, "")}\n${bullets}\n`;
  }
  const head = desc.trim() ? `${desc.replace(/\s*$/, "")}\n\n` : "";
  return `${head}${marker} ${t("upload.hint")}\n${bullets}\n`;
}

// POLL_MS is the task-list refresh interval. Task state moves on the server (planner /
// worker), so the list has to be pulled; 10s is plenty for status / 进度 / token 变化.
export const POLL_MS = 10_000;
export const MAX_SOURCE_TASKS = 8;

// fmtDuration renders a run duration in seconds as a compact human string.
export function fmtDuration(sec: number): string {
  if (sec <= 0) return "—";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// taskDuration is the task's run duration in seconds: created → now while running,
// created → completion for a finished task, else created → last activity. 0 when it
// never ran (no activity yet).
export function taskDuration(task: Task, nowSec: number): number {
  const start = task.created_unix ?? 0;
  if (!start) return 0;
  let end = task.last_activity_unix ?? 0;
  if (task.status === "running") {
    end = nowSec;
  } else if (task.completed_unix && task.completed_unix > 0) {
    end = task.completed_unix;
  }
  return end > start ? end - start : 0;
}

// deleteDetails takes only the countable part of the result so callers can pass an
// aggregate accumulated over a bulk delete.
export type DeleteCounts = Omit<DeleteTaskResult, "deleted" | "cleanup_warning">;

// モジュールレベルの関数は hook を呼べないので、翻訳関数を引数で受け取り、ユーザー向け
// 文字列をそのロケールの文言にする（approval-records の先例）。
export type Translator = ReturnType<typeof useTranslations>;

export function deleteDetails(t: Translator, result: DeleteCounts): string[] {
  const details: string[] = [];
  if (result.assets_deleted > 0) details.push(t("delete.detailAssets", { n: result.assets_deleted }));
  if (result.assets_detached > 0) details.push(t("delete.detailAssetsDetached", { n: result.assets_detached }));
  if (result.traffic_deleted > 0) details.push(t("delete.detailTraffic", { n: result.traffic_deleted }));
  if (result.files_deleted) details.push(t("delete.detailFiles"));
  if (result.findings_deleted > 0) details.push(t("delete.detailFindings", { n: result.findings_deleted }));
  if (result.llm_records_deleted > 0) details.push(t("delete.detailLlm", { n: result.llm_records_deleted }));
  return details;
}

export function deleteSummary(t: Translator, result: DeleteTaskResult): string {
  const details = deleteDetails(t, result);
  return details.length > 0 ? t("delete.summary", { details: details.join(", ") }) : t("delete.summaryBare");
}

// fmtDateTime renders a unix-seconds timestamp as a compact local date-time
// (MM/DD HH:mm), or "—" when unset.
export function fmtDateTime(unix?: number): string {
  return formatDateTime(unix, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// 状態フィルタの選択肢。ラベルは描画時に status.task 名前空間で翻訳するので、ここでは
// 値（順序を含む）だけを置く。
export const STATUS_OPTIONS: readonly TaskStatus[] = [
  "created",
  "queued",
  "running",
  "paused",
  "done",
  "failed",
  "timeout",
];

// Select 不接受空字符串 value,所以「无分类」在筛选器、新建表单和批量移动里
// 统一用这个哨兵值,提交时再翻译成后端的 null。
export const UNCATEGORIZED_VALUE = "uncategorized";

// 可暂停 = 非终态且未暂停,与后端 applyTaskControlWithCause 的门控一致
// (done/failed/timeout 为终态);paused 才可继续。行内按钮与批量控制共用此判断,
// 两边不会出现一个可点、另一个不可点的分歧。
export const PAUSABLE_STATUSES = new Set<TaskStatus>(["created", "queued", "running"]);
export const ARCHIVABLE_STATUSES = new Set<TaskStatus>(["paused", "done", "failed", "timeout"]);

export function taskControlAction(status: TaskStatus): "pause" | "resume" | null {
  if (status === "paused") return "resume";
  if (PAUSABLE_STATUSES.has(status)) return "pause";
  return null;
}

export type TaskSortField = "id" | "created" | "duration" | "status";

export const TASK_SORT_FIELDS: readonly TaskSortField[] = ["id", "created", "duration", "status"];
export const TASK_SORT_PREFERENCE_KEY = "liminwall_task_list_sort";
export const TASK_FILTER_PREFERENCE_KEY = "liminwall_task_list_filters";

export const TASK_STATUS_RANK = new Map(STATUS_OPTIONS.map((status, index) => [status, index]));

export function taskIsPinned(task: Task): boolean {
  return task.pinned ?? Boolean(task.pinned_at);
}

export function compareTaskIDs(left: string, right: string): number {
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
}

export function taskCreatedUnix(task: Task): number {
  if (task.created_unix) return task.created_unix;
  const parsed = Date.parse(task.created_at);
  return Number.isNaN(parsed) ? 0 : Math.floor(parsed / 1000);
}

export function compareTasks(
  left: Task,
  right: Task,
  field: TaskSortField,
  direction: SortDirection,
  nowSec: number,
): number {
  const leftPinned = taskIsPinned(left);
  const rightPinned = taskIsPinned(right);
  if (leftPinned !== rightPinned) return leftPinned ? -1 : 1;
  if (leftPinned && left.pinned_at !== right.pinned_at) {
    return (right.pinned_at ?? "").localeCompare(left.pinned_at ?? "");
  }

  let compared = 0;
  switch (field) {
    case "created":
      compared = taskCreatedUnix(left) - taskCreatedUnix(right);
      break;
    case "duration":
      compared = taskDuration(left, nowSec) - taskDuration(right, nowSec);
      break;
    case "status":
      compared = (TASK_STATUS_RANK.get(left.status) ?? 0) - (TASK_STATUS_RANK.get(right.status) ?? 0);
      break;
    default:
      compared = compareTaskIDs(left.id, right.id);
  }
  if (compared !== 0) return direction === "asc" ? compared : -compared;
  return -compareTaskIDs(left.id, right.id);
}

export type TaskView = "current" | "archived";

export function parseViewParam(raw: string | null): TaskView {
  return raw === "archived" ? "archived" : "current";
}

export function parseStatusParam(raw: string | null): TaskStatus | "all" | null {
  if (raw === "all") return "all";
  if (raw && STATUS_OPTIONS.some((s) => s === raw)) return raw as TaskStatus;
  return null;
}

export function parseCategoryParam(raw: string | null): string | null {
  if (!raw) return null;
  if (raw === "all" || raw === UNCATEGORIZED_VALUE || /^\d+$/.test(raw)) return raw;
  return null;
}

export function parsePageParam(raw: string | null): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

export function buildTasksSearch(
  view: TaskView,
  query: string,
  status: TaskStatus | "all",
  category: string,
  page: number,
): string {
  const params = new URLSearchParams();
  if (view === "archived") params.set("view", "archived");
  const trimmed = query.trim();
  if (trimmed) params.set("q", trimmed);
  if (status !== "all") params.set("status", status);
  if (category !== "all") params.set("category", category);
  if (page > 1) params.set("page", String(page));
  return params.toString();
}
