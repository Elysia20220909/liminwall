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
    title: dict.meta.termsTitle,
    description: dict.meta.termsDescription,
    alternates: pageAlternates(locale, "legal/terms"),
  };
}

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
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
              {l.termsIndex}
            </div>
            <h1 className="m-0 mb-4 text-[30px] font-semibold text-[var(--text)] sm:text-[38px]">
              {l.termsTitle}
            </h1>
            <p className="m-0 mb-4 text-[15.5px] leading-[1.75] text-[var(--text-secondary)]">
              {l.termsLead}
            </p>
            <div className="font-mono text-[11.5px] text-[var(--text-faint)] tabular">
              {l.termsEffective}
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
                        className="ui-transition-fast block rounded-[5px] px-3 py-2 text-[var(--text-secondary)] no-underline hover:bg-[var(--raised)] hover:text-[var(--text)]"
                      >
                        {locale === "ja" ? "ホワイトハット方針・法令" : "Whitehat Policy & Law"}
                      </Link>
                    </li>
                    <li>
                      <Link
                        href={localePath(locale, "legal/terms")}
                        aria-current="page"
                        className="block rounded-[5px] bg-[var(--raised)] px-3 py-2 font-semibold text-[var(--text)] no-underline"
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

            <div className="bp-body flex flex-col gap-5">
              {l.termsSections.map((sec) => (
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
