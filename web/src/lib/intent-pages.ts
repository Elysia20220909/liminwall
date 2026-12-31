import type { TaskNode } from "./types";

// The worker (intent) list of a task: the newest page, which is polled, and the older pages loaded
// so far. A hidden tab does not poll, so more workers than one page holds can appear between two
// polls. The list therefore knows which ids it has really loaded, and treats what lies between two
// loaded ranges as workers to fetch.

export interface IntentPage {
  readonly items: TaskNode[]; // newest first
  readonly hasMore: boolean; // workers older than this page exist
}

// Every worker from `newest` down to `oldest` is loaded; `oldest` is 0 when nothing older exists.
interface LoadedRange {
  readonly newest: number;
  readonly oldest: number;
}

export interface IntentPages {
  readonly first: TaskNode[];
  readonly older: TaskNode[];
  readonly loaded: readonly LoadedRange[]; // newest first, with workers to fetch between two entries
}

export const NO_INTENT_PAGES: IntentPages = { first: [], older: [], loaded: [] };

// Pages one poll may fetch below the newest page. A longer gap is closed by the polls after it.
export const MAX_CATCH_UP_PAGES = 10;

// A worker in one of these states stays as it is. Any other can change, a blocked one by a rerun.
const FINAL_STATES = new Set(["done", "deleted"]);

function oldestId(items: readonly TaskNode[]): number {
  return items.reduce((oldest, item) => Math.min(oldest, Number(item.id)), Infinity);
}

function newestId(items: readonly TaskNode[]): number {
  return items.reduce((newest, item) => Math.max(newest, Number(item.id)), 0);
}

function addRange(loaded: readonly LoadedRange[], added: LoadedRange): LoadedRange[] {
  const joined: LoadedRange[] = [];
  for (const range of [...loaded, added].sort((a, b) => b.newest - a.newest)) {
    const above = joined.at(-1);
    if (above && range.newest >= above.oldest - 1) {
      joined[joined.length - 1] = { newest: above.newest, oldest: Math.min(above.oldest, range.oldest) };
    } else {
      joined.push(range);
    }
  }
  return joined;
}

// Nothing from the row `id` upwards counts as loaded any more. A range that becomes empty stays: it
// marks where the next loaded rows begin.
function forgetFrom(loaded: readonly LoadedRange[], id: number): LoadedRange[] {
  return loaded.map((range) => ({ ...range, newest: Math.min(range.newest, id - 1) }));
}

// A page holds every worker that exists in its range. A listed row missing from it was deleted.
function rangeOf(page: IntentPage, newest: number): LoadedRange {
  return { newest, oldest: page.hasMore ? oldestId(page.items) : 0 };
}

function addNewestPage(pages: IntentPages, page: IntentPage): IntentPages {
  if (page.items === pages.first) return pages; // 304: the cached rows, so nothing re-renders
  const range = rangeOf(page, newestId(page.items));
  if (!page.hasMore) return { first: page.items, older: [], loaded: [range] };
  // Rows pushed off the page stay listed. The last poll can be long ago, so an unfinished worker
  // may have changed since then: unless this page holds it, the catch-up has to read it again.
  const unfinished = pages.first.filter((row) => !FINAL_STATES.has(row.state));
  return {
    first: page.items,
    older: [...pages.older, ...pages.first].filter((row) => Number(row.id) < range.oldest),
    loaded: addRange(forgetFrom(pages.loaded, oldestId(unfinished)), range),
  };
}

/** Adds the page that was requested with `before`. In a gap, it adds no more than the gap lacks. */
export function addOlderPage(pages: IntentPages, before: number, page: IntentPage): IntentPages {
  const { newest, oldest } = rangeOf(page, before - 1);
  const next = pages.loaded.find((range) => range.newest < before);
  const range = { newest, oldest: Math.max(oldest, next ? next.newest + 1 : 0) };
  const isWithin = (row: TaskNode) => Number(row.id) <= range.newest && Number(row.id) >= range.oldest;
  return {
    first: pages.first,
    older: [...pages.older.filter((row) => !isWithin(row)), ...page.items.filter(isWithin)],
    loaded: addRange(pages.loaded, range),
  };
}

/** The `before` of the next older page, or 0 when every worker is loaded. Gaps come first. */
export function olderIntentsCursor(pages: IntentPages): number {
  return pages.loaded[0]?.oldest ?? 0;
}

/** Loads the newest page, then pages down while there are workers to fetch between it and the rest. */
export async function syncIntentPages({
  fetchPage,
  update,
  isActive,
}: {
  fetchPage: (before: number) => Promise<IntentPage>;
  update: (change: (pages: IntentPages) => IntentPages) => IntentPages;
  isActive: () => boolean;
}): Promise<void> {
  const newest = await fetchPage(0);
  if (!isActive()) return;
  let pages = update((current) => addNewestPage(current, newest));
  for (let count = 0; count < MAX_CATCH_UP_PAGES && pages.loaded.length > 1; count++) {
    const before = olderIntentsCursor(pages);
    const page = await fetchPage(before);
    if (!isActive()) return;
    pages = update((current) => addOlderPage(current, before, page));
  }
}
