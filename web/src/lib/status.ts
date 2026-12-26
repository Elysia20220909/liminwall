// Centralised status -> color semantics, reused across the whole app.
// Spec §8.3: intent / coverage / task / severity and operational domains share
// a deterministic WCAG AA tone palette. User-facing labels live in message
// namespaces; maps here carry only the semantic tone.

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

export interface StatusMeta {
  tone: Tone;
}

const intent: Record<string, StatusMeta> = {
  open: { tone: "slate" },
  running: { tone: "blue" },
  paused: { tone: "amber" },
  done: { tone: "green" },
  blocked: { tone: "red" },
  exhausted: { tone: "violet" },
  stopped: { tone: "slate" },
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

const retestVerdict: Record<string, StatusMeta> = {
  reproduced: { tone: "red" },
  fixed: { tone: "green" },
  inconclusive: { tone: "amber" },
  pending: { tone: "amber" },
  running: { tone: "blue" },
  completed: { tone: "green" },
  failed: { tone: "red" },
  stopped: { tone: "slate" },
};

const agentStatus: Record<string, StatusMeta> = {
  queued: { tone: "amber" },
  running: { tone: "blue" },
  completed: { tone: "green" },
  insufficient_data: { tone: "amber" },
  budget_exhausted: { tone: "violet" },
  cancelled: { tone: "slate" },
  model_error: { tone: "red" },
  interrupted: { tone: "amber" },
  failed: { tone: "red" },
  idle: { tone: "neutral" },
};

const hypothesisStatus: Record<string, StatusMeta> = {
  suspicious: { tone: "red" },
  observed: { tone: "blue" },
  inferred: { tone: "violet" },
  not_observed: { tone: "green" },
  insufficient_data: { tone: "amber" },
  manual_review: { tone: "amber" },
};

const freshness: Record<string, StatusMeta> = {
  current: { tone: "green" },
  fresh: { tone: "green" },
  stale: { tone: "amber" },
  none: { tone: "neutral" },
};

const defenseState: Record<string, StatusMeta> = {
  unplanned: { tone: "neutral" },
  untested: { tone: "amber" },
  current: { tone: "green" },
  stale: { tone: "red" },
};

const replayVerdict: Record<string, StatusMeta> = {
  pass: { tone: "green" },
  fail: { tone: "red" },
  inconclusive: { tone: "amber" },
  stale: { tone: "red" },
  none: { tone: "neutral" },
};

const archiveState: Record<string, StatusMeta> = {
  archive_queued: { tone: "amber" },
  archiving: { tone: "blue" },
  archive_failed: { tone: "red" },
  ready: { tone: "green" },
  restore_queued: { tone: "amber" },
  restoring: { tone: "blue" },
  restore_failed: { tone: "red" },
  delete_queued: { tone: "amber" },
  deleting: { tone: "blue" },
  delete_failed: { tone: "red" },
};

const approvalStatus: Record<string, StatusMeta> = {
  pending: { tone: "amber" },
  allowed: { tone: "green" },
  allow: { tone: "green" },
  denied: { tone: "red" },
  deny: { tone: "red" },
  ask: { tone: "amber" },
  timeout: { tone: "amber" },
  awaiting_result: { tone: "blue" },
  succeeded: { tone: "green" },
  failed: { tone: "red" },
  not_started: { tone: "slate" },
  not_executed: { tone: "neutral" },
  unknown: { tone: "neutral" },
};

const toolCallStatus: Record<string, StatusMeta> = {
  ok: { tone: "green" },
  success: { tone: "green" },
  succeeded: { tone: "green" },
  running: { tone: "blue" },
  pending: { tone: "amber" },
  awaiting_result: { tone: "blue" },
  error: { tone: "red" },
  failed: { tone: "red" },
  denied: { tone: "red" },
  blocked: { tone: "red" },
  timeout: { tone: "amber" },
  not_started: { tone: "slate" },
  not_executed: { tone: "neutral" },
  skipped: { tone: "neutral" },
};

const httpMethod: Record<string, StatusMeta> = {
  GET: { tone: "blue" },
  get: { tone: "blue" },
  POST: { tone: "green" },
  post: { tone: "green" },
  PUT: { tone: "amber" },
  put: { tone: "amber" },
  PATCH: { tone: "violet" },
  patch: { tone: "violet" },
  DELETE: { tone: "red" },
  delete: { tone: "red" },
  HEAD: { tone: "slate" },
  head: { tone: "slate" },
  OPTIONS: { tone: "slate" },
  options: { tone: "slate" },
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
  retestVerdict,
  agentStatus,
  hypothesisStatus,
  freshness,
  defenseState,
  replayVerdict,
  archiveState,
  approvalStatus,
  toolCallStatus,
  httpMethod,
} as const;

export type StatusDomain = keyof typeof maps;

export function statusMeta(domain: StatusDomain, key: string): StatusMeta {
  return maps[domain][key] ?? { tone: "neutral" };
}
