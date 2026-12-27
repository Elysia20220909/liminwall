"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { useApprovalFocus, useApprovalHistory } from "@/components/approval-execution-focus";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useSideQuestions } from "@/hooks/use-side-questions";
import { mergeBySeq } from "@/lib/activity-merge";
import { api } from "@/lib/api";
import { useChatSendMode } from "@/lib/chat-send-mode";
import type { Activity, ChatAttachment, InterceptApprovalRow, Session, TaskNode } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  buildSessionMeta,
  computeRunDuration,
  computeSessionTokens,
  findLiveMainSeg,
  groupIntentAssets,
  matchPendingForSession,
  resolveFocusSession,
  resolveSessionLLM,
} from "./_components/session-derived";
import { SessionDialogs } from "./_components/session-dialogs";
import {
  emptyState,
  intentToSession,
  keyForSession,
  MAIN_ID,
  MAIN_SESSION,
  MAX_WORKER_MESSAGE_CHARS,
  mainSessionId,
  mainSessionKey,
  newWorkerMessageRequestID,
  PAGE,
  PLANNER_SESSION,
  STREAM_WINDOW_MS,
  SYSTEM_SESSION,
  workerMessageCharCount,
} from "./_components/session-list-item";
import { SessionSidebar } from "./_components/session-sidebar";
import { SessionTranscriptPane } from "./_components/session-transcript-pane";
import { useSessionScroll } from "./_components/use-session-scroll";
import { useSessionStream } from "./_components/use-session-stream";

// quarantined: while a task is quarantined the server refuses every main-agent message
// (RFC 0005, server/server.go:3853), so the composer is disabled with the reason; the transcript stays readable.
const EMPTY_ACTIVITY: Activity[] = [];

export function SessionsTab({
  taskId,
  quarantined = false,
  pendingIntercepts: externalPendingIntercepts,
}: {
  taskId: string;
  quarantined?: boolean;
  pendingIntercepts?: InterceptApprovalRow[];
}) {
  const t = useTranslations("sessions");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const approvalFocus = useApprovalFocus({ taskId });

  const urlSession = searchParams.get("session")?.trim() || null;
  const [selectedSessionId, setSelectedSessionId] = React.useState(() => urlSession ?? MAIN_ID);
  const urlSessionRef = React.useRef<string | null>(urlSession);
  const lastSyncedUrlSessionRef = React.useRef<string | null>(urlSession);
  urlSessionRef.current = urlSession;

  const syncSessionUrl = React.useCallback(
    (nextId: string | null) => {
      const normalized = !nextId || nextId === MAIN_ID ? null : nextId;
      lastSyncedUrlSessionRef.current = normalized;
      const params = new URLSearchParams(searchParams.toString());
      if (!normalized) params.delete("session");
      else params.set("session", normalized);
      const nextQs = params.toString();
      if (nextQs === searchParams.toString()) return;
      router.replace(nextQs ? `${pathname}?${nextQs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // Sync Back/Forward URL changes into local session selection without reverting local clicks.
  React.useEffect(() => {
    if (urlSession === lastSyncedUrlSessionRef.current) return;
    lastSyncedUrlSessionRef.current = urlSession;
    setSelectedSessionId(urlSession ?? MAIN_ID);
  }, [urlSession]);

  // Preserve an explicit ?session= deep link during useSessionStream's initial boot without
  // modifying use-session-stream.ts's gap-free SSE bootstrap.
  const setActiveIdFromStream = React.useCallback<React.Dispatch<React.SetStateAction<string>>>((next) => {
    setSelectedSessionId((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      if (urlSessionRef.current) return urlSessionRef.current;
      return resolved;
    });
  }, []);

  const selectSessionId = React.useCallback(
    (nextId: string) => {
      setSelectedSessionId(nextId);
      syncSessionUrl(nextId);
    },
    [syncSessionUrl],
  );

  const focusSession = React.useMemo(
    () => resolveFocusSession(approvalFocus.state?.source, t),
    [approvalFocus.state?.source, t],
  );
  // Keep a located archived/older session selectable after leaving focus mode.
  const [locatedSession, setLocatedSession] = React.useState<{ taskId: string; session: Session }>();
  React.useEffect(() => {
    if (focusSession) setLocatedSession({ taskId, session: focusSession });
  }, [taskId, focusSession]);
  const retainedSession = locatedSession?.taskId === taskId ? locatedSession.session : undefined;
  const activeId = focusSession?.id ?? selectedSessionId;

  const {
    mainSegs,
    setMainSegs,
    currentSeg,
    setCurrentSeg,
    store,
    setStore,
    patchStore,
    intents,
    intentAssets,
    olderIntents,
    firstIntentsHasMore,
    olderIntentsHasMore,
    hasLoadedOlderIntentsPage,
    loadingOlderIntents,
    mainChatRunning,
    setMainChatRunning,
    sseLive,
    taskTokens,
    sessionTokens,
    llmResolutions,
    pendingIntercepts,
    activeKeyRef,
    atBottomRef,
    chatStatusRequestRef,
    patchIntentState,
    loadSession,
    loadEarlier,
    loadOlderIntents,
  } = useSessionStream(taskId, setActiveIdFromStream, externalPendingIntercepts);

  const [creatingMain, setCreatingMain] = React.useState(false);
  const [confirmNewMain, setConfirmNewMain] = React.useState(false);
  const [listOpen, setListOpen] = React.useState(false);
  const [input, setInput] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const [stopping, setStopping] = React.useState(false);
  const [controllingIntent, setControllingIntent] = React.useState<string | null>(null);
  const [cancelIntent, setCancelIntent] = React.useState<Session | null>(null);
  const [cancelReason, setCancelReason] = React.useState("");
  const [deleteMode, setDeleteMode] = React.useState<"soft" | "hard">("soft");
  const [workerMessage, setWorkerMessage] = React.useState("");
  const [workerMessageRequestId, setWorkerMessageRequestId] = React.useState("");
  const [workerMessageSending, setWorkerMessageSending] = React.useState(false);
  const [attachments, setAttachments] = React.useState<ChatAttachment[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  async function pickFiles(files: FileList | null) {
    if (quarantined || !files || files.length === 0) return;
    setUploading(true);
    try {
      const r = await api.chatUpload("task", taskId, Array.from(files));
      setAttachments((prev) => [...prev, ...r.attachments]);
    } catch (e) {
      toast.error(t("toast.uploadFailed", { msg: (e as Error).message }));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function createMainSession() {
    if (creatingMain) return;
    setCreatingMain(true);
    try {
      const r = await api.newMainSession(taskId);
      setMainSegs((prev) => [{ seq: r.seq, created_at: r.created_at }, ...prev.filter((m) => m.seq !== r.seq)]);
      setCurrentSeg(r.current ?? r.seq);
      setStore((prev) => ({ ...prev, [mainSessionKey(r.seq)]: { ...emptyState(), loaded: true } }));
      selectSessionId(mainSessionId(r.seq));
      setListOpen(false);
      setInput("");
    } catch (e) {
      toast.error(t("toast.createSessionFailed", { msg: (e as Error).message }));
    } finally {
      setCreatingMain(false);
      setConfirmNewMain(false);
    }
  }

  const controlWorker = React.useCallback(
    async (session: Session, action: "pause" | "resume" | "cancel", reason?: string, mode?: "soft" | "hard") => {
      if (!session.intent_id || session.inherited || controllingIntent) return;
      if (action === "cancel" && !reason?.trim()) {
        toast.error(t("toast.reasonRequired"));
        return;
      }
      setControllingIntent(session.intent_id);
      try {
        const res = await api.controlIntent(taskId, session.intent_id, action, reason, mode);
        if (action === "pause") {
          patchIntentState(session.intent_id, "paused");
          toast.success(t("toast.workerPaused", { id: session.intent_id }));
        } else if (action === "resume") {
          patchIntentState(session.intent_id, "open");
          toast.success(t("toast.workerResumed", { id: session.intent_id }));
        } else if (mode === "hard") {
          patchIntentState(session.intent_id);
          const d = res.deleted;
          const extra = d
            ? t("toast.hardDeleteExtra", { intents: d.intents, facts: d.facts, findings: d.findings })
            : "";
          toast.success(t("toast.workerHardDeleted", { id: session.intent_id, extra }));
          setCancelReason("");
        } else {
          patchIntentState(session.intent_id, "deleted");
          toast.success(t("toast.workerSoftDeleted", { id: session.intent_id }));
          setCancelReason("");
        }
      } catch (error) {
        toast.error(t("toast.workerActionFailed", { msg: (error as Error).message }));
      } finally {
        setControllingIntent(null);
        setCancelIntent(null);
      }
    },
    [controllingIntent, patchIntentState, taskId, t],
  );

  const allIntents = React.useMemo(() => {
    const byId = new Map<string, TaskNode>();
    for (const n of olderIntents) byId.set(n.id, n);
    for (const n of intents) byId.set(n.id, n);
    return [...byId.values()].sort((a, b) => Number(b.id) - Number(a.id));
  }, [intents, olderIntents]);

  const intentAssetsByID = React.useMemo(() => groupIntentAssets(intentAssets), [intentAssets]);
  const workerSessions = React.useMemo(() => allIntents.map(intentToSession), [allIntents]);
  const intentsHasMore = hasLoadedOlderIntentsPage ? olderIntentsHasMore : firstIntentsHasMore;
  const sessionMeta = React.useMemo(() => buildSessionMeta(allIntents), [allIntents]);

  const hasPendingForSession = React.useCallback(
    (s: Session) => matchPendingForSession(s, pendingIntercepts),
    [pendingIntercepts],
  );

  const recentLive = React.useCallback(
    (key: string) => {
      const ts = store[key]?.lastTs;
      if (!ts) return false;
      const parsed = Date.parse(ts);
      return parsed > 0 && Date.now() - parsed < STREAM_WINDOW_MS;
    },
    [store],
  );
  const currentMainKey = mainSessionKey(currentSeg);
  const plannerLive = recentLive("plan");

  const liveMainSeg = React.useMemo<number | null>(
    () => findLiveMainSeg(sending, mainChatRunning, mainSegs, store, currentSeg),
    [sending, mainChatRunning, mainSegs, store, currentSeg],
  );

  const mainSessions = React.useMemo<Session[]>(
    () =>
      mainSegs.map((m) => ({
        id: mainSessionId(m.seq),
        role: "mainagent",
        title: t("title.main", { n: m.seq + 1 }),
        status: "running",
        live: m.seq === liveMainSeg,
        last_activity: m.created_at,
        seg: m.seq,
      })),
    [mainSegs, liveMainSeg, t],
  );

  const sessions = React.useMemo(() => {
    const items = [
      ...mainSessions,
      { ...PLANNER_SESSION, title: t("title.planner"), live: plannerLive },
      ...workerSessions,
      { ...SYSTEM_SESSION, title: t("title.system") },
    ];
    const located = focusSession ?? retainedSession;
    if (located && !items.some((s) => s.id === located.id)) items.push(located);
    return items;
  }, [mainSessions, workerSessions, plannerLive, focusSession, retainedSession, t]);

  const grouped = {
    mainagent: sessions.filter((s) => s.role === "mainagent"),
    planner: sessions.filter((s) => s.role === "planner"),
    worker: sessions.filter((s) => s.role === "worker"),
    system: sessions.filter((s) => s.role === "system"),
  };

  const active = sessions.find((s) => s.id === activeId) ?? { ...MAIN_SESSION, title: t("title.main", { n: 1 }) };
  let sideEndpoint: string | null = null;
  if (active.role === "mainagent") {
    sideEndpoint = `/api/tasks/${taskId}/chat`;
  } else if (active.role === "worker" && !active.inherited && active.intent_id) {
    sideEndpoint = `/api/tasks/${taskId}/intents/${active.intent_id}`;
  }
  const side = useSideQuestions(sideEndpoint);

  const isMain = active.role === "mainagent";
  const isPlanner = active.role === "planner";
  const isSystem = active.role === "system";
  const activeKey = keyForSession(active);
  const activeState = store[activeKey];
  const activeItems = activeState?.items ?? EMPTY_ACTIVITY;
  const activeLast = activeItems[activeItems.length - 1];
  const activeSettled =
    Boolean(activeLast) && (activeLast.kind === "result" || (activeLast.kind === "text" && activeLast.is_error));
  const mainBusy = isMain && (sending || (!activeSettled && (mainChatRunning ?? recentLive(activeKey))));
  const activeDisplayTitle =
    (active.role === "worker" ? (sessionMeta.get(active.id)?.title ?? "") : "") || active.title;
  const hiddenUnread = React.useMemo(
    () => Object.entries(store).reduce((sum, [key, s]) => (key === activeKey ? sum : sum + s.unread), 0),
    [store, activeKey],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: cache updates must not reactivate the current session.
  React.useEffect(() => {
    activeKeyRef.current = activeKey;
    const st = store[activeKey];
    if (!st || (!st.loaded && !st.loading)) {
      loadSession(activeKey);
    } else if (st.unread) {
      patchStore(activeKey, (s) => ({ ...s, unread: 0 }));
    }
  }, [activeKey]);

  const focusKey = approvalFocus.state?.source?.session;
  const loadFocusPage = React.useCallback(
    (before: number) => api.activityHistory(taskId, focusKey ?? "main", before, PAGE),
    [taskId, focusKey],
  );
  const mergeFocusPage = React.useCallback(
    (page: { items: Activity[]; hasMore: boolean }) => {
      if (!focusKey) return;
      patchStore(focusKey, (s) => {
        const items = mergeBySeq(page.items, s.items);
        return { ...s, items, hasMore: page.hasMore, earliestSeq: items[0]?.seq ?? s.earliestSeq };
      });
    },
    [focusKey, patchStore],
  );
  const focusHistory = useApprovalHistory(
    approvalFocus.state?.source,
    Boolean(focusKey && store[focusKey]?.loaded),
    focusKey ? (store[focusKey]?.items ?? []) : [],
    loadFocusPage,
    mergeFocusPage,
  );
  React.useEffect(() => {
    if (approvalFocus.state) atBottomRef.current = false;
  }, [approvalFocus.state, atBottomRef]);

  // Keep the synthetic worker intent header (seq: -1) referentially stable across
  // live SSE appends so updateGroupedSteps' isStrictPrefix fast path hits O(k) (#243).
  const isWorker = !isMain && !isPlanner && !isSystem;
  const intentTitle = isWorker ? (sessionMeta.get(active.id)?.title ?? active.title) : "";
  const firstItemWorker = activeItems[0]?.worker;
  const intentMsg = React.useMemo<Activity | null>(() => {
    if (!isWorker) return null;
    return {
      seq: -1,
      worker: firstItemWorker ?? active.id,
      ts: active.last_activity || "",
      kind: "intent",
      summary: intentTitle,
      source_task_id: active.source_task_id,
      inherited: active.inherited,
    };
  }, [
    isWorker,
    firstItemWorker,
    active.id,
    active.last_activity,
    intentTitle,
    active.source_task_id,
    active.inherited,
  ]);

  // No optimistic echo for main-agent or worker turns: backend persists + broadcasts over SSE.
  const activity = React.useMemo(() => {
    if (!intentMsg) return activeItems;
    return [intentMsg, ...activeItems];
  }, [intentMsg, activeItems]);

  const latestTodoSeq = React.useMemo(() => {
    for (let i = activity.length - 1; i >= 0; i--) {
      const a = activity[i];
      if (a.kind === "tool_use" && a.tool === "TodoWrite") return a.seq;
    }
    return null;
  }, [activity]);

  const activeTokens = computeSessionTokens(activeKey, sessionTokens, store);
  const tokenTotal = {
    i: activeTokens.input_tokens,
    o: activeTokens.output_tokens,
    cr: activeTokens.cache_read_tokens,
    any:
      activeTokens.input_tokens +
        activeTokens.output_tokens +
        activeTokens.cache_read_tokens +
        activeTokens.cache_write_tokens >
      0,
  };
  const runDuration = React.useMemo(() => computeRunDuration(activity, active.live), [activity, active.live]);

  const contentRef = useSessionScroll({
    activeId,
    activity,
    activeKeyRef,
    atBottomRef,
    loadEarlier,
    focusActive: Boolean(approvalFocus.state),
    focusReady: focusHistory.ready,
  });

  function stop() {
    if (stopping) return;
    setStopping(true);
    void api.stopChat(taskId).finally(() => setStopping(false));
  }

  function send() {
    if (quarantined) return;
    const text = input.trim();
    const atts = attachments;
    if (side.handleCommand(text, () => setInput(""))) return;
    if ((!text && atts.length === 0) || sending || mainBusy) return;
    setInput("");
    setAttachments([]);
    setSending(true);
    chatStatusRequestRef.current++;
    api
      .chat(text, taskId, atts.length > 0 ? atts : undefined, active.seg ?? 0)
      .then(({ mode }) => {
        chatStatusRequestRef.current++;
        setMainChatRunning(mode === "llm");
      })
      .catch((e) => {
        setInput(text);
        setAttachments(atts);
        toast.error(t("toast.sendFailed", { msg: (e as Error).message || t("toast.retryLater") }));
      })
      .finally(() => setSending(false));
  }

  function sendWorkerChat() {
    if (quarantined) return;
    const intentId = active.intent_id;
    const message = workerMessage.trim();
    if (side.handleCommand(message, () => setWorkerMessage(""))) return;
    if (!intentId || active.inherited || active.status !== "paused" || workerMessageSending || !message) return;
    if (workerMessageCharCount(message) > MAX_WORKER_MESSAGE_CHARS) {
      toast.error(t("toast.messageTooLong", { max: MAX_WORKER_MESSAGE_CHARS }));
      return;
    }
    const requestId = workerMessageRequestId || newWorkerMessageRequestID();
    if (!workerMessageRequestId) setWorkerMessageRequestId(requestId);
    setWorkerMessageSending(true);
    api
      .sendWorkerMessage(taskId, intentId, message, requestId)
      .then((result) => {
        patchIntentState(intentId, result.state);
        setWorkerMessage("");
        setWorkerMessageRequestId("");
        toast.success(t("toast.workerMessageSent", { id: intentId }));
      })
      .catch((error) => {
        toast.error(t("toast.sendFailed", { msg: (error as Error).message || t("toast.retryLater") }));
      })
      .finally(() => setWorkerMessageSending(false));
  }

  const mainLoaded = Boolean(store[currentMainKey]?.loaded);
  const sendMode = useChatSendMode();
  const showLoader = !activeState || (activeState.loading && !activeState.loaded);
  const activeResolution = resolveSessionLLM(active, llmResolutions);
  const activeAssets =
    active.role === "worker" && active.intent_id ? intentAssetsByID.get(active.intent_id) : undefined;

  return (
    <TooltipProvider delayDuration={300}>
      <div
        className={cn(
          "grid h-[calc(100svh-10rem)] min-h-0 grid-cols-1 gap-4",
          listOpen ? "grid-rows-[minmax(0,40svh)_minmax(0,1fr)]" : "grid-rows-[auto_minmax(0,1fr)]",
          "lg:h-[calc(100svh-13rem)] lg:grid-cols-[18rem_1fr] lg:grid-rows-[minmax(0,1fr)]",
        )}
      >
        <SessionSidebar
          listOpen={listOpen}
          setListOpen={setListOpen}
          activeDisplayTitle={activeDisplayTitle}
          hiddenUnread={hiddenUnread}
          sseLive={sseLive}
          taskTokens={taskTokens}
          grouped={grouped}
          creatingMain={creatingMain}
          setConfirmNewMain={setConfirmNewMain}
          sessionMeta={sessionMeta}
          activeId={activeId}
          hasPendingForSession={hasPendingForSession}
          store={store}
          onSelectSession={(s) => {
            approvalFocus.close();
            selectSessionId(s.id);
            setListOpen(false);
            setWorkerMessage("");
            setWorkerMessageRequestId("");
          }}
          controllingIntent={controllingIntent}
          setCancelIntent={setCancelIntent}
          intentsHasMore={intentsHasMore}
          loadOlderIntents={loadOlderIntents}
          loadingOlderIntents={loadingOlderIntents}
          mainLoaded={mainLoaded}
          workerSessionsCount={workerSessions.length}
        />

        <SessionTranscriptPane
          taskId={taskId}
          quarantined={quarantined}
          side={side}
          active={active}
          activeId={activeId}
          setActiveId={selectSessionId}
          activeDisplayTitle={activeDisplayTitle}
          sessionMeta={sessionMeta}
          activeResolution={activeResolution}
          activeAssets={activeAssets}
          activeState={activeState}
          activeKey={activeKey}
          activeTokens={activeTokens}
          tokenTotal={tokenTotal}
          runDuration={runDuration}
          isMain={isMain}
          approvalFocus={approvalFocus}
          focusHistory={focusHistory}
          contentRef={contentRef}
          showLoader={showLoader}
          loadSession={loadSession}
          activity={activity}
          attachments={attachments}
          setAttachments={setAttachments}
          fileInputRef={fileInputRef}
          pickFiles={pickFiles}
          input={input}
          setInput={setInput}
          sending={sending}
          mainBusy={mainBusy}
          sendMode={sendMode}
          send={send}
          uploading={uploading}
          stop={stop}
          stopping={stopping}
          workerMessage={workerMessage}
          setWorkerMessage={setWorkerMessage}
          setWorkerMessageRequestId={setWorkerMessageRequestId}
          sendWorkerChat={sendWorkerChat}
          workerMessageSending={workerMessageSending}
          controlWorker={controlWorker}
          controllingIntent={controllingIntent}
          latestTodoSeq={latestTodoSeq}
        />

        <SessionDialogs
          cancelIntent={cancelIntent}
          setCancelIntent={setCancelIntent}
          cancelReason={cancelReason}
          setCancelReason={setCancelReason}
          deleteMode={deleteMode}
          setDeleteMode={setDeleteMode}
          controllingIntent={controllingIntent}
          controlWorker={controlWorker}
          confirmNewMain={confirmNewMain}
          setConfirmNewMain={setConfirmNewMain}
          creatingMain={creatingMain}
          createMainSession={createMainSession}
        />
      </div>
    </TooltipProvider>
  );
}
