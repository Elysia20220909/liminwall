"use client";

import * as React from "react";

import { ChevronDownIcon, ClipboardListIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { TablePagination } from "@/components/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { approvalModelInputNoteKey, approvalSource } from "@/lib/approval-note";
import type { InterceptApprovalRow, InterceptDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

import { ApprovalHistoryTable, ApprovalTableSkeleton, ApprovalToolbar } from "./approvals/approval-history-table";
import {
  ApprovalOrigin,
  ApprovalsSkeleton,
  CodeBlock,
  cleanReason,
  type Decide,
  DecisionActions,
  extractCommand,
  fmtTime,
  formatToolInput,
  MatchCell,
  StatusBadge,
} from "./approvals/approval-primitives";
import { DecisionInbox } from "./approvals/decision-inbox";
import { AuditConversationFragment, AuditMetadataList, ModelReviewContext } from "./approvals/model-review-context";
import {
  type ApprovalRecordsState,
  useStandaloneApprovalRecords,
  useTaskApprovalRecords,
} from "./approvals/use-approval-records";

function source(row: InterceptApprovalRow) {
  return approvalSource(row);
}

const CHEVRON_CLS =
  "transition-transform duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

export function ApprovalDetail({
  row,
  busy,
  decide,
  revision,
  readOnly = false,
  defaultExpanded = false,
  onResolved,
  decidingId,
  secondaryApprove = false,
}: {
  row: InterceptApprovalRow;
  busy: boolean;
  decide: Decide;
  revision: number;
  readOnly?: boolean;
  defaultExpanded?: boolean;
  onResolved?: (status: "allowed" | "denied" | "timeout") => void;
  decidingId?: number | null;
  secondaryApprove?: boolean;
}) {
  const t = useTranslations("approval");
  const [detail, setDetail] = React.useState<InterceptDetail | null>(null);
  const [error, setError] = React.useState("");
  const [retry, setRetry] = React.useState(0);
  const [more, setMore] = React.useState(defaultExpanded);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Status, refresh and retry invalidate details without closing the panel.
  React.useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let shouldPoll = false;
    async function load() {
      clearTimeout(timer);
      try {
        const next = await api.interceptDetail(row.id);
        if (cancelled) return;
        setDetail(next);
        setError("");
        if (next.status !== "pending") onResolved?.(next.status);
        shouldPoll = next.status === "pending" || next.audit?.execution_status === "awaiting_result";
        if (shouldPoll && document.visibilityState === "visible") {
          timer = setTimeout(() => void load(), 5000);
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message || t("detailLoadFailed"));
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible" && shouldPoll) void load();
    };
    document.addEventListener("visibilitychange", onVisibility);
    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [row.id, row.status, revision, retry, onResolved, t]);

  // Row updates are authoritative until the lazy detail has caught up.
  const current = detail?.status === row.status ? detail : row;
  const audit = detail?.audit;
  let execution = audit ? t(`execution.${audit.execution_status}`) : t("notRecorded");
  if (row.status === "pending") execution = t("execution.not_started");
  if (audit && audit.correlation !== "exact" && audit.effective_action === "allow")
    execution = t("execution.notCorrelated");
  const command = extractCommand(row.tool_input);
  let initialLabel = t("ruleInitial");
  if (source(row) === "model") initialLabel = t("modelInitial");
  if (source(row) === "policy") initialLabel = t("policyInitial");
  if (audit?.model_fallback) initialLabel = t("modelFallback");
  // モデルのレビュー入力がない理由。固定の決まりによる承認は、モデルに渡していない。
  const modelInputNote = t(approvalModelInputNoteKey(row, audit));
  const agentName = current.agent_name || current.conv_agent_key || t("agentFallback");

  return (
    <div className="bg-card flex min-w-0 flex-col gap-4 p-3 sm:p-5">
      <div className="grid min-w-0 gap-5 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          {command ? <CodeBlock label={t("commandContent")} text={command} /> : null}
          <CodeBlock label={t("toolRequest", { agent: agentName })} text={formatToolInput(row.tool_input)} />
          <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
            {t("executionResult")}: <span className="text-foreground">{detail ? execution : t("loading")}</span>
          </p>
        </div>
        <div className="border-border flex min-w-0 flex-col gap-4 border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
          <h3 className="text-muted-foreground text-xs font-medium">
            {current.status === "pending" ? t("reviewStatus") : t("approvalVerdict")}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={current.status} />
            <MatchCell row={current} showReason={false} />
          </div>
          <p className="text-sm leading-7 [overflow-wrap:anywhere] break-words whitespace-pre-wrap">
            {cleanReason(current.reason) || t("noApprovalReason")}
          </p>
          {audit?.decision_reason ? <p className="text-sm [overflow-wrap:anywhere]">{audit.decision_reason}</p> : null}
          {audit?.effective_action ? (
            <p className="text-sm">
              {t("finalAction")}: {t(`action.${audit.effective_action}`)}
            </p>
          ) : null}
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-xs">
            <dt className="text-muted-foreground">{t("sourceLabel")}</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere]">
              <ApprovalOrigin row={current} detail />
            </dd>
            <dt className="text-muted-foreground">{t("requestedAt")}</dt>
            <dd className="font-mono tabular-nums">{fmtTime(row.created_at)}</dd>
            <dt className="text-muted-foreground">{t("decidedAt")}</dt>
            <dd className="font-mono tabular-nums">{fmtTime(current.decided_at)}</dd>
            {audit?.rule_name ? (
              <>
                <dt className="text-muted-foreground">{t("ruleSnapshot")}</dt>
                <dd className="min-w-0 [overflow-wrap:anywhere]">{audit.rule_name}</dd>
              </>
            ) : null}
            {audit?.profile_id ? (
              <>
                <dt className="text-muted-foreground">{t("approvalModelProfile")}</dt>
                <dd className="font-mono tabular-nums">#{audit.profile_id}</dd>
              </>
            ) : null}
          </dl>
          {!readOnly ? (
            <DecisionActions
              row={current}
              busy={busy}
              decide={decide}
              decidingId={decidingId}
              secondaryApprove={secondaryApprove}
            />
          ) : null}
        </div>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>
            <div className="flex flex-wrap items-center gap-2">
              <span className="[overflow-wrap:anywhere]">{t("detailLoadFailedWith", { error })}</span>
              <Button variant="outline" size="sm" onClick={() => setRetry((v) => v + 1)}>
                {t("retryDetail")}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
      {!detail && !error ? <Skeleton className="h-8 w-60" /> : null}
      {detail && !audit ? (
        <Alert>
          <AlertDescription>{t("noDetailSnapshot")}</AlertDescription>
        </Alert>
      ) : null}
      {audit ? (
        <Collapsible open={more} onOpenChange={setMore}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm">
              <ChevronDownIcon data-icon="inline-start" className={cn(CHEVRON_CLS, more && "rotate-180")} />
              {more ? t("collapseContext") : t("viewContextAndResult")}
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-4">
            <div className="flex min-w-0 flex-col gap-5">
              {audit.model_input ? (
                <ModelReviewContext input={audit.model_input} />
              ) : (
                <Alert>
                  <AlertDescription>{modelInputNote}</AlertDescription>
                </Alert>
              )}
              <AuditConversationFragment audit={audit} />
              <CodeBlock
                label={`${initialLabel}: ${t.has(`action.${audit.initial_action}`) ? t(`action.${audit.initial_action}`) : audit.initial_action}`}
                text={cleanReason(audit.initial_reason)}
              />
              <CodeBlock
                label={t("executionOutput")}
                text={
                  audit.output ?? (audit.execution_status === "not_executed" ? t("toolNotExecuted") : t("noOutputYet"))
                }
                truncated={audit.output_truncated}
              />
              {audit.correlation !== "exact" ? (
                <Alert className="border-l-2 border-l-[var(--tone-amber)]">
                  <AlertDescription>
                    {audit.correlation === "ambiguous" ? t("ambiguousCorrelation") : t("noUniqueToolId")}
                  </AlertDescription>
                </Alert>
              ) : null}
              <AuditMetadataList audit={audit} />
            </div>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}

function ApprovalRecordsView({ state, taskId }: { state: ApprovalRecordsState; taskId?: string }) {
  const t = useTranslations("approval");
  const hasInbox = state.pending.length > 0;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <ApprovalToolbar
        taskId={taskId}
        pendingCount={state.pending.length}
        loading={state.loading}
        refreshing={state.refreshing}
        filter={state.filter}
        filtered={state.filtered}
        onRefresh={() => void state.load(true)}
        onChangeFilter={state.changeFilter}
      />

      {state.error ? (
        <Alert variant="destructive">
          <AlertDescription>{t("recordLoadError", { error: state.error })}</AlertDescription>
        </Alert>
      ) : null}
      {state.pendingError ? (
        <Alert variant="destructive">
          <AlertDescription>{t("pendingLoadError", { error: state.pendingError })}</AlertDescription>
        </Alert>
      ) : null}

      {hasInbox ? (
        <DecisionInbox
          pending={state.pending}
          focusId={state.focusId}
          onFocusChange={state.changeFocusId}
          decidingId={state.decidingId}
          decide={state.decide}
          renderDetail={(row) => (
            <ApprovalDetail
              row={row}
              busy={state.deciding}
              decidingId={state.decidingId}
              decide={state.decide}
              revision={state.revision}
              readOnly
              defaultExpanded
            />
          )}
        />
      ) : null}

      <section className="border-border bg-card overflow-hidden rounded-[8px] border">
        <div className="border-border bg-secondary border-b px-4 py-2.5 text-sm font-medium tabular-nums">
          {state.filtered ? t("filteredResults") : t("allRecords")} ({state.total})
        </div>
        {state.loading ? <ApprovalTableSkeleton label={t("historyTableLabel")} /> : null}
        {!state.loading && !state.rows.length && !state.error ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ClipboardListIcon />
              </EmptyMedia>
              <EmptyTitle>{state.filtered ? t("emptyFiltered") : t("emptyTitle")}</EmptyTitle>
              <EmptyDescription>{state.filtered ? t("emptyFilteredDesc") : t("emptyDesc")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
        {state.rows.length ? (
          <ApprovalHistoryTable
            rows={state.rows}
            label={t("historyTableLabel")}
            focusId={state.focusId}
            decidingId={state.decidingId}
            renderDetail={(row) => (
              <ApprovalDetail
                row={row}
                busy={state.deciding}
                decidingId={state.decidingId}
                decide={state.decide}
                revision={state.revision}
                secondaryApprove={hasInbox}
              />
            )}
          />
        ) : null}
        {!state.loading && !state.error ? (
          <TablePagination
            page={state.page}
            pageSize={state.pageSize}
            total={state.total}
            onPageChange={state.changePage}
            onPageSizeChange={state.changePageSize}
            pageSizeOptions={[10, 20, 50]}
          />
        ) : null}
      </section>
    </div>
  );
}

function StandaloneApprovalRecords() {
  const state = useStandaloneApprovalRecords();
  return <ApprovalRecordsView state={state} />;
}

function EmbeddedApprovalRecords({ taskId }: { taskId: string }) {
  const state = useTaskApprovalRecords(taskId);
  return <ApprovalRecordsView state={state} taskId={taskId} />;
}

export function ApprovalRecords({ taskId }: { taskId?: string }) {
  if (taskId) return <EmbeddedApprovalRecords taskId={taskId} />;
  return (
    <React.Suspense fallback={<ApprovalsSkeleton />}>
      <StandaloneApprovalRecords />
    </React.Suspense>
  );
}
