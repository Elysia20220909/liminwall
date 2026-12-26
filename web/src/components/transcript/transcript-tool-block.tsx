"use client";

import * as React from "react";

import { useTranslations } from "next-intl";

import { ToolCallCard, type ToolCallCardLabels, type ToolCallStatus } from "@/components/instruments";
import { type Group, groupKeyOf } from "@/lib/transcript-groups";

import {
  computeDurationMs,
  fmtShortClock,
  type TranscriptCache,
  toolInputText,
  WorkerLaneBadge,
} from "./transcript-shared";

type Translator = ReturnType<typeof useTranslations>;

function msg(t: Translator, key: string, fallback: string): string {
  return t.has(key) ? t(key) : fallback;
}

function stripLeadingSymbol(text: string): string {
  return text.replace(/^[✕×✓✔]\s*/, "").trim() || text;
}

export const TranscriptToolBlock = React.memo(function TranscriptToolBlock({
  group,
  getDetail,
  cache,
  showWorker,
  focused = false,
}: {
  group: Extract<Group, { type: "tool" }>;
  getDetail: (seq: number) => Promise<string>;
  cache: TranscriptCache;
  showWorker?: boolean;
  focused?: boolean;
}) {
  const t = useTranslations("transcript");
  const itemKey = groupKeyOf(group);
  const { use, result } = group;
  const detailKey = `${use?.seq ?? ""}:${result?.seq ?? ""}`;

  const [open, setOpen] = React.useState<boolean>(() => {
    if (focused) return true;
    return cache.isExpanded(itemKey) ?? false;
  });

  const cached = cache.getToolDetail(itemKey);
  const [loaded, setLoaded] = React.useState<{
    detailKey: string;
    input?: string;
    output?: string;
  } | null>(() => (cached ? { detailKey: cached.detailKey, input: cached.input, output: cached.output } : null));

  const targetRef = React.useRef<HTMLElement>(null);
  const scrolledRef = React.useRef(false);

  const toolName = (use?.tool ?? "") || (result?.tool ?? "") || t("tool.name");
  const rawSummary = use?.summary.startsWith(toolName)
    ? use.summary.slice(toolName.length).trimStart()
    : (use?.summary ?? "");
  const argsSummary = toolInputText(toolName, rawSummary);

  let status: ToolCallStatus = "succeeded";
  if (!result) status = "running";
  else if (result.is_error) status = "failed";
  const durationMs = computeDurationMs(use?.ts, result?.ts);
  const timestamp = fmtShortClock(use?.ts ?? result?.ts);

  const handleExpandedChange = React.useCallback(
    (next: boolean) => {
      cache.setExpanded(itemKey, next);
      setOpen(next);
    },
    [cache, itemKey],
  );

  React.useEffect(() => {
    scrolledRef.current = false;
    if (focused) {
      cache.setExpanded(itemKey, true);
      setOpen(true);
    }
  }, [focused, cache, itemKey]);

  const needsFetch = open && loaded?.detailKey !== detailKey;

  React.useEffect(() => {
    if (!needsFetch) return;
    const fromCache = cache.getToolDetail(itemKey);
    if (fromCache && fromCache.detailKey === detailKey) {
      setLoaded({ detailKey: fromCache.detailKey, input: fromCache.input, output: fromCache.output });
      return;
    }

    let live = true;
    const fetchInput = use
      ? getDetail(use.seq)
          .then((raw) => toolInputText(toolName, raw || t("tool.empty")))
          .catch(() => t("tool.loadFailed"))
      : Promise.resolve<string | undefined>(undefined);
    const fetchOutput = result
      ? getDetail(result.seq)
          .then((raw) => raw || t("tool.empty"))
          .catch(() => t("tool.loadFailed"))
      : Promise.resolve<string | undefined>(undefined);

    void Promise.all([fetchInput, fetchOutput]).then(([inputText, outputText]) => {
      if (!live) return;
      const entry = { detailKey, input: inputText, output: outputText };
      cache.setToolDetail(itemKey, entry);
      setLoaded(entry);
    });

    return () => {
      live = false;
    };
  }, [needsFetch, cache, itemKey, detailKey, use, result, getDetail, toolName, t]);

  React.useEffect(() => {
    if (!focused || !open || loaded?.detailKey !== detailKey || scrolledRef.current) return;
    const el = targetRef.current;
    const viewport = el?.closest('[data-slot="scroll-area-viewport"]');
    if (!el || !viewport) return;
    scrolledRef.current = true;

    const center = () => {
      const rect = el.getBoundingClientRect();
      const bounds = viewport.getBoundingClientRect();
      viewport.scrollTop += rect.top + rect.height / 2 - bounds.top - bounds.height / 2;
    };

    const observer = new ResizeObserver(center);
    observer.observe(el.parentElement ?? el);
    observer.observe(viewport);
    const stop = () => observer.disconnect();
    viewport.addEventListener("wheel", stop, { passive: true, once: true });
    viewport.addEventListener("touchstart", stop, { passive: true, once: true });
    viewport.addEventListener("pointerdown", stop, { once: true });
    const frame = requestAnimationFrame(center);
    const timer = setTimeout(stop, 2000);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      stop();
      viewport.removeEventListener("wheel", stop);
      viewport.removeEventListener("touchstart", stop);
      viewport.removeEventListener("pointerdown", stop);
    };
  }, [focused, open, loaded, detailKey]);

  const labels = React.useMemo<ToolCallCardLabels>(
    () => ({
      statusRunning: t("tool.running"),
      statusSucceeded: msg(t, "tool.succeeded", "完了"),
      statusFailed: stripLeadingSymbol(t("tool.failed")),
      statusBlocked: msg(t, "tool.blocked", "ブロック"),
      statusPendingApproval: msg(t, "tool.pendingApproval", "承認待ち"),
      inputTitle: msg(t, "tool.inputTitle", t("tool.command")),
      outputTitle: msg(t, "tool.outputTitle", "検証済み出力"),
      errorTitle: msg(t, "tool.errorTitle", "エラー"),
      copyInput: msg(t, "tool.copy", "コピー"),
      copyOutput: msg(t, "tool.copy", "コピー"),
      copied: msg(t, "tool.copied", "コピー済み"),
      expand: msg(t, "tool.expand", "詳細を展開"),
      collapse: msg(t, "tool.collapse", "詳細を折りたたむ"),
      emptyOutput: msg(t, "tool.emptyOutput", t("tool.empty")),
    }),
    [t],
  );

  const isCurrentLoaded = loaded?.detailKey === detailKey;
  const resolvedInput = isCurrentLoaded ? loaded.input : argsSummary || undefined;
  const resolvedOutput = result && isCurrentLoaded ? loaded.output : undefined;
  const loadingNode =
    !isCurrentLoaded && (use || result) ? <p className="text-muted-foreground text-xs">{t("loading")}</p> : undefined;

  return (
    <section
      ref={targetRef}
      aria-label={focused ? t("tool.pinned", { seq: use?.seq ?? result?.seq ?? "" }) : undefined}
      className="my-1 min-w-0"
    >
      <ToolCallCard
        id={itemKey}
        toolName={toolName}
        argsSummary={argsSummary || undefined}
        argsDetail={resolvedInput}
        status={status}
        durationMs={durationMs}
        timestamp={timestamp}
        output={resolvedOutput}
        density="compact"
        expanded={open}
        onExpandedChange={handleExpandedChange}
        focused={focused}
        labels={labels}
        headerExtra={showWorker ? <WorkerLaneBadge worker={group.worker} /> : undefined}
      >
        {loadingNode}
      </ToolCallCard>
    </section>
  );
});
