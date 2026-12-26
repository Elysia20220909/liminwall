"use client";

import * as React from "react";

import { AlertTriangleIcon, BotIcon, CheckIcon, CopyIcon, LockIcon, ShieldAlertIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { approvalSource } from "@/lib/approval-note";
import { fmtDateTime } from "@/lib/format";
import { statusMeta, type Tone, toneClasses, toneDot } from "@/lib/status";
import type { InterceptApprovalRow } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Translator = ReturnType<typeof useTranslations>;
export type Decide = (id: number, decision: "allowed" | "denied") => Promise<void>;

const APPROVAL_STATUS_TONE: Record<string, Tone> = {
  pending: "amber",
  allowed: "green",
  denied: "red",
  timeout: "violet",
};

const TARGET_SCOPE_KEYS = ["url", "target", "host", "path", "file_path", "filepath", "cwd", "working_directory"];

export function tr(t: Translator, key: string, fallback: string, values?: Record<string, string | number>): string {
  if (t.has(key)) return t(key, values);
  if (!values) return fallback;
  return fallback.replace(/\{(\w+)\}/g, (_, name: string) =>
    values[name] !== undefined ? String(values[name]) : `{${name}}`,
  );
}

export function fmtTime(value?: string): string {
  return fmtDateTime(value, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function cleanReason(reason?: string): string {
  return (reason ?? "").replace(/^\[模型\]\s*/, "");
}

export function extractCommand(toolInput?: Record<string, unknown> | null): string | undefined {
  if (!toolInput) return undefined;
  const cmd = toolInput.command;
  return typeof cmd === "string" && cmd.trim().length > 0 ? cmd : undefined;
}

export function formatToolInput(toolInput?: Record<string, unknown> | null): string {
  return JSON.stringify(toolInput ?? {}, null, 2);
}

export function extractTargetScope(toolInput?: Record<string, unknown> | null): string | undefined {
  if (!toolInput) return undefined;
  for (const key of TARGET_SCOPE_KEYS) {
    const val = toolInput[key];
    if (typeof val === "string" && val.trim().length > 0) return val.trim();
  }
  return undefined;
}

export function isExecutionTool(toolName: string): boolean {
  return /^(?:bash|shell|exec|run_command|terminal)$/i.test(toolName) || /^shell_/i.test(toolName);
}

export function isHighRiskApproval(
  row: Pick<InterceptApprovalRow, "decision_source" | "rule_id" | "reason" | "tool_name">,
): boolean {
  return approvalSource(row) === "policy" || isExecutionTool(row.tool_name);
}

export function isTextSelectionActive(): boolean {
  if (typeof window === "undefined") return false;
  const sel = window.getSelection();
  return Boolean(sel && !sel.isCollapsed && sel.toString().trim().length > 0);
}

export function originLabel(row: InterceptApprovalRow, t: Translator): string {
  if (row.task_id) return row.task_id;
  if (row.conversation_id) return t("conversationRef", { id: row.conversation_id });
  return "—";
}

export function targetSummaryOf(row: InterceptApprovalRow, t: Translator): string {
  const cmd = extractCommand(row.tool_input);
  if (cmd) return cmd.split(/\r?\n/)[0] ?? cmd;
  const scope = extractTargetScope(row.tool_input);
  if (scope) return scope;
  const keys = row.tool_input ? Object.keys(row.tool_input) : [];
  if (keys.length > 0) return JSON.stringify(row.tool_input);
  return originLabel(row, t);
}

export function ApprovalOrigin({ row, detail = false }: { row: InterceptApprovalRow; detail?: boolean }) {
  const t = useTranslations("approval");
  const [locating, setLocating] = React.useState(false);
  const label = detail && row.task_id ? t("taskRef", { id: row.task_id }) : originLabel(row, t);
  const query = new URLSearchParams({ approval: String(row.id) });
  let href: string | undefined;
  if (row.conversation_id) {
    query.set("c", String(row.conversation_id));
    href = `/chat?${query}`;
  } else if (row.task_id) {
    query.set("id", row.task_id);
    href = `/function/tasks/detail?${query}`;
  }
  return href ? (
    <a
      href={href}
      className="text-primary [overflow-wrap:anywhere] tabular-nums underline-offset-4 hover:underline"
      aria-label={t("locateSourceAria", { id: row.id, label })}
      aria-busy={locating}
      onClick={async (e) => {
        e.stopPropagation();
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (locating) return;
        setLocating(true);
        try {
          await api.interceptExecution(row.id, row.conversation_id ?? undefined);
          window.location.assign(href);
        } catch (error) {
          toast.error((error as Error).message || t("locateFailed"));
          setLocating(false);
        }
      }}
    >
      {label}
    </a>
  ) : (
    <span className="[overflow-wrap:anywhere] tabular-nums">{label}</span>
  );
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const t = useTranslations("approval");
  const tone: Tone = APPROVAL_STATUS_TONE[status] ?? statusMeta("approvalStatus", status).tone;
  const label = t.has(`status.${status}`) ? t(`status.${status}`) : status;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums",
        toneClasses[tone],
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 shrink-0", toneDot[tone])} />
      {label}
    </span>
  );
}

export function SourceBadge({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <Badge variant="outline" className="bg-card max-w-full shrink rounded-[4px] [&>svg]:shrink-0" title={label}>
      {icon}
      <span className="truncate">{label}</span>
    </Badge>
  );
}

export function MatchHeading({ row }: { row: InterceptApprovalRow }) {
  const t = useTranslations("approval");
  const kind = approvalSource(row);
  if (kind === "model") return <SourceBadge icon={<BotIcon />} label={t("modelDecision")} />;
  if (kind === "policy") return <SourceBadge icon={<LockIcon />} label={t("policyDecision")} />;
  return <span className="truncate [overflow-wrap:anywhere]">{row.rule_name || t("ruleMissing")}</span>;
}

export function MatchCell({ row, showReason = true }: { row: InterceptApprovalRow; showReason?: boolean }) {
  const t = useTranslations("approval");
  const reason = cleanReason(row.reason);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <MatchHeading row={row} />
      {showReason ? (
        <p className="text-muted-foreground truncate text-xs [overflow-wrap:anywhere]" title={reason}>
          {reason || t("noReason")}
        </p>
      ) : null}
    </div>
  );
}

export function CodeBlock({ label, text, truncated = false }: { label: string; text: string; truncated?: boolean }) {
  const t = useTranslations("approval");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyFailed"));
    }
  }
  return (
    <section className="flex min-w-0 flex-col gap-1.5" aria-label={label}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-muted-foreground text-xs font-medium [overflow-wrap:anywhere]">{label}</h3>
        {text ? (
          <Button variant="ghost" size="icon-xs" aria-label={t("copyAria", { label })} onClick={() => void copy()}>
            <CopyIcon />
          </Button>
        ) : null}
      </div>
      <pre className="border-border bg-secondary max-h-80 min-w-0 [scrollbar-gutter:stable] overflow-auto rounded-[6px] border p-3 font-mono text-xs leading-6 [overflow-wrap:anywhere] break-words whitespace-pre-wrap">
        {text || t("notRecorded")}
      </pre>
      {truncated ? <p className="text-muted-foreground text-xs">{t("truncatedNote")}</p> : null}
    </section>
  );
}

export function DecisionActions({
  row,
  busy,
  decide,
  decidingId,
  secondaryApprove = false,
}: {
  row: InterceptApprovalRow;
  busy: boolean;
  decide: Decide;
  decidingId?: number | null;
  secondaryApprove?: boolean;
}) {
  const t = useTranslations("approval");
  const [confirmKey, setConfirmKey] = React.useState<string | null>(null);
  const keyId = `${row.id}:${row.status}`;
  const confirming = confirmKey === keyId;

  if (row.status !== "pending") return null;

  const highRisk = isHighRiskApproval(row);
  const isRowDeciding = decidingId === row.id || (decidingId === undefined && busy);
  const src = approvalSource(row);

  const handleApprove = () => {
    if (busy) return;
    if (highRisk && !confirming) {
      setConfirmKey(keyId);
      return;
    }
    setConfirmKey(null);
    void decide(row.id, "allowed");
  };

  const handleDeny = () => {
    if (busy) return;
    setConfirmKey(null);
    void decide(row.id, "denied");
  };

  const approveLabel = tr(t, "inbox.approveTool", "{tool} の実行を許可", { tool: row.tool_name });
  const confirmApproveLabel = tr(t, "inbox.confirmApproveTool", "本当に {tool} の実行を許可", {
    tool: row.tool_name,
  });
  const denyLabel = tr(t, "inbox.denyTool", "{tool} の実行をブロック", { tool: row.tool_name });
  const confirmNotice =
    src === "policy"
      ? tr(
          t,
          "inbox.confirmNoticePolicy",
          "常に承認が必要な操作です。対象とコマンドを確認のうえ、もう一度押して許可してください。",
        )
      : tr(
          t,
          "inbox.confirmNoticeExec",
          "コマンド実行を伴うツールです。実行内容と影響範囲を確認のうえ、もう一度押して許可してください。",
        );

  return (
    <div className="flex flex-col gap-2">
      {confirming ? (
        <div
          role="alert"
          className="border-input bg-secondary flex flex-col gap-2 rounded-[6px] border border-l-2 border-l-[var(--tone-amber)] p-2.5"
        >
          <div className="text-foreground flex items-start gap-2 text-xs">
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-[var(--tone-amber)]" aria-hidden="true" />
            <p className="[overflow-wrap:anywhere]">{confirmNotice}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={secondaryApprove ? "outline" : "default"}
              loading={isRowDeciding}
              disabled={busy}
              onClick={handleApprove}
            >
              <ShieldAlertIcon data-icon="inline-start" />
              {confirmApproveLabel}
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmKey(null)}>
              {tr(t, "inbox.cancelConfirm", "キャンセル")}
            </Button>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={secondaryApprove ? "outline" : "default"}
          loading={isRowDeciding && !confirming}
          disabled={busy || confirming}
          onClick={handleApprove}
        >
          <CheckIcon data-icon="inline-start" />
          {approveLabel}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          className="hover:bg-secondary border-[var(--tone-red)] text-[var(--tone-red)] hover:text-[var(--tone-red)]"
          onClick={handleDeny}
        >
          <XIcon data-icon="inline-start" />
          {denyLabel}
        </Button>
      </div>
    </div>
  );
}

export function ApprovalsSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-5" aria-busy="true">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Skeleton className="size-5 rounded-[4px]" />
          <Skeleton className="h-7 w-36" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-8 w-24" />
        </div>
      </div>
      <Skeleton className="h-4 w-96 max-w-full" />
      <div className="flex flex-wrap gap-3">
        <Skeleton className="h-14 w-full sm:w-40" />
        <Skeleton className="h-14 w-full sm:w-40" />
      </div>
      <div className="border-border bg-card overflow-hidden rounded-[8px] border">
        <div className="border-border bg-secondary border-b px-4 py-3">
          <Skeleton className="h-4 w-32" />
        </div>
        <div className="divide-border divide-y p-4">
          <Skeleton className="mb-3 h-8 w-full" />
          <Skeleton className="mb-3 h-10 w-full" />
          <Skeleton className="mb-3 h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    </div>
  );
}
