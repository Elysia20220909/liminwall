"use client";

import * as React from "react";

import {
  computeVirtualWindow,
  createSharedRowObserver,
  type Group,
  groupContainsSeq,
  type ObserveRow,
  type SharedRowObserver,
  VIRTUALIZE_THRESHOLD,
  type VirtualWindow,
} from "@/lib/transcript-groups";

export type { ObserveRow, SharedRowObserver };
export { createSharedRowObserver };

interface ViewportState {
  scrollTop: number;
  viewportHeight: number;
  hasViewport: boolean;
}

export function useVirtualTranscript(groups: readonly Group[], focusedSeq: number | undefined) {
  const shouldVirtualize = groups.length >= VIRTUALIZE_THRESHOLD;
  const listRef = React.useRef<HTMLDivElement | null>(null);
  const heightsRef = React.useRef<Map<string, number>>(new Map());
  const [measureVer, setMeasureVer] = React.useState(0);
  const cancelMeasureRef = React.useRef<(() => void) | null>(null);
  const [vpState, setVpState] = React.useState<ViewportState>({
    scrollTop: 0,
    viewportHeight: 0,
    hasViewport: true,
  });

  const onMeasure = React.useCallback((key: string, height: number) => {
    const prev = heightsRef.current.get(key);
    if (prev !== undefined && Math.abs(prev - height) < 1) return;
    heightsRef.current.set(key, height);
    if (heightsRef.current.size > 6000) {
      const iter = heightsRef.current.keys();
      for (let i = 0; i < 1000; i++) {
        const k = iter.next().value;
        if (k === undefined) break;
        heightsRef.current.delete(k);
      }
    }
    if (cancelMeasureRef.current === null) {
      const commit = () => {
        cancelMeasureRef.current = null;
        setMeasureVer((v) => v + 1);
      };
      if (typeof requestAnimationFrame === "function") {
        const id = requestAnimationFrame(commit);
        cancelMeasureRef.current = () => cancelAnimationFrame(id);
      } else {
        const id = setTimeout(commit, 16);
        cancelMeasureRef.current = () => clearTimeout(id);
      }
    }
  }, []);

  const rowObserverRef = React.useRef<SharedRowObserver | null>(null);
  const observeRow = React.useCallback<ObserveRow>(
    (key, el) => {
      rowObserverRef.current ??= createSharedRowObserver(onMeasure);
      return rowObserverRef.current.observe(key, el);
    },
    [onMeasure],
  );

  React.useEffect(
    () => () => {
      cancelMeasureRef.current?.();
      cancelMeasureRef.current = null;
      rowObserverRef.current?.disconnect();
      rowObserverRef.current = null;
    },
    [],
  );

  React.useLayoutEffect(() => {
    if (!shouldVirtualize) return;
    const listEl = listRef.current;
    const vp = (listEl?.closest('[data-slot="scroll-area-viewport"]') as HTMLElement | null) ?? null;
    if (!listEl || !vp) {
      setVpState((prev) => (prev.hasViewport ? { scrollTop: 0, viewportHeight: 0, hasViewport: false } : prev));
      return;
    }
    let cancelRead: (() => void) | null = null;
    const read = () => {
      const vpRect = vp.getBoundingClientRect();
      const listRect = listEl.getBoundingClientRect();
      const listOffsetTop = listRect.top - vpRect.top + vp.scrollTop;
      const relScrollTop = Math.max(0, vp.scrollTop - listOffsetTop);
      const viewportHeight = vp.clientHeight;
      setVpState((prev) =>
        prev.hasViewport &&
        Math.abs(prev.scrollTop - relScrollTop) < 4 &&
        Math.abs(prev.viewportHeight - viewportHeight) < 2
          ? prev
          : { scrollTop: relScrollTop, viewportHeight, hasViewport: true },
      );
    };
    const scheduleRead = () => {
      if (cancelRead !== null) return;
      const run = () => {
        cancelRead = null;
        read();
      };
      if (typeof requestAnimationFrame === "function") {
        const id = requestAnimationFrame(run);
        cancelRead = () => cancelAnimationFrame(id);
      } else {
        const id = setTimeout(run, 16);
        cancelRead = () => clearTimeout(id);
      }
    };
    read();
    vp.addEventListener("scroll", scheduleRead, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(scheduleRead);
      ro.observe(vp);
    }
    return () => {
      cancelRead?.();
      cancelRead = null;
      vp.removeEventListener("scroll", scheduleRead);
      ro?.disconnect();
    };
  }, [shouldVirtualize]);

  const focusIndex = React.useMemo(() => {
    if (focusedSeq == null) return -1;
    return groups.findIndex((g) => groupContainsSeq(g, focusedSeq));
  }, [groups, focusedSeq]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: measureVer intentionally recomputes spacers after height measurements settle.
  const win = React.useMemo<VirtualWindow | null>(() => {
    if (!shouldVirtualize || !vpState.hasViewport) return null;
    return computeVirtualWindow({
      groups,
      measuredHeights: heightsRef.current,
      scrollTop: vpState.scrollTop,
      viewportHeight: vpState.viewportHeight,
      focusIndex,
    });
  }, [
    shouldVirtualize,
    vpState.hasViewport,
    vpState.scrollTop,
    vpState.viewportHeight,
    groups,
    focusIndex,
    measureVer,
  ]);

  return { listRef, onMeasure, observeRow, win };
}

// Generic memoized row wrapper that forwards stable props to `renderRow`
// without forcing a fresh `children` ReactNode on every parent render.
function VirtualMeasuredRowInner<P extends object>({
  itemKey,
  observeRow,
  Row,
  rowProps,
}: {
  itemKey: string;
  observeRow: ObserveRow;
  Row: React.ComponentType<P>;
  rowProps: P;
}) {
  const rowRef = React.useRef<HTMLDivElement | null>(null);
  React.useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    return observeRow(itemKey, el);
  }, [itemKey, observeRow]);

  return (
    <div ref={rowRef}>
      <Row {...rowProps} />
    </div>
  );
}

export const VirtualMeasuredRow = React.memo(VirtualMeasuredRowInner) as typeof VirtualMeasuredRowInner;
