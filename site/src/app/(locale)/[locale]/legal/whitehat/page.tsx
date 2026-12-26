import { AlertTriangle } from "lucide-react";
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
    title: dict.meta.whitehatTitle,
    description: dict.meta.whitehatDescription,
    alternates: pageAlternates(locale, "legal/whitehat"),
  };
}

export default async function WhitehatPage({ params }: { params: Promise<{ locale: string }> }) {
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
              {l.whitehatIndex}
            </div>
            <h1 className="m-0 mb-4 text-[30px] font-semibold text-[var(--text)] sm:text-[38px]">
              {l.whitehatTitle}
            </h1>
            <p className="m-0 mb-6 text-[15.5px] leading-[1.75] text-[var(--text-secondary)]">
              {l.whitehatLead}
            </p>
            <div className="rounded-[8px] border border-[var(--edge-strong)] border-l-2 border-l-[var(--ice-red)] bg-[var(--panel)] p-4">
              <div className="mb-1.5 flex items-center gap-2 font-mono text-[11.5px] font-semibold text-[var(--ice-red)]">
                <AlertTriangle size={14} strokeWidth={2} aria-hidden="true" />
                <span>{l.whitehatWarningTitle}</span>
              </div>
              <p className="m-0 text-[13.5px] text-[var(--text-secondary)]">
                {l.whitehatWarningBody}
              </p>
            </div>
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
                        aria-current="page"
                        className="block rounded-[5px] bg-[var(--raised)] px-3 py-2 font-semibold text-[var(--text)] no-underline"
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
                        className="ui-transition-fast block rounded-[5px] px-3 py-2 text-[var(--text-secondary)] no-underline hover:bg-[var(--raised)] hover:text-[var(--text)]"
                      >
                        {locale === "ja" ? "由来・帰属（NOTICE）" : "Attribution & NOTICE"}
                      </Link>
                    </li>
                  </ul>
                </nav>
              </div>
            </div>

            <div className="bp-body flex flex-col gap-6">
              {l.whitehatSections.map((sec) => (
                <article
                  key={sec.id}
                  id={sec.id}
                  className="rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-5 sm:p-6"
                >
                  <h2 className="m-0 mb-3 text-[18px] font-semibold text-[var(--text)]">
                    {sec.heading}
                  </h2>
                  <div className="flex flex-col gap-3">
                    {sec.paragraphs.map((p) => (
                      <p key={p} className="m-0 text-[14px] text-[var(--text-secondary)]">
                        {p}
                      </p>
                    ))}
                  </div>
                  {sec.bullets && sec.bullets.length > 0 ? (
                    <ul className="m-0 mt-3 flex list-disc flex-col gap-2 pl-5 text-[13.5px] text-[var(--text-secondary)]">
                      {sec.bullets.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  ) : null}
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
