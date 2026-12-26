"use client";

import { Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { persistPreference } from "@/lib/preferences/preferences-storage";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

export function ThemeSwitcher() {
  const t = useTranslations("themeSwitcher");
  const resolvedThemeMode = usePreferencesStore((s) => s.resolvedThemeMode);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);

  const nextTheme = resolvedThemeMode === "dark" ? "light" : "dark";

  const toggleTheme = () => {
    setThemeMode(nextTheme);
    void persistPreference("theme_mode", nextTheme);
  };

  return (
    <Button
      variant="outline"
      size="icon"
      data-testid="console-theme-toggle"
      onClick={toggleTheme}
      aria-label={nextTheme === "light" ? t("switchToLight") : t("switchToDark")}
    >
      <Sun className="hidden dark:block" aria-hidden="true" />
      <Moon className="block dark:hidden" aria-hidden="true" />
    </Button>
  );
}
