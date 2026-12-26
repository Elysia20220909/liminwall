"use client";

import * as React from "react";

import { AtSignIcon, ChevronRightIcon, Loader2Icon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { InputGroupTextarea } from "@/components/ui/input-group";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { activeMention, type ChatMention, mentionSearch, mentionToken, selectedMentions } from "@/lib/chat-mentions";
import { cn } from "@/lib/utils";

type Props = Omit<React.ComponentProps<"textarea">, "value" | "onChange" | "ref"> & {
  value: string;
  onValueChange: (value: string) => void;
  inputGroup?: boolean;
};

export function MentionTextarea({ value, onValueChange, onKeyDown, className, inputGroup, disabled, ...props }: Props) {
  const t = useTranslations("mentionTextarea");
  const textarea = React.useRef<HTMLTextAreaElement>(null);
  const composing = React.useRef<boolean>(false);
  const pendingKeyboardIndex = React.useRef<number | null>(null);
  const [cursor, setCursor] = React.useState<number | null>(null);
  const [dismissed, setDismissed] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [result, setResult] = React.useState<{
    key: string;
    items: ChatMention[];
    next_cursor?: string;
    error?: string;
    loadingMore?: boolean;
    pageError?: string;
  } | null>(null);
  const request = React.useRef<{ key: string; controller: AbortController; loadingMore: boolean } | null>(null);
  const listId = React.useId();
  const active = cursor === null ? null : activeMention(value, cursor);
  const search = mentionSearch(active?.query ?? "");
  const open = !!active && !dismissed && !disabled;
  const categories = search.categories;
  const requestKey = open && !categories.length ? `${search.kind}:${search.query}` : "";
  const loading = !!requestKey && result?.key !== requestKey;
  const items = result?.key === requestKey ? result.items : [];
  const error = result?.key === requestKey ? result.error : undefined;
  const nextCursor = result?.key === requestKey ? result.next_cursor : undefined;
  const loadingMore = result?.key === requestKey && result.loadingMore;
  const pageError = result?.key === requestKey ? result.pageError : undefined;
  const count = categories.length || items.length;
  const clampedIndex = count > 0 ? Math.min(activeIndex, count - 1) : 0;
  const selected = selectedMentions(value);

  React.useEffect(() => {
    if (!requestKey) return;
    setResult(null);
    const controller = new AbortController();
    request.current = { key: requestKey, controller, loadingMore: false };
    const timer = setTimeout(() => {
      api.chatMentions(search.kind, search.query, controller.signal).then(
        (page) => {
          if (!controller.signal.aborted) setResult({ key: requestKey, ...page });
        },
        (err: Error) => {
          if (!controller.signal.aborted) setResult({ key: requestKey, items: [], error: err.message });
        },
      );
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [requestKey, search.kind, search.query]);

  function loadMore() {
    const session = request.current;
    if (
      !nextCursor ||
      !session ||
      session.key !== requestKey ||
      session.controller.signal.aborted ||
      session.loadingMore
    )
      return;
    session.loadingMore = true;
    setResult((current) =>
      current?.key === requestKey ? { ...current, loadingMore: true, pageError: undefined } : current,
    );
    api
      .chatMentions(search.kind, search.query, session.controller.signal, nextCursor)
      .then(
        (page) => {
          if (session.controller.signal.aborted) return;
          setResult((current) => {
            if (current?.key !== session.key) return current;
            const seen = new Set(current.items.map((item) => `${item.kind}:${item.id}`));
            const added = page.items.filter((item) => !seen.has(`${item.kind}:${item.id}`));
            if (added.length === 0) pendingKeyboardIndex.current = null;
            return {
              ...current,
              items: [...current.items, ...added],
              next_cursor: page.next_cursor,
              loadingMore: false,
            };
          });
        },
        (err: Error) => {
          pendingKeyboardIndex.current = null;
          if (!session.controller.signal.aborted) {
            setResult((current) =>
              current?.key === session.key ? { ...current, loadingMore: false, pageError: err.message } : current,
            );
          }
        },
      )
      .finally(() => {
        session.loadingMore = false;
      });
  }

  React.useEffect(() => {
    if (open && count > 0) {
      document.getElementById(`${listId}-${clampedIndex}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [clampedIndex, count, listId, open]);

  React.useEffect(() => {
    if (open && pendingKeyboardIndex.current !== null && pendingKeyboardIndex.current < count) {
      const target = pendingKeyboardIndex.current;
      pendingKeyboardIndex.current = null;
      setActiveIndex(target);
      document.getElementById(`${listId}-${target}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [count, listId, open]);

  function replaceActive(text: string, close: boolean) {
    if (!active) return;
    const next = value.slice(0, active.start) + text + value.slice(active.end);
    const caret = active.start + text.length;
    onValueChange(next);
    setCursor(caret);
    setDismissed(close);
    setActiveIndex(0);
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(caret, caret);
    });
  }

  function choose(index: number) {
    if (categories[index]) replaceActive(`@${categories[index].label} `, false);
    else if (items[index]) replaceActive(`${mentionToken(items[index])} `, true);
  }

  function keyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (open) {
      if (event.key === "Escape") {
        event.preventDefault();
        setDismissed(true);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (event.key === "ArrowDown" && count > 0 && clampedIndex >= count - 1 && nextCursor) {
          // Keep activeIndex in bounds until the next page actually arrives.
          pendingKeyboardIndex.current = count;
          loadMore();
          return;
        }
        if (count > 0) {
          setActiveIndex((index) => {
            const safe = Math.min(index, count - 1);
            return (safe + (event.key === "ArrowDown" ? 1 : count - 1)) % count;
          });
        }
        return;
      }
      if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
        if (event.key === "Tab" && (loading || count === 0)) {
          setDismissed(true);
          return;
        }
        if (event.key === "Enter" && !loading && count === 0) {
          // Pass Enter through to parent handler (send / newline) when no candidates exist.
          setDismissed(true);
          onKeyDown?.(event);
          return;
        }
        event.preventDefault();
        if (!loading && count > 0) choose(clampedIndex);
        return;
      }
    }
    onKeyDown?.(event);
  }

  const Control = inputGroup ? InputGroupTextarea : Textarea;
  return (
    <div className="min-w-0 flex-1 self-stretch">
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (!next) setDismissed(true);
        }}
      >
        <PopoverAnchor asChild>
          <div>
            <Control
              {...props}
              ref={textarea}
              value={value}
              disabled={disabled}
              className={className}
              aria-label={props["aria-label"] ?? t("inputAria")}
              aria-autocomplete="list"
              aria-controls={open ? listId : undefined}
              aria-expanded={open}
              aria-activedescendant={open && count > 0 ? `${listId}-${clampedIndex}` : undefined}
              onChange={(event) => {
                pendingKeyboardIndex.current = null;
                onValueChange(event.target.value);
                setCursor(event.target.selectionStart);
                setDismissed(false);
                setActiveIndex(0);
              }}
              onSelect={(event) => setCursor(event.currentTarget.selectionStart)}
              onCompositionStart={() => {
                composing.current = true;
              }}
              onCompositionEnd={() => {
                composing.current = false;
              }}
              onKeyDown={keyDown}
            />
          </div>
        </PopoverAnchor>
        <PopoverContent
          side="top"
          align="start"
          className="w-[min(28rem,calc(100vw-2rem))] gap-1 p-1.5"
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (event.target === textarea.current) event.preventDefault();
          }}
          aria-label={t("listboxAria")}
        >
          <div className="text-muted-foreground flex items-center justify-between gap-2 px-2 py-1 text-xs">
            <span className="truncate">
              {categories.length
                ? t("pickKind")
                : t("searchKind", {
                    kind: search.kind ? t(`kind.${search.kind}`) : t("allRecords"),
                  })}
            </span>
            <span className="shrink-0 font-mono text-[11px]">{t("hintKeys")}</span>
          </div>
          <div
            id={listId}
            role="listbox"
            aria-label={t("candidatesAria")}
            className="max-h-60 overflow-y-auto"
            onScroll={(event) => {
              const list = event.currentTarget;
              if (list.scrollHeight - list.scrollTop - list.clientHeight < 64) loadMore();
            }}
          >
            {categories.map((kind, index) => (
              <button
                key={kind.kind}
                id={`${listId}-${index}`}
                type="button"
                role="option"
                aria-selected={clampedIndex === index}
                className={cn(
                  "hover:bg-secondary focus-visible:ring-ring flex w-full items-center gap-2 rounded-[6px] px-2 py-2 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none",
                  clampedIndex === index && "bg-accent",
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
              >
                <AtSignIcon className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                <span>{t(`kind.${kind.kind}`)}</span>
                <ChevronRightIcon className="text-muted-foreground ml-auto size-4 shrink-0" aria-hidden="true" />
              </button>
            ))}
            {!categories.length && loading ? (
              <div role="status" className="text-muted-foreground flex items-center gap-2 p-3 text-sm">
                <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
                {t("searching")}
              </div>
            ) : null}
            {!categories.length && !loading && error ? (
              <div role="alert" className="text-destructive p-3 text-sm [overflow-wrap:anywhere]">
                {t("searchError", { error })}
              </div>
            ) : null}
            {!categories.length && !loading && !error && !items.length ? (
              <div role="status" className="text-muted-foreground p-3 text-sm">
                {t("noMatch")}
              </div>
            ) : null}
            {items.map((item, index) => (
              <button
                key={`${item.kind}:${item.id}`}
                id={`${listId}-${index}`}
                type="button"
                role="option"
                aria-selected={clampedIndex === index}
                className={cn(
                  "hover:bg-secondary focus-visible:ring-ring flex w-full flex-col gap-0.5 rounded-[6px] px-2 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none",
                  clampedIndex === index && "bg-accent",
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
              >
                <span className="flex w-full items-center gap-2">
                  <Badge variant="outline">{t(`kind.${item.kind}`)}</Badge>
                  <span className="min-w-0 flex-1 truncate text-sm">{item.label}</span>
                  <span className="text-muted-foreground ml-auto shrink-0 font-mono text-xs tabular-nums">
                    #{item.id}
                  </span>
                </span>
                <span className="text-muted-foreground w-full truncate text-xs">{item.description}</span>
              </button>
            ))}
          </div>
          {!categories.length ? (
            <div className="text-muted-foreground px-2 py-1 text-xs tabular-nums">
              {loadingMore ? <span role="status">{t("loadingMore")}</span> : null}
              {!loadingMore && nextCursor ? (
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={loadMore}
                  className="text-primary focus-visible:ring-ring rounded-[4px] px-1 py-0.5 font-medium hover:underline focus-visible:ring-2 focus-visible:outline-none"
                >
                  {pageError ? t("pageError") : t("showingMore", { count: items.length })}
                </button>
              ) : null}
              {!loadingMore && !nextCursor && !loading && !error && items.length > 0
                ? t("showingAll", { count: items.length })
                : null}
              {!loadingMore && !nextCursor && (loading || !!error || items.length === 0) ? t("searchHint") : null}
            </div>
          ) : null}
        </PopoverContent>
      </Popover>
      {selected.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1 px-1 pt-1.5">
          {selected.map((item) => {
            const label = `${t(`kind.${item.kind}`)} #${item.id}${item.text ? ` · ${item.text}` : ""}`;
            return (
              <Badge key={item.start} variant="secondary" className="max-w-full gap-1 py-0.5 pr-1 pl-2 tabular-nums">
                <span className="max-w-64 truncate" title={label}>
                  {label}
                </span>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={t("removeAria", { label })}
                  className="text-muted-foreground hover:bg-card hover:text-foreground focus-visible:ring-ring inline-flex size-5 shrink-0 items-center justify-center rounded-[4px] transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40"
                  onClick={() => {
                    onValueChange(value.slice(0, item.start) + value.slice(item.start + item.token.length));
                    setCursor(null);
                  }}
                >
                  <XIcon className="size-3" aria-hidden="true" />
                </button>
              </Badge>
            );
          })}
          <span className="text-muted-foreground text-xs">{t("selectedHint")}</span>
        </div>
      ) : null}
    </div>
  );
}
