"use client";

import * as React from "react";

import { ChevronDownIcon, ShieldAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import {
  DecisionInboxCard,
  type DecisionInboxCardLabels,
  DecisionInboxRow,
  type DecisionInboxRowLabels,
  type DecisionSourceKind,
  type EvidenceField,
  type EvidenceZoneData,
  type InferenceZoneData,
} from "@/components/instruments";
import { Button } from "@/components/ui/button";
import { approvalSource } from "@/lib/approval-note";
import type { InterceptApprovalRow } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  ApprovalOrigin,
  CodeBlock,
  cleanReason,
  type Decide,
  extractCommand,
  extractTargetScope,
  fmtTime,
  formatToolInput,
  isHighRiskApproval,
  MatchHeading,
  originLabel,
  type Translator,
  targetSummaryOf,
  tr,
} from "./approval-primitives";

function extraInputPayload(toolInput?: Record<string, unknown> | null): string | undefined {
  if (!toolInput) return undefined;
  const rest = Object.entries(toolInput).filter(([key]) => key !== "command");
  if (rest.length === 0) return undefined;
  return JSON.stringify(Object.fromEntries(rest), null, 2);
}

function buildBoundaryZones(
  row: InterceptApprovalRow,
  t: Translator,
): { evidence: EvidenceZoneData; inference?: InferenceZoneData; boundaryCaption?: string } {
  const src = approvalSource(row);
  const agentName = row.agent_name || row.conv_agent_key || t("agentFallback");
  const scope = extractTargetScope(row.tool_input);
  const reason = cleanReason(row.reason);
  const sourceLabelMap: Record<string, string> = {
    model: t("sourceOption.model"),
    rule: t("sourceOption.rule"),
    policy: t("sourceOption.policy"),
    unknown: t("sourceOption.unknown"),
  };

  const fields: EvidenceField[] = [
    { id: "origin", label: tr(t, "inbox.fieldOrigin", "発生元"), value: originLabel(row, t), mono: true },
    { id: "agent", label: tr(t, "inbox.fieldAgent", "エージェント"), value: agentName, mono: true },
    { id: "source", label: tr(t, "inbox.fieldSource", "判定の出典"), value: sourceLabelMap[src] ?? src },
  ];
  if (row.rule_name || row.rule_id) {
    fields.push({
      id: "rule",
      label: tr(t, "inbox.fieldRule", "一致したルール"),
      value: row.rule_name || t("ruleRef", { id: row.rule_id ?? 0 }),
    });
  }
  if (scope) {
    fields.push({ id: "scope", label: tr(t, "inbox.fieldScope", "作業対象 / パス"), value: scope, mono: true });
  }

  const extraArgs = extractCommand(row.tool_input) ? extraInputPayload(row.tool_input) : undefined;
  const originChildren = (
    <div className="mt-2.5 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-muted-foreground">{t("sourceLabel")}:</span>
        <ApprovalOrigin row={row} detail />
      </div>
      {extraArgs ? <CodeBlock label={tr(t, "inbox.extraArgs", "その他のパラメーター")} text={extraArgs} /> : null}
    </div>
  );

  if (src === "model") {
    return {
      boundaryCaption: tr(
        t,
        "inbox.boundaryCaptionModel",
        "事実（リクエスト情報）とモデル推論（介入理由）を分離して表示しています",
      ),
      evidence: {
        title: tr(t, "inbox.evidenceTitle", "リクエストの事実・発生元"),
        badge: tr(t, "inbox.factBadge", "リクエスト事実"),
        integrity: "verified",
        capturedAt: fmtTime(row.created_at),
        fields,
        children: originChildren,
      },
      inference: {
        title: t("modelDecision"),
        badge: tr(t, "inbox.modelReviewBadge", "モデル推論"),
        tone: "amber",
        rationale: reason || t("noApprovalReason"),
        disclaimer: tr(
          t,
          "inbox.modelDisclaimer",
          "モデルによる一次判定です。コマンドと対象を確認して最終決定してください。",
        ),
      },
    };
  }

  if (src === "policy") {
    return {
      boundaryCaption: tr(
        t,
        "inbox.boundaryCaptionRule",
        "設定されたルールまたは固定ポリシーによる介入事実を表示しています",
      ),
      evidence: {
        title: t("policyDecision"),
        badge: tr(t, "inbox.policyBadge", "固定ポリシー"),
        integrity: "verified",
        capturedAt: fmtTime(row.created_at),
        summary: reason || t("policyNoModelInputNote"),
        fields,
        children: originChildren,
      },
    };
  }

  if (src === "rule") {
    return {
      boundaryCaption: tr(
        t,
        "inbox.boundaryCaptionRule",
        "設定されたルールまたは固定ポリシーによる介入事実を表示しています",
      ),
      evidence: {
        title: row.rule_name || t("sourceOption.rule"),
        badge: tr(t, "inbox.ruleBadge", "ルール一致"),
        integrity: "verified",
        capturedAt: fmtTime(row.created_at),
        summary: reason || t("noApprovalReason"),
        fields,
        children: originChildren,
      },
    };
  }

  return {
    evidence: {
      title: tr(t, "inbox.evidenceTitle", "リクエストの事実・発生元"),
      badge: tr(t, "inbox.unverifiedBadge", "出典不明"),
      integrity: "unverified",
      capturedAt: fmtTime(row.created_at),
      summary: reason || t("noApprovalReason"),
      fields,
      children: originChildren,
    },
  };
}

export function DecisionInbox({
  pending,
  focusId,
  onFocusChange,
  decidingId,
  decide,
  renderDetail,
}: {
  pending: InterceptApprovalRow[];
  focusId: number | null;
  onFocusChange: (id: number | null) => void;
  decidingId: number | null;
  decide: Decide;
  renderDetail: (row: InterceptApprovalRow) => React.ReactNode;
}) {
  const t = useTranslations("approval");
  const [selectedId, setSelectedId] = React.useState<number | null>(focusId);
  const [deferredIds, setDeferredIds] = React.useState<number[]>([]);
  const [auditOpenId, setAuditOpenId] = React.useState<number | null>(null);
  const rowRefs = React.useRef<Map<number, HTMLButtonElement | null>>(new Map());
  const prevFocusRef = React.useRef<number | null>(focusId);

  // Clean up deferred IDs that are no longer pending.
  React.useEffect(() => {
    const activeSet = new Set(pending.map((r) => r.id));
    setDeferredIds((prev) => {
      const next = prev.filter((id) => activeSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [pending]);

  // Honor external focusId changes when they point to a pending record.
  React.useEffect(() => {
    if (focusId !== prevFocusRef.current) {
      prevFocusRef.current = focusId;
      if (focusId && pending.some((r) => r.id === focusId)) {
        setSelectedId(focusId);
      }
    }
  }, [focusId, pending]);

  const orderedPending = React.useMemo(() => {
    const deferredRank = new Map(deferredIds.map((id, idx) => [id, idx]));
    return [...pending].sort((a, b) => {
      const ra = deferredRank.get(a.id);
      const rb = deferredRank.get(b.id);
      if (ra === undefined && rb === undefined) return 0;
      if (ra === undefined) return -1;
      if (rb === undefined) return 1;
      return ra - rb;
    });
  }, [pending, deferredIds]);

  const activeRow =
    orderedPending.find((r) => r.id === selectedId) ??
    orderedPending.find((r) => r.id === focusId) ??
    orderedPending[0];

  if (!activeRow) return null;

  const selectRow = (id: number, focusButton = false) => {
    setSelectedId(id);
    onFocusChange(id);
    if (focusButton) rowRefs.current.get(id)?.focus();
  };

  const handleRowKeyDown = (index: number, e: React.KeyboardEvent<HTMLButtonElement>) => {
    const last = orderedPending.length - 1;
    let nextIdx: number | null = null;
    if (e.key === "ArrowDown") nextIdx = index < last ? index + 1 : 0;
    else if (e.key === "ArrowUp") nextIdx = index > 0 ? index - 1 : last;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = last;
    if (nextIdx === null) return;
    e.preventDefault();
    const target = orderedPending[nextIdx];
    if (target) selectRow(target.id, true);
  };

  const handleSkip = () => {
    if (orderedPending.length <= 1) {
      toast.message(tr(t, "inbox.skipOnlyOne", "他に対応待ちの承認はありません"));
      return;
    }
    const currentId = activeRow.id;
    const nextCandidate = orderedPending.find((r) => r.id !== currentId);
    setDeferredIds((prev) => [...prev.filter((id) => id !== currentId), currentId]);
    if (nextCandidate) {
      setSelectedId(nextCandidate.id);
      onFocusChange(nextCandidate.id);
    }
  };

  const rowLabels: DecisionInboxRowLabels = {
    statusPending: t("status.pending"),
    statusAllowed: t("status.allowed"),
    statusDenied: t("status.denied"),
    statusTimeout: t("status.timeout"),
    riskCritical: tr(t, "inbox.riskCritical", "重大"),
    riskHigh: tr(t, "inbox.riskHigh", "高リスク"),
    riskMedium: tr(t, "inbox.riskMedium", "中リスク"),
    riskLow: tr(t, "inbox.riskLow", "低リスク"),
    sourceRule: tr(t, "inbox.sourceRule", "ルール"),
    sourceModel: tr(t, "inbox.sourceModel", "モデル"),
    sourcePolicy: tr(t, "inbox.sourcePolicy", "固定ポリシー"),
    sourceUnknown: tr(t, "inbox.sourceUnknown", "出典不明"),
  };

  const highRisk = isHighRiskApproval(activeRow);
  const src = approvalSource(activeRow);
  const cmd = extractCommand(activeRow.tool_input);
  const commandPreview = cmd ?? formatToolInput(activeRow.tool_input);
  const scope = extractTargetScope(activeRow.tool_input);
  const originText = originLabel(activeRow, t);
  const targetAsset = scope ? `${scope}  (${originText})` : originText;
  const agentName = activeRow.agent_name || activeRow.conv_agent_key || t("agentFallback");
  const { evidence, inference, boundaryCaption } = buildBoundaryZones(activeRow, t);
  const isAuditOpen = auditOpenId === activeRow.id;

  const cardLabels: DecisionInboxCardLabels = {
    targetLabel: tr(t, "inbox.targetLabel", "対象スコープ / 発生元"),
    commandLabel: cmd ? t("commandContent") : tr(t, "inbox.argsLabel", "リクエストパラメーター"),
    approve: tr(t, "inbox.approveTool", "{tool} の実行を許可", { tool: activeRow.tool_name }),
    confirmApprove: tr(t, "inbox.confirmApproveTool", "本当に {tool} の実行を許可", { tool: activeRow.tool_name }),
    confirmNotice:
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
          ),
    cancelConfirm: tr(t, "inbox.cancelConfirm", "キャンセル"),
    deny: tr(t, "inbox.denyTool", "{tool} の実行をブロック", { tool: activeRow.tool_name }),
    skip: tr(t, "inbox.skip", "後回しにして次へ"),
    pendingBadge: t("status.pending"),
    allowedBadge: t("status.allowed"),
    deniedBadge: t("status.denied"),
    timeoutBadge: t("status.timeout"),
    submitting: decidingId === activeRow.id ? tr(t, "inbox.submitting", "送信中…") : tr(t, "inbox.busy", "処理中…"),
    keyboardHint: tr(t, "inbox.keyboardHint", "ショートカット: A 許可 / D ブロック / S 後回し / Esc 確認解除"),
    boundaryCaption,
  };

  return (
    <section className="border-border bg-card overflow-hidden rounded-[8px] border">
      <div className="border-border bg-secondary flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <ShieldAlertIcon className="size-4 shrink-0 text-[var(--tone-amber)]" aria-hidden="true" />
          <h2 className="text-sm font-semibold tabular-nums">
            {tr(t, "inbox.title", "承認キュー（{count}件）", { count: pending.length })}
          </h2>
        </div>
        <p className="text-muted-foreground text-xs">
          {tr(t, "inbox.hint", "対象とコマンドを確認して、許可またはブロックしてください")}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div
          role="listbox"
          aria-label={tr(t, "inbox.queueAria", "対応待ちの承認キュー")}
          className="border-border bg-card max-h-[540px] [scrollbar-gutter:stable] overflow-y-auto border-b lg:border-r lg:border-b-0"
        >
          {orderedPending.map((row, index) => {
            const selected = row.id === activeRow.id;
            const rowSource = approvalSource(row) as DecisionSourceKind;
            const rowRisk = isHighRiskApproval(row) ? "high" : undefined;
            return (
              <DecisionInboxRow
                key={row.id}
                id={row.id}
                toolName={row.tool_name}
                targetSummary={targetSummaryOf(row, t)}
                agentName={row.agent_name || row.conv_agent_key || t("agentFallback")}
                status={row.status}
                risk={rowRisk}
                decisionSource={rowSource}
                timestamp={fmtTime(row.created_at)}
                selected={selected}
                tabIndex={selected ? 0 : -1}
                onSelect={() => selectRow(row.id)}
                onKeyDown={(e) => handleRowKeyDown(index, e)}
                buttonRef={(el) => {
                  rowRefs.current.set(row.id, el);
                }}
                labels={rowLabels}
              />
            );
          })}
        </div>

        <div className="bg-card min-w-0 p-3 sm:p-4">
          <DecisionInboxCard
            key={activeRow.id}
            id={activeRow.id}
            toolName={activeRow.tool_name}
            targetAsset={targetAsset}
            commandPreview={commandPreview}
            agentName={agentName}
            status={activeRow.status}
            risk={highRisk ? "high" : undefined}
            createdAt={fmtTime(activeRow.created_at)}
            decidedAt={activeRow.decided_at ? fmtTime(activeRow.decided_at) : undefined}
            evidence={evidence}
            inference={inference}
            confirmBeforeApprove={highRisk}
            showReasonInput={false}
            busy={decidingId !== null}
            onApprove={() => decide(activeRow.id, "allowed")}
            onDeny={() => decide(activeRow.id, "denied")}
            onSkip={handleSkip}
            headerExtra={<MatchHeading row={activeRow} />}
            footerExtra={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={isAuditOpen}
                onClick={() => setAuditOpenId((prev) => (prev === activeRow.id ? null : activeRow.id))}
              >
                <ChevronDownIcon
                  data-icon="inline-start"
                  className={cn(
                    "transition-transform duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                    isAuditOpen && "rotate-180",
                  )}
                />
                {isAuditOpen
                  ? tr(t, "inbox.hideFullAudit", "監査コンテキストを閉じる")
                  : tr(t, "inbox.viewFullAudit", "監査コンテキストと詳細を見る")}
              </Button>
            }
            labels={cardLabels}
          />
          {isAuditOpen ? (
            <div className="border-border bg-card mt-3 overflow-hidden rounded-[8px] border">
              {renderDetail(activeRow)}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
