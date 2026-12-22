import Link from "next/link";
import type { NavItem, SiteDictionary } from "@/data/types";
import { type Locale, localePath, REPO_URL } from "@/lib/i18n";
import { LiminwallMark } from "./LiminwallMark";

interface SiteFooterProps {
  locale: Locale;
  footer: SiteDictionary["footer"];
}

function FooterLinkList({
  locale,
  title,
  items,
}: {
  locale: Locale;
  title: string;
  items: NavItem[];
}) {
  return (
    <div>
      <h2 className="m-0 mb-3 font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--text-faint)] uppercase">
        {title}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((item) => {
          const isExternal = item.href.startsWith("http://") || item.href.startsWith("https://");
          const href = isExternal
            ? item.href
            : item.href.startsWith("#")
              ? `${localePath(locale)}${item.href}`
              : item.href.startsWith("/")
                ? item.href
                : localePath(locale, item.href);
          return (
            <li key={item.id}>
              {isExternal ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-transition-fast text-[13px] text-[var(--text-secondary)] no-underline hover:text-[var(--text)] hover:underline"
                >
                  {item.label}
                </a>
              ) : (
                <Link
                  href={href}
                  className="ui-transition-fast text-[13px] text-[var(--text-secondary)] no-underline hover:text-[var(--text)] hover:underline"
                >
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function SiteFooter({ locale, footer }: SiteFooterProps) {
  return (
    <footer className="bg-[var(--ground)]">
      <div className="bp-shell">
        <div className="grid grid-cols-1 gap-10 px-5 py-12 sm:px-7 lg:grid-cols-12 lg:gap-8 lg:px-8">
          <div className="flex flex-col gap-4 lg:col-span-4">
            <Link
              href={localePath(locale)}
              className="inline-flex w-fit items-center gap-2.5 text-[var(--text)] no-underline"
            >
              <LiminwallMark size={20} />
              <span className="font-mono text-[13px] font-semibold tracking-[0.1em]">
                LIMINWALL
              </span>
            </Link>
            <p className="m-0 max-w-[36ch] text-[13px] leading-[1.65] text-[var(--text-secondary)]">
              {footer.summary}
            </p>
            <p className="m-0 font-mono text-[11px] leading-[1.6] text-[var(--text-faint)]">
              {footer.licenseNote}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 lg:col-span-8">
            <FooterLinkList locale={locale} title={footer.colProduct} items={footer.linksProduct} />
            <FooterLinkList
              locale={locale}
              title={footer.colArchitecture}
              items={footer.linksArchitecture}
            />
            <FooterLinkList locale={locale} title={footer.colDefense} items={footer.linksDefense} />
            <FooterLinkList
              locale={locale}
              title={footer.colGovernance}
              items={footer.linksGovernance}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--edge)] px-5 py-4 sm:px-7 lg:px-8">
          <p className="m-0 font-mono text-[11px] text-[var(--text-faint)]">{footer.bottomNote}</p>
          <div className="flex items-center gap-4 font-mono text-[11px]">
            <Link
              href={localePath("ja")}
              hrefLang="ja"
              className="ui-transition-fast text-[var(--text-secondary)] no-underline hover:text-[var(--text)]"
            >
              日本語
            </Link>
            <span aria-hidden="true" className="text-[var(--text-faint)]">
              /
            </span>
            <Link
              href={localePath("en")}
              hrefLang="en"
              className="ui-transition-fast text-[var(--text-secondary)] no-underline hover:text-[var(--text)]"
            >
              English
            </Link>
            <span aria-hidden="true" className="text-[var(--text-faint)]">
              /
            </span>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-transition-fast text-[var(--text-secondary)] no-underline hover:text-[var(--text)]"
            >
              GitHub
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
