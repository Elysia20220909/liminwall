import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RfcExplorer } from "@/components/RfcExplorer";
import { getDictionary } from "@/data";
import { isLocale, LOCALES, pageAlternates } from "@/lib/i18n";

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
    title: dict.meta.rfcsTitle,
    description: dict.meta.rfcsDescription,
    alternates: pageAlternates(locale, "rfcs"),
  };
}

export default async function RfcsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);

  return (
    <div>
      <section className="bp-datum">
        <div className="bp-shell bp-ticks px-5 py-12 sm:px-7 lg:px-8 lg:py-16">
          <div className="max-w-[780px]">
            <div className="mb-3 font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)] tabular">
              {dict.rfcsPage.index}
            </div>
            <h1 className="m-0 mb-4 text-[30px] font-semibold text-[var(--text)] sm:text-[38px]">
              {dict.rfcsPage.title}
            </h1>
            <p className="m-0 text-[15.5px] leading-[1.75] text-[var(--text-secondary)]">
              {dict.rfcsPage.lead}
            </p>
          </div>
        </div>
      </section>

      <section className="bp-datum">
        <div className="bp-shell bp-ticks px-5 py-10 sm:px-7 lg:px-8 lg:py-12">
          <RfcExplorer rfcsPage={dict.rfcsPage} />
        </div>
      </section>
    </div>
  );
}
