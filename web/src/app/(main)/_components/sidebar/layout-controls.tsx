"use client";

import { useId } from "react";

import { Settings } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ContentLayout, NavbarStyle, SidebarCollapsible, SidebarVariant } from "@/lib/preferences/layout";
import {
  applyContentLayout,
  applyFont,
  applyNavbarStyle,
  applySidebarCollapsible,
  applySidebarVariant,
} from "@/lib/preferences/layout-utils";
import { PREFERENCE_DEFAULTS } from "@/lib/preferences/preferences-config";
import { persistPreference } from "@/lib/preferences/preferences-storage";
import type { ThemeMode } from "@/lib/preferences/theme";
import { applyThemePreset } from "@/lib/preferences/theme-utils";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

export function LayoutControls() {
  const t = useTranslations("layoutControls");
  const baseId = useId();
  const themeModeLabelId = `${baseId}-theme-mode`;
  const contentLayoutLabelId = `${baseId}-content-layout`;
  const navbarStyleLabelId = `${baseId}-navbar-style`;
  const sidebarStyleLabelId = `${baseId}-sidebar-style`;
  const sidebarCollapseLabelId = `${baseId}-sidebar-collapse`;

  const themeMode = usePreferencesStore((s) => s.themeMode);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  const setThemePreset = usePreferencesStore((s) => s.setThemePreset);
  const setFont = usePreferencesStore((s) => s.setFont);
  const contentLayout = usePreferencesStore((s) => s.contentLayout);
  const setContentLayout = usePreferencesStore((s) => s.setContentLayout);
  const navbarStyle = usePreferencesStore((s) => s.navbarStyle);
  const setNavbarStyle = usePreferencesStore((s) => s.setNavbarStyle);
  const variant = usePreferencesStore((s) => s.sidebarVariant);
  const setSidebarVariant = usePreferencesStore((s) => s.setSidebarVariant);
  const collapsible = usePreferencesStore((s) => s.sidebarCollapsible);
  const setSidebarCollapsible = usePreferencesStore((s) => s.setSidebarCollapsible);

  const onThemeModeChange = (mode: ThemeMode | "") => {
    if (!mode) return;
    setThemeMode(mode);
    void persistPreference("theme_mode", mode);
  };

  const onContentLayoutChange = (layout: ContentLayout | "") => {
    if (!layout) return;
    applyContentLayout(layout);
    setContentLayout(layout);
    void persistPreference("content_layout", layout);
  };

  const onNavbarStyleChange = (style: NavbarStyle | "") => {
    if (!style) return;
    applyNavbarStyle(style);
    setNavbarStyle(style);
    void persistPreference("navbar_style", style);
  };

  const onSidebarStyleChange = (value: SidebarVariant | "") => {
    if (!value) return;
    setSidebarVariant(value);
    applySidebarVariant(value);
    void persistPreference("sidebar_variant", value);
  };

  const onSidebarCollapseModeChange = (value: SidebarCollapsible | "") => {
    if (!value) return;
    setSidebarCollapsible(value);
    applySidebarCollapsible(value);
    void persistPreference("sidebar_collapsible", value);
  };

  const handleRestore = () => {
    applyThemePreset(PREFERENCE_DEFAULTS.theme_preset);
    setThemePreset(PREFERENCE_DEFAULTS.theme_preset);
    void persistPreference("theme_preset", PREFERENCE_DEFAULTS.theme_preset);

    applyFont(PREFERENCE_DEFAULTS.font);
    setFont(PREFERENCE_DEFAULTS.font);
    void persistPreference("font", PREFERENCE_DEFAULTS.font);

    onThemeModeChange(PREFERENCE_DEFAULTS.theme_mode);
    onContentLayoutChange(PREFERENCE_DEFAULTS.content_layout);
    onNavbarStyleChange(PREFERENCE_DEFAULTS.navbar_style);
    onSidebarStyleChange(PREFERENCE_DEFAULTS.sidebar_variant);
    onSidebarCollapseModeChange(PREFERENCE_DEFAULTS.sidebar_collapsible);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" aria-label={t("triggerAria")}>
          <Settings aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end">
        <div className="flex flex-col gap-4">
          <h4 className="text-sm leading-none font-medium">{t("title")}</h4>
          <div className="space-y-3 **:data-[slot=toggle-group]:w-full **:data-[slot=toggle-group-item]:flex-1 **:data-[slot=toggle-group-item]:text-xs">
            <div className="space-y-1">
              <Label id={themeModeLabelId} className="text-xs font-medium">
                {t("themeMode")}
              </Label>
              <ToggleGroup
                aria-labelledby={themeModeLabelId}
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={themeMode}
                onValueChange={onThemeModeChange}
              >
                <ToggleGroupItem value="light" aria-label={t("themeLightAria")}>
                  {t("themeLight")}
                </ToggleGroupItem>
                <ToggleGroupItem value="dark" aria-label={t("themeDarkAria")}>
                  {t("themeDark")}
                </ToggleGroupItem>
                <ToggleGroupItem value="system" aria-label={t("themeSystemAria")}>
                  {t("themeSystem")}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="space-y-1">
              <Label id={contentLayoutLabelId} className="text-xs font-medium">
                {t("pageLayout")}
              </Label>
              <ToggleGroup
                aria-labelledby={contentLayoutLabelId}
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={contentLayout}
                onValueChange={onContentLayoutChange}
              >
                <ToggleGroupItem value="centered" aria-label={t("layoutCenteredAria")}>
                  {t("layoutCentered")}
                </ToggleGroupItem>
                <ToggleGroupItem value="full-width" aria-label={t("layoutFullWidthAria")}>
                  {t("layoutFullWidth")}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="space-y-1">
              <Label id={navbarStyleLabelId} className="text-xs font-medium">
                {t("navbarBehavior")}
              </Label>
              <ToggleGroup
                aria-labelledby={navbarStyleLabelId}
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={navbarStyle}
                onValueChange={onNavbarStyleChange}
              >
                <ToggleGroupItem value="sticky" aria-label={t("navbarStickyAria")}>
                  {t("navbarSticky")}
                </ToggleGroupItem>
                <ToggleGroupItem value="scroll" aria-label={t("navbarScrollAria")}>
                  {t("navbarScroll")}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="space-y-1">
              <Label id={sidebarStyleLabelId} className="text-xs font-medium">
                {t("sidebarStyle")}
              </Label>
              <ToggleGroup
                aria-labelledby={sidebarStyleLabelId}
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={variant}
                onValueChange={onSidebarStyleChange}
              >
                <ToggleGroupItem value="sidebar" aria-label={t("sidebarSidebarAria")}>
                  {t("sidebarSidebar")}
                </ToggleGroupItem>
                <ToggleGroupItem value="inset" aria-label={t("sidebarInsetAria")}>
                  {t("sidebarInset")}
                </ToggleGroupItem>
                <ToggleGroupItem value="floating" aria-label={t("sidebarFloatingAria")}>
                  {t("sidebarFloating")}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="space-y-1">
              <Label id={sidebarCollapseLabelId} className="text-xs font-medium">
                {t("sidebarCollapseMode")}
              </Label>
              <ToggleGroup
                aria-labelledby={sidebarCollapseLabelId}
                size="sm"
                spacing={0}
                variant="outline"
                type="single"
                value={collapsible}
                onValueChange={onSidebarCollapseModeChange}
              >
                <ToggleGroupItem value="icon" aria-label={t("collapseIconAria")}>
                  {t("collapseIcon")}
                </ToggleGroupItem>
                <ToggleGroupItem value="offcanvas" aria-label={t("collapseOffcanvasAria")}>
                  {t("collapseOffcanvas")}
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <Button type="button" size="sm" variant="outline" className="w-full text-xs" onClick={handleRestore}>
              {t("restoreDefaults")}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
