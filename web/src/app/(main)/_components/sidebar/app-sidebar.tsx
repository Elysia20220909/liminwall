"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";
import { useShallow } from "zustand/react/shallow";

import { LiminwallMark } from "@/components/liminwall-mark";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { APP_CONFIG, OFFENSIVE } from "@/config/app-config";
import { useCurrentUser } from "@/hooks/use-current-user";
import { sidebarItems } from "@/navigation/sidebar/sidebar-items";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

import { NavMain } from "./nav-main";
import { NavUser } from "./nav-user";

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const currentUser = useCurrentUser();
  const t = useTranslations("Aegis");
  const { sidebarVariant, sidebarCollapsible, isSynced } = usePreferencesStore(
    useShallow((s) => ({
      sidebarVariant: s.sidebarVariant,
      sidebarCollapsible: s.sidebarCollapsible,
      isSynced: s.isSynced,
    })),
  );

  const variant = isSynced ? sidebarVariant : props.variant;
  const collapsible = isSynced ? sidebarCollapsible : props.collapsible;

  return (
    <Sidebar {...props} variant={variant} collapsible={collapsible}>
      <SidebarHeader className="border-sidebar-border border-b pb-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg" className="h-auto py-1.5">
              <Link prefetch={false} href="/dashboard">
                <span className="border-input bg-card text-foreground flex size-8 shrink-0 items-center justify-center rounded-[6px] border">
                  <LiminwallMark size={18} />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="font-mono text-[13px] font-semibold tracking-[0.08em] uppercase">
                    {APP_CONFIG.name}
                  </span>
                  <span className="text-muted-foreground truncate text-[10.5px]">{t("attribution")}</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="px-2 pt-1 group-data-[collapsible=icon]:hidden">
          <div
            data-testid="sidebar-build-boundary"
            className="lw-instrument-badge w-full justify-between"
            style={{
              ["--badge-accent" as string]: OFFENSIVE ? "var(--ice-black)" : "var(--accent-brand)",
            }}
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="lw-pip" aria-hidden="true" />
              <span>{OFFENSIVE ? "FULL BUILD" : "DEFENSE-ONLY"}</span>
            </span>
            <span className="text-muted-foreground text-[10px] font-normal">
              {OFFENSIVE ? "RFC 0004" : "RFC 0003"}
            </span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={sidebarItems} />
        {/* <NavDocuments items={data.documents} /> */}
        {/* <NavSecondary items={data.navSecondary} className="mt-auto" /> */}
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={currentUser} />
      </SidebarFooter>
    </Sidebar>
  );
}
