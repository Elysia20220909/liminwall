import type { MetadataRoute } from "next";
import { LOCALES, localePath, SITE_ORIGIN } from "@/lib/i18n";

export const dynamic = "force-static";

const SUBPATHS = [
  "",
  "quickstart",
  "rfcs",
  "detections",
  "legal/whitehat",
  "legal/terms",
  "legal/notice",
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date("2026-12-22T00:00:00Z");
  const entries: MetadataRoute.Sitemap = [
    {
      url: `${SITE_ORIGIN}/`,
      lastModified,
      alternates: {
        languages: {
          ja: `${SITE_ORIGIN}${localePath("ja")}`,
          en: `${SITE_ORIGIN}${localePath("en")}`,
        },
      },
    },
  ];

  for (const subpath of SUBPATHS) {
    for (const locale of LOCALES) {
      entries.push({
        url: `${SITE_ORIGIN}${localePath(locale, subpath)}`,
        lastModified,
        alternates: {
          languages: {
            ja: `${SITE_ORIGIN}${localePath("ja", subpath)}`,
            en: `${SITE_ORIGIN}${localePath("en", subpath)}`,
          },
        },
      });
    }
  }

  return entries;
}
