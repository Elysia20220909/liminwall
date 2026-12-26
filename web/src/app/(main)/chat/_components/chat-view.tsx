"use client";

import * as React from "react";

import { AlertCircleIcon, Bot, Loader2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { ApprovalExecutionFocus, useApprovalFocus, useApprovalHistory } from "@/components/approval-execution-focus";
import { SideQuestionButton, SideQuestionWorkspace } from "@/components/side-question-workspace";
import { TodoPopover } from "@/components/todo-popover";
import { Transcript } from "@/components/transcript";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSideQuestions } from "@/hooks/use-side-questions";
import { byLocale } from "@/i18n/config";
import { mergeActivities } from "@/lib/activity-merge";
import { api } from "@/lib/api";
import { fmtTokens } from "@/lib/format";
import type { Activity, Agent, ChatAttachment, Conversation, LLMProfile } from "@/lib/types";

import { Composer, HISTORY_PAGE, LiveBadge, LLMProfileRow } from "./chat-composer";

export function DraftChat({
  agents,
  profiles,
  onStarted,
}: {
  agents: Agent[];
  profiles: LLMProfile[];
  onStarted: (c: Conversation, pending?: { input?: string; attachments?: ChatAttachment[] }) => void;
}) {
  const t = useTranslations("chat");
  const [agentKey, setAgentKey] = React.useState("");
  const [llmProfileId, setLlmProfileId] = React.useState<number | null>(null);
  const [input, setInput] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);

  React.useEffect(() => {
    if (!agentKey && agents.some((a) => a.key === "auto")) setAgentKey("auto");
  }, [agentKey, agents]);

  const agent = agents.find((a) => a.key === agentKey);

  async function send() {
    const msg = input.trim();
    if (!msg || !agentKey || sending) return;
    setSending(true);
    let created: Conversation | null = null;
    try {
      created = await api.createConversation(agentKey, "", llmProfileId);
      await api.sendConversationMessage(created.id, msg);
      onStarted(created);
    } catch (e) {
      toast.error(t("toast.sendFailed", { msg: (e as Error).message }));
      if (created) {
        try {
          await api.deleteConversation(created.id);
        } catch {
          // If cleanup fails, hand off the created conversation with the unsent text so it is not orphaned.
          onStarted(created, { input: msg });
          return;
        }
      }
      setSending(false);
    }
  }

  async function pickFiles(files: File[]) {
    if (files.length === 0 || !agentKey || uploading || sending) return;
    setUploading(true);
    let created: Conversation | null = null;
    try {
      created = await api.createConversation(agentKey, "", llmProfileId);
      const r = await api.chatUpload("session", `conv-${created.id}`, files);
      onStarted(created, { input, attachments: r.attachments });
    } catch (e) {
      toast.error(t("toast.uploadFailed", { msg: (e as Error).message }));
      if (created) {
        try {
          await api.deleteConversation(created.id);
        } catch {
          onStarted(created, { input });
          return;
        }
      }
      setUploading(false);
    }
  }

  const agentPicker = (
    <Select value={agentKey} onValueChange={setAgentKey}>
      <SelectTrigger className="w-full sm:w-48">
        <SelectValue placeholder={t("agentPicker.placeholder")} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {agents.map((a) => (
            <SelectItem key={a.key} value={a.key}>
              <span className="flex items-center gap-2">
                <Bot className="size-3.5" aria-hidden="true" />
                {a.name}
                {!a.builtin ? (
                  <Badge variant="outline" className="px-1 py-0 text-[9px]">
                    {t("custom")}
                  </Badge>
                ) : null}
              </span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
        <div className="border-border bg-secondary flex size-12 items-center justify-center rounded-full border">
          <Bot className="text-primary size-6" aria-hidden="true" />
        </div>
        <div className="text-sm font-medium [overflow-wrap:anywhere]">
          {t("emptyStart", { agent: agent?.name ?? byLocale("エージェント") })}
        </div>
        {agent?.description ? (
          <p className="text-muted-foreground max-w-md text-xs [overflow-wrap:anywhere]">{agent.description}</p>
        ) : null}
      </div>

      <Composer
        value={input}
        onChange={setInput}
        onSend={() => void send()}
        disabled={sending || uploading || !agentKey}
        placeholder={t("composer.placeholder")}
        leftSlot={agentPicker}
        onPickFiles={(files) => void pickFiles(files)}
        uploading={uploading}
      />
      <LLMProfileRow
        profiles={profiles}
        selected={llmProfileId}
        onChange={setLlmProfileId}
        disabled={sending || uploading}
      />
    </>
  );
}

// ChatView is the right pane for one conversation: header with agent, live badge,
// token meta, scroll-stick transcript (chat mode), and composer.
export function ChatView({
  conv,
  agents,
  profiles,
  initial,
  onTitleMaybeChanged,
  onConvUpdated,
}: {
  conv: Conversation;
  agents: Agent[];
  profiles: LLMProfile[];
  initial?: { input?: string; attachments?: ChatAttachment[] };
  onTitleMaybeChanged: () => void;
  onConvUpdated: () => void;
}) {
  const t = useTranslations("chat");
  const approvalFocus = useApprovalFocus({ conversationId: conv.id });
  const [messages, setMessages] = React.useState<Activity[]>([]);
  const [running, setRunning] = React.useState(false);
  const [input, setInput] = React.useState(initial?.input ?? "");
  const [sending, setSending] = React.useState(false);
  const [stopping, setStopping] = React.useState(false);
  const [attachments, setAttachments] = React.useState<ChatAttachment[]>(initial?.attachments ?? []);
  const [uploading, setUploading] = React.useState(false);
  const cursorRef = React.useRef(0);
  const earliestRef = React.useRef(0);
  const hasMoreRef = React.useRef<boolean>(false);
  const loadingMoreRef = React.useRef<boolean>(false);
  const [historyLoaded, setHistoryLoaded] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [historyRevision, setHistoryRevision] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const agent = agents.find((a) => a.key === conv.agent_key);
  const currentProfileId = conv.llm_profile_id ?? null;
  const side = useSideQuestions(`/api/conversations/${conv.id}`);

  async function changeProfile(id: number | null) {
    try {
      await api.updateConversationProfile(conv.id, id);
      onConvUpdated();
    } catch (e) {
      toast.error(t("toast.switchLlmFailed", { msg: (e as Error).message }));
    }
  }

  const fetchDetail = React.useCallback((seq: number) => api.conversationMsgDetail(conv.id, seq), [conv.id]);

  const latestTodoSeq = React.useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const a = messages[i];
      if (a.kind === "tool_use" && a.tool === "TodoWrite") return a.seq;
    }
    return null;
  }, [messages]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: historyRevision intentionally triggers explicit reload after error.
  React.useEffect(() => {
    cursorRef.current = 0;
    earliestRef.current = 0;
    hasMoreRef.current = false;
    setHasMore(false);
    setMessages([]);
    setHistoryLoaded(false);
    setLoadError(null);
    setRunning(false);
    let live = true;
    api
      .conversationHistory(conv.id, 0, HISTORY_PAGE)
      .then((r) => {
        if (!live) return;
        setMessages((current) => mergeActivities(r.items, current));
        cursorRef.current = Math.max(cursorRef.current, r.cursor);
        earliestRef.current = r.items.length ? r.items[0].seq : 0;
        hasMoreRef.current = r.hasMore;
        setHasMore(r.hasMore);
        setRunning((current) => current || r.running);
        setLoadError(null);
        setHistoryLoaded(true);
      })
      .catch((error: Error) => {
        if (!live) return;
        setLoadError(error.message || byLocale("対話履歴を読み込めませんでした"));
        setHistoryLoaded(true);
      });
    return () => {
      live = false;
    };
  }, [conv.id, historyRevision]);

  React.useEffect(() => {
    if (conv.running) setRunning(true);
  }, [conv.running]);

  React.useEffect(() => {
    if (!running) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      let keepPolling = true;
      try {
        const r = await api.conversationMessages(conv.id, cursorRef.current);
        if (!live) return;
        if (r.items.length) {
          setMessages((prev) => mergeActivities(prev, r.items));
          setLoadError(null);
        }
        cursorRef.current = Math.max(cursorRef.current, r.cursor);
        keepPolling = r.running;
        setRunning(r.running);
        if (!r.running) onTitleMaybeChanged();
      } catch {
        // Transient poll failure; retry on the next interval.
      } finally {
        if (live && keepPolling) timer = setTimeout(() => void tick(), 1000);
      }
    };
    void tick();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [running, conv.id, onTitleMaybeChanged]);

  const loadFocusPage = React.useCallback(
    (before: number) => api.conversationHistory(conv.id, before, HISTORY_PAGE),
    [conv.id],
  );
  const mergeFocusPage = React.useCallback((page: { items: Activity[]; hasMore: boolean }) => {
    setMessages((prev) => mergeActivities(page.items, prev));
    earliestRef.current = page.items[0]?.seq ?? earliestRef.current;
    hasMoreRef.current = page.hasMore;
    setHasMore(page.hasMore);
  }, []);
  const focusHistory = useApprovalHistory(
    approvalFocus.state?.source,
    historyLoaded,
    messages,
    loadFocusPage,
    mergeFocusPage,
  );

  // ---- transcript auto-scroll ----
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const atBottomRef = React.useRef<boolean>(true);
  const viewport = React.useCallback(
    () => (contentRef.current?.closest('[data-slot="scroll-area-viewport"]') as HTMLElement | null) ?? null,
    [],
  );

  const loadEarlier = React.useCallback(async () => {
    if (loadingMoreRef.current || !hasMoreRef.current) return;
    const vp = viewport();
    if (!vp) return;
    loadingMoreRef.current = true;
    const prevH = vp.scrollHeight;
    const prevTop = vp.scrollTop;
    try {
      const r = await api.conversationHistory(conv.id, earliestRef.current, HISTORY_PAGE);
      if (r.items.length) {
        setMessages((prev) => mergeActivities(r.items, prev));
        earliestRef.current = r.items[0].seq;
      }
      hasMoreRef.current = r.hasMore;
      setHasMore(r.hasMore);
      requestAnimationFrame(() => {
        const v = viewport();
        if (v) v.scrollTop = prevTop + (v.scrollHeight - prevH);
      });
    } catch {
      // Transient failure; a subsequent scroll retries.
    } finally {
      loadingMoreRef.current = false;
    }
  }, [conv.id, viewport]);

  React.useEffect(() => {
    const vp = viewport();
    if (!vp) return;
    const onScroll = () => {
      if (approvalFocus.state && !focusHistory.ready) return;
      atBottomRef.current = vp.scrollTop + vp.clientHeight >= vp.scrollHeight - 60;
      if (vp.scrollTop <= 80) void loadEarlier();
    };
    vp.addEventListener("scroll", onScroll, { passive: true });
    return () => vp.removeEventListener("scroll", onScroll);
  }, [viewport, loadEarlier, approvalFocus.state, focusHistory.ready]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: changing conversations intentionally resets scroll to bottom.
  React.useLayoutEffect(() => {
    const vp = viewport();
    if (vp) {
      vp.scrollTop = vp.scrollHeight;
      atBottomRef.current = true;
    }
  }, [conv.id, viewport]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: message and running changes intentionally anchor to bottom.
  React.useLayoutEffect(() => {
    if (approvalFocus.state || !atBottomRef.current) return;
    const vp = viewport();
    if (vp) vp.scrollTop = vp.scrollHeight;
  }, [messages, running, viewport, approvalFocus.state]);

  const tokenTotal = React.useMemo(() => {
    let i = 0;
    let o = 0;
    let cr = 0;
    let li = 0;
    let lo = 0;
    let lcr = 0;
    let turns = 0;
    for (const a of messages) {
      if (a.kind === "result") {
        i += a.input_tokens ?? 0;
        o += a.output_tokens ?? 0;
        cr += a.cache_read_tokens ?? 0;
        li = 0;
        lo = 0;
        lcr = 0;
      } else if (a.kind === "usage") {
        turns += 1;
        li = a.input_tokens ?? 0;
        lo = a.output_tokens ?? 0;
        lcr = a.cache_read_tokens ?? 0;
      }
    }
    const I = i + li;
    const O = o + lo;
    const CR = cr + lcr;
    return { i: I, o: O, cr: CR, turns, any: I + O + CR > 0 };
  }, [messages]);

  async function pickFiles(files: File[]) {
    if (files.length === 0) return;
    setUploading(true);
    try {
      const r = await api.chatUpload("session", `conv-${conv.id}`, files);
      setAttachments((prev) => [...prev, ...r.attachments]);
    } catch (e) {
      toast.error(t("toast.uploadFailed", { msg: (e as Error).message }));
    } finally {
      setUploading(false);
    }
  }

  async function send() {
    const msg = input.trim();
    const atts = attachments;
    if (side.handleCommand(msg, () => setInput(""))) return;
    if ((!msg && atts.length === 0) || sending || running) return;
    setSending(true);
    setInput("");
    setAttachments([]);
    try {
      await api.sendConversationMessage(conv.id, msg, atts.length ? atts : undefined);
      setLoadError(null);
      setRunning(true);
    } catch (e) {
      toast.error(t("toast.sendFailed", { msg: (e as Error).message }));
      setInput(msg);
      setAttachments(atts);
    } finally {
      setSending(false);
    }
  }

  async function stop() {
    if (stopping) return;
    setStopping(true);
    try {
      await api.stopConversation(conv.id);
    } catch (e) {
      toast.error(t("toast.stopFailed", { msg: (e as Error).message }));
    } finally {
      setStopping(false);
    }
  }

  const tokensTooltip = t.has("tokensTooltip") ? t("tokensTooltip") : "入力 / キャッシュ読み取り / 出力トークン";
  const tokensShort = t.has("tokensShort")
    ? t("tokensShort", {
        input: fmtTokens(tokenTotal.i),
        cache: fmtTokens(tokenTotal.cr),
        output: fmtTokens(tokenTotal.o),
      })
    : `入 ${fmtTokens(tokenTotal.i)} · 緩 ${fmtTokens(tokenTotal.cr)} · 出 ${fmtTokens(tokenTotal.o)}`;
  const tokensLong = t.has("tokensLong")
    ? t("tokensLong", {
        input: fmtTokens(tokenTotal.i),
        cache: fmtTokens(tokenTotal.cr),
        output: fmtTokens(tokenTotal.o),
      })
    : `入力 ${fmtTokens(tokenTotal.i)} · キャッシュ ${fmtTokens(tokenTotal.cr)} · 出力 ${fmtTokens(tokenTotal.o)}`;
  const retryLabel = t.has("retry") ? t("retry") : "再試行";
  const loadingHistoryLabel = t.has("loadingHistory") ? t("loadingHistory") : "対話履歴を読み込み中…";

  let transcriptBody: React.ReactNode;
  if (loadError && messages.length === 0) {
    transcriptBody = (
      <div
        role="alert"
        className="border-border bg-card my-4 flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-l-2 border-l-[var(--tone-red)] px-3 py-2.5 text-xs"
      >
        <div className="flex min-w-0 items-center gap-2 text-[var(--tone-red)]">
          <AlertCircleIcon className="size-4 shrink-0" aria-hidden="true" />
          <span className="[overflow-wrap:anywhere]">
            {t.has("historyLoadError") ? t("historyLoadError", { msg: loadError }) : loadError}
          </span>
        </div>
        <Button variant="outline" size="sm" onClick={() => setHistoryRevision((v) => v + 1)}>
          {retryLabel}
        </Button>
      </div>
    );
  } else if (!historyLoaded && messages.length === 0 && !running) {
    transcriptBody = (
      <div role="status" className="text-muted-foreground flex items-center justify-center gap-2 py-10 text-xs">
        <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />
        <span>{loadingHistoryLabel}</span>
      </div>
    );
  } else if (messages.length === 0 && !running) {
    transcriptBody = (
      <div className="text-muted-foreground py-10 text-center text-sm [overflow-wrap:anywhere]">
        {t("emptyStart", { agent: agent?.name ?? conv.agent_key })}
      </div>
    );
  } else {
    transcriptBody = (
      <>
        {hasMore ? (
          <div className="text-muted-foreground pb-2 text-center text-[11px]">{t("loadEarlierHint")}</div>
        ) : null}
        <Transcript
          activity={messages}
          live={running}
          chat
          fetchDetail={fetchDetail}
          focusedSeq={focusHistory.ready ? approvalFocus.state?.source?.seq : undefined}
        />
      </>
    );
  }

  return (
    <SideQuestionWorkspace side={side} label={agent?.name ?? conv.agent_key} composerLayout="inline">
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-b px-3 py-2 sm:px-4 sm:py-2.5">
        <Bot className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
        <span className="max-w-48 min-w-0 truncate text-sm font-medium">{agent?.name ?? conv.agent_key}</span>
        <span className="text-muted-foreground hidden shrink-0 font-mono text-xs sm:inline">{conv.agent_key}</span>
        {agent && !agent.builtin ? (
          <Badge variant="outline" className="shrink-0 px-1.5 py-0 text-[10px]">
            {t("custom")}
          </Badge>
        ) : null}
        {agent?.description ? (
          <span className="text-muted-foreground hidden min-w-0 truncate text-xs md:inline">{agent.description}</span>
        ) : null}
        {running ? <LiveBadge /> : null}
        <SideQuestionButton side={side} />
        <div className="text-muted-foreground ml-auto flex max-w-full min-w-0 items-center justify-end gap-x-2.5 gap-y-1 font-mono text-xs tabular-nums">
          {tokenTotal.turns > 0 ? (
            <span title={t("turnsTooltip")} className="shrink-0 tabular-nums">
              {t("turnsCount", { turns: tokenTotal.turns })}
            </span>
          ) : null}
          {tokenTotal.any ? (
            <span title={tokensTooltip} className="min-w-0 truncate tabular-nums">
              <span className="sm:hidden">{tokensShort}</span>
              <span className="hidden sm:inline">{tokensLong}</span>
            </span>
          ) : null}
        </div>
      </div>

      <ApprovalExecutionFocus focus={approvalFocus} history={focusHistory} />

      <ScrollArea type="auto" className="min-h-0 min-w-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
        <div className="max-w-full min-w-0 px-3 py-3 sm:px-4" ref={contentRef}>
          {transcriptBody}
        </div>
      </ScrollArea>

      <Composer
        value={input}
        onChange={setInput}
        onSend={() => void send()}
        disabled={running || sending}
        allowBtw
        placeholder={running ? t("composer.placeholderRunning") : t("composer.placeholder")}
        running={running}
        onStop={() => void stop()}
        stopDisabled={stopping}
        attachments={attachments}
        onPickFiles={(files) => void pickFiles(files)}
        onRemoveAttachment={(path) => setAttachments((p) => p.filter((x) => x.path !== path))}
        uploading={uploading}
      />
      <LLMProfileRow
        profiles={profiles}
        selected={currentProfileId}
        onChange={(id) => void changeProfile(id)}
        disabled={running || sending}
        rightSlot={<TodoPopover seq={latestTodoSeq} fetchDetail={fetchDetail} />}
      />
    </SideQuestionWorkspace>
  );
}
