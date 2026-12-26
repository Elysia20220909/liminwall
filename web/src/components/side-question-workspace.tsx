"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { ArrowUpIcon, MessageCircleQuestionIcon, SquareIcon, Trash2Icon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Markdown } from "@/components/markdown";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import type { SideQuestions } from "@/hooks/use-side-questions";
import { DATE_LOCALE } from "@/i18n/config";
import { shouldSubmitOnKey, useChatSendMode } from "@/lib/chat-send-mode";
import { statusMeta, toneClasses, toneDot } from "@/lib/status";
import { cn } from "@/lib/utils";

type ComposerLayout = "inline" | "stacked";

export function SideQuestionButton({ side }: { side: SideQuestions }) {
  const t = useTranslations("sideQuestion");
  if (!side.enabled) return null;
  return (
    <Button variant="outline" size="sm" onClick={() => side.setOpen(true)} title={t("buttonTitle")}>
      <MessageCircleQuestionIcon data-icon="inline-start" aria-hidden="true" />
      {t("button")}
    </Button>
  );
}

function SidePanel({
  side,
  label,
  composerLayout,
}: {
  side: SideQuestions;
  label: string;
  composerLayout: ComposerLayout;
}) {
  const t = useTranslations("sideQuestion");
  const inlineComposer = composerLayout === "inline";
  const sendMode = useChatSendMode();
  const composingRef = useRef<boolean>(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const pinned = useRef<boolean>(true);
  const tail = side.items.at(-1);

  useEffect(() => {
    if (!side.items.length || !side.open) setConfirmClear(false);
  }, [side.items.length, side.open]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: New cumulative text scrolls only readers who remain at the bottom.
  useEffect(() => {
    if (pinned.current && viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [tail?.answer, tail?.id]);

  const inlineConfirmText = t.has("clearConfirmInline") ? t("clearConfirmInline") : t("clearConfirmTitle");

  return (
    <section className="bg-background flex h-full min-h-0 flex-col" aria-label={t("panelLabel")}>
      <div className="flex items-center gap-2 border-b p-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {t("title")} <span className="text-muted-foreground font-mono text-xs">/btw</span>
          </p>
          <p className="text-muted-foreground truncate text-xs [overflow-wrap:anywhere]">{label}</p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setConfirmClear((open) => !open)}
          disabled={!side.items.length || side.busy}
          aria-expanded={confirmClear}
          aria-label={t("clearHistory")}
        >
          <Trash2Icon aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => side.setOpen(false)} aria-label={t("closePanel")}>
          <XIcon aria-hidden="true" />
        </Button>
      </div>

      {/* Inline two-step clear confirmation avoids nesting an AlertDialog inside a mobile Vaul Drawer. */}
      {confirmClear ? (
        <section
          aria-label={t("clearConfirmTitle")}
          className="border-border bg-secondary flex flex-wrap items-center justify-between gap-2 border-b border-l-2 border-l-[var(--tone-red)] px-3 py-2 text-xs"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-foreground font-medium [overflow-wrap:anywhere]">{inlineConfirmText}</p>
            <p className="text-muted-foreground [overflow-wrap:anywhere]">{t("clearConfirmDesc")}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button size="sm" variant="outline" disabled={side.busy} onClick={() => setConfirmClear(false)}>
              {t("cancel")}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={side.busy}
              onClick={() => {
                setConfirmClear(false);
                void side.clear();
              }}
            >
              {t("clearConfirm")}
            </Button>
          </div>
        </section>
      ) : null}

      <div className="text-muted-foreground border-b px-3 py-2 text-xs">
        {side.snapshot ? (
          <>
            <p className="font-mono [overflow-wrap:anywhere]">{side.snapshot.model.model}</p>
            <p className="tabular-nums">
              {t("contextUpdatedAt", { time: new Date(side.snapshot.captured_at).toLocaleString(DATE_LOCALE) })}
            </p>
          </>
        ) : (
          <p className="[overflow-wrap:anywhere]">{t("firstRunHint")}</p>
        )}
      </div>

      <div
        ref={viewport}
        onScroll={(event) => {
          const el = event.currentTarget;
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto p-3"
      >
        {side.nextCursor > 0 ? (
          <Button variant="ghost" size="sm" onClick={() => void side.load(side.nextCursor)}>
            {t("loadEarlier")}
          </Button>
        ) : null}
        {side.loading ? <Skeleton className="h-16 w-full" /> : null}
        {!side.loading && side.items.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("emptyTitle")}</EmptyTitle>
              <EmptyDescription>{t("emptyDesc")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
        <div className="flex flex-col gap-5">
          {side.items.map((item) => {
            const tone = statusMeta("agentStatus", item.status).tone;
            return (
              <article key={item.id} className="flex min-w-0 flex-col gap-2">
                <div className="border-border bg-secondary rounded-[8px] border p-3 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {item.question}
                </div>
                <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium tabular-nums",
                      toneClasses[tone],
                    )}
                  >
                    <span className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot[tone])} aria-hidden="true" />
                    {t(`status.${item.status}`)}
                  </span>
                  <span className="min-w-0 truncate font-mono [overflow-wrap:anywhere]">{item.model.model}</span>
                  <time
                    dateTime={item.snapshot_at}
                    title={new Date(item.snapshot_at).toLocaleString(DATE_LOCALE)}
                    className="font-mono tabular-nums"
                  >
                    {t("contextTime", { time: new Date(item.snapshot_at).toLocaleTimeString(DATE_LOCALE) })}
                  </time>
                </div>
                {item.context?.estimated_input_tokens != null ? (
                  <p className="text-muted-foreground text-xs [overflow-wrap:anywhere] tabular-nums">
                    {t("recentExchanges", { count: item.context.recent_exchanges })}
                    {item.context.history_summarized ? ` · ${t("historySummarized")}` : null}
                    {item.context.snapshot_summarized ? ` · ${t("snapshotSummarized")}` : null}
                  </p>
                ) : null}
                {item.answer ? <Markdown text={item.answer} /> : null}
                {!item.answer && item.status === "running" ? (
                  <p role="status" className="text-muted-foreground text-sm [overflow-wrap:anywhere]">
                    {t(`phase.${item.context?.phase ?? "answering"}`)}
                  </p>
                ) : null}
                {item.error ? (
                  <Alert variant="destructive">
                    <AlertDescription className="[overflow-wrap:anywhere]">{item.error}</AlertDescription>
                  </Alert>
                ) : null}
              </article>
            );
          })}
        </div>
      </div>

      <div className="shrink-0 border-t p-3">
        {side.error || side.snapshot?.reason ? (
          <Alert variant="destructive" className="mb-2">
            <AlertDescription className="[overflow-wrap:anywhere]">
              {side.error || side.snapshot?.reason}
            </AlertDescription>
          </Alert>
        ) : null}
        <InputGroup className={inlineComposer ? "min-h-10" : "min-h-9"}>
          <InputGroupTextarea
            rows={1}
            className={cn("overflow-y-auto", inlineComposer ? "max-h-40 min-h-0" : "max-h-36 min-h-9")}
            aria-label={t("questionAria")}
            placeholder={t("askPlaceholder")}
            value={side.draft}
            maxLength={4000}
            disabled={side.busy}
            onChange={(event) => side.setDraft(event.target.value)}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={() => {
              composingRef.current = false;
            }}
            onKeyDown={(event) => {
              if (composingRef.current || !shouldSubmitOnKey(event, sendMode)) return;
              event.preventDefault();
              void side.ask(side.draft);
            }}
          />
          <InputGroupAddon align={inlineComposer ? "inline-end" : "block-end"}>
            {!inlineComposer ? (
              <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">{t("independentNote")}</span>
            ) : null}
            {side.running ? (
              <InputGroupButton
                className="ml-auto"
                variant="destructive"
                size="icon-xs"
                onClick={() => void side.stop()}
                aria-label={t("stopAnswer")}
              >
                <SquareIcon aria-hidden="true" />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                className="ml-auto"
                variant="default"
                size="icon-xs"
                onClick={() => void side.ask(side.draft)}
                disabled={side.busy || !side.draft.trim() || !side.snapshot?.available}
                aria-label={t("sendQuestion")}
              >
                <ArrowUpIcon aria-hidden="true" />
              </InputGroupButton>
            )}
          </InputGroupAddon>
        </InputGroup>
      </div>
      {inlineComposer ? (
        <div className="text-muted-foreground shrink-0 truncate px-3 pt-0.5 pb-1 text-xs">{t("independentNote")}</div>
      ) : null}
    </section>
  );
}

export function SideQuestionWorkspace({
  side,
  label,
  children,
  composerLayout = "stacked",
}: {
  side: SideQuestions;
  label: string;
  children: ReactNode;
  composerLayout?: ComposerLayout;
}) {
  const t = useTranslations("sideQuestion");
  const mobile = useIsMobile();
  return (
    <>
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 min-w-0 flex-1">
        <ResizablePanel id="main-conversation" minSize="35%" className="flex min-h-0 min-w-0 flex-col">
          {children}
        </ResizablePanel>
        {side.open && side.enabled && !mobile ? (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel id="side-question" defaultSize="38%" minSize="280px" maxSize="65%">
              <SidePanel side={side} label={label} composerLayout={composerLayout} />
            </ResizablePanel>
          </>
        ) : null}
      </ResizablePanelGroup>
      <Drawer open={mobile && side.open && side.enabled} onOpenChange={side.setOpen}>
        <DrawerContent className="h-[85svh]">
          <DrawerHeader className="sr-only">
            <DrawerTitle>{t("title")}</DrawerTitle>
            <DrawerDescription>{t("drawerDesc", { label })}</DrawerDescription>
          </DrawerHeader>
          <SidePanel side={side} label={label} composerLayout={composerLayout} />
        </DrawerContent>
      </Drawer>
    </>
  );
}
