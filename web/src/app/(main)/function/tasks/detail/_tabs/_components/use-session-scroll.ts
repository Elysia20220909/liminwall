"use client";

import * as React from "react";

import type { Activity } from "@/lib/types";

// Keeps transcript pinned to the bottom on session switch, live arrival, and async
// markdown/tool expansions while allowing scroll-up reverse pagination.
export function useSessionScroll({
  activeId,
  activity,
  activeKeyRef,
  atBottomRef,
  loadEarlier,
  focusActive,
  focusReady,
}: {
  activeId: string;
  activity: Activity[];
  activeKeyRef: React.MutableRefObject<string>;
  atBottomRef: React.MutableRefObject<boolean>;
  loadEarlier: (key: string, viewport: () => HTMLElement | null) => void;
  focusActive: boolean;
  focusReady: boolean;
}) {
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const viewport = React.useCallback(
    () => (contentRef.current?.closest('[data-slot="scroll-area-viewport"]') as HTMLElement | null) ?? null,
    [],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: activeId intentionally rebinds the scroll listener.
  React.useEffect(() => {
    const vp = viewport();
    if (!vp) return;
    const onScroll = () => {
      if (focusActive && !focusReady) return;
      atBottomRef.current = vp.scrollTop + vp.clientHeight >= vp.scrollHeight - 60;
      if (vp.scrollTop <= 80) loadEarlier(activeKeyRef.current, viewport);
    };
    vp.addEventListener("scroll", onScroll, { passive: true });
    return () => vp.removeEventListener("scroll", onScroll);
  }, [viewport, activeId, loadEarlier, focusActive, focusReady, activeKeyRef, atBottomRef]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: activeId intentionally scrolls a newly selected session.
  React.useLayoutEffect(() => {
    const vp = viewport();
    if (vp && !focusActive) {
      vp.scrollTop = vp.scrollHeight;
      atBottomRef.current = true;
    }
  }, [activeId, viewport, focusActive, atBottomRef]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: activity growth intentionally drives live-edge scrolling.
  React.useLayoutEffect(() => {
    if (focusActive || !atBottomRef.current) return;
    const vp = viewport();
    if (vp) vp.scrollTop = vp.scrollHeight;
  }, [activity, viewport, focusActive, atBottomRef]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: activeId intentionally rebinds the observer to the new session's content.
  React.useEffect(() => {
    const el = contentRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (focusActive || !atBottomRef.current) return;
      const vp = viewport();
      if (vp) vp.scrollTop = vp.scrollHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeId, viewport, focusActive, atBottomRef]);

  return contentRef;
}
