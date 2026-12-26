"use client";

import * as React from "react";

import { useTranslations } from "next-intl";

import { ExecutionStatusLine } from "@/components/instruments";
import { api } from "@/lib/api";
import { type Group, type GroupSnapshot, groupKeyOf, updateGroupedSteps } from "@/lib/transcript-groups";
import type { Activity } from "@/lib/types";

import {
  AnswerBlock,
  type BoundaryKind,
  EvidenceBoundarySeparator,
  ThinkingNoteBlock,
  UserRow,
} from "./transcript/transcript-blocks";
import { TranscriptInterceptCard } from "./transcript/transcript-intercept-card";
import {
  createTranscriptCache,
  phaseOfGroup,
  type TranscriptCache,
  type TranscriptPhase,
} from "./transcript/transcript-shared";
import { TranscriptToolBlock } from "./transcript/transcript-tool-block";
import { useVirtualTranscript, VirtualMeasuredRow } from "./transcript/transcript-virtual";

export interface TranscriptProps {
  activity: Activity[];
  live?: boolean;
  taskId?: string;
  chat?: boolean;
  fetchDetail?: (seq: number) => Promise<string>;
  focusedSeq?: number;
}

interface RowProps {
  group: Group;
  boundary: BoundaryKind | null;
  getDetail: (seq: number) => Promise<string>;
  cache: TranscriptCache;
  showWorker: boolean;
  focused: boolean;
  newRoundLabel: string;
}

function boundaryForTransition(prev: TranscriptPhase, current: TranscriptPhase): BoundaryKind | null {
  if (!current || !prev || prev === current) return null;
  return current;
}

const GroupNode = React.memo(function GroupNode({
  group,
  boundary,
  getDetail,
  cache,
  showWorker,
  focused,
  newRoundLabel,
}: RowProps) {
  let content: React.ReactNode;
  if (group.type === "round") {
    content = (
      <div className="text-muted-foreground my-2 flex items-center gap-2 text-[10px] font-medium">
        <span className="bg-border h-px flex-1" aria-hidden="true" />
        <span>{group.label || newRoundLabel}</span>
        <span className="bg-border h-px flex-1" aria-hidden="true" />
      </div>
    );
  } else if (group.type === "quarantine") {
    content = (
      <p
        role="status"
        className="border-border bg-card my-2 rounded-[6px] border border-l-2 border-l-[var(--tone-red)] px-3 py-1.5 text-sm [overflow-wrap:anywhere] text-[var(--tone-red)]"
      >
        {group.summary}
      </p>
    );
  } else if (group.type === "user") {
    content = <UserRow step={group.step} intent={group.intent} getDetail={getDetail} cache={cache} />;
  } else if (group.type === "answer") {
    content = <AnswerBlock step={group.step} getDetail={getDetail} cache={cache} />;
  } else if (group.type === "tool") {
    content = (
      <TranscriptToolBlock
        group={group}
        getDetail={getDetail}
        cache={cache}
        showWorker={showWorker}
        focused={focused}
      />
    );
  } else if (group.type === "intercept") {
    content = <TranscriptInterceptCard step={group.step} getDetail={getDetail} cache={cache} />;
  } else {
    content = <ThinkingNoteBlock group={group} getDetail={getDetail} cache={cache} showWorker={showWorker} />;
  }

  if (!boundary) return content;
  return (
    <div className="min-w-0">
      <EvidenceBoundarySeparator kind={boundary} />
      {content}
    </div>
  );
});

const VirtualGroupRow = React.memo(function VirtualGroupRow({
  itemKey,
  onMeasure,
  group,
  boundary,
  getDetail,
  cache,
  showWorker,
  focused,
  newRoundLabel,
}: RowProps & { itemKey: string; onMeasure: (key: string, height: number) => void }) {
  const rowProps = React.useMemo<RowProps>(
    () => ({ group, boundary, getDetail, cache, showWorker, focused, newRoundLabel }),
    [group, boundary, getDetail, cache, showWorker, focused, newRoundLabel],
  );
  return <VirtualMeasuredRow itemKey={itemKey} onMeasure={onMeasure} Row={GroupNode} rowProps={rowProps} />;
});

function ExecView({ activity, taskId, chat, fetchDetail, focusedSeq }: Omit<TranscriptProps, "live">) {
  const t = useTranslations("transcript");
  const newRoundLabel = t("newRound");
  const chatMode = Boolean(chat);

  // Derived-state incremental grouping avoids mutating refs during render/useMemo.
  const [groupSnap, setGroupSnap] = React.useState<GroupSnapshot>(() => updateGroupedSteps(null, activity, chatMode));
  let currentSnap = groupSnap;
  if (currentSnap.steps !== activity || currentSnap.chat !== chatMode) {
    currentSnap = updateGroupedSteps(currentSnap, activity, chatMode);
    setGroupSnap(currentSnap);
  }
  const groups = currentSnap.groups;

  const [cacheState, setCacheState] = React.useState<{
    taskId?: string;
    fetchDetail?: (seq: number) => Promise<string>;
    cache: TranscriptCache;
  }>(() => ({ taskId, fetchDetail, cache: createTranscriptCache() }));
  let cache = cacheState.cache;
  if (cacheState.taskId !== taskId || cacheState.fetchDetail !== fetchDetail) {
    cache = createTranscriptCache();
    setCacheState({ taskId, fetchDetail, cache });
  }

  const showWorker = React.useMemo(() => {
    let first: string | undefined;
    for (let i = 0; i < activity.length; i++) {
      const w = activity[i].worker;
      if (first === undefined) first = w;
      else if (w !== first) return true;
    }
    return false;
  }, [activity]);

  const getDetail = React.useCallback(
    (seq: number) => (fetchDetail ? fetchDetail(seq) : api.activityDetail(seq, taskId).then((r) => r.detail ?? "")),
    [fetchDetail, taskId],
  );

  const boundaries = React.useMemo<(BoundaryKind | null)[]>(() => {
    const out: (BoundaryKind | null)[] = new Array(groups.length);
    let lastPhase: TranscriptPhase = null;
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      const phase = phaseOfGroup(g);
      if (g.type === "user" || g.type === "round") {
        lastPhase = null;
        out[i] = null;
      } else {
        out[i] = boundaryForTransition(lastPhase, phase);
        if (phase) lastPhase = phase;
      }
    }
    return out;
  }, [groups]);

  const { listRef, onMeasure, win } = useVirtualTranscript(groups, focusedSeq);

  if (!win) {
    return (
      <div ref={listRef} className="flex min-w-0 flex-col">
        {groups.map((g, index) => (
          <GroupNode
            key={groupKeyOf(g)}
            group={g}
            boundary={boundaries[index]}
            getDetail={getDetail}
            cache={cache}
            showWorker={showWorker}
            focused={focusedSeq != null && g.type === "tool" && g.use?.seq === focusedSeq}
            newRoundLabel={newRoundLabel}
          />
        ))}
      </div>
    );
  }

  return (
    <div ref={listRef} className="flex min-w-0 flex-col">
      {win.topSpacerPx > 0 ? <div aria-hidden="true" style={{ height: win.topSpacerPx }} /> : null}
      {groups.slice(win.startIndex, win.endIndex).map((g, offset) => {
        const key = groupKeyOf(g);
        const index = win.startIndex + offset;
        return (
          <VirtualGroupRow
            key={key}
            itemKey={key}
            onMeasure={onMeasure}
            group={g}
            boundary={boundaries[index]}
            getDetail={getDetail}
            cache={cache}
            showWorker={showWorker}
            focused={focusedSeq != null && g.type === "tool" && g.use?.seq === focusedSeq}
            newRoundLabel={newRoundLabel}
          />
        );
      })}
      {win.bottomSpacerPx > 0 ? <div aria-hidden="true" style={{ height: win.bottomSpacerPx }} /> : null}
    </div>
  );
}

// Transcript renders a session's activity as a compact grouped execution replay:
// human turns, thinking, tool calls (command+result paired), and messages — for
// the main agent (interactive) and worker/planner (read-only) alike.
export function Transcript({ activity, live, taskId, chat, fetchDetail, focusedSeq }: TranscriptProps) {
  const t = useTranslations("transcript");
  const transcriptRef = React.useRef<HTMLDivElement>(null);
  const [focusPadding, setFocusPadding] = React.useState(0);
  const [liveStartedAt, setLiveStartedAt] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (!live) {
      setLiveStartedAt(null);
      return;
    }
    setLiveStartedAt((prev) => prev ?? Date.now());
  }, [live]);

  React.useLayoutEffect(() => {
    if (focusedSeq == null) {
      setFocusPadding(0);
      return;
    }
    const viewport = transcriptRef.current?.closest('[data-slot="scroll-area-viewport"]');
    if (!viewport) return;
    const measure = () => setFocusPadding(viewport.clientHeight / 2);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [focusedSeq]);

  const activeToolDetail = React.useMemo(() => {
    if (!live) return undefined;
    for (let i = activity.length - 1; i >= 0; i--) {
      const step = activity[i];
      if (step.kind === "tool_use" && step.tool) return step.tool;
      if (step.kind === "tool_result" || step.kind === "result") return undefined;
    }
    return undefined;
  }, [activity, live]);

  return (
    <div
      ref={transcriptRef}
      className="flex min-w-0 flex-col gap-1"
      style={focusPadding ? { paddingBlock: focusPadding } : undefined}
    >
      <ExecView activity={activity} taskId={taskId} chat={chat} fetchDetail={fetchDetail} focusedSeq={focusedSeq} />
      {live ? (
        <ExecutionStatusLine
          phaseLabel={t("streaming")}
          state="active"
          startedAt={liveStartedAt}
          detail={activeToolDetail}
          compact
          className="mt-1"
        />
      ) : null}
    </div>
  );
}
