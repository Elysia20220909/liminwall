import type { Locale } from "../lib/i18n";
import { en } from "./dictionaries/en";
import { ja } from "./dictionaries/ja";
import type { SiteDictionary } from "./types";

export const DICTIONARIES: Record<Locale, SiteDictionary> = {
  ja,
  en,
};

export function getDictionary(locale: Locale): SiteDictionary {
  return DICTIONARIES[locale];
}
