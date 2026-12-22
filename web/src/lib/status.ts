// Centralised status → color semantics, reused across the whole app.
// Spec §8.3: 意图 / 覆盖 / 任务 / 严重度 each have a consistent color set.
// User-facing labels live in the "status" message namespace (ko/zh); the maps
// here only carry the color tone, keyed by the same status value.

export type Tone = "neutral" | "blue" | "green" | "amber" | "red" | "rose" | "violet" | "slate";

export const toneClasses: Record<Tone, string> = {
  neutral: "bg-secondary text-muted-foreground border-border border-l-2 border-l-muted-foreground",
  blue: "bg-card text-[var(--tone-blue)] border-input border-l-2 border-l-[var(--tone-blue)]",
  green: "bg-card text-[var(--tone-green)] border-input border-l-2 border-l-[var(--tone-green)]",
  amber: "bg-card text-[var(--tone-amber)] border-input border-l-2 border-l-[var(--tone-amber)]",
  red: "bg-card text-[var(--tone-red)] border-input border-l-2 border-l-[var(--tone-red)]",
  // rose は「緊急」——高コントラストのソリッド強調（Light #991b1b + white / Dark #f87171 + #090b0e）
  rose: "bg-[var(--tone-rose)] text-[var(--accent-ink)] border-[var(--tone-rose)]",
  violet: "bg-card text-[var(--tone-violet)] border-input border-l-2 border-l-[var(--tone-violet)]",
  slate: "bg-card text-[var(--tone-slate)] border-input border-l-2 border-l-[var(--tone-slate)]",
};

export const toneDot: Record<Tone, string> = {
  neutral: "bg-muted-foreground",
  blue: "bg-[var(--tone-blue)]",
  green: "bg-[var(--tone-green)]",
  amber: "bg-[var(--tone-amber)]",
  red: "bg-[var(--tone-red)]",
  rose: "bg-[var(--accent-ink)]",
  violet: "bg-[var(--tone-violet)]",
  slate: "bg-[var(--tone-slate)]",
};

interface StatusMeta {
  tone: Tone;
}

const intent: Record<string, StatusMeta> = {
  open: { tone: "slate" },
  running: { tone: "blue" },
  paused: { tone: "amber" },
  done: { tone: "green" },
  // blocked = 模型/API/网络故障重试用尽，这条意图基本没真正探成（非目标拦截）。
  blocked: { tone: "red" },
  // exhausted = 达到步数/时间预算被中途掐断、只写回部分结果（非方向已探尽）。
  exhausted: { tone: "violet" },
  // stopped = 历史软删除状态（保留,历史数据）。
  stopped: { tone: "slate" },
  // deleted = 用户假删除了该意图（保留节点与血缘，删除原因见 delete_reason 字段）。
  deleted: { tone: "slate" },
};

const task: Record<string, StatusMeta> = {
  created: { tone: "slate" },
  queued: { tone: "amber" },
  running: { tone: "blue" },
  paused: { tone: "amber" },
  done: { tone: "green" },
  failed: { tone: "red" },
  timeout: { tone: "amber" },
};

const severity: Record<string, StatusMeta> = {
  critical: { tone: "rose" },
  high: { tone: "red" },
  medium: { tone: "amber" },
  low: { tone: "slate" },
};

const finding: Record<string, StatusMeta> = {
  pending: { tone: "amber" },
  in_progress: { tone: "blue" },
  confirmed: { tone: "red" },
  resolved: { tone: "green" },
  fixed: { tone: "green" },
  false_positive: { tone: "slate" },
  ignored: { tone: "neutral" },
  duplicate: { tone: "neutral" },
  risk_accepted: { tone: "violet" },
};

const engine: Record<string, StatusMeta> = {
  exploring: { tone: "blue" },
  paused: { tone: "amber" },
  stalled: { tone: "red" },
  idle: { tone: "neutral" },
};

const goal: Record<string, StatusMeta> = {
  open: { tone: "blue" },
  met: { tone: "green" },
  abandoned: { tone: "slate" },
};

const audit: Record<string, StatusMeta> = {
  allow: { tone: "green" },
  block: { tone: "red" },
};

const node: Record<string, StatusMeta> = {
  observed: { tone: "slate" },
  confirmed: { tone: "green" },
  tombstoned: { tone: "neutral" },
};

// 推送投递状态。sending 用 blue 而不是 amber：它不是「有问题」，
// 而是「已被领取、正在发」，与 pending 的等待语义要能区分开。
const delivery: Record<string, StatusMeta> = {
  pending: { tone: "amber" },
  sending: { tone: "blue" },
  sent: { tone: "green" },
  failed: { tone: "red" },
  skipped: { tone: "neutral" },
};

// タスクの隔離と冷却の通知（RFC 0005）。深刻度を持たないため、専用のバッジで脆弱性と見分ける。
const notifyEvent: Record<string, StatusMeta> = {
  task_quarantined: { tone: "red" },
  task_cooldown: { tone: "amber" },
};

const maps = {
  intent,
  task,
  severity,
  finding,
  engine,
  goal,
  audit,
  node,
  delivery,
  notifyEvent,
} as const;

export type StatusDomain = keyof typeof maps;

export function statusMeta(domain: StatusDomain, key: string): StatusMeta {
  return maps[domain][key] ?? { tone: "neutral" };
}
