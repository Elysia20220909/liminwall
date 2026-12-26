"use client";

import { type ReactNode, useEffect, useState } from "react";

import { usePathname } from "next/navigation";

import { useTranslations } from "next-intl";

import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

import { LayoutControls } from "./sidebar/layout-controls";
import { SearchDialog } from "./sidebar/search-dialog";
import { ThemeSwitcher } from "./sidebar/theme-switcher";
import { UpdateBadge } from "./update-badge";

function normalizePathname(pathname: string): string {
  const decoded = (() => {
    try {
      return decodeURIComponent(pathname);
    } catch {
      return pathname;
    }
  })();
  return decoded.replace(/\/+$/, "") || "/";
}

// タスク詳細ページは専用のヘッダー・タブ・余白を持つため、グローバルヘッダーと内側余白を重ねない。
// 静的エクスポートの trailingSlash 有効時に一覧ページ "/function/tasks/" を誤判定しないよう末尾スラッシュを正規化する。
function isFullBleed(pathname: string): boolean {
  return normalizePathname(pathname).startsWith("/function/tasks/");
}

const ZERO_PADDING_ROUTES = new Set(["/chat", "/system/skills"]);

function isZeroPaddingRoute(pathname: string): boolean {
  return ZERO_PADDING_ROUTES.has(normalizePathname(pathname));
}

export function MainContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const t = useTranslations("header");
  const [version, setVersion] = useState("");

  useEffect(() => {
    let alive = true;
    api
      .health()
      .then((h) => {
        if (alive) setVersion((h.version ?? "").trim().replace(/^v(?=\d)/, ""));
      })
      .catch(() => {
        if (alive) setVersion("");
      });
    return () => {
      alive = false;
    };
  }, []);

  if (isFullBleed(pathname)) {
    return <>{children}</>;
  }

  let versionLabel = "";
  if (version) {
    versionLabel = /^\d/.test(version) ? t("version", { version }) : version;
  }

  return (
    <>
      <header
        className={cn(
          "border-border bg-background flex h-12 shrink-0 items-center gap-2 border-b",
          "[html[data-navbar-style=sticky]_&]:bg-background [html[data-navbar-style=sticky]_&]:sticky [html[data-navbar-style=sticky]_&]:top-0 [html[data-navbar-style=sticky]_&]:z-50 [html[data-navbar-style=sticky]_&]:overflow-hidden [html[data-navbar-style=sticky]_&]:rounded-t-[inherit]",
        )}
      >
        <div className="flex w-full items-center justify-between px-4 lg:px-6">
          <div className="flex items-center gap-1 lg:gap-2">
            <SidebarTrigger className="-ml-1" />
            <Separator
              orientation="vertical"
              className="mx-2 data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center"
            />
            <SearchDialog />
          </div>
          <div className="flex items-center gap-1.5">
            {versionLabel && (
              <span className="border-border bg-secondary text-muted-foreground hidden rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums sm:inline-flex">
                {versionLabel}
              </span>
            )}
            <UpdateBadge />
            <LayoutControls />
            <ThemeSwitcher />
          </div>
        </div>
      </header>
      <div
        className={cn("min-h-0 min-w-0 flex-1 overflow-x-hidden", isZeroPaddingRoute(pathname) ? "p-0" : "p-4 md:p-6")}
      >
        {children}
      </div>
    </>
  );
}
