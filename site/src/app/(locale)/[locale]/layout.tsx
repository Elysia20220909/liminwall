import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { getDictionary } from "@/data";
import { isLocale, LOCALES, SITE_ORIGIN } from "@/lib/i18n";
import { THEME_INIT_SCRIPT } from "@/lib/theme-script";
import "../../globals.css";

export const dynamicParams = false;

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
  const ogImageUrl = `/og/${locale}.png`;
  return {
    metadataBase: new URL(SITE_ORIGIN),
    title: dict.meta.homeTitle,
    description: dict.meta.homeDescription,
    openGraph: {
      siteName: dict.meta.siteName,
      type: "website",
      locale: locale === "ja" ? "ja_JP" : "en_US",
      alternateLocale: locale === "ja" ? ["en_US"] : ["ja_JP"],
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: dict.meta.homeTitle,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: dict.meta.homeTitle,
      description: dict.meta.homeDescription,
      images: [ogImageUrl],
    },
  };
}

export default async function LocaleRootLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  const dict = getDictionary(locale);

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable}`}
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Static trusted inline theme initializer */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <a href="#main-content" className="skip-link">
          {dict.chrome.skipToContent}
        </a>
        <SiteHeader
          locale={locale}
          chrome={dict.chrome}
          rfcs={dict.rfcsPage.items}
          glossary={dict.glossary}
        />
        <main id="main-content" className="min-h-[calc(100vh-56px)]">
          {children}
        </main>
        <SiteFooter locale={locale} footer={dict.footer} />
      </body>
    </html>
  );
}
