"use client";

import * as React from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { api } from "@/lib/api";
import type { NavGroup, NavMainItem, NavMainLinkItem, NavMainParentItem } from "@/navigation/sidebar/sidebar-items";

interface NavMainProps {
  readonly items: readonly NavGroup[];
}

interface NavItemProps {
  readonly item: NavMainItem;
  readonly isItemActive: (item: NavMainItem) => boolean;
  readonly isSubItemActive: (url: string) => boolean;
  readonly isSubmenuOpen: (item: NavMainParentItem) => boolean;
}

interface NavLinkItemProps {
  readonly item: NavMainLinkItem;
  readonly isActive: boolean;
  readonly showIconFallback: boolean;
}

interface NavLinkIconProps {
  readonly item: NavMainLinkItem;
  readonly title: string;
  readonly showFallback: boolean;
}

interface NavDropdownItemProps {
  readonly item: NavMainParentItem;
  readonly isActive: boolean;
  readonly isSubItemActive: (url: string) => boolean;
}

interface NavCollapsibleItemProps {
  readonly item: NavMainParentItem;
  readonly isActive: boolean;
  readonly defaultOpen: boolean;
  readonly isSubItemActive: (url: string) => boolean;
}

function CollapsedIconFallback({ title }: { title: string }) {
  return (
    <span className="flex size-4 shrink-0 items-center justify-center rounded-xs text-[10px] font-medium outline">
      {title.slice(0, 1)}
    </span>
  );
}

function hasSubItems(item: NavMainItem): item is NavMainParentItem {
  return Boolean(item.subItems?.length);
}

export function NavMain({ items }: NavMainProps) {
  const t = useTranslations("nav");
  const ta = useTranslations("Aegis");
  const rawPath = usePathname();
  // パスがパーセントエンコードされていても一致するようデコードして比較する。
  const path = (() => {
    try {
      return decodeURIComponent(rawPath).replace(/\/$/, "") || "/";
    } catch {
      return rawPath;
    }
  })();

  const linkUrls = items.flatMap((group) =>
    group.items.flatMap((item) => (hasSubItems(item) ? item.subItems.map((sub) => sub.url) : [item.url])),
  );
  const activeUrl = linkUrls
    .filter((url) => path === url || path.startsWith(`${url}/`))
    .sort((a, b) => b.length - a.length)[0];

  const isItemActive = (item: NavMainItem) => {
    if (hasSubItems(item)) {
      return item.subItems.some((sub) => activeUrl === sub.url);
    }

    return activeUrl === item.url;
  };

  const isSubItemActive = (url: string) => {
    return activeUrl === url;
  };

  const isSubmenuOpen = (item: NavMainParentItem) => {
    return item.subItems.some((sub) => activeUrl === sub.url);
  };

  const groupLabel = (group: NavGroup) => {
    if (ta.has(`nav.${group.key}`)) return ta(`nav.${group.key}`);
    if (t.has(`group.${group.key}`)) return t(`group.${group.key}`);
    return group.label ?? group.key;
  };

  return (
    <>
      {items.map((group) => (
        <SidebarGroup key={group.id}>
          {group.label && (
            <SidebarGroupLabel className="group-data-[collapsible=icon]:pointer-events-none">
              {groupLabel(group)}
            </SidebarGroupLabel>
          )}
          <SidebarGroupContent>
            <SidebarMenu>
              {group.items.map((item) => (
                <NavItem
                  key={item.id}
                  item={item}
                  isItemActive={isItemActive}
                  isSubItemActive={isSubItemActive}
                  isSubmenuOpen={isSubmenuOpen}
                />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </>
  );
}

function NavItem({ item, isItemActive, isSubItemActive, isSubmenuOpen }: NavItemProps) {
  const { state, isMobile } = useSidebar();
  const isCollapsedDesktop = state === "collapsed" && !isMobile;

  if (!hasSubItems(item)) {
    return <NavLinkItem item={item} isActive={isItemActive(item)} showIconFallback={isCollapsedDesktop} />;
  }

  if (isCollapsedDesktop) {
    return <NavDropdownItem item={item} isActive={isItemActive(item)} isSubItemActive={isSubItemActive} />;
  }

  return (
    <NavCollapsibleItem
      item={item}
      isActive={isItemActive(item)}
      defaultOpen={isSubmenuOpen(item)}
      isSubItemActive={isSubItemActive}
    />
  );
}

// InterceptPendingBadge polls /api/intercept/pending every 5s only while the
// tab is visible, syncing immediately when returning to visible state.
function InterceptPendingBadge() {
  const [count, setCount] = React.useState(0);

  React.useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setInterval> | null = null;

    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const list = await api.interceptPending();
        if (live) setCount(list.length);
      } catch {
        /* ignore */
      }
    };

    const stopPolling = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };

    const startPolling = () => {
      if (timer !== null) return;
      timer = setInterval(() => {
        void poll();
      }, 5000);
    };

    const syncVisibility = () => {
      if (document.visibilityState === "visible") {
        void poll();
        startPolling();
      } else {
        stopPolling();
      }
    };

    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);

    return () => {
      live = false;
      stopPolling();
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, []);

  if (count === 0) return null;

  return (
    <SidebarMenuBadge className="border-input bg-card h-5 min-w-[20px] rounded-[4px] border border-l-2 border-l-[var(--tone-amber)] px-1.5 font-mono text-[10px] leading-none font-semibold text-[var(--tone-amber)] tabular-nums peer-hover/menu-button:text-[var(--tone-amber)] peer-data-active/menu-button:text-[var(--tone-amber)]">
      {count > 99 ? "99+" : count}
    </SidebarMenuBadge>
  );
}

function NavLinkItem({ item, isActive, showIconFallback }: NavLinkItemProps) {
  const t = useTranslations("nav");
  const ta = useTranslations("Aegis");
  const title = ta.has(`nav.${item.id}`) ? ta(`nav.${item.id}`) : t(`item.${item.id}`);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild aria-disabled={item.disabled} tooltip={title} isActive={isActive}>
        <Link
          prefetch={false}
          href={item.url}
          target={item.newTab ? "_blank" : undefined}
          rel={item.newTab ? "noreferrer" : undefined}
          aria-current={isActive ? "page" : undefined}
        >
          <NavLinkIcon item={item} title={title} showFallback={showIconFallback} />
          <span>{title}</span>
        </Link>
      </SidebarMenuButton>
      {item.id === "approvals" && <InterceptPendingBadge />}
    </SidebarMenuItem>
  );
}

function NavLinkIcon({ item, title, showFallback }: NavLinkIconProps) {
  const Icon = item.icon;

  if (Icon) {
    return <Icon aria-hidden="true" />;
  }

  if (showFallback) {
    return <CollapsedIconFallback title={title} />;
  }

  return null;
}

function NavDropdownItem({ item, isActive, isSubItemActive }: NavDropdownItemProps) {
  const t = useTranslations("nav");
  const ta = useTranslations("Aegis");
  const Icon = item.icon;
  const title = ta.has(`nav.${item.id}`) ? ta(`nav.${item.id}`) : t(`item.${item.id}`);
  const subTitle = (id: string, fallback: string) => {
    if (ta.has(`nav.${id}`)) return ta(`nav.${id}`);
    return t.has(`item.${id}`) ? t(`item.${id}`) : fallback;
  };

  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton tooltip={title} isActive={isActive} disabled={item.disabled}>
            {Icon ? <Icon aria-hidden="true" /> : <CollapsedIconFallback title={title} />}
            <span>{title}</span>
          </SidebarMenuButton>
        </DropdownMenuTrigger>

        <DropdownMenuContent side="right" align="start" sideOffset={12} className="w-48">
          <DropdownMenuGroup>
            {item.subItems.map((subItem) => {
              const SubIcon = subItem.icon;

              return (
                <DropdownMenuItem key={subItem.id} asChild disabled={subItem.disabled}>
                  <Link
                    prefetch={false}
                    href={subItem.url}
                    target={subItem.newTab ? "_blank" : undefined}
                    rel={subItem.newTab ? "noreferrer" : undefined}
                    aria-current={isSubItemActive(subItem.url) ? "page" : undefined}
                    className="flex items-center gap-2"
                  >
                    {SubIcon && <SubIcon aria-hidden="true" />}
                    <span>{subTitle(subItem.id, subItem.title)}</span>
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}

function NavCollapsibleItem({ item, isActive, defaultOpen, isSubItemActive }: NavCollapsibleItemProps) {
  const t = useTranslations("nav");
  const ta = useTranslations("Aegis");
  const Icon = item.icon;
  const title = ta.has(`nav.${item.id}`) ? ta(`nav.${item.id}`) : t(`item.${item.id}`);
  const subTitle = (id: string, fallback: string) => {
    if (ta.has(`nav.${id}`)) return ta(`nav.${id}`);
    return t.has(`item.${id}`) ? t(`item.${id}`) : fallback;
  };
  const [open, setOpen] = React.useState(defaultOpen);
  React.useEffect(() => {
    if (isActive) setOpen(true);
  }, [isActive]);

  return (
    <Collapsible asChild open={open} onOpenChange={setOpen} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton tooltip={title} isActive={isActive} disabled={item.disabled}>
            {Icon && <Icon aria-hidden="true" />}
            <span>{title}</span>
            <ChevronRight
              aria-hidden="true"
              className="ml-auto transition-transform duration-[150ms] group-data-[state=open]/collapsible:rotate-90"
            />
          </SidebarMenuButton>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <SidebarMenuSub>
            {item.subItems.map((subItem) => {
              const SubIcon = subItem.icon;
              const subActive = isSubItemActive(subItem.url);

              return (
                <SidebarMenuSubItem key={subItem.id}>
                  <SidebarMenuSubButton asChild aria-disabled={subItem.disabled} isActive={subActive}>
                    <Link
                      prefetch={false}
                      href={subItem.url}
                      target={subItem.newTab ? "_blank" : undefined}
                      rel={subItem.newTab ? "noreferrer" : undefined}
                      aria-current={subActive ? "page" : undefined}
                    >
                      {SubIcon && <SubIcon aria-hidden="true" />}
                      <span>{subTitle(subItem.id, subItem.title)}</span>
                    </Link>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}
