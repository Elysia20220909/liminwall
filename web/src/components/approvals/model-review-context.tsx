"use client";

import { ChevronDownIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { InterceptAudit, InterceptReviewInput } from "@/lib/types";

import { CodeBlock, fmtTime, type Translator } from "./approval-primitives";

const CHEVRON_CLS =
  "transition-transform duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-data-[state=open]:rotate-180 motion-reduce:transition-none";

function ReviewBackgroundSection({ input, t }: { input: InterceptReviewInput; t: Translator }) {
  if (input.version >= 2) {
    if (!input.background) {
      return <p className="text-muted-foreground text-xs">{t("review.noBg")}</p>;
    }
    return (
      <div className="flex min-w-0 flex-col gap-2">
        <CodeBlock
          label={input.background.source === "user_message" ? t("review.bgUser") : t("review.bgWorkerLegacy")}
          text={input.background.text}
          truncated={input.background.truncated}
        />
        <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
          {input.background.source === "user_message" ? t("review.bgUserNote") : t("review.bgWorkerNote")}
        </p>
      </div>
    );
  }
  return (
    <>
      {input.turn_input ? (
        <CodeBlock label={t("review.turnInputLegacy")} text={input.turn_input} truncated={input.background_truncated} />
      ) : null}
      {input.task ? (
        <>
          <CodeBlock
            label={t("review.taskDescLegacy")}
            text={input.task.description}
            truncated={input.task.truncated}
          />
          <CodeBlock label={t("review.taskGoalLegacy")} text={input.task.goal} truncated={input.task.truncated} />
          <CodeBlock label={t("review.taskConstraintsLegacy")} text={JSON.stringify(input.task.constraints, null, 2)} />
        </>
      ) : null}
      {input.worker_intent ? (
        <CodeBlock
          label={t("review.workerIntentLegacy")}
          text={input.worker_intent}
          truncated={input.background_truncated}
        />
      ) : null}
    </>
  );
}

export function ModelReviewContext({ input }: { input: InterceptReviewInput }) {
  const t = useTranslations("approval");
  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label={t("review.context")}>
      <div className="flex flex-col gap-1.5">
        <h3 className="text-sm font-medium">{t("review.context")}</h3>
        <p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
          {t("review.snapshotNote")}
          {input.version < 4 ? t("review.legacyInput") : null}
        </p>
      </div>
      <CodeBlock
        label={t("review.currentCall")}
        text={JSON.stringify({ tool_name: input.tool_name, arguments: input.arguments }, null, 2)}
      />
      <ReviewBackgroundSection input={input} t={t} />
      {input.working_directory ? <CodeBlock label={t("review.workingDir")} text={input.working_directory} /> : null}
      {input.version >= 3 ? (
        <p className="text-muted-foreground text-xs">{t("review.noHistory")}</p>
      ) : (
        <div className="flex min-w-0 flex-col gap-3">
          <h4 className="text-muted-foreground text-xs font-medium">{t("review.historyTitleLegacy")}</h4>
          {input.history?.length ? (
            input.history.map((entry) => (
              <div
                key={entry.tool_use_id}
                className="border-border bg-card flex min-w-0 flex-col gap-2 rounded-[8px] border p-3"
              >
                <p className="text-xs font-medium [overflow-wrap:anywhere] break-words">
                  {entry.tool} · {entry.status === "succeeded" ? t("review.histSucceeded") : t("review.histFailed")}
                </p>
                <CodeBlock label={t("review.histArgs")} text={entry.arguments_preview} truncated={entry.truncated} />
                <CodeBlock label={t("review.histResult")} text={entry.result} truncated={entry.truncated} />
              </div>
            ))
          ) : (
            <p className="text-muted-foreground text-xs">{t("review.noPairable")}</p>
          )}
          {input.history_truncated ? (
            <p className="text-muted-foreground text-xs">{t("review.histTruncated")}</p>
          ) : null}
        </div>
      )}

      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="outline" size="sm" className="group self-start">
            <ChevronDownIcon data-icon="inline-start" className={CHEVRON_CLS} />
            {t("review.viewFullJson")}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-3">
          <CodeBlock label={t("review.modelInput")} text={JSON.stringify(input, null, 2)} />
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}

export function AuditConversationFragment({ audit }: { audit: InterceptAudit }) {
  const t = useTranslations("approval");
  if (!audit.user_message && !audit.context?.length) return null;
  const triggerLabel =
    audit.model_input && audit.model_input.version >= 3 ? t("viewAuditFragmentNotSent") : t("viewAuditFragment");
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="sm" className="group">
          <ChevronDownIcon data-icon="inline-start" className={CHEVRON_CLS} />
          {triggerLabel}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">
        <div className="flex min-w-0 flex-col gap-3">
          {audit.user_message ? (
            <CodeBlock label={t("auditCurrentTurn")} text={audit.user_message} truncated={audit.user_truncated} />
          ) : null}
          <section className="flex min-w-0 flex-col gap-3">
            <h3 className="text-muted-foreground text-xs font-medium">{t("visibleContext")}</h3>
            <p className="text-muted-foreground text-xs tabular-nums">
              {t("savedContextNote", { time: fmtTime(audit.captured_at) })}
            </p>
            {audit.context_truncated ? <p className="text-muted-foreground text-xs">{t("contextTruncated")}</p> : null}
            {audit.context?.length ? (
              audit.context.map((entry, index) => (
                <CodeBlock
                  key={`${entry.kind}-${entry.tool_use_id || index}`}
                  label={`${t.has(`context.${entry.kind}`) ? t(`context.${entry.kind}`) : entry.kind}${entry.tool ? ` · ${entry.tool}` : ""}${entry.is_error ? ` · ${t("errorTag")}` : ""}`}
                  text={entry.text}
                  truncated={entry.truncated}
                />
              ))
            ) : (
              <p className="text-muted-foreground text-sm">{t("noRelatedContext")}</p>
            )}
          </section>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function AuditMetadataList({ audit }: { audit: InterceptAudit }) {
  const t = useTranslations("approval");
  return (
    <dl className="border-border grid grid-cols-1 gap-x-4 gap-y-2 border-t pt-3 text-xs sm:grid-cols-[auto_minmax(0,1fr)]">
      <dt className="text-muted-foreground">{t("toolCallId")}</dt>
      <dd className="text-foreground min-w-0 font-mono [overflow-wrap:anywhere] tabular-nums">
        {(audit.tool_use_id ?? "") || t("notRecorded")}
      </dd>
      <dt className="text-muted-foreground">{t("inputDigest")}</dt>
      <dd className="text-foreground min-w-0 font-mono [overflow-wrap:anywhere] tabular-nums">{audit.input_digest}</dd>
      <dt className="text-muted-foreground">{t("configDigest")}</dt>
      <dd className="text-foreground min-w-0 font-mono [overflow-wrap:anywhere] tabular-nums">
        {(audit.config_digest ?? "") || t("notRecorded")}
      </dd>
      {audit.model_input_digest ? (
        <>
          <dt className="text-muted-foreground">{t("modelInputDigest")}</dt>
          <dd className="text-foreground min-w-0 font-mono [overflow-wrap:anywhere] tabular-nums">
            {audit.model_input_digest}
          </dd>
        </>
      ) : null}
      {audit.execution_ended_at ? (
        <>
          <dt className="text-muted-foreground">{t("resultRecordedAt")}</dt>
          <dd className="text-foreground min-w-0 font-mono tabular-nums">{fmtTime(audit.execution_ended_at)}</dd>
        </>
      ) : null}
    </dl>
  );
}
