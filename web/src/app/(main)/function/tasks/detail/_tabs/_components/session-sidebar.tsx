"use client";

import type * as React from "react";

import { ChevronDownIcon, PlusIcon, RotateCwIcon, WifiOffIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MOCK } from "@/lib/mock/enabled";
import { toneClasses, toneDot } from "@/lib/status";
import type { Session, TokenTotal } from "@/lib/types";
import { cn } from "@/lib/utils";

import { keyForSession, roleMeta, SessionItem, type SessionStore, TokenMetrics } from "./session-list-item";

export type SessionMetaEntry = { title: string; json: unknown; deleted: boolean; deleteReason: string };

export function SessionSidebar({
  listOpen,
  setListOpen,
  activeDisplayTitle,
  hiddenUnread,
  sseLive,
  taskTokens,
  grouped,
  creatingMain,
  setConfirmNewMain,
  sessionMeta,
  activeId,
  hasPendingForSession,
  store,
  onSelectSession,
  controllingIntent,
  setCancelIntent,
  intentsHasMore,
  loadOlderIntents,
  loadingOlderIntents,
  mainLoaded,
  workerSessionsCount,
}: {
  listOpen: boolean;
  setListOpen: React.Dispatch<React.SetStateAction<boolean>>;
  activeDisplayTitle: string;
  hiddenUnread: number;
  sseLive: boolean;
  taskTokens: TokenTotal | null;
  grouped: Record<"mainagent" | "planner" | "worker" | "system", Session[]>;
  creatingMain: boolean;
  setConfirmNewMain: React.Dispatch<React.SetStateAction<boolean>>;
  sessionMeta: Map<string, SessionMetaEntry>;
  activeId: string;
  hasPendingForSession: (s: Session) => boolean;
  store: SessionStore;
  onSelectSession: (s: Session) => void;
  controllingIntent: string | null;
  setCancelIntent: React.Dispatch<React.SetStateAction<Session | null>>;
  intentsHasMore: boolean;
  loadOlderIntents: () => void;
  loadingOlderIntents: boolean;
  mainLoaded: boolean;
  workerSessionsCount: number;
}) {
  const t = useTranslations("sessions");
  return (
    <div className="bg-card flex min-h-0 flex-col overflow-hidden rounded-[8px] border">
      <div className="border-b px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setListOpen((open) => !open)}
            aria-expanded={listOpen}
            aria-controls="session-list-panel"
            className="text-muted-foreground flex min-w-0 flex-1 items-center gap-1 text-left text-xs font-medium lg:pointer-events-none"
          >
            <ChevronDownIcon
              className={cn("size-3.5 shrink-0 transition-transform lg:hidden", !listOpen && "-rotate-90")}
            />
            <span className="shrink-0">{t("list.title")}</span>
            {!listOpen && (
              <>
                <span className="text-foreground min-w-0 truncate lg:hidden" title={activeDisplayTitle}>
                  · {activeDisplayTitle}
                </span>
                {hiddenUnread > 0 && (
                  <span
                    className={cn(
                      "inline-flex min-w-4 shrink-0 items-center justify-center rounded-[4px] border px-1 font-mono text-[10px] font-semibold tabular-nums lg:hidden",
                      toneClasses.blue,
                    )}
                  >
                    {hiddenUnread > 99 ? "99+" : hiddenUnread}
                  </span>
                )}
              </>
            )}
          </button>
          {!MOCK && (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 font-mono text-[10px] font-medium",
                sseLive ? "text-[var(--tone-green)]" : "text-[var(--tone-amber)]",
              )}
              title={sseLive ? t("sse.titleLive") : t("sse.titleDown")}
            >
              {sseLive ? (
                <>
                  <span className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot.green)} aria-hidden="true" />
                  {t("sse.live")}
                </>
              ) : (
                <>
                  <WifiOffIcon className="size-3" />
                  {t("sse.reconnecting")}
                </>
              )}
            </span>
          )}
        </div>
        {taskTokens && (
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="text-muted-foreground mt-2 flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                <span>{t("taskTotal")}</span>
                <span>·</span>
                <TokenMetrics
                  input={taskTokens.input_tokens}
                  cache={taskTokens.cache_read_tokens}
                  output={taskTokens.output_tokens}
                />
              </div>
            </TooltipTrigger>
            <TooltipContent>
              {t("tokens.full", {
                input: taskTokens.input_tokens.toLocaleString(),
                output: taskTokens.output_tokens.toLocaleString(),
                cacheRead: taskTokens.cache_read_tokens.toLocaleString(),
                cacheWrite: taskTokens.cache_write_tokens.toLocaleString(),
              })}
            </TooltipContent>
          </Tooltip>
        )}
      </div>
      <ScrollArea
        id="session-list-panel"
        type="auto"
        className={cn("min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!", !listOpen && "max-lg:hidden")}
      >
        <div className="flex w-full flex-col gap-3 p-2">
          {(["mainagent", "planner", "system", "worker"] as const).map((role) => {
            const items = grouped[role];
            if (!items.length) return null;
            const Meta = roleMeta[role];
            return (
              <div key={role} className="flex flex-col gap-0.5">
                <div className="text-muted-foreground flex items-center gap-1.5 px-2 py-1 text-xs font-medium">
                  <Meta.icon className="size-3.5" />
                  {t(`role.${role}`)}
                  {role === "mainagent" && (
                    <button
                      type="button"
                      onClick={() => setConfirmNewMain(true)}
                      disabled={creatingMain}
                      title={t("newMain.title")}
                      aria-label={t("newMain.aria")}
                      className="text-muted-foreground hover:bg-accent/60 hover:text-foreground ml-auto flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[11px] disabled:opacity-50"
                    >
                      {creatingMain ? <Spinner className="size-3.5" /> : <PlusIcon className="size-3.5" />}
                      {t("newMain.label")}
                    </button>
                  )}
                </div>
                {items.map((s) => {
                  const meta = s.role === "worker" ? sessionMeta.get(s.id) : undefined;
                  return (
                    <SessionItem
                      key={s.id}
                      s={s}
                      active={s.id === activeId}
                      displayTitle={meta?.title ?? s.title}
                      hasPending={hasPendingForSession(s)}
                      unread={store[keyForSession(s)]?.unread}
                      onClick={() => onSelectSession(s)}
                      controlling={controllingIntent === s.intent_id}
                      deleted={meta?.deleted}
                      onCancel={() => {
                        setCancelIntent(s);
                      }}
                    />
                  );
                })}
                {role === "worker" && intentsHasMore && (
                  <button
                    type="button"
                    onClick={loadOlderIntents}
                    disabled={loadingOlderIntents}
                    className="text-muted-foreground hover:bg-accent/50 mt-0.5 flex items-center justify-center gap-1 rounded-md px-2 py-1 text-xs"
                  >
                    {loadingOlderIntents ? <Spinner className="size-3.5" /> : <RotateCwIcon className="size-3.5" />}
                    {t("worker.loadOlder")}
                  </button>
                )}
              </div>
            );
          })}
          {mainLoaded && workerSessionsCount === 0 && (
            <div className="text-muted-foreground px-2 py-1 text-xs">{t("worker.noRunning")}</div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
