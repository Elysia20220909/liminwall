"use client";

import { ArrowRight, BookOpen, FileText, Hash, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { GlossaryEntry, RfcItem, SiteDictionary } from "@/data/types";
import { type Locale, localePath } from "@/lib/i18n";

interface CommandSearchProps {
  locale: Locale;
  chrome: SiteDictionary["chrome"];
  rfcs: RfcItem[];
  glossary: GlossaryEntry[];
}

interface SearchResultItem {
  id: string;
  group: "pages" | "rfcs" | "glossary";
  title: string;
  subtitle: string;
  badge: string;
  href: string;
  keywords: string;
}

export function CommandSearch({ locale, chrome, rfcs, glossary }: CommandSearchProps) {
  const router = useRouter();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const allItems = useMemo<SearchResultItem[]>(() => {
    const pages: SearchResultItem[] = [
      {
        id: "page-home",
        group: "pages",
        title: locale === "ja" ? "ホーム — Liminwall" : "Home — Liminwall",
        subtitle:
          locale === "ja"
            ? "防御専用境界・ICE・Liminal Space・AegisLoop・PQC・実画面"
            : "Defense-Only boundary, ICE, Liminal Space, AegisLoop, PQC, real UI",
        badge: "PAGE",
        href: localePath(locale),
        keywords: "home index overview ice liminal aegisloop pqc defense-only",
      },
      {
        id: "page-quickstart",
        group: "pages",
        title: locale === "ja" ? "クイックスタート・導入手順" : "Quickstart & Deployment",
        subtitle:
          locale === "ja"
            ? "Docker Compose 最短起動・全機能ビルド・AI Studio API・開発コマンド"
            : "Docker Compose launch, Full Build, AI Studio APIs, dev test commands",
        badge: "GUIDE",
        href: localePath(locale, "quickstart"),
        keywords: "quickstart docker compose install setup full build ai studio cli",
      },
      {
        id: "page-rfcs",
        group: "pages",
        title: locale === "ja" ? "アーキテクチャ & RFC 0001–0011" : "Architecture & RFC 0001–0011",
        subtitle:
          locale === "ja"
            ? "全 11 件の設計仕様・不変条件・実装パッケージ索引"
            : "Searchable index of all 11 RFC specifications, invariants, and packages",
        badge: "SPEC",
        href: localePath(locale, "rfcs"),
        keywords: "rfc architecture spec 0001 0002 0003 0004 0005 0006 0007 0008 0009 0010 0011",
      },
      {
        id: "page-detections",
        group: "pages",
        title: locale === "ja" ? "検知・防御リソース" : "Defense & Detection Resources",
        subtitle:
          locale === "ja"
            ? "Sigma 9 ルール・Suricata 署名・MITRE ATT&CK・IoC・ホストトリアージ"
            : "9 Sigma rules, Suricata signatures, MITRE ATT&CK, CSV/MISP IoCs, host triage",
        badge: "BLUE",
        href: localePath(locale, "detections"),
        keywords: "sigma suricata mitre attack ioc misp triage detections rules",
      },
      {
        id: "page-whitehat",
        group: "pages",
        title: locale === "ja" ? "ホワイトハット方針・法令告知" : "Whitehat Policy & Legal Notice",
        subtitle:
          locale === "ja"
            ? "所有・書面許可の原則・禁止事項・日米関連法令要旨"
            : "Authorized-use principles, prohibitions, Japan & US legal summaries",
        badge: "LEGAL",
        href: localePath(locale, "legal/whitehat"),
        keywords: "whitehat legal policy authorization cfaa japan law disclosure",
      },
      {
        id: "page-terms",
        group: "pages",
        title: locale === "ja" ? "利用規約（日本語）" : "Terms of Use (English)",
        subtitle:
          locale === "ja"
            ? "AGPL-3.0 との関係・No Hack Back・無保証・日本法準拠・東京地裁管轄"
            : "AGPL-3.0 relationship, No Hack Back, AS-IS, Japan law, Tokyo District Court",
        badge: "TERMS",
        href: localePath(locale, "legal/terms"),
        keywords: "terms of use tokyo district court agpl no hack back warranty",
      },
      {
        id: "page-notice",
        group: "pages",
        title:
          locale === "ja" ? "由来・帰属・ライセンス（NOTICE）" : "Provenance, Attribution & NOTICE",
        subtitle:
          locale === "ja"
            ? "GNU AGPL-3.0 第 5 条 (a) 改変告知と派生元 4 件の帰属"
            : "GNU AGPL-3.0 §5(a) modification history and 4 upstream attributions",
        badge: "NOTICE",
        href: localePath(locale, "legal/notice"),
        keywords: "notice attribution artex norma license agpl-3.0 provenance",
      },
    ];

    const rfcItems: SearchResultItem[] = rfcs.map((rfc) => ({
      id: `rfc-${rfc.id}`,
      group: "rfcs",
      title: `${rfc.number} — ${rfc.title}`,
      subtitle: rfc.summary,
      badge: rfc.number,
      href: `${localePath(locale, "rfcs")}#${rfc.id}`,
      keywords: `${rfc.number} ${rfc.title} ${rfc.summary} ${rfc.invariant} ${rfc.packages.join(" ")}`,
    }));

    const glossaryItems: SearchResultItem[] = glossary.map((entry, idx) => ({
      id: `glossary-${idx}`,
      group: "glossary",
      title: entry.term,
      subtitle: entry.definition,
      badge: entry.rfc ?? "TERM",
      href: localePath(locale, "rfcs"),
      keywords: `${entry.term} ${entry.definition} ${entry.rfc ?? ""}`,
    }));

    return [...pages, ...rfcItems, ...glossaryItems];
  }, [locale, rfcs, glossary]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems.slice(0, 12);
    return allItems
      .filter((item) => {
        const hay = `${item.title} ${item.subtitle} ${item.badge} ${item.keywords}`.toLowerCase();
        return q.split(/\s+/).every((part) => hay.includes(part));
      })
      .slice(0, 18);
  }, [allItems, query]);

  const openSearch = useCallback((explicitOpener?: HTMLElement | null) => {
    const active =
      explicitOpener ??
      (document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : triggerRef.current);
    openerRef.current = active;
    setQuery("");
    setActiveIndex(0);
    setOpen(true);
  }, []);

  const closeSearch = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) {
      const target = openerRef.current?.isConnected ? openerRef.current : triggerRef.current;
      if (target) {
        target.focus();
        queueMicrotask(() => {
          if (target.isConnected) target.focus();
        });
      }
    }
  }, []);

  const navigateTo = useCallback(
    (href: string) => {
      closeSearch(false);
      router.push(href);
    },
    [closeSearch, router],
  );

  useEffect(() => {
    function onGlobalKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (open) {
          closeSearch(true);
        } else {
          openSearch();
        }
      }
    }
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, [open, openSearch, closeSearch]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  function handleDialogKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeSearch(true);
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
      );
      return;
    }

    if (event.key === "Enter" && document.activeElement === inputRef.current) {
      const target = filtered[activeIndex];
      if (target) {
        event.preventDefault();
        navigateTo(target.href);
      }
      return;
    }

    if (event.key === "Tab" && dialogRef.current) {
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  const groupLabel = (group: SearchResultItem["group"]) => {
    if (group === "pages") return chrome.searchGroupPages;
    if (group === "rfcs") return chrome.searchGroupRfcs;
    return chrome.searchGroupGlossary;
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="search-trigger"
        onClick={() => openSearch(triggerRef.current)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="Control+K Meta+K"
        aria-label={chrome.searchButton}
        className="ui-transition-fast inline-flex h-9 cursor-pointer items-center gap-2 rounded-[6px] border border-[var(--edge)] bg-[var(--panel)] px-2.5 text-[12px] text-[var(--text-secondary)] hover:border-[var(--edge-strong)] hover:bg-[var(--raised)] hover:text-[var(--text)]"
      >
        <Search size={14} strokeWidth={1.75} aria-hidden="true" />
        <span className="hidden xl:inline">{chrome.searchButton}</span>
        <kbd className="keycap hidden sm:inline-flex">Ctrl K</kbd>
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[10vh]">
          <button
            type="button"
            tabIndex={-1}
            aria-label={chrome.searchClose}
            onClick={() => closeSearch(true)}
            className="fixed inset-0 cursor-default border-0 bg-[var(--scrim)] p-0"
          />
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onKeyDown={handleDialogKeyDown}
            style={{ boxShadow: "var(--shadow-overlay)" }}
            className="relative z-10 flex max-h-[76vh] w-full max-w-[620px] flex-col overflow-hidden rounded-[8px] border border-[var(--edge-strong)] bg-[var(--overlay)]"
          >
            <h2 id={titleId} className="sr-only">
              {chrome.searchButton}
            </h2>

            <div className="flex items-center gap-2.5 border-b border-[var(--edge)] bg-[var(--panel)] px-3.5 py-2.5">
              <Search
                size={16}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0 text-[var(--text-faint)]"
              />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder={chrome.searchPlaceholder}
                aria-label={chrome.searchPlaceholder}
                autoComplete="off"
                spellCheck={false}
                className="min-w-0 flex-1 border-0 bg-transparent text-[14px] text-[var(--text)] placeholder:text-[var(--text-faint)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => closeSearch(true)}
                aria-label={chrome.searchClose}
                className="btn-icon h-7 w-7 shrink-0"
              >
                <X size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <div className="px-4 py-8 text-center text-[13px] text-[var(--text-secondary)]">
                  {chrome.searchEmpty}
                </div>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {filtered.map((item, idx) => {
                    const prev = filtered[idx - 1];
                    const showGroupHeader = !prev || prev.group !== item.group;
                    const isActive = idx === activeIndex;
                    return (
                      <li key={item.id}>
                        {showGroupHeader ? (
                          <div className="px-2.5 pb-1 pt-2 font-mono text-[10px] font-semibold tracking-[0.06em] text-[var(--text-faint)] uppercase">
                            {groupLabel(item.group)}
                          </div>
                        ) : null}
                        <button
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => navigateTo(item.href)}
                          className={`ui-transition-fast flex w-full cursor-pointer items-start justify-between gap-3 rounded-[6px] border px-3 py-2 text-left ${
                            isActive
                              ? "border-[var(--edge-strong)] bg-[var(--raised)]"
                              : "border-transparent bg-transparent hover:bg-[var(--raised)]"
                          }`}
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span
                              aria-hidden="true"
                              className="mt-0.5 shrink-0 text-[var(--text-faint)]"
                            >
                              {item.group === "pages" ? (
                                <FileText size={14} strokeWidth={1.75} />
                              ) : item.group === "rfcs" ? (
                                <Hash size={14} strokeWidth={1.75} />
                              ) : (
                                <BookOpen size={14} strokeWidth={1.75} />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-semibold text-[var(--text)]">
                                {item.title}
                              </div>
                              <div className="line-clamp-1 text-[12px] text-[var(--text-secondary)]">
                                {item.subtitle}
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2 pt-0.5">
                            <span className="font-mono text-[10px] font-semibold text-[var(--text-faint)] tabular">
                              {item.badge}
                            </span>
                            <ArrowRight
                              size={13}
                              strokeWidth={1.75}
                              aria-hidden="true"
                              className="text-[var(--text-faint)]"
                            />
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--edge)] bg-[var(--raised)] px-3.5 py-2 font-mono text-[11px] text-[var(--text-faint)]">
              <span>{chrome.searchHint}</span>
              <span className="tabular">{filtered.length}</span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
