"use client";

import * as React from "react";

import { AlertCircleIcon, Bot, ListChecksIcon, Loader2Icon, PlusIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Agent, Conversation } from "@/lib/types";
import { cn } from "@/lib/utils";

import type { AgentGroup } from "./chat-composer";
import { AgentGroupHeader, ConversationItem } from "./conversation-list-items";

export interface ConversationRailProps {
  mobileListOpen: boolean;
  convs: Conversation[];
  loadError: string | null;
  onRetryLoad: () => void;
  agentFilter: string | null;
  onChangeAgentFilter: (key: string | null) => void;
  agentFilterOptions: { key: string; name: string; count: number }[];
  filteredCount: number;
  visibleCount: number;
  onLoadMore: () => void;
  conversationCountLabel: string;
  selectionMode: boolean;
  onEnterSelectionMode: () => void;
  onExitSelectionMode: () => void;
  selectedConversationIds: Set<number>;
  conversationHeaderChecked: boolean | "indeterminate";
  onToggleAllConversations: (checked: boolean) => void;
  onToggleConversationSelected: (id: number, checked: boolean) => void;
  onOpenBulkDelete: () => void;
  bulkDeleting: boolean;
  pinnedConversations: Conversation[];
  agentGroups: AgentGroup[];
  collapsedAgents: Set<string>;
  onToggleAgentCollapsed: (key: string) => void;
  agentByKey: Map<string, Agent>;
  selectedId: number | null;
  renamingId: number | null;
  renameText: string;
  onSelectConversation: (id: number | null) => void;
  onStartRename: (conversation: Conversation) => void;
  onRenameText: (value: string) => void;
  onCommitRename: (id: number, value: string) => void;
  onCancelRename: () => void;
  onTogglePinned: (conversation: Conversation) => void;
  onRequestDelete: (conversation: Conversation) => void;
}

export function ConversationRail(props: ConversationRailProps) {
  const t = useTranslations("chat");
  const {
    mobileListOpen,
    convs,
    loadError,
    onRetryLoad,
    agentFilter,
    onChangeAgentFilter,
    agentFilterOptions,
    filteredCount,
    visibleCount,
    onLoadMore,
    conversationCountLabel,
    selectionMode,
    onEnterSelectionMode,
    onExitSelectionMode,
    selectedConversationIds,
    conversationHeaderChecked,
    onToggleAllConversations,
    onToggleConversationSelected,
    onOpenBulkDelete,
    bulkDeleting,
    pinnedConversations,
    agentGroups,
    collapsedAgents,
    onToggleAgentCollapsed,
    agentByKey,
    selectedId,
    renamingId,
    renameText,
    onSelectConversation,
    onStartRename,
    onRenameText,
    onCommitRename,
    onCancelRename,
    onTogglePinned,
    onRequestDelete,
  } = props;

  const selectedCount = selectedConversationIds.size;
  const retryLabel = t.has("retry") ? t("retry") : "再試行";

  let selectionBar: React.ReactNode = null;
  if (convs.length > 0 && selectionMode) {
    selectionBar = (
      <div className="flex items-center gap-2 px-1">
        <Checkbox
          checked={conversationHeaderChecked}
          onCheckedChange={(checked) => onToggleAllConversations(checked === true)}
          aria-label={t("selectAllAria")}
          disabled={filteredCount === 0 || bulkDeleting}
        />
        <span className="text-muted-foreground min-w-0 flex-1 text-xs tabular-nums">
          {selectedCount > 0 ? t("selectedCount", { count: selectedCount }) : conversationCountLabel}
        </span>
        {selectedCount > 0 ? (
          <Button size="sm" variant="destructive" disabled={bulkDeleting} onClick={onOpenBulkDelete}>
            <Trash2Icon data-icon="inline-start" aria-hidden="true" />
            {t("item.delete")}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={onExitSelectionMode}>
          {t("done")}
        </Button>
      </div>
    );
  } else if (convs.length > 0) {
    selectionBar = (
      <div className="flex items-center gap-2 px-1">
        <span className="text-muted-foreground min-w-0 flex-1 text-xs tabular-nums">{conversationCountLabel}</span>
        <Button
          size="sm"
          variant="ghost"
          className="text-muted-foreground"
          onClick={onEnterSelectionMode}
          disabled={filteredCount === 0}
        >
          <ListChecksIcon data-icon="inline-start" aria-hidden="true" />
          {t("multiSelect")}
        </Button>
      </div>
    );
  }

  let listStatusNode: React.ReactNode = null;
  if (loadError && convs.length === 0) {
    listStatusNode = (
      <div
        role="alert"
        className="border-border bg-secondary my-2 flex flex-col gap-2 rounded-[6px] border border-l-2 border-l-[var(--tone-red)] p-3 text-xs"
      >
        <div className="flex items-start gap-2 text-[var(--tone-red)]">
          <AlertCircleIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="[overflow-wrap:anywhere]">
            {t.has("loadError") ? t("loadError", { msg: loadError }) : loadError}
          </span>
        </div>
        <Button variant="outline" size="sm" className="self-start" onClick={onRetryLoad}>
          {retryLabel}
        </Button>
      </div>
    );
  } else if (filteredCount === 0) {
    listStatusNode = (
      <p className="text-muted-foreground px-2 py-6 text-center text-xs">
        {agentFilter === null ? t("emptyAll") : t("emptyForAgent")}
      </p>
    );
  }

  return (
    <aside
      id="chat-conversation-rail"
      className={cn(
        "bg-card min-h-0 flex-col overflow-hidden rounded-[8px] border",
        mobileListOpen ? "flex" : "hidden md:flex",
      )}
    >
      <div className="flex flex-col gap-2 border-b p-2">
        <Button size="sm" variant="outline" className="w-full" onClick={() => onSelectConversation(null)}>
          <PlusIcon aria-hidden="true" /> {t("newConversation")}
        </Button>
        <Select
          value={agentFilter === null ? "all" : `agent:${agentFilter}`}
          onValueChange={(value) => onChangeAgentFilter(value === "all" ? null : value.slice(6))}
          disabled={bulkDeleting}
        >
          <SelectTrigger size="sm" className="w-full min-w-0" aria-label={t("filterByAgentAria")}>
            <Bot aria-hidden="true" />
            <SelectValue placeholder={t("allAgents")} />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">{t("allAgents")}</SelectItem>
              {agentFilterOptions.map((agent) => (
                <SelectItem key={agent.key} value={`agent:${agent.key}`}>
                  {t("agentOption", { name: agent.name, count: agent.count })}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        {selectionBar}
      </div>

      <ScrollArea
        key={agentFilter === null ? "all" : `agent:${agentFilter}`}
        type="auto"
        className="min-h-0 min-w-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!"
      >
        <div className="flex min-w-0 flex-col gap-0.5 p-2">
          {listStatusNode}
          {pinnedConversations.map((c) => (
            <ConversationItem
              key={c.id}
              conv={c}
              agent={agentByKey.get(c.agent_key)}
              active={selectedId === c.id}
              renaming={renamingId === c.id}
              renameText={renamingId === c.id ? renameText : ""}
              onSelect={onSelectConversation}
              onStartRename={onStartRename}
              onRenameText={onRenameText}
              onCommitRename={onCommitRename}
              onCancelRename={onCancelRename}
              onTogglePinned={onTogglePinned}
              onRequestDelete={onRequestDelete}
              selectionMode={selectionMode}
              selectedForDelete={selectedConversationIds.has(c.id)}
              onSelectedForDeleteChange={onToggleConversationSelected}
            />
          ))}
          {agentGroups.map((group) => {
            const collapsed = collapsedAgents.has(group.key);
            return (
              <React.Fragment key={group.key}>
                <AgentGroupHeader
                  group={group}
                  collapsed={collapsed}
                  hasActive={group.conversations.some((c) => c.id === selectedId)}
                  onToggle={onToggleAgentCollapsed}
                />
                {!collapsed
                  ? group.conversations.map((c) => (
                      <ConversationItem
                        key={c.id}
                        conv={c}
                        agent={agentByKey.get(c.agent_key)}
                        showAgent={false}
                        active={selectedId === c.id}
                        renaming={renamingId === c.id}
                        renameText={renamingId === c.id ? renameText : ""}
                        onSelect={onSelectConversation}
                        onStartRename={onStartRename}
                        onRenameText={onRenameText}
                        onCommitRename={onCommitRename}
                        onCancelRename={onCancelRename}
                        onTogglePinned={onTogglePinned}
                        onRequestDelete={onRequestDelete}
                        selectionMode={selectionMode}
                        selectedForDelete={selectedConversationIds.has(c.id)}
                        onSelectedForDeleteChange={onToggleConversationSelected}
                      />
                    ))
                  : null}
              </React.Fragment>
            );
          })}
          {visibleCount < filteredCount ? (
            <Button type="button" variant="ghost" size="sm" className="mt-1 w-full" onClick={onLoadMore}>
              {t("loadMore")}
            </Button>
          ) : null}
        </div>
      </ScrollArea>
    </aside>
  );
}

export function ConversationDeleteDialogs({
  deleteTarget,
  deletingSingle,
  onCloseSingle,
  onConfirmSingle,
  bulkDeleteOpen,
  bulkDeleting,
  selectedCount,
  onBulkOpenChange,
  onConfirmBulk,
}: {
  deleteTarget: Conversation | null;
  deletingSingle: boolean;
  onCloseSingle: () => void;
  onConfirmSingle: () => void;
  bulkDeleteOpen: boolean;
  bulkDeleting: boolean;
  selectedCount: number;
  onBulkOpenChange: (open: boolean) => void;
  onConfirmBulk: () => void;
}) {
  const t = useTranslations("chat");
  return (
    <>
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deletingSingle) onCloseSingle();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("item.deleteTitle", { title: deleteTarget?.title || t("untitledConversation") })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("item.deleteDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingSingle}>{t("item.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deletingSingle || !deleteTarget}
              onClick={(event) => {
                event.preventDefault();
                onConfirmSingle();
              }}
            >
              {deletingSingle ? (
                <Loader2Icon data-icon="inline-start" className="animate-spin" aria-hidden="true" />
              ) : null}
              {deletingSingle ? t("deleting") : t("item.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bulkDeleteOpen} onOpenChange={onBulkOpenChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("bulkDeleteTitle", { count: selectedCount })}</AlertDialogTitle>
            <AlertDialogDescription>{t("bulkDeleteDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDeleting}>{t("item.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={bulkDeleting || selectedCount === 0}
              onClick={(event) => {
                event.preventDefault();
                onConfirmBulk();
              }}
            >
              {bulkDeleting ? (
                <Loader2Icon data-icon="inline-start" className="animate-spin" aria-hidden="true" />
              ) : null}
              {bulkDeleting ? t("deleting") : t("confirmDelete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
