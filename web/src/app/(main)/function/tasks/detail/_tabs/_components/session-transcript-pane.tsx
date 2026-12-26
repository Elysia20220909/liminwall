"use client";

import type * as React from "react";

import { ArrowUpIcon, CircleXIcon, ClockIcon, PaperclipIcon, SquareIcon, Trash2Icon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  ApprovalExecutionFocus,
  type useApprovalFocus,
  type useApprovalHistory,
} from "@/components/approval-execution-focus";
import { type ExecutionLineState, ExecutionStatusLine } from "@/components/instruments";
import { MentionTextarea } from "@/components/mention-textarea";
import { SideQuestionButton, SideQuestionWorkspace } from "@/components/side-question-workspace";
import { TodoPopover } from "@/components/todo-popover";
import { Transcript } from "@/components/transcript";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton } from "@/components/ui/input-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { useSideQuestions } from "@/hooks/use-side-questions";
import { api } from "@/lib/api";
import { type ChatSendMode, shouldSubmitOnKey } from "@/lib/chat-send-mode";
import { isBtwCommand } from "@/lib/side-questions";
import type { Activity, ChatAttachment, IntentAsset, Session, TaskLLMResolution, TokenTotal } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  fmtBytes,
  fmtDuration,
  MAX_WORKER_MESSAGE_CHARS,
  resolutionLabel,
  type SessionState,
  TokenMetrics,
  WorkerAssetBadge,
  workerMessageCharCount,
} from "./session-list-item";
import type { SessionMetaEntry } from "./session-sidebar";

export function SessionTranscriptPane({
  taskId,
  quarantined,
  side,
  active,
  activeId,
  setActiveId,
  activeDisplayTitle,
  sessionMeta,
  activeResolution,
  activeAssets,
  activeState,
  activeKey,
  activeTokens,
  tokenTotal,
  runDuration,
  isMain,
  approvalFocus,
  focusHistory,
  contentRef,
  showLoader,
  loadSession,
  activity,
  attachments,
  setAttachments,
  fileInputRef,
  pickFiles,
  input,
  setInput,
  sending,
  mainBusy,
  sendMode,
  send,
  uploading,
  stop,
  stopping,
  workerMessage,
  setWorkerMessage,
  setWorkerMessageRequestId,
  sendWorkerChat,
  workerMessageSending,
  controlWorker,
  controllingIntent,
  latestTodoSeq,
}: {
  taskId: string;
  quarantined: boolean;
  side: ReturnType<typeof useSideQuestions>;
  active: Session;
  activeId: string;
  setActiveId: (next: string) => void;
  activeDisplayTitle: string;
  sessionMeta: Map<string, SessionMetaEntry>;
  activeResolution: TaskLLMResolution | undefined;
  activeAssets: IntentAsset[] | undefined;
  activeState: SessionState | undefined;
  activeKey: string;
  activeTokens: TokenTotal;
  tokenTotal: { i: number; o: number; cr: number; any: boolean };
  runDuration: number | null;
  isMain: boolean;
  approvalFocus: ReturnType<typeof useApprovalFocus>;
  focusHistory: ReturnType<typeof useApprovalHistory>;
  contentRef: React.RefObject<HTMLDivElement | null>;
  showLoader: boolean;
  loadSession: (key: string) => void;
  activity: Activity[];
  attachments: ChatAttachment[];
  setAttachments: React.Dispatch<React.SetStateAction<ChatAttachment[]>>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  pickFiles: (files: FileList | null) => Promise<void>;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  sending: boolean;
  mainBusy: boolean;
  sendMode: ChatSendMode;
  send: () => void;
  uploading: boolean;
  stop: () => void;
  stopping: boolean;
  workerMessage: string;
  setWorkerMessage: React.Dispatch<React.SetStateAction<string>>;
  setWorkerMessageRequestId: React.Dispatch<React.SetStateAction<string>>;
  sendWorkerChat: () => void;
  workerMessageSending: boolean;
  controlWorker: (
    session: Session,
    action: "pause" | "resume" | "cancel",
    reason?: string,
    mode?: "soft" | "hard",
  ) => Promise<void>;
  controllingIntent: string | null;
  latestTodoSeq: number | null;
}) {
  const t = useTranslations("sessions");

  // Resolve Layer-2 ExecutionStatusLine state when live/stopping/paused/quarantined/error.
  let execLine: {
    state: ExecutionLineState;
    phaseLabel: string;
    detail?: string;
    onStop?: () => void;
    stopLabel?: string;
    stopDisabled?: boolean;
  } | null = null;
  if (isMain && quarantined) {
    execLine = {
      state: "error",
      phaseLabel: t.has("statusLine.quarantined") ? t("statusLine.quarantined") : "隔離中",
      detail: t("header.quarantined"),
    };
  } else if (stopping) {
    execLine = {
      state: "stopping",
      phaseLabel: t.has("statusLine.stopping") ? t("statusLine.stopping") : "停止中",
    };
  } else if (mainBusy || active.live) {
    const canStopMain = isMain && mainBusy;
    const canPauseWorker = active.role === "worker" && !active.inherited && !quarantined && active.status === "running";
    let onStop: (() => void) | undefined;
    if (canStopMain) {
      onStop = stop;
    } else if (canPauseWorker) {
      onStop = () => void controlWorker(active, "pause");
    }
    execLine = {
      state: "active",
      phaseLabel: t.has("statusLine.running") ? t("statusLine.running") : t("sse.live"),
      detail: activeResolution?.available ? resolutionLabel(activeResolution, t("resolution.unnamed")) : undefined,
      onStop,
      stopLabel: canStopMain ? t("composer.stopTitle") : t("composer.pauseTitle"),
      stopDisabled: canStopMain ? stopping : controllingIntent === active.intent_id,
    };
  } else if (active.role === "worker" && active.status === "paused") {
    execLine = {
      state: "waiting",
      phaseLabel: t.has("statusLine.paused") ? t("statusLine.paused") : "一時停止",
    };
  }

  let mainPlaceholder = t("composer.mainPlaceholder");
  if (quarantined) mainPlaceholder = t("composer.quarantinedPlaceholder");
  else if (mainBusy) mainPlaceholder = t("composer.mainBusyPlaceholder");

  const deletedMeta = active.role === "worker" ? sessionMeta.get(active.id) : undefined;
  const showSpecBar =
    tokenTotal.any || runDuration != null || (isMain && !quarantined) || Boolean(activeState?.hasMore);

  return (
    <SideQuestionWorkspace
      side={side}
      label={active.role === "worker" ? `Worker #${active.intent_id} · ${activeDisplayTitle}` : activeDisplayTitle}
    >
      <div className="bg-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[8px] border">
        {/* Layer 1: session identity + contextual controls */}
        <div className="border-border flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b px-3 py-2 sm:px-4 sm:py-2.5">
          {(() => {
            const isWorker = active.role === "worker";
            const meta = isWorker ? sessionMeta.get(active.id) : undefined;
            const title = isWorker ? t("worker.execSession") : active.title;
            const titleEl = <span className="min-w-0 truncate text-sm font-medium">{title}</span>;
            return meta?.json ? (
              <Tooltip>
                <TooltipTrigger asChild>{titleEl}</TooltipTrigger>
                <TooltipContent side="bottom" align="start" className="max-h-80 max-w-sm overflow-auto p-0">
                  <pre className="p-2 text-[10px] leading-relaxed">{JSON.stringify(meta.json, null, 2)}</pre>
                </TooltipContent>
              </Tooltip>
            ) : (
              titleEl
            );
          })()}
          <SideQuestionButton side={side} />
          {activeResolution && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge
                  variant="outline"
                  className="max-w-28 shrink-0 font-normal"
                  aria-label={
                    activeResolution.available
                      ? t("resolution.current", {
                          label: resolutionLabel(activeResolution, t("resolution.unnamed")),
                        })
                      : t("resolution.unavailable")
                  }
                >
                  <span className="truncate">
                    {activeResolution.available
                      ? resolutionLabel(activeResolution, t("resolution.unnamed"))
                      : t("resolution.unavailable")}
                  </span>
                </Badge>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-xs [overflow-wrap:anywhere]">
                {activeResolution.available
                  ? [resolutionLabel(activeResolution, t("resolution.unnamed")), activeResolution.model]
                      .filter(Boolean)
                      .join(" / ")
                  : (activeResolution.reason ?? "") || t("resolution.noConfig")}
              </TooltipContent>
            </Tooltip>
          )}
          {activeAssets && activeAssets.length > 0 && <WorkerAssetBadge assets={activeAssets} />}
          {active.inherited && active.source_task_id && (
            <Badge variant="outline">{t("header.sourceTask", { id: active.source_task_id })}</Badge>
          )}
        </div>

        {/* Layer 2: ExecutionStatusLine + compact telemetry strip */}
        {execLine && (
          <div className="border-border bg-secondary border-b px-3 py-1.5 sm:px-4">
            <ExecutionStatusLine
              compact
              state={execLine.state}
              phaseLabel={execLine.phaseLabel}
              detail={execLine.detail}
              elapsedSec={runDuration != null ? Math.floor(runDuration / 1000) : null}
              onStop={execLine.onStop}
              stopLabel={execLine.stopLabel}
              stopDisabled={execLine.stopDisabled}
            />
          </div>
        )}
        {showSpecBar && (
          <div className="border-border bg-secondary text-muted-foreground flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-3 py-1.5 font-mono text-[11px] tabular-nums sm:px-4">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              {tokenTotal.any && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex min-w-0 items-center">
                      <TokenMetrics
                        input={tokenTotal.i}
                        cache={tokenTotal.cr}
                        output={tokenTotal.o}
                        labels="short"
                        className="sm:hidden"
                      />
                      <TokenMetrics
                        input={tokenTotal.i}
                        cache={tokenTotal.cr}
                        output={tokenTotal.o}
                        labels="long"
                        className="max-sm:hidden"
                      />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {t("tokens.full", {
                      input: activeTokens.input_tokens.toLocaleString(),
                      output: activeTokens.output_tokens.toLocaleString(),
                      cacheRead: activeTokens.cache_read_tokens.toLocaleString(),
                      cacheWrite: activeTokens.cache_write_tokens.toLocaleString(),
                    })}
                  </TooltipContent>
                </Tooltip>
              )}
              {runDuration != null && !execLine && (
                <span className="inline-flex items-center gap-1" title={t("header.runDurationTitle")}>
                  <ClockIcon className="size-3" />
                  {fmtDuration(runDuration)}
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {activeState?.hasMore && (
                <span title={t("header.olderHistoryTitle")}>{t("header.olderHistoryLabel")}</span>
              )}
              {isMain && !quarantined && <span>{t("header.interactive")}</span>}
            </div>
          </div>
        )}

        {deletedMeta?.deleted && (
          <div className="border-border bg-card flex items-start gap-2 border-b border-l-2 border-l-[var(--tone-red)] px-4 py-2.5 text-xs">
            <Trash2Icon className="mt-0.5 size-3.5 shrink-0 text-[var(--tone-red)]" />
            <div className="min-w-0">
              <span className="font-medium text-[var(--tone-red)]">{t("deletedNotice.heading")}</span>
              <span className="text-muted-foreground">{t("deletedNotice.detail")}</span>
              {deletedMeta.deleteReason && (
                <p className="text-foreground mt-1 [overflow-wrap:anywhere]">
                  <span className="text-muted-foreground">{t("deletedNotice.reason")}</span>
                  {deletedMeta.deleteReason}
                </p>
              )}
            </div>
          </div>
        )}
        <ApprovalExecutionFocus
          focus={{
            ...approvalFocus,
            close: () => {
              setActiveId(activeId);
              approvalFocus.close();
            },
          }}
          history={focusHistory}
        />
        <ScrollArea type="auto" className="min-h-0 min-w-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
          <div className="max-w-full min-w-0 p-4" ref={contentRef}>
            {activeState?.loadingMore && (
              <div className="text-muted-foreground flex items-center justify-center gap-2 pb-2 text-xs">
                <Spinner className="size-3.5" />
                {t("transcript.loadingMore")}
              </div>
            )}
            {showLoader ? (
              <div className="text-muted-foreground flex items-center gap-2 pl-9 text-xs">
                <Spinner className="size-3.5" />
                {t("transcript.loadingActivity")}
              </div>
            ) : activeState?.error ? (
              <div className="flex items-center gap-2 pl-9 text-xs text-[var(--tone-red)]">
                <CircleXIcon className="size-3.5 shrink-0" />
                <span className="[overflow-wrap:anywhere]">
                  {t("transcript.loadError", { error: activeState.error })}
                </span>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => loadSession(activeKey)}>
                  {t("transcript.retry")}
                </Button>
              </div>
            ) : activity.length ? (
              <Transcript
                activity={activity}
                live={active.live}
                taskId={taskId}
                chat={isMain}
                focusedSeq={focusHistory.ready ? approvalFocus.state?.source?.seq : undefined}
              />
            ) : (
              <div className="text-muted-foreground pl-9 text-xs">
                {isMain ? t("transcript.emptyMain") : t("transcript.emptyWorker")}
              </div>
            )}
          </div>
        </ScrollArea>
        {isMain ? (
          <div className="border-t p-3">
            {attachments.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {attachments.map((a) => (
                  <div
                    key={a.path}
                    className="bg-secondary flex items-center gap-1.5 rounded-[4px] border px-2 py-1 text-xs"
                    title={a.path}
                  >
                    <PaperclipIcon className="text-primary size-3 shrink-0" />
                    <span className="max-w-[160px] truncate">{a.name}</span>
                    <span className="text-muted-foreground font-mono tabular-nums">{fmtBytes(a.size)}</span>
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground ml-0.5"
                      onClick={() => setAttachments((p) => p.filter((x) => x.path !== a.path))}
                      aria-label={t("composer.attachmentRemove")}
                      title={t("composer.attachmentRemove")}
                    >
                      <XIcon className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {quarantined && (
              <p role="status" className="mb-2 text-xs [overflow-wrap:anywhere] text-[var(--tone-red)]">
                {t("composer.quarantinedNotice")}
              </p>
            )}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => void pickFiles(e.target.files)}
            />
            <InputGroup className="min-h-9 has-disabled:opacity-100">
              <MentionTextarea
                inputGroup
                rows={1}
                aria-label={t("composer.mainAria")}
                placeholder={mainPlaceholder}
                value={input}
                disabled={sending || quarantined}
                onValueChange={setInput}
                onKeyDown={(e) => {
                  if (!shouldSubmitOnKey(e, sendMode)) return;
                  e.preventDefault();
                  send();
                }}
                className="max-h-36 min-h-9 overflow-y-auto"
              />
              <InputGroupAddon align="block-end">
                <InputGroupButton
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={mainBusy || uploading || quarantined}
                  title={t("composer.uploadTitle")}
                  aria-label={t("composer.uploadTitle")}
                >
                  {uploading ? <Spinner /> : <PaperclipIcon />}
                </InputGroupButton>
                {!quarantined && mainBusy && isBtwCommand(input) && (
                  <InputGroupButton size="icon-xs" onClick={send} aria-label={t("composer.sideQuestion")}>
                    <ArrowUpIcon />
                  </InputGroupButton>
                )}
                {mainBusy ? (
                  <InputGroupButton
                    className="ml-auto"
                    size="icon-xs"
                    variant="destructive"
                    onClick={stop}
                    disabled={stopping}
                    title={t("composer.stopTitle")}
                    aria-label={t("composer.stopTitle")}
                  >
                    {stopping ? <Spinner /> : <SquareIcon />}
                  </InputGroupButton>
                ) : (
                  <InputGroupButton
                    className="ml-auto"
                    size="icon-xs"
                    variant="default"
                    onClick={send}
                    disabled={(!input.trim() && attachments.length === 0) || sending || quarantined}
                    title={t("composer.sendTitle")}
                    aria-label={t("composer.sendTitle")}
                  >
                    {sending ? <Spinner /> : <ArrowUpIcon />}
                  </InputGroupButton>
                )}
              </InputGroupAddon>
            </InputGroup>
          </div>
        ) : !quarantined &&
          active.role === "worker" &&
          !active.inherited &&
          (active.status === "running" || active.status === "paused") ? (
          <div className="border-t p-3">
            <InputGroup className="min-h-9 has-disabled:opacity-100">
              <MentionTextarea
                inputGroup
                rows={1}
                aria-label={t("composer.workerAria", { id: active.intent_id ?? "" })}
                placeholder={t("composer.workerPlaceholder", { id: active.intent_id ?? "" })}
                value={workerMessage}
                onValueChange={(value) => {
                  setWorkerMessage(value);
                  setWorkerMessageRequestId("");
                }}
                onKeyDown={(event) => {
                  if (!shouldSubmitOnKey(event, sendMode)) return;
                  event.preventDefault();
                  sendWorkerChat();
                }}
                disabled={workerMessageSending}
                aria-invalid={workerMessageCharCount(workerMessage) > MAX_WORKER_MESSAGE_CHARS}
                className="max-h-36 min-h-9 overflow-y-auto"
              />
              <InputGroupAddon align="block-end">
                <span
                  className={cn(
                    "text-muted-foreground px-1 font-mono text-[10px] tabular-nums",
                    workerMessageCharCount(workerMessage) > MAX_WORKER_MESSAGE_CHARS && "text-[var(--tone-red)]",
                  )}
                >
                  {workerMessageCharCount(workerMessage)}/{MAX_WORKER_MESSAGE_CHARS}
                </span>
                {active.status === "running" && isBtwCommand(workerMessage) && (
                  <InputGroupButton size="icon-xs" onClick={sendWorkerChat} aria-label={t("composer.sideQuestion")}>
                    <ArrowUpIcon />
                  </InputGroupButton>
                )}
                {active.status === "running" ? (
                  <InputGroupButton
                    className="ml-auto"
                    size="icon-xs"
                    variant="destructive"
                    onClick={() => void controlWorker(active, "pause")}
                    disabled={controllingIntent === active.intent_id}
                    title={t("composer.pauseTitle")}
                    aria-label={t("composer.pauseTitle")}
                  >
                    {controllingIntent === active.intent_id ? <Spinner /> : <SquareIcon />}
                  </InputGroupButton>
                ) : (
                  <>
                    <InputGroupButton
                      className="ml-auto"
                      size="xs"
                      variant="ghost"
                      onClick={() => void controlWorker(active, "resume")}
                      disabled={controllingIntent === active.intent_id || workerMessageSending}
                      title={t("composer.resumeTitle")}
                      aria-label={t("composer.resumeAria")}
                    >
                      {controllingIntent === active.intent_id ? <Spinner /> : t("composer.resumeLabel")}
                    </InputGroupButton>
                    <InputGroupButton
                      size="icon-xs"
                      variant="default"
                      onClick={sendWorkerChat}
                      disabled={
                        workerMessageSending ||
                        !workerMessage.trim() ||
                        workerMessageCharCount(workerMessage) > MAX_WORKER_MESSAGE_CHARS
                      }
                      title={t("composer.sendTitle")}
                      aria-label={t("composer.sendTitle")}
                    >
                      {workerMessageSending ? <Spinner /> : <ArrowUpIcon />}
                    </InputGroupButton>
                  </>
                )}
              </InputGroupAddon>
            </InputGroup>
          </div>
        ) : (
          <div className="flex items-center border-t px-4 py-2">
            <TodoPopover
              seq={latestTodoSeq}
              fetchDetail={(seq) => api.activityDetail(seq, taskId).then((r) => r.detail ?? "")}
            />
          </div>
        )}
      </div>
    </SideQuestionWorkspace>
  );
}
