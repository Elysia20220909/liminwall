/**
 * Boot script that reads user preference values (theme mode, content layout,
 * navbar style, sidebar variant/collapsible) from cookies or localStorage
 * based on the configured persistence mode.
 *
 * Runs early in <head> to apply validated data attributes before hydration,
 * preventing layout or theme flicker and keeping RootLayout fully static.
 */
import {
  CONTENT_LAYOUT_VALUES,
  NAVBAR_STYLE_VALUES,
  SIDEBAR_COLLAPSIBLE_VALUES,
  SIDEBAR_VARIANT_VALUES,
} from "@/lib/preferences/layout";
import { PREFERENCE_DEFAULTS, PREFERENCE_PERSISTENCE } from "@/lib/preferences/preferences-config";
import { THEME_MODE_VALUES } from "@/lib/preferences/theme";
import { safeJsonForInlineScript } from "@/lib/sanitize";

export function ThemeBootScript() {
  const persistence = safeJsonForInlineScript({
    theme_mode: PREFERENCE_PERSISTENCE.theme_mode,
    theme_preset: PREFERENCE_PERSISTENCE.theme_preset,
    font: PREFERENCE_PERSISTENCE.font,
    content_layout: PREFERENCE_PERSISTENCE.content_layout,
    navbar_style: PREFERENCE_PERSISTENCE.navbar_style,
    sidebar_variant: PREFERENCE_PERSISTENCE.sidebar_variant,
    sidebar_collapsible: PREFERENCE_PERSISTENCE.sidebar_collapsible,
  });

  const defaults = safeJsonForInlineScript({
    theme_mode: PREFERENCE_DEFAULTS.theme_mode,
    theme_preset: "default",
    font: "geist",
    content_layout: PREFERENCE_DEFAULTS.content_layout,
    navbar_style: PREFERENCE_DEFAULTS.navbar_style,
    sidebar_variant: PREFERENCE_DEFAULTS.sidebar_variant,
    sidebar_collapsible: PREFERENCE_DEFAULTS.sidebar_collapsible,
  });

  const allowed = safeJsonForInlineScript({
    theme_mode: THEME_MODE_VALUES,
    theme_preset: ["default"],
    font: ["geist"],
    content_layout: CONTENT_LAYOUT_VALUES,
    navbar_style: NAVBAR_STYLE_VALUES,
    sidebar_variant: SIDEBAR_VARIANT_VALUES,
    sidebar_collapsible: SIDEBAR_COLLAPSIBLE_VALUES,
  });

  const code = `
    (function () {
      try {
        var root = document.documentElement;
        var PERSISTENCE = ${persistence};
        var DEFAULTS = ${defaults};
        var ALLOWED = ${allowed};

        function readCookie(name) {
          try {
            var prefix = name + "=";
            var parts = document.cookie ? document.cookie.split(";") : [];
            for (var i = 0; i < parts.length; i++) {
              var entry = parts[i].trim();
              if (entry.indexOf(prefix) === 0) {
                return decodeURIComponent(entry.slice(name.length + 1));
              }
            }
            return null;
          } catch (e) {
            return null;
          }
        }

        function readLocal(name) {
          try {
            return window.localStorage.getItem(name);
          } catch (e) {
            return null;
          }
        }

        function readPreference(key, fallback) {
          var mode = PERSISTENCE[key];
          var value = null;

          if (mode === "localStorage") {
            value = readLocal(key);
          }

          if (!value && (mode === "client-cookie" || mode === "server-cookie")) {
            value = readCookie(key);
          }

          if (!value || typeof value !== "string") {
            return fallback;
          }

          return value;
        }

        function readValidated(key, fallback) {
          var value = readPreference(key, fallback);
          var list = ALLOWED[key];
          return list && list.indexOf(value) !== -1 ? value : fallback;
        }

        var mode = readValidated("theme_mode", DEFAULTS.theme_mode);
        var resolvedMode =
          mode === "system"
            ? (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
            : mode;
        var preset = "default";
        var font = "geist";
        var contentLayout = readValidated("content_layout", DEFAULTS.content_layout);
        var navbarStyle = readValidated("navbar_style", DEFAULTS.navbar_style);
        var sidebarVariant = readValidated("sidebar_variant", DEFAULTS.sidebar_variant);
        var sidebarCollapsible = readValidated("sidebar_collapsible", DEFAULTS.sidebar_collapsible);

        root.classList.toggle("dark", resolvedMode === "dark");
        root.setAttribute("data-theme-mode", mode);
        root.setAttribute("data-theme-preset", preset);
        root.setAttribute("data-font", font);
        root.setAttribute("data-content-layout", contentLayout);
        root.setAttribute("data-navbar-style", navbarStyle);
        root.setAttribute("data-sidebar-variant", sidebarVariant);
        root.setAttribute("data-sidebar-collapsible", sidebarCollapsible);

        root.style.colorScheme = resolvedMode === "dark" ? "dark" : "light";
      } catch (e) {
        console.warn("ThemeBootScript error:", e);
      }
    })();
  `;

  /* biome-ignore lint/security/noDangerouslySetInnerHtml: required for pre-hydration boot script */
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
