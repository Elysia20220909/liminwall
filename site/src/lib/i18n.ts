export const LOCALES = ["ja", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const SITE_ORIGIN =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") || "https://liminwall.dev";
export const REPO_URL = "https://github.com/Elysia20220909/liminwall";

export function isLocale(value: string): value is Locale {
  return value === "ja" || value === "en";
}

export function localePath(locale: Locale, subpath = ""): string {
  const clean = subpath.replace(/^\/+|\/+$/g, "");
  return clean ? `/${locale}/${clean}/` : `/${locale}/`;
}

export function swapLocaleInPath(pathname: string, target: Locale): string {
  const stripped = pathname.replace(/^\/(ja|en)(?=\/|$)/, "").replace(/^\/+|\/+$/g, "");
  return localePath(target, stripped);
}

export function pageAlternates(locale: Locale, subpath = "") {
  const canonicalPath = localePath(locale, subpath);
  return {
    canonical: `${SITE_ORIGIN}${canonicalPath}`,
    languages: {
      ja: `${SITE_ORIGIN}${localePath("ja", subpath)}`,
      en: `${SITE_ORIGIN}${localePath("en", subpath)}`,
      "x-default": `${SITE_ORIGIN}/`,
    },
  };
}
