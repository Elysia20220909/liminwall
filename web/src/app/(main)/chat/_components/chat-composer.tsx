"use client";

import * as React from "react";

import { ArrowUpIcon, ChevronDownIcon, Loader2Icon, PaperclipIcon, Square, XIcon, ZapIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { MentionTextarea } from "@/components/mention-textarea";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { shouldSubmitOnKey, useChatSendMode } from "@/lib/chat-send-mode";
import { fmtBytes } from "@/lib/format";
import { isBtwCommand } from "@/lib/side-questions";
import type { Agent, ChatAttachment, Conversation, LLMProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

// HISTORY_PAGE is how many steps one history page loads: the latest page on open,
// then one more page each time the user scrolls to the top.
export const HISTORY_PAGE = 200;
export const CONVERSATION_LIST_PAGE = 100;

// Which agent groups the user has collapsed in the left rail.
export const COLLAPSED_AGENTS_KEY = "liminwall.chat.collapsed-agents";

export function conversationIsPinned(conversation: Conversation): boolean {
  return conversation.pinned ?? Boolean(conversation.pinned_at);
}

// AgentGroup is one collapsible section of the left rail: all unpinned
// conversations of a single agent, newest activity first.
export interface AgentGroup {
  key: string;
  name: string;
  conversations: Conversation[];
  runningCount: number;
}

// groupByAgent buckets conversations by agent, preserving the incoming order
// both inside a group and across groups.
export function groupByAgent(conversations: Conversation[], agentByKey: Map<string, Agent>): AgentGroup[] {
  const groups = new Map<string, AgentGroup>();
  for (const conversation of conversations) {
    let group = groups.get(conversation.agent_key);
    if (!group) {
      group = {
        key: conversation.agent_key,
        name: (agentByKey.get(conversation.agent_key)?.name ?? "") || conversation.agent_key,
        conversations: [],
        runningCount: 0,
      };
      groups.set(conversation.agent_key, group);
    }
    group.conversations.push(conversation);
    if (conversation.running) group.runningCount++;
  }
  return [...groups.values()];
}

// LiveBadge renders the instrument status badge shown while a turn is streaming.
export function LiveBadge() {
  const t = useTranslations("chat");
  return (
    <span className="lw-instrument-badge" style={{ ["--badge-accent" as string]: "var(--accent-brand)" }}>
      <span className="lw-pip" aria-hidden="true" />
      <span>{t("live")}</span>
    </span>
  );
}

// Composer is the shared bottom input across DraftChat and ChatView.
export function Composer({
  value,
  onChange,
  onSend,
  disabled,
  placeholder,
  leftSlot,
  running,
  onStop,
  stopDisabled,
  attachments,
  onPickFiles,
  onRemoveAttachment,
  uploading,
  allowBtw,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  disabled: boolean;
  placeholder: string;
  leftSlot?: React.ReactNode;
  running?: boolean;
  onStop?: () => void;
  stopDisabled?: boolean;
  attachments?: ChatAttachment[];
  onPickFiles?: (files: File[]) => void;
  onRemoveAttachment?: (path: string) => void;
  uploading?: boolean;
  allowBtw?: boolean;
}) {
  const t = useTranslations("chat");
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const atts = attachments ?? [];
  const sendMode = useChatSendMode();

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!shouldSubmitOnKey(e, sendMode)) return;
    e.preventDefault();
    onSend();
  }

  return (
    <div className="border-t p-3">
      {atts.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {atts.map((a) => {
            const removeAria = t.has("composer.removeAttachmentAria")
              ? t("composer.removeAttachmentAria", { name: a.name })
              : `${t("composer.removeAttachment")}: ${a.name}`;
            return (
              <div
                key={a.path}
                className="border-border bg-secondary flex max-w-full items-center gap-1.5 rounded-[6px] border py-0.5 pr-1 pl-2 text-xs"
                title={a.path}
              >
                <PaperclipIcon className="text-primary size-3 shrink-0" aria-hidden="true" />
                <span className="max-w-[160px] truncate">{a.name}</span>
                <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">
                  {fmtBytes(a.size)}
                </span>
                {onRemoveAttachment ? (
                  <button
                    type="button"
                    className="text-muted-foreground hover:bg-card hover:text-foreground focus-visible:ring-ring inline-flex size-6 shrink-0 items-center justify-center rounded-[4px] transition-colors focus-visible:ring-2 focus-visible:outline-none"
                    onClick={() => onRemoveAttachment(a.path)}
                    title={t("composer.removeAttachment")}
                    aria-label={removeAria}
                  >
                    <XIcon className="size-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {leftSlot ? <div className="w-full sm:w-auto">{leftSlot}</div> : null}
        {onPickFiles ? (
          <>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                // Snapshot FileList before resetting value so async draft uploads keep the picked files.
                const picked = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (picked.length > 0) onPickFiles(picked);
              }}
            />
            <Button
              size="icon"
              variant="ghost"
              className="size-9 sm:size-8"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || uploading}
              title={t("composer.uploadFile")}
              aria-label={t("composer.uploadFile")}
            >
              {uploading ? (
                <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <PaperclipIcon className="size-4" aria-hidden="true" />
              )}
            </Button>
          </>
        ) : null}
        <MentionTextarea
          className="max-h-40 min-h-10 min-w-0 flex-1 resize-none"
          rows={1}
          placeholder={placeholder}
          value={value}
          disabled={disabled && !(running && allowBtw)}
          onValueChange={onChange}
          onKeyDown={onKeyDown}
        />
        {running && allowBtw && isBtwCommand(value) ? (
          <Button
            size="icon"
            className="size-9 sm:size-8"
            onClick={onSend}
            aria-label={t("composer.sendSideQuestion")}
            title={t("composer.sendSideQuestion")}
          >
            <ArrowUpIcon aria-hidden="true" />
          </Button>
        ) : null}
        {running ? (
          <Button
            size="icon"
            variant="destructive"
            className="size-9 sm:size-8"
            onClick={onStop}
            disabled={stopDisabled}
            title={t("composer.stopRun")}
            aria-label={t("composer.stopRun")}
          >
            <Square className="size-3.5 fill-current" aria-hidden="true" />
          </Button>
        ) : (
          <Button
            size="icon"
            className="size-9 sm:size-8"
            onClick={onSend}
            disabled={disabled || (!value.trim() && atts.length === 0)}
            title={t("composer.sendMessage")}
            aria-label={t("composer.sendMessage")}
          >
            <ArrowUpIcon aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}

// LLMProfileRow shows the active LLM config below the composer and lets the user
// switch it via a Popover. `selected` is the profile id or null for default.
export function LLMProfileRow({
  profiles,
  selected,
  onChange,
  disabled,
  rightSlot,
}: {
  profiles: LLMProfile[];
  selected: number | null;
  onChange: (id: number | null) => void;
  disabled?: boolean;
  rightSlot?: React.ReactNode;
}) {
  const t = useTranslations("chat");
  const [open, setOpen] = React.useState(false);
  const activeDefault = profiles.find((p) => p.is_default);
  const current = selected != null ? profiles.find((p) => Number(p.id) === selected) : null;
  const defaultLabel = activeDefault
    ? t("llmProfile.defaultNamed", { name: activeDefault.name })
    : t("llmProfile.default");
  const label = current ? current.name : defaultLabel;

  return (
    <div className="border-border flex min-w-0 shrink-0 items-center gap-1.5 border-t px-3 py-1.5">
      <ZapIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
      <span className="text-muted-foreground truncate text-xs" title={label}>
        {label}
      </span>
      <Popover open={open} onOpenChange={disabled ? undefined : setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className="text-primary focus-visible:ring-ring flex shrink-0 items-center gap-0.5 rounded-[4px] px-1 py-0.5 text-xs hover:underline focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40"
          >
            {t("llmProfile.change")}
            <ChevronDownIcon className="size-3" aria-hidden="true" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(16rem,calc(100vw-2rem))] p-1">
          <p className="text-muted-foreground px-2 py-1 text-[11px] font-medium">{t("llmProfile.select")}</p>
          <button
            type="button"
            aria-current={selected == null ? "true" : undefined}
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
            className={cn(
              "hover:bg-secondary focus-visible:ring-ring flex w-full flex-col rounded-[6px] px-2 py-1.5 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none",
              selected == null && "bg-accent",
            )}
          >
            <span className="text-sm [overflow-wrap:anywhere]">{defaultLabel}</span>
            {activeDefault ? (
              <span className="text-muted-foreground font-mono text-[11px] [overflow-wrap:anywhere]">
                {activeDefault.format} · {activeDefault.model}
              </span>
            ) : null}
          </button>
          {profiles.map((p) => {
            const isSelected = selected === Number(p.id);
            return (
              <button
                key={p.id}
                type="button"
                aria-current={isSelected ? "true" : undefined}
                onClick={() => {
                  onChange(Number(p.id));
                  setOpen(false);
                }}
                className={cn(
                  "hover:bg-secondary focus-visible:ring-ring flex w-full flex-col rounded-[6px] px-2 py-1.5 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none",
                  isSelected && "bg-accent",
                )}
              >
                <span className="text-sm [overflow-wrap:anywhere]">{p.name}</span>
                <span className="text-muted-foreground font-mono text-[11px] [overflow-wrap:anywhere]">
                  {p.format} · {p.model}
                </span>
              </button>
            );
          })}
        </PopoverContent>
      </Popover>
      {rightSlot ? <div className="ml-auto shrink-0">{rightSlot}</div> : null}
    </div>
  );
}
