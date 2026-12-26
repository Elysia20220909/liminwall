"use client";

import * as React from "react";

import { Bot, ChevronRightIcon, MoreHorizontalIcon, PencilIcon, PinIcon, PinOffIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DATE_LOCALE } from "@/i18n/config";
import type { Agent, Conversation } from "@/lib/types";
import { cn } from "@/lib/utils";

import { type AgentGroup, conversationIsPinned } from "./chat-composer";

export const ConversationItem = React.memo(function ConversationItem({
  conv,
  agent,
  showAgent = true,
  active,
  renaming,
  renameText,
  onSelect,
  onStartRename,
  onRenameText,
  onCommitRename,
  onCancelRename,
  onTogglePinned,
  onRequestDelete,
  selectionMode,
  selectedForDelete,
  onSelectedForDeleteChange,
}: {
  conv: Conversation;
  agent?: Agent;
  showAgent?: boolean;
  active: boolean;
  renaming: boolean;
  renameText: string;
  onSelect: (id: number) => void;
  onStartRename: (conversation: Conversation) => void;
  onRenameText: (v: string) => void;
  onCommitRename: (id: number, title: string) => void;
  onCancelRename: () => void;
  onTogglePinned: (conversation: Conversation) => void;
  onRequestDelete: (conversation: Conversation) => void;
  selectionMode: boolean;
  selectedForDelete: boolean;
  onSelectedForDeleteChange: (id: number, checked: boolean) => void;
}) {
  const t = useTranslations("chat");
  const renameInputRef = React.useRef<HTMLInputElement>(null);
  const cancelRenameRef = React.useRef<boolean>(false);
  const pinned = conversationIsPinned(conv);
  const displayTitle = conv.title || t("untitledConversation");

  React.useEffect(() => {
    if (!renaming) return;
    cancelRenameRef.current = false;
    renameInputRef.current?.focus();
    renameInputRef.current?.select();
  }, [renaming]);

  const renameAria = t.has("item.renameAria") ? t("item.renameAria") : t("item.rename");

  return (
    <div
      className={cn(
        "group flex min-w-0 items-center gap-1 rounded-[6px] border-l-2 pr-1 transition-colors",
        active
          ? "bg-accent text-accent-foreground border-l-[var(--accent-brand)]"
          : "hover:bg-secondary border-l-transparent",
      )}
    >
      {selectionMode ? (
        <Checkbox
          checked={selectedForDelete}
          onCheckedChange={(checked) => onSelectedForDeleteChange(conv.id, checked === true)}
          aria-label={t("item.selectAria", { title: displayTitle })}
          className="ml-1 shrink-0"
        />
      ) : null}
      {renaming ? (
        <input
          ref={renameInputRef}
          aria-label={renameAria}
          value={renameText}
          onChange={(e) => onRenameText(e.target.value)}
          onBlur={() => {
            if (!cancelRenameRef.current) onCommitRename(conv.id, renameText);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") onCommitRename(conv.id, renameText);
            if (e.key === "Escape") {
              e.preventDefault();
              cancelRenameRef.current = true;
              onCancelRename();
            }
          }}
          className="border-input bg-card focus-visible:ring-ring min-w-0 flex-1 rounded-[6px] border px-2 py-1 text-sm focus-visible:ring-2 focus-visible:outline-none"
        />
      ) : (
        <button
          type="button"
          aria-current={active ? "page" : undefined}
          onClick={() => onSelect(conv.id)}
          onDoubleClick={() => onStartRename(conv)}
          title={t("item.renameHint")}
          className="focus-visible:ring-ring min-w-0 flex-1 rounded-[6px] px-2 py-1.5 text-left focus-visible:ring-2 focus-visible:outline-none"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            {pinned ? <PinIcon className="text-primary size-3 shrink-0" aria-label={t("item.pinnedAria")} /> : null}
            <div className="truncate text-sm">{displayTitle}</div>
            {conv.running ? (
              <span
                className="lw-instrument-badge ml-auto shrink-0"
                style={{ ["--badge-accent" as string]: "var(--accent-brand)" }}
                title={t("item.runningTooltip")}
              >
                <span className="lw-pip" aria-hidden="true" />
                <span>{t("running")}</span>
              </span>
            ) : null}
          </div>
          <div className="text-muted-foreground flex min-w-0 items-center gap-1 text-[11px] tabular-nums">
            {showAgent ? (
              <>
                <Bot className="size-3 shrink-0" aria-hidden="true" />
                <span className="min-w-0 truncate">{agent?.name ?? conv.agent_key}</span>
                <span className="shrink-0" aria-hidden="true">
                  ·
                </span>
              </>
            ) : null}
            <span className="shrink-0 tabular-nums">
              {new Date(conv.created_at).toLocaleDateString(DATE_LOCALE, {
                month: "numeric",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
            <span className="text-muted-foreground shrink-0 font-mono tabular-nums">#{conv.id}</span>
          </div>
        </button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground shrink-0"
            aria-label={t("item.manageAria", { title: displayTitle })}
          >
            <MoreHorizontalIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => onStartRename(conv)}>
              <PencilIcon aria-hidden="true" />
              {t("item.rename")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onTogglePinned(conv)}>
              {pinned ? <PinOffIcon aria-hidden="true" /> : <PinIcon aria-hidden="true" />}
              {pinned ? t("item.unpin") : t("item.pin")}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem variant="destructive" onSelect={() => onRequestDelete(conv)}>
              <Trash2Icon aria-hidden="true" />
              {t("item.delete")}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
});

// AgentGroupHeader is the sticky, clickable divider above one agent's rows:
// collapse chevron, agent name, a running marker, and the row count.
export function AgentGroupHeader({
  group,
  collapsed,
  hasActive,
  onToggle,
}: {
  group: AgentGroup;
  collapsed: boolean;
  hasActive: boolean;
  onToggle: (key: string) => void;
}) {
  const t = useTranslations("chat");
  return (
    <button
      type="button"
      onClick={() => onToggle(group.key)}
      aria-expanded={!collapsed}
      title={collapsed ? t("group.expand", { name: group.name }) : t("group.collapse", { name: group.name })}
      className={cn(
        "bg-card hover:bg-secondary focus-visible:ring-ring sticky top-0 z-10 flex min-w-0 items-center gap-1.5 rounded-[6px] px-1.5 py-1 text-left text-[11px] font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none",
        collapsed && hasActive ? "text-foreground" : "text-muted-foreground",
      )}
    >
      <ChevronRightIcon
        className={cn("size-3 shrink-0 transition-transform", !collapsed && "rotate-90")}
        aria-hidden="true"
      />
      <Bot className="size-3 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{group.name}</span>
      {collapsed && hasActive ? (
        <span
          className="size-1.5 shrink-0 rounded-[1px] bg-[var(--accent-brand)]"
          title={t("group.activeInside")}
          aria-hidden="true"
        />
      ) : null}
      {collapsed && hasActive ? <span className="sr-only">{t("group.activeInside")}</span> : null}
      {group.runningCount > 0 ? (
        <span
          className="lw-instrument-badge shrink-0"
          style={{ ["--badge-accent" as string]: "var(--accent-brand)" }}
          title={t("group.runningAria", { count: group.runningCount })}
        >
          <span className="lw-pip" aria-hidden="true" />
          <span aria-hidden="true">{group.runningCount}</span>
          <span className="sr-only">{t("group.runningAria", { count: group.runningCount })}</span>
        </span>
      ) : null}
      <span className="text-muted-foreground shrink-0 font-mono tabular-nums">{group.conversations.length}</span>
    </button>
  );
}
