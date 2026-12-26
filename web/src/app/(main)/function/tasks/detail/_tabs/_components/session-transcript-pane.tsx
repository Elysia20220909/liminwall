"use client";

import type * as React from "react";

import {
  ArrowUpIcon,
  CircleXIcon,
  ClockIcon,
  Loader2Icon,
  PaperclipIcon,
  SquareIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { ApprovalExecutionFocus, type useApprovalFocus, type useApprovalHistory } from "@/components/approval-execution-focus";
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
import type {
  Activity,
  ChatAttachment,
  IntentAsset,
  Session,
  TaskLLMResolution,
  TokenTotal,
} from "@/lib/types";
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
  setActiveId: React.Dispatch<React.SetStateAction<string>>;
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
  return (
        <SideQuestionWorkspace
          side={side}
          label={active.role === "worker" ? `Worker #${active.intent_id} · ${activeDisplayTitle}` : activeDisplayTitle}
        >
          <div className="flex min-h-0 flex-1 min-w-0 flex-col overflow-hidden rounded-lg border bg-card">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-2 sm:px-4 sm:py-2.5">
              {(() => {
                const isWorker = active.role === "worker";
                const meta = isWorker ? sessionMeta.get(active.id) : undefined;
                // Worker: the intent moved into the transcript as a message, so the
                // header shows a stable generic label (intent JSON stays on hover).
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
              {active.live && (
                <span className="inline-flex items-center gap-1 rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-medium text-blue-600 dark:text-blue-400">
                  <span className="size-1 animate-pulse rounded-full bg-blue-500" />
                  {t("sse.live")}
                </span>
              )}
              {activeState?.hasMore && (
                <span className="text-[10px] text-muted-foreground" title={t("header.olderHistoryTitle")}>
                  {t("header.olderHistoryLabel")}
                </span>
              )}
              <div className="ml-auto flex min-w-0 max-w-full items-center justify-end gap-x-3 gap-y-1 text-xs text-muted-foreground max-sm:w-full max-sm:flex-wrap">
                {tokenTotal.any && (
                  <Tooltip>
                    {/* 手机端用短标签（入/缓/出）：长标签会把这一行撑成两行，进一步压缩记录区。 */}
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
                {runDuration != null && (
                  <span className="inline-flex items-center gap-1" title={t("header.runDurationTitle")}>
                    <ClockIcon className="size-3" />
                    {fmtDuration(runDuration)}
                  </span>
                )}
                {isMain &&
                  (quarantined ? (
                    <span className="text-destructive">{t("header.quarantined")}</span>
                  ) : (
                    <span>{t("header.interactive")}</span>
                  ))}
              </div>
            </div>
            {(() => {
              const dm = active.role === "worker" ? sessionMeta.get(active.id) : undefined;
              if (!dm?.deleted) return null;
              return (
                <div className="flex items-start gap-2 border-b border-destructive/30 bg-destructive/5 px-4 py-2.5 text-xs">
                  <Trash2Icon className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                  <div className="min-w-0">
                    <span className="font-medium text-destructive">{t("deletedNotice.heading")}</span>
                    <span className="text-muted-foreground">{t("deletedNotice.detail")}</span>
                    {dm.deleteReason && (
                      <p className="mt-1 break-words text-foreground">
                        <span className="text-muted-foreground">{t("deletedNotice.reason")}</span>
                        {dm.deleteReason}
                      </p>
                    )}
                  </div>
                </div>
              );
            })()}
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
            {/* Force Radix's internal viewport wrapper (display:table, sizes to content)
            to block so wide/unbreakable steps (long commands, code, URLs) can't blow
            out the width and defeat the truncation below — the transcript wraps to
            the panel instead of overflowing horizontally. */}
            <ScrollArea type="auto" className="min-h-0 min-w-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
              <div className="min-w-0 max-w-full p-4" ref={contentRef}>
                {activeState?.loadingMore && (
                  <div className="flex items-center justify-center gap-2 pb-2 text-xs text-muted-foreground">
                    <Loader2Icon className="size-3.5 animate-spin" />
                    {t("transcript.loadingMore")}
                  </div>
                )}
                {showLoader ? (
                  <div className="flex items-center gap-2 pl-9 text-xs text-muted-foreground">
                    <Loader2Icon className="size-3.5 animate-spin" />
                    {t("transcript.loadingActivity")}
                  </div>
                ) : activeState?.error ? (
                  <div className="flex items-center gap-2 pl-9 text-xs text-red-500">
                    <CircleXIcon className="size-3.5" />
                    {t("transcript.loadError", { error: activeState.error })}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-xs"
                      onClick={() => loadSession(activeKey)}
                    >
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
                  <div className="pl-9 text-xs text-muted-foreground">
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
                        className="flex items-center gap-1.5 rounded-md border bg-muted/50 px-2 py-1 text-xs"
                        title={a.path}
                      >
                        <PaperclipIcon className="size-3 shrink-0 text-primary" />
                        <span className="max-w-[160px] truncate">{a.name}</span>
                        <span className="text-muted-foreground">{fmtBytes(a.size)}</span>
                        <button
                          type="button"
                          className="ml-0.5 text-muted-foreground hover:text-foreground"
                          onClick={() => setAttachments((p) => p.filter((x) => x.path !== a.path))}
                          title={t("composer.attachmentRemove")}
                        >
                          <XIcon className="size-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {quarantined && (
                  <p role="status" className="mb-2 text-xs text-destructive">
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
                    placeholder={
                      quarantined
                        ? t("composer.quarantinedPlaceholder")
                        : mainBusy
                          ? t("composer.mainBusyPlaceholder")
                          : t("composer.mainPlaceholder")
                    }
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
                      {uploading ? <Loader2Icon className="animate-spin" /> : <PaperclipIcon />}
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
                        {stopping ? <Loader2Icon className="animate-spin" /> : <SquareIcon />}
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
                        {sending ? <Loader2Icon className="animate-spin" /> : <ArrowUpIcon />}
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
                        "px-1 text-[10px] tabular-nums text-muted-foreground",
                        workerMessageCharCount(workerMessage) > MAX_WORKER_MESSAGE_CHARS && "text-destructive",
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
                        {controllingIntent === active.intent_id ? (
                          <Loader2Icon className="animate-spin" />
                        ) : (
                          <SquareIcon />
                        )}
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
                          {controllingIntent === active.intent_id ? (
                            <Loader2Icon className="animate-spin" />
                          ) : (
                            t("composer.resumeLabel")
                          )}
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
