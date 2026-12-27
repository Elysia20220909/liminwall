"use client";

import * as React from "react";

export interface VisibilityPollDocument {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

export interface VisibilityPollerTimer {
  setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
}

export interface VisibilityPollCallbackContext {
  readonly isActive: () => boolean;
}

export type VisibilityPollFn =
  | ((ctx: VisibilityPollCallbackContext) => void)
  | ((ctx: VisibilityPollCallbackContext) => boolean | undefined)
  | ((ctx: VisibilityPollCallbackContext) => Promise<void>)
  | ((ctx: VisibilityPollCallbackContext) => Promise<boolean | undefined>);

export interface VisibilityPollerOptions {
  intervalMs: number;
  immediate?: boolean;
  initialDelayMs?: number;
  errorIntervalMs?: number;
  onError?: (error: unknown) => void;
  doc?: VisibilityPollDocument | null;
  timers?: VisibilityPollerTimer;
}

export interface VisibilityPoller {
  start: () => void;
  stop: () => void;
  trigger: () => void;
}

const DEFAULT_TIMERS: VisibilityPollerTimer = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
};

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof value === "object" && value !== null && "then" in value && typeof value.then === "function";
}

// Visibility-aware polling controller: pauses timers while the tab is hidden,
// immediately re-syncs once when the tab becomes visible, and prevents overlapping
// in-flight executions.
export function createVisibilityPoller(fn: VisibilityPollFn, options: VisibilityPollerOptions): VisibilityPoller {
  const {
    intervalMs,
    immediate = true,
    initialDelayMs,
    errorIntervalMs,
    onError,
    doc = typeof document === "undefined" ? null : document,
    timers = DEFAULT_TIMERS,
  } = options;

  let running = false;
  let stoppedByCallback = false;
  let generation = 0;
  let activeRunGen: number | null = null;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const isVisible = () => doc?.visibilityState !== "hidden";

  const clearTimer = () => {
    if (timerId !== null) {
      timers.clearTimeout(timerId);
      timerId = null;
    }
  };

  const schedule = (delayMs: number) => {
    clearTimer();
    if (!running || stoppedByCallback || !isVisible()) return;
    timerId = timers.setTimeout(() => {
      timerId = null;
      run();
    }, delayMs);
  };

  const finishSuccess = (runGen: number, value: unknown) => {
    if (activeRunGen === runGen) activeRunGen = null;
    if (!running || generation !== runGen) return;
    if (value === false) {
      stoppedByCallback = true;
      return;
    }
    if (isVisible()) schedule(intervalMs);
  };

  const finishError = (runGen: number, error: unknown) => {
    if (activeRunGen === runGen) activeRunGen = null;
    if (!running || generation !== runGen) return;
    onError?.(error);
    if (isVisible()) schedule(errorIntervalMs ?? intervalMs);
  };

  const run = () => {
    if (!running || activeRunGen === generation) return;
    clearTimer();
    const runGen = generation;
    activeRunGen = runGen;
    const isActive = () => running && generation === runGen;

    let result: unknown;
    try {
      result = fn({ isActive });
    } catch (error) {
      finishError(runGen, error);
      return;
    }

    if (isThenable(result)) {
      void Promise.resolve(result).then(
        (value) => finishSuccess(runGen, value),
        (error: unknown) => finishError(runGen, error),
      );
      return;
    }

    finishSuccess(runGen, result);
  };

  const onVisibilityChange = () => {
    if (!running) return;
    if (!isVisible()) {
      clearTimer();
      return;
    }
    if (stoppedByCallback) return;
    clearTimer();
    run();
  };

  const start = () => {
    if (running) return;
    running = true;
    stoppedByCallback = false;
    generation++;
    doc?.addEventListener("visibilitychange", onVisibilityChange);
    if (!isVisible()) return;
    if (immediate) run();
    else schedule(initialDelayMs ?? intervalMs);
  };

  const stop = () => {
    if (!running) return;
    running = false;
    generation++;
    clearTimer();
    doc?.removeEventListener("visibilitychange", onVisibilityChange);
  };

  const trigger = () => {
    if (!running) return;
    stoppedByCallback = false;
    run();
  };

  return { start, stop, trigger };
}

export interface UseVisibilityPollOptions {
  intervalMs: number;
  enabled?: boolean;
  immediate?: boolean;
  initialDelayMs?: number;
  errorIntervalMs?: number;
  onError?: (error: unknown) => void;
}

export function useVisibilityPoll(fn: VisibilityPollFn, options: UseVisibilityPollOptions): () => void {
  const { intervalMs, enabled = true, immediate = true, initialDelayMs, errorIntervalMs, onError } = options;
  const onErrorRef = React.useRef(onError);
  onErrorRef.current = onError;
  const pollerRef = React.useRef<VisibilityPoller | null>(null);

  React.useEffect(() => {
    if (!enabled) {
      pollerRef.current = null;
      return;
    }
    const poller = createVisibilityPoller(fn, {
      intervalMs,
      immediate,
      initialDelayMs,
      errorIntervalMs,
      onError: (error) => onErrorRef.current?.(error),
    });
    pollerRef.current = poller;
    poller.start();
    return () => {
      poller.stop();
      if (pollerRef.current === poller) pollerRef.current = null;
    };
  }, [fn, intervalMs, enabled, immediate, initialDelayMs, errorIntervalMs]);

  return React.useCallback(() => {
    pollerRef.current?.trigger();
  }, []);
}
