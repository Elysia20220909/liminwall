"use client";

import { ExternalLink, RotateCcw, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { RfcCategory, SiteDictionary } from "@/data/types";
import { REPO_URL } from "@/lib/i18n";

interface RfcExplorerProps {
  rfcsPage: SiteDictionary["rfcsPage"];
}

const CATEGORIES: RfcCategory[] = [
  "all",
  "defense",
  "isolation",
  "crypto",
  "containment",
  "supply-chain",
  "training",
];

export function RfcExplorer({ rfcsPage }: RfcExplorerProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<RfcCategory>("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rfcsPage.items.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      const hay =
        `${item.number} ${item.title} ${item.summary} ${item.invariant} ${item.status} ${item.packages.join(" ")}`.toLowerCase();
      return q.split(/\s+/).every((part) => hay.includes(part));
    });
  }, [rfcsPage.items, query, category]);

  const countText = rfcsPage.countTemplate
    .replace("{count}", String(filtered.length))
    .replace("{shown}", String(filtered.length))
    .replace("{total}", String(rfcsPage.items.length));

  function handleReset() {
    setQuery("");
    setCategory("all");
  }

  return (
    <div data-testid="rfc-explorer">
      <div className="mb-6 flex flex-col gap-4 rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <label htmlFor="rfc-search-input" className="sr-only">
              {rfcsPage.searchLabel}
            </label>
            <Search
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-faint)]"
            />
            <input
              id="rfc-search-input"
              data-testid="rfc-search-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={rfcsPage.searchPlaceholder}
              autoComplete="off"
              className="h-10 w-full rounded-[6px] border border-[var(--edge-strong)] bg-[var(--ground)] pl-9 pr-3 text-[13.5px] text-[var(--text)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
          <div
            aria-live="polite"
            data-testid="rfc-count"
            className="shrink-0 font-mono text-[12px] font-medium text-[var(--text-faint)] tabular"
          >
            {countText}
          </div>
        </div>

        <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 p-0">
          <legend className="sr-only">{rfcsPage.searchLabel}</legend>
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                data-testid={`rfc-cat-${cat}`}
                onClick={() => setCategory(cat)}
                className={`ui-transition-fast cursor-pointer rounded-[5px] border px-2.5 py-1 font-mono text-[11.5px] font-medium ${
                  active
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                    : "border-[var(--edge)] bg-[var(--ground)] text-[var(--text-secondary)] hover:border-[var(--edge-strong)] hover:text-[var(--text)]"
                }`}
              >
                {rfcsPage.categoryLabels[cat]}
              </button>
            );
          })}
        </fieldset>
      </div>

      {filtered.length === 0 ? (
        <div
          data-testid="rfc-empty-state"
          className="flex flex-col items-center justify-center gap-3 rounded-[8px] border border-dashed border-[var(--edge-strong)] bg-[var(--panel)] px-6 py-12 text-center"
        >
          <div className="font-mono text-[12px] font-semibold text-[var(--text-faint)]">
            0 / {rfcsPage.items.length}
          </div>
          <h3 className="m-0 text-[16px] font-semibold text-[var(--text)]">
            {rfcsPage.emptyTitle}
          </h3>
          <p className="m-0 max-w-[44ch] text-[13.5px] text-[var(--text-secondary)]">
            {rfcsPage.emptyBody}
          </p>
          <button
            type="button"
            data-testid="rfc-reset-button"
            onClick={handleReset}
            className="btn-secondary mt-1 h-9 px-3.5 text-[13px]"
          >
            <RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{rfcsPage.resetFilter}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filtered.map((rfc) => (
            <article
              key={rfc.id}
              id={rfc.id}
              className="rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-5"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--edge)] pb-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className="ice-badge"
                    style={{ ["--badge-color" as string]: "var(--accent)" }}
                  >
                    <span className="ice-pip" aria-hidden="true" />
                    <span>{rfc.number}</span>
                  </span>
                  <h2 className="m-0 text-[17px] font-semibold text-[var(--text)]">{rfc.title}</h2>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--text-faint)]">
                  <span>{rfcsPage.categoryLabels[rfc.category]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--text-secondary)]">{rfc.status}</span>
                </div>
              </div>

              <p className="m-0 mb-4 text-[14px] text-[var(--text-secondary)]">{rfc.summary}</p>

              <div className="mb-4 rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] px-3.5 py-2.5">
                <div className="mb-1 font-mono text-[10.5px] font-semibold tracking-[0.04em] text-[var(--text-faint)] uppercase">
                  {rfcsPage.labelInvariant}
                </div>
                <div className="font-mono text-[12px] leading-[1.6] text-[var(--text)]">
                  {rfc.invariant}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 font-mono text-[11px] text-[var(--text-faint)]">
                    {rfcsPage.labelPackages}:
                  </span>
                  {rfc.packages.map((pkg) => (
                    <code
                      key={pkg}
                      className="break-token rounded-[4px] border border-[var(--edge)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]"
                    >
                      {pkg}
                    </code>
                  ))}
                </div>
                <a
                  href={`${REPO_URL}/blob/main/${rfc.docPath}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-transition-fast inline-flex items-center gap-1.5 font-mono text-[12px] font-medium text-[var(--accent)] no-underline hover:underline"
                >
                  <span>{rfcsPage.labelSpecLink}</span>
                  <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
