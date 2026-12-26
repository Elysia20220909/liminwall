"use client";

import * as React from "react";

import { PanelLeftIcon, PlusIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { byLocale, DATE_LOCALE } from "@/i18n/config";
import { api } from "@/lib/api";
import { getLocalStorageValue, setLocalStorageValue } from "@/lib/local-storage.client";
import type { Agent, ChatAttachment, Conversation, LLMProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  COLLAPSED_AGENTS_KEY,
  CONVERSATION_LIST_PAGE,
  conversationIsPinned,
  groupByAgent,
} from "./_components/chat-composer";
import { ChatView, DraftChat } from "./_components/chat-view";
import { ConversationDeleteDialogs, ConversationRail } from "./_components/conversation-rail";

function parsePositiveIntParam(raw: string | null): number | null {
  const trimmed = raw?.trim() ?? "";
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export default function ChatPage() {
  const t = useTranslations("chat");
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [profiles, setProfiles] = React.useState<LLMProfile[]>([]);
  const [convs, setConvs] = React.useState<Conversation[]>([]);
  const [agentFilter, setAgentFilter] = React.useState<string | null>(null);
  const [selectedId, setSelectedId] = React.useState<number | null>(null);
  const [urlHydrated, setUrlHydrated] = React.useState(false);
  const [sourceRequested, setSourceRequested] = React.useState(false);
  const [convsLoaded, setConvsLoaded] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [mobileListOpen, setMobileListOpen] = React.useState(false);

  const clearApprovalParam = React.useCallback(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("approval")) {
      url.searchParams.delete("approval");
      window.history.replaceState(null, "", url);
    }
    setSourceRequested(false);
  }, []);

  const selectConversation = React.useCallback(
    (id: number | null) => {
      if (id !== selectedId) clearApprovalParam();
      setSelectedId(id);
      setMobileListOpen(false);
    },
    [selectedId, clearApprovalParam],
  );

  const [renamingId, setRenamingId] = React.useState<number | null>(null);
  const [renameText, setRenameText] = React.useState("");
  const [selectedConversationIds, setSelectedConversationIds] = React.useState<Set<number>>(() => new Set());
  const [selectionMode, setSelectionMode] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<Conversation | null>(null);
  const [deletingSingle, setDeletingSingle] = React.useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  const [bulkDeleting, setBulkDeleting] = React.useState(false);
  const [visibleConversationCount, setVisibleConversationCount] = React.useState(CONVERSATION_LIST_PAGE);
  const [collapsedAgents, setCollapsedAgents] = React.useState<Set<string>>(() => new Set());
  const [pendingByConv, setPendingByConv] = React.useState<
    Record<number, { input?: string; attachments?: ChatAttachment[] }>
  >({});

  const conversationListSeq = React.useRef(0);
  const convsLoadedRef = React.useRef<boolean>(false);

  const reloadConvs = React.useCallback(async () => {
    const seq = ++conversationListSeq.current;
    try {
      const items = await api.conversations();
      if (seq === conversationListSeq.current) {
        convsLoadedRef.current = true;
        setConvs(items);
        setConvsLoaded(true);
        setLoadError(null);
      }
    } catch (error) {
      if (seq === conversationListSeq.current && !convsLoadedRef.current) {
        setLoadError((error as Error).message || byLocale("対話一覧を読み込めませんでした"));
      }
    }
  }, []);

  const triggerReloadConvs = React.useCallback(() => {
    void reloadConvs();
  }, [reloadConvs]);

  React.useEffect(() => {
    api
      .agents()
      .then(setAgents)
      .catch(() => {
        // Agent metadata is optional for rendering an existing conversation.
      });
    api
      .llmProfiles()
      .then(setProfiles)
      .catch(() => {
        // The conversation remains usable without profile labels.
      });
  }, []);

  // Poll the conversation list only while the document tab is visible.
  React.useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;

    const clearTimer = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const poll = async () => {
      if (disposed || inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        await reloadConvs();
      } finally {
        inFlight = false;
        if (!disposed && document.visibilityState === "visible") {
          clearTimer();
          timer = setTimeout(() => void poll(), 2000);
        }
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        clearTimer();
        void poll();
      } else {
        clearTimer();
      }
    };

    if (document.visibilityState === "visible") {
      void poll();
    } else {
      void reloadConvs();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      disposed = true;
      conversationListSeq.current++;
      clearTimer();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [reloadConvs]);

  React.useEffect(() => {
    setSelectedConversationIds((current) => {
      if (current.size === 0) return current;
      const live = new Set(convs.map((conversation) => conversation.id));
      const next = new Set([...current].filter((id) => live.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [convs]);

  React.useEffect(() => {
    const raw = getLocalStorageValue(COLLAPSED_AGENTS_KEY);
    if (!raw) return;
    try {
      const keys = JSON.parse(raw);
      if (Array.isArray(keys)) {
        setCollapsedAgents(new Set(keys.filter((key): key is string => typeof key === "string")));
      }
    } catch {
      // Corrupted entry → start with everything expanded.
    }
  }, []);

  const toggleAgentCollapsed = React.useCallback((key: string) => {
    setCollapsedAgents((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      setLocalStorageValue(COLLAPSED_AGENTS_KEY, JSON.stringify([...next]));
      return next;
    });
  }, []);

  // Hydrate URL query state (?c=, ?agent=, ?approval=) once on mount before allowing writes.
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSourceRequested(params.has("approval"));
    const id = parsePositiveIntParam(params.get("c"));
    if (id !== null) setSelectedId(id);
    const agentParam = params.get("agent")?.trim() ?? "";
    if (agentParam) setAgentFilter(agentParam);
    setUrlHydrated(true);
  }, []);

  // Sync selectedId (?c=) and agentFilter (?agent=) back to URL only after initial hydration.
  React.useEffect(() => {
    if (!urlHydrated) return;
    const url = new URL(window.location.href);
    const before = url.toString();
    if (selectedId != null && Number.isInteger(selectedId) && selectedId > 0) {
      url.searchParams.set("c", String(selectedId));
    } else {
      url.searchParams.delete("c");
    }
    if (agentFilter !== null && agentFilter.length > 0) {
      url.searchParams.set("agent", agentFilter);
    } else {
      url.searchParams.delete("agent");
    }
    if (url.toString() !== before) {
      window.history.replaceState(null, "", url);
    }
  }, [urlHydrated, selectedId, agentFilter]);

  const selected = React.useMemo(() => convs.find((c) => c.id === selectedId) ?? null, [convs, selectedId]);
  const agentByKey = React.useMemo(() => new Map(agents.map((agent) => [agent.key, agent])), [agents]);
  const filteredConversations = React.useMemo(
    () => (agentFilter === null ? convs : convs.filter((conversation) => conversation.agent_key === agentFilter)),
    [convs, agentFilter],
  );
  const visibleConversations = React.useMemo(
    () => filteredConversations.slice(0, visibleConversationCount),
    [filteredConversations, visibleConversationCount],
  );
  const pinnedConversations = React.useMemo(
    () => visibleConversations.filter(conversationIsPinned),
    [visibleConversations],
  );
  const agentGroups = React.useMemo(
    () =>
      groupByAgent(
        visibleConversations.filter((c) => !conversationIsPinned(c)),
        agentByKey,
      ),
    [visibleConversations, agentByKey],
  );
  const chatAgents = React.useMemo(() => agents.filter((a) => !a.builtin || a.role === "assistant"), [agents]);
  const agentFilterOptions = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const conversation of convs) {
      counts.set(conversation.agent_key, (counts.get(conversation.agent_key) ?? 0) + 1);
    }
    const keys = new Set([...chatAgents.map((agent) => agent.key), ...counts.keys()]);
    if (agentFilter !== null) keys.add(agentFilter);
    return [...keys]
      .map((key) => ({ key, name: agentByKey.get(key)?.name || key, count: counts.get(key) ?? 0 }))
      .sort((a, b) => a.name.localeCompare(b.name, DATE_LOCALE));
  }, [convs, chatAgents, agentByKey, agentFilter]);

  const conversationCountLabel =
    agentFilter === null
      ? t("totalCount", { count: convs.length })
      : t("filteredCount", { shown: filteredConversations.length, total: convs.length });

  const changeAgentFilter = React.useCallback((key: string | null) => {
    setAgentFilter(key);
    setVisibleConversationCount(CONVERSATION_LIST_PAGE);
    setSelectedConversationIds(new Set());
    setBulkDeleteOpen(false);
    setRenamingId(null);
  }, []);

  const selectedConversationCount = selectedConversationIds.size;
  const allConversationsSelected =
    filteredConversations.length > 0 && selectedConversationCount === filteredConversations.length;
  const someConversationsSelected = selectedConversationCount > 0 && !allConversationsSelected;
  let conversationHeaderChecked: boolean | "indeterminate" = false;
  if (allConversationsSelected) conversationHeaderChecked = true;
  else if (someConversationsSelected) conversationHeaderChecked = "indeterminate";

  const toggleConversationSelected = React.useCallback((id: number, checked: boolean) => {
    setSelectedConversationIds((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  function toggleAllConversations(checked: boolean) {
    setSelectedConversationIds(
      checked ? new Set(filteredConversations.map((conversation) => conversation.id)) : new Set(),
    );
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedConversationIds(new Set());
  }

  const requestDelete = React.useCallback((conversation: Conversation) => {
    setDeleteTarget(conversation);
  }, []);

  async function confirmSingleDelete() {
    if (!deleteTarget || deletingSingle) return;
    const id = deleteTarget.id;
    setDeletingSingle(true);
    try {
      await api.deleteConversation(id);
      setSelectedId((current) => (current === id ? null : current));
      setSelectedConversationIds((current) => {
        if (!current.has(id)) return current;
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      setDeleteTarget(null);
      void reloadConvs();
    } catch (e) {
      toast.error(t("toast.deleteFailed", { msg: (e as Error).message }));
    } finally {
      setDeletingSingle(false);
    }
  }

  async function deleteSelectedConversations() {
    const ids = [...selectedConversationIds];
    if (ids.length === 0 || bulkDeleting) return;
    setBulkDeleting(true);
    const deleted = new Set<number>();
    const failed: { id: number; error: string }[] = [];
    try {
      for (let offset = 0; offset < ids.length; offset += 100) {
        const result = await api.deleteConversations(ids.slice(offset, offset + 100));
        for (const item of result.items) {
          if (item.ok) deleted.add(item.id);
          else failed.push({ id: item.id, error: item.error ?? t("conversationNotFound") });
        }
      }
      if (deleted.has(selectedId ?? -1)) selectConversation(null);
      setSelectedConversationIds((current) => {
        const next = new Set(current);
        for (const id of deleted) next.delete(id);
        return next;
      });
      if (deleted.size > 0) toast.success(t("bulkDeleted", { count: deleted.size }));
      if (failed.length > 0) {
        const details = failed
          .slice(0, 3)
          .map((item) => t("bulkDeleteFailDetail", { id: item.id, error: item.error }))
          .join(", ");
        toast.error(t("bulkDeleteFailed", { count: failed.length, details }) + (failed.length > 3 ? t("andMore") : ""));
      }
      setBulkDeleteOpen(false);
      if (failed.length === 0) setSelectionMode(false);
      void reloadConvs();
    } catch (error) {
      toast.error(t("bulkDeleteError", { msg: (error as Error).message }));
      void reloadConvs();
    } finally {
      setBulkDeleting(false);
    }
  }

  const togglePinned = React.useCallback(
    (conversation: Conversation) => {
      const pinned = conversationIsPinned(conversation);
      void api
        .pinConversation(conversation.id, !pinned)
        .then(() => reloadConvs())
        .catch((e: Error) => {
          toast.error(pinned ? t("toast.unpinFailed", { msg: e.message }) : t("toast.pinFailed", { msg: e.message }));
        });
    },
    [reloadConvs, t],
  );

  const startRename = React.useCallback((c: Conversation) => {
    setRenamingId(c.id);
    setRenameText(c.title || "");
  }, []);

  const commitRename = React.useCallback(
    (id: number, value: string) => {
      const title = value.trim();
      setRenamingId(null);
      if (!title) return;
      void api
        .renameConversation(id, title)
        .then(() => reloadConvs())
        .catch((e: Error) => {
          toast.error(t("toast.renameFailed", { msg: e.message }));
        });
    },
    [reloadConvs, t],
  );
  const cancelRename = React.useCallback(() => setRenamingId(null), []);

  const mobileShowLabel = t.has("mobileListShow") ? t("mobileListShow") : "対話一覧";
  const mobileHideLabel = t.has("mobileListHide") ? t("mobileListHide") : "対話に戻る";
  const mobileTitle = selected ? selected.title || t("untitledConversation") : t("newConversation");

  let mainPane: React.ReactNode;
  if (selected) {
    mainPane = (
      <ChatView
        key={selected.id}
        conv={selected}
        agents={agents}
        profiles={profiles}
        initial={pendingByConv[selected.id]}
        onTitleMaybeChanged={triggerReloadConvs}
        onConvUpdated={triggerReloadConvs}
      />
    );
  } else if (sourceRequested) {
    mainPane = (
      <div role="status" className="text-muted-foreground p-6 text-sm">
        {convsLoaded ? t("deletedConversation") : t("loadingConversation")}
      </div>
    );
  } else {
    mainPane = (
      <DraftChat
        agents={chatAgents}
        profiles={profiles}
        onStarted={(c, pending) => {
          clearApprovalParam();
          if (agentFilter !== null && agentFilter !== c.agent_key) changeAgentFilter(null);
          if (pending) setPendingByConv((p) => ({ ...p, [c.id]: pending }));
          setConvs((prev) => {
            if (prev.some((item) => item.id === c.id)) return prev;
            const firstUnpinned = prev.findIndex((item) => !conversationIsPinned(item));
            const insertAt = firstUnpinned < 0 ? prev.length : firstUnpinned;
            return [...prev.slice(0, insertAt), c, ...prev.slice(insertAt)];
          });
          setSelectedId(c.id);
          setMobileListOpen(false);
          void reloadConvs();
        }}
      />
    );
  }

  return (
    <div
      data-content-padding="false"
      className="flex h-[calc(100svh-3rem)] min-w-0 flex-col gap-2 overflow-hidden p-2.5 sm:p-4 md:h-[calc(100svh-4rem)] md:gap-0 md:p-6"
    >
      <div className="bg-card border-border flex shrink-0 items-center gap-2 rounded-[8px] border px-2.5 py-1.5 md:hidden">
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-expanded={mobileListOpen}
          aria-controls="chat-conversation-rail"
          onClick={() => setMobileListOpen((open) => !open)}
        >
          {mobileListOpen ? (
            <XIcon data-icon="inline-start" aria-hidden="true" />
          ) : (
            <PanelLeftIcon data-icon="inline-start" aria-hidden="true" />
          )}
          {mobileListOpen ? mobileHideLabel : mobileShowLabel}
          <span className="text-muted-foreground font-mono text-[11px] tabular-nums">({convs.length})</span>
        </Button>
        <span className="text-foreground min-w-0 flex-1 truncate text-xs font-medium">{mobileTitle}</span>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label={t("newConversation")}
          title={t("newConversation")}
          onClick={() => selectConversation(null)}
        >
          <PlusIcon aria-hidden="true" />
        </Button>
      </div>

      <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] gap-3 md:grid-cols-[18rem_minmax(0,1fr)] md:gap-4">
        <ConversationRail
          mobileListOpen={mobileListOpen}
          convs={convs}
          loadError={loadError}
          onRetryLoad={triggerReloadConvs}
          agentFilter={agentFilter}
          onChangeAgentFilter={changeAgentFilter}
          agentFilterOptions={agentFilterOptions}
          filteredCount={filteredConversations.length}
          visibleCount={visibleConversationCount}
          onLoadMore={() => setVisibleConversationCount((count) => count + CONVERSATION_LIST_PAGE)}
          conversationCountLabel={conversationCountLabel}
          selectionMode={selectionMode}
          onEnterSelectionMode={() => setSelectionMode(true)}
          onExitSelectionMode={exitSelectionMode}
          selectedConversationIds={selectedConversationIds}
          conversationHeaderChecked={conversationHeaderChecked}
          onToggleAllConversations={toggleAllConversations}
          onToggleConversationSelected={toggleConversationSelected}
          onOpenBulkDelete={() => setBulkDeleteOpen(true)}
          bulkDeleting={bulkDeleting}
          pinnedConversations={pinnedConversations}
          agentGroups={agentGroups}
          collapsedAgents={collapsedAgents}
          onToggleAgentCollapsed={toggleAgentCollapsed}
          agentByKey={agentByKey}
          selectedId={selectedId}
          renamingId={renamingId}
          renameText={renameText}
          onSelectConversation={selectConversation}
          onStartRename={startRename}
          onRenameText={setRenameText}
          onCommitRename={commitRename}
          onCancelRename={cancelRename}
          onTogglePinned={togglePinned}
          onRequestDelete={requestDelete}
        />

        <div
          className={cn(
            "bg-card min-h-0 min-w-0 flex-col overflow-hidden rounded-[8px] border",
            mobileListOpen ? "hidden md:flex" : "flex",
          )}
        >
          {mainPane}
        </div>
      </div>

      <ConversationDeleteDialogs
        deleteTarget={deleteTarget}
        deletingSingle={deletingSingle}
        onCloseSingle={() => setDeleteTarget(null)}
        onConfirmSingle={() => void confirmSingleDelete()}
        bulkDeleteOpen={bulkDeleteOpen}
        bulkDeleting={bulkDeleting}
        selectedCount={selectedConversationCount}
        onBulkOpenChange={setBulkDeleteOpen}
        onConfirmBulk={() => void deleteSelectedConversations()}
      />
    </div>
  );
}
