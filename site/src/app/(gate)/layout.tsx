import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { localePath, SITE_ORIGIN } from "@/lib/i18n";
import { ROOT_GATE_SCRIPT } from "@/lib/theme-script";
import "../globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: "Liminwall — Defense-First Security Operations / 防御中心セキュリティ運用",
  description:
    "Liminwall bilingual entry gate (Japanese / English). Defense-first open-source security operations platform with AegisLoop, Liminwall ICE, and PQC.",
  openGraph: {
    siteName: "Liminwall",
    type: "website",
    images: [
      {
        url: "/og/ja.png",
        width: 1200,
        height: 630,
        alt: "Liminwall — Defense-First Security Operations / 防御中心セキュリティ運用",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/og/ja.png"],
  },
  alternates: {
    canonical: `${SITE_ORIGIN}/`,
    languages: {
      ja: `${SITE_ORIGIN}${localePath("ja")}`,
      en: `${SITE_ORIGIN}${localePath("en")}`,
      "x-default": `${SITE_ORIGIN}/`,
    },
  },
};

export default function GateRootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="ja"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable}`}
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Static trusted inline theme and locale gate script */}
        <script dangerouslySetInnerHTML={{ __html: ROOT_GATE_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
