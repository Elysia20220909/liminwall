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
  // Aborted when the run exceeds its time limit. Pass it to the request: a browser opens only six
  // connections to one server, and a request without an answer would keep one of them.
  readonly signal: AbortSignal;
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

// Runs never overlap, so a request without an answer would otherwise end its poll for good.
const RUN_TIMEOUT_MS = 30_000;

const DEFAULT_TIMERS: VisibilityPollerTimer = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
};

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof value === "object" && value !== null && "then" in value && typeof value.then === "function";
}

// Visibility-aware polling controller: pauses timers while the tab is hidden,
// immediately re-syncs once when the tab becomes visible, prevents overlapping
// in-flight executions, and gives up on a run that takes too long.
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
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const isVisible = () => doc?.visibilityState !== "hidden";

  const clearTimer = () => {
    if (timerId !== null) {
      timers.clearTimeout(timerId);
      timerId = null;
    }
  };

  const clearRunTimeout = () => {
    if (timeoutId !== null) {
      timers.clearTimeout(timeoutId);
      timeoutId = null;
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

  // False when the run no longer counts: the poller was stopped, or it gave up on the run.
  const finish = (runGen: number) => {
    if (generation !== runGen) return false;
    activeRunGen = null;
    clearRunTimeout();
    return true;
  };

  const finishSuccess = (runGen: number, value: unknown) => {
    if (!finish(runGen)) return;
    if (value === false) {
      stoppedByCallback = true;
      return;
    }
    schedule(intervalMs);
  };

  const fail = (error: unknown) => {
    onError?.(error);
    schedule(errorIntervalMs ?? intervalMs);
  };

  const finishError = (runGen: number, error: unknown) => {
    if (finish(runGen)) fail(error);
  };

  const run = () => {
    if (!running || activeRunGen === generation) return;
    clearTimer();
    const runGen = generation;
    activeRunGen = runGen;
    const isActive = () => running && generation === runGen;
    const controller = new AbortController();
    timeoutId = timers.setTimeout(() => {
      timeoutId = null;
      generation++;
      const error = new Error("タイムアウトしました");
      controller.abort(error);
      fail(error);
    }, RUN_TIMEOUT_MS);

    let result: unknown;
    try {
      result = fn({ isActive, signal: controller.signal });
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
    clearRunTimeout();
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
