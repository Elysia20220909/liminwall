"use client";

import { Menu, Moon, Sun, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { GlossaryEntry, RfcItem, SiteDictionary } from "@/data/types";
import { type Locale, localePath, REPO_URL, swapLocaleInPath } from "@/lib/i18n";
import { CommandSearch } from "./CommandSearch";
import { LiminwallMark } from "./LiminwallMark";

interface SiteHeaderProps {
  locale: Locale;
  chrome: SiteDictionary["chrome"];
  rfcs: RfcItem[];
  glossary: GlossaryEntry[];
}

function resolveNavHref(locale: Locale, href: string): string {
  if (href.startsWith("#")) return `${localePath(locale)}${href}`;
  if (href.startsWith("/")) return href;
  return localePath(locale, href);
}

export function SiteHeader({ locale, chrome, rfcs, glossary }: SiteHeaderProps) {
  const pathname = usePathname() || localePath(locale);
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const [isDark, setIsDark] = useState(false);

  const menuOpen = menuPath === pathname;
  const otherLocale: Locale = locale === "ja" ? "en" : "ja";
  const switchedHref = swapLocaleInPath(pathname, otherLocale);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  function handleThemeToggle() {
    const nextDark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", nextDark);
    try {
      localStorage.setItem("liminwall-theme", nextDark ? "dark" : "light");
    } catch {
      // Ignore restricted storage
    }
    setIsDark(nextDark);
  }

  function handleLocaleClick() {
    try {
      localStorage.setItem("liminwall-locale", otherLocale);
    } catch {
      // Ignore restricted storage
    }
  }

  const normalizedPath = pathname.endsWith("/") ? pathname : `${pathname}/`;

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--edge)] bg-[var(--ground)]">
      <div className="bp-shell">
        <div className="flex h-14 items-center justify-between gap-3 px-5 sm:px-7 lg:px-6">
          <Link
            href={localePath(locale)}
            className="inline-flex shrink-0 items-center gap-2.5 text-[var(--text)] no-underline"
          >
            <LiminwallMark size={20} />
            <span className="font-mono text-[13px] font-semibold tracking-[0.1em]">LIMINWALL</span>
          </Link>

          <nav aria-label={chrome.navLabel} className="hidden items-center gap-0.5 lg:flex">
            {chrome.navItems.map((item) => {
              const targetHref = resolveNavHref(locale, item.href);
              const isPageMatch =
                !item.href.startsWith("#") &&
                (normalizedPath === targetHref ||
                  (item.id === "legal" && normalizedPath.includes("/legal/")));
              return (
                <Link
                  key={item.id}
                  href={targetHref}
                  aria-current={isPageMatch ? "page" : undefined}
                  className={`ui-transition-fast whitespace-nowrap rounded-[5px] px-2 py-1.5 text-[12.5px] font-medium no-underline xl:px-2.5 xl:text-[13px] ${
                    isPageMatch
                      ? "bg-[var(--raised)] text-[var(--text)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--raised)] hover:text-[var(--text)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5">
            <CommandSearch locale={locale} chrome={chrome} rfcs={rfcs} glossary={glossary} />

            <Link
              href={switchedHref}
              hrefLang={otherLocale}
              lang={otherLocale}
              onClick={handleLocaleClick}
              data-testid="locale-switch"
              aria-label={chrome.localeSwitchLabel}
              className="ui-transition-fast inline-flex h-9 items-center justify-center rounded-[6px] border border-[var(--edge)] bg-[var(--panel)] px-2.5 font-mono text-[11.5px] font-semibold text-[var(--text)] no-underline hover:border-[var(--edge-strong)] hover:bg-[var(--raised)]"
            >
              {otherLocale === "en" ? "EN" : "日本語"}
            </Link>

            <button
              type="button"
              onClick={handleThemeToggle}
              data-testid="theme-toggle"
              aria-label={isDark ? chrome.themeToLight : chrome.themeToDark}
              aria-pressed={isDark}
              className="btn-icon"
            >
              <span className="theme-icon-sun" aria-hidden="true">
                <Sun size={15} strokeWidth={1.75} />
              </span>
              <span className="theme-icon-moon" aria-hidden="true">
                <Moon size={15} strokeWidth={1.75} />
              </span>
            </button>

            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={chrome.githubLabel}
              className="btn-icon hidden sm:inline-flex"
            >
              <span className="sr-only">{chrome.githubLabel}</span>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.53 2.87 8.37 6.84 9.73.5.09.68-.22.68-.49 0-.24-.01-1.05-.01-1.9-2.78.62-3.37-1.21-3.37-1.21-.45-1.19-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.08 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.31.1-2.73 0 0 .84-.28 2.75 1.05A9.35 9.35 0 0 1 12 6.84c.85 0 1.71.12 2.51.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.42.2 2.47.1 2.73.64.72 1.03 1.64 1.03 2.76 0 3.95-2.34 4.82-4.57 5.07.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.27 10.27 0 0 0 22 12.26C22 6.58 17.52 2 12 2Z" />
              </svg>
            </a>

            <button
              type="button"
              onClick={() => setMenuPath((prev) => (prev === pathname ? null : pathname))}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? chrome.menuClose : chrome.menuOpen}
              className="btn-icon lg:hidden"
            >
              {menuOpen ? (
                <X size={16} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Menu size={16} strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <nav
            aria-label={chrome.navLabel}
            className="border-t border-[var(--edge)] bg-[var(--panel)] px-5 py-3 sm:px-7 lg:hidden"
          >
            <ul className="m-0 grid list-none grid-cols-2 gap-1.5 p-0 sm:grid-cols-4">
              {chrome.navItems.map((item) => {
                const targetHref = resolveNavHref(locale, item.href);
                const isPageMatch =
                  !item.href.startsWith("#") &&
                  (normalizedPath === targetHref ||
                    (item.id === "legal" && normalizedPath.includes("/legal/")));
                return (
                  <li key={item.id}>
                    <Link
                      href={targetHref}
                      onClick={() => setMenuPath(null)}
                      aria-current={isPageMatch ? "page" : undefined}
                      className={`ui-transition-fast block rounded-[5px] border px-3 py-2 text-[13px] font-medium no-underline ${
                        isPageMatch
                          ? "border-[var(--edge-strong)] bg-[var(--raised)] text-[var(--text)]"
                          : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--raised)] hover:text-[var(--text)]"
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 flex items-center justify-between border-t border-[var(--edge)] pt-3 sm:hidden">
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-[12px] text-[var(--accent)] no-underline hover:underline"
              >
                {chrome.githubLabel} ↗
              </a>
            </div>
          </nav>
        ) : null}
      </div>
    </header>
  );
}
