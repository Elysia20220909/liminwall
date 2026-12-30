import { DATE_LOCALE } from "@/i18n/config";

const EMPTY_VALUE = "—";

type DateFormatter = Pick<Intl.DateTimeFormat, "format">;

function browserTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// It can change while the page is open, for example on a journey. Looking when the tab is shown is enough.
let timeZone = browserTimeZone();
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    timeZone = browserTimeZone();
  });
}

/**
 * Formats dates in `DATE_LOCALE`. Building an `Intl.DateTimeFormat` is slow, so it is kept; but it stays
 * in the time zone it was built in, so it is built again once the browser's zone has changed.
 */
export function createDateFormatter(options: Intl.DateTimeFormatOptions): DateFormatter {
  let formatter: Intl.DateTimeFormat | undefined;
  let formatterZone: string | undefined;
  return {
    format(date) {
      if (!formatter || formatterZone !== timeZone) {
        formatter = new Intl.DateTimeFormat(DATE_LOCALE, options);
        formatterZone = timeZone;
      }
      return formatter.format(date);
    },
  };
}

const DEFAULT_DATE_TIME_FORMATTER = createDateFormatter({
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

const CUSTOM_DATE_TIME_FORMATTERS = new Map<string, DateFormatter>();
const MAX_CUSTOM_FORMATTERS = 32;

function getDateTimeFormatter(options?: Intl.DateTimeFormatOptions): DateFormatter {
  if (!options) return DEFAULT_DATE_TIME_FORMATTER;
  const key = Object.keys(options)
    .sort()
    .map((k) => `${k}=${String(options[k as keyof Intl.DateTimeFormatOptions])}`)
    .join("|");
  const cached = CUSTOM_DATE_TIME_FORMATTERS.get(key);
  if (cached) return cached;
  const formatter = createDateFormatter(options);
  if (CUSTOM_DATE_TIME_FORMATTERS.size >= MAX_CUSTOM_FORMATTERS) {
    const oldest = CUSTOM_DATE_TIME_FORMATTERS.keys().next().value;
    if (oldest !== undefined) CUSTOM_DATE_TIME_FORMATTERS.delete(oldest);
  }
  CUSTOM_DATE_TIME_FORMATTERS.set(key, formatter);
  return formatter;
}

/**
 * Formats a byte count into a compact human-readable string
 * (e.g. `512 B`, `1.4 KB`, `3.2 MB`, `1.8 GB`).
 */
export function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return EMPTY_VALUE;
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

/**
 * Formats a token count compactly (e.g. `420`, `1.2k`, `24k`, `2.4M`).
 */
export function fmtTokens(n: number): string {
  if (!Number.isFinite(n) || n < 0) return EMPTY_VALUE;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}k`;
  return String(Math.round(n));
}

/**
 * Formats a millisecond duration compactly (e.g. `120ms`, `4.2s`, `1m30s`, `2h05m`, `1d 3h`).
 */
export function fmtDurationMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return EMPTY_VALUE;
  if (ms < 1_000) return `${Math.round(ms)}ms`;
  const totalSec = Math.floor(ms / 1_000);
  if (totalSec < 60) {
    return totalSec < 10 ? `${(ms / 1_000).toFixed(1)}s` : `${totalSec}s`;
  }
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) return `${totalMin}m${String(totalSec % 60).padStart(2, "0")}s`;
  const totalHours = Math.floor(totalMin / 60);
  if (totalHours < 24) return `${totalHours}h${String(totalMin % 60).padStart(2, "0")}m`;
  const days = Math.floor(totalHours / 24);
  return `${days}d ${totalHours % 24}h`;
}

/**
 * Formats an ISO timestamp string or Unix timestamp (seconds or milliseconds)
 * using `DATE_LOCALE`. Returns `"—"` when missing or unparseable.
 */
export function fmtDateTime(
  iso: string | number | null | undefined,
  options?: Intl.DateTimeFormatOptions,
): string {
  if (iso == null || iso === "") return EMPTY_VALUE;
  let date: Date;
  if (typeof iso === "number") {
    if (!Number.isFinite(iso) || iso <= 0) return EMPTY_VALUE;
    date = new Date(iso < 1e11 ? iso * 1000 : iso);
  } else {
    date = new Date(iso);
  }
  if (Number.isNaN(date.getTime())) return EMPTY_VALUE;
  return getDateTimeFormatter(options).format(date);
}
