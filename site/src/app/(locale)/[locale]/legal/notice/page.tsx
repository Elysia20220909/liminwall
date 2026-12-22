import { ExternalLink, Scale } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary } from "@/data";
import { isLocale, LOCALES, localePath, pageAlternates } from "@/lib/i18n";

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dict = getDictionary(locale);
  return {
    title: dict.meta.noticeTitle,
    description: dict.meta.noticeDescription,
    alternates: pageAlternates(locale, "legal/notice"),
  };
}

export default async function NoticePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const l = dict.legal;

  return (
    <div>
      <section className="bp-datum">
        <div className="bp-shell bp-ticks px-5 py-12 sm:px-7 lg:px-8 lg:py-16">
          <div className="max-w-[820px]">
            <div className="mb-3 font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)] tabular">
              {l.noticeIndex}
            </div>
            <h1 className="m-0 mb-4 text-[30px] font-semibold text-[var(--text)] sm:text-[38px]">
              {l.noticeTitle}
            </h1>
            <p className="m-0 text-[15.5px] leading-[1.75] text-[var(--text-secondary)]">
              {l.noticeLead}
            </p>
          </div>
        </div>
      </section>

      <section className="bp-datum">
        <div className="bp-shell bp-ticks">
          <div className="bp-monograph">
            <div className="bp-rail">
              <div className="bp-rail-sticky">
                <div className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--text-faint)]">
                  {locale === "ja" ? "関連法務文書" : "LEGAL DOCUMENTS"}
                </div>
                <nav aria-label={locale === "ja" ? "法務ナビゲーション" : "Legal navigation"}>
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]">
                    <li>
                      <Link
                        href={localePath(locale, "legal/whitehat")}
                        className="ui-transition-fast block rounded-[5px] px-3 py-2 text-[var(--text-secondary)] no-underline hover:bg-[var(--raised)] hover:text-[var(--text)]"
                      >
                        {locale === "ja" ? "ホワイトハット方針・法令" : "Whitehat Policy & Law"}
                      </Link>
                    </li>
                    <li>
                      <Link
                        href={localePath(locale, "legal/terms")}
                        className="ui-transition-fast block rounded-[5px] px-3 py-2 text-[var(--text-secondary)] no-underline hover:bg-[var(--raised)] hover:text-[var(--text)]"
                      >
                        {locale === "ja" ? "利用規約（日本語）" : "Terms of Use (English)"}
                      </Link>
                    </li>
                    <li>
                      <Link
                        href={localePath(locale, "legal/notice")}
                        aria-current="page"
                        className="block rounded-[5px] bg-[var(--raised)] px-3 py-2 font-semibold text-[var(--text)] no-underline"
                      >
                        {locale === "ja" ? "由来・帰属（NOTICE）" : "Attribution & NOTICE"}
                      </Link>
                    </li>
                  </ul>
                </nav>
              </div>
            </div>

            <div className="bp-body flex flex-col gap-6">
              <article className="rounded-[8px] border border-[var(--edge-strong)] border-l-2 border-l-[var(--accent)] bg-[var(--panel)] p-5 sm:p-6">
                <div className="mb-2 flex items-center gap-2 font-mono text-[11.5px] font-semibold text-[var(--accent)]">
                  <Scale size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>{l.noticeLicenseBoxTitle}</span>
                </div>
                <p className="m-0 text-[14px] text-[var(--text-secondary)]">
                  {l.noticeLicenseBoxBody}
                </p>
              </article>

              <article className="rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-5 sm:p-6">
                <h2 className="m-0 mb-3 text-[18px] font-semibold text-[var(--text)]">
                  {l.noticeTimelineTitle}
                </h2>
                <p className="m-0 text-[14px] text-[var(--text-secondary)]">
                  {l.noticeTimelineBody}
                </p>
              </article>

              <div>
                <h2 className="m-0 mb-4 text-[18px] font-semibold text-[var(--text)]">
                  {l.noticeAttributionsTitle}
                </h2>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {l.noticeAttributions.map((attr) => (
                    <article
                      key={attr.name}
                      className="flex flex-col justify-between gap-3 rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-5"
                    >
                      <div>
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <h3 className="m-0 text-[15.5px] font-semibold text-[var(--text)]">
                            {attr.name}
                          </h3>
                          <span className="rounded-[4px] border border-[var(--edge)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text)]">
                            {attr.license}
                          </span>
                        </div>
                        <p className="m-0 text-[13.5px] text-[var(--text-secondary)]">
                          {attr.role}
                        </p>
                      </div>
                      <a
                        href={attr.repo}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-token inline-flex items-center gap-1.5 font-mono text-[11.5px] text-[var(--accent)] no-underline hover:underline"
                      >
                        <span>{attr.repo}</span>
                        <ExternalLink
                          size={12}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          className="shrink-0"
                        />
                      </a>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
