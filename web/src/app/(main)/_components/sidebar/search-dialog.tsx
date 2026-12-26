"use client";

import * as React from "react";

import { useRouter } from "next/navigation";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { type NavGroupKey, type NavMainItem, sidebarItems } from "@/navigation/sidebar/sidebar-items";

// 表示文字列はデータに持たせず、NavGroup.key と nav/Aegis 名前空間のキーから描画時に翻訳する。
type SearchItem = {
  id: string;
  groupKey: NavGroupKey;
  groupFallback: string;
  labelKey: string;
  fallbackLabel: string;
  url: string;
  icon?: NavMainItem["icon"];
  disabled?: boolean;
  newTab?: boolean;
};

const searchItems: SearchItem[] = sidebarItems.flatMap((group) => {
  const groupFallback = group.label ?? group.key;
  return group.items.flatMap((item) => {
    if (item.subItems) {
      return item.subItems.map((sub) => ({
        id: sub.id,
        groupKey: group.key,
        groupFallback,
        labelKey: `item.${sub.id}`,
        fallbackLabel: sub.title,
        url: sub.url,
        icon: sub.icon ?? item.icon,
        disabled: sub.disabled,
        newTab: sub.newTab,
      }));
    }
    return [
      {
        id: item.id,
        groupKey: group.key,
        groupFallback,
        labelKey: `item.${item.id}`,
        fallbackLabel: item.title,
        url: item.url,
        icon: item.icon,
        disabled: item.disabled,
        newTab: item.newTab,
      },
    ];
  });
});

function getAvailableItems(items: SearchItem[]) {
  return items.filter((item) => !item.disabled && !item.url.includes("coming-soon"));
}

const recommendations = getAvailableItems(searchItems);

function groupBy(items: SearchItem[]) {
  const keys = [...new Set(items.map((item) => item.groupKey))];
  return keys.map((groupKey) => {
    const groupItems = items.filter((item) => item.groupKey === groupKey);
    return {
      groupKey,
      groupFallback: groupItems[0]?.groupFallback ?? groupKey,
      items: groupItems,
    };
  });
}

export function SearchDialog() {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const router = useRouter();
  const t = useTranslations("search");
  const tNav = useTranslations("nav");
  const ta = useTranslations("Aegis");

  const labelOf = (item: SearchItem) => {
    if (ta.has(`nav.${item.id}`)) return ta(`nav.${item.id}`);
    return tNav.has(item.labelKey) ? tNav(item.labelKey) : item.fallbackLabel;
  };

  const headingOf = (groupKey: NavGroupKey, fallback: string) => {
    if (ta.has(`nav.${groupKey}`)) return ta(`nav.${groupKey}`);
    if (tNav.has(`group.${groupKey}`)) return tNav(`group.${groupKey}`);
    return fallback;
  };

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.key.toLowerCase() === "j" || e.key.toLowerCase() === "k") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  const handleOpenChange = (value: boolean) => {
    setOpen(value);
    if (!value) setQuery("");
  };

  const handleSelect = (item: SearchItem) => {
    if (item.disabled) return;
    handleOpenChange(false);
    if (item.newTab) {
      window.open(item.url, "_blank", "noopener,noreferrer");
    } else {
      router.push(item.url);
    }
  };

  const renderGroups = (items: SearchItem[]) =>
    groupBy(items).map(({ groupKey, groupFallback, items: groupItems }, index) => {
      const heading = headingOf(groupKey, groupFallback);
      return (
        <React.Fragment key={groupKey}>
          {index > 0 && <CommandSeparator />}
          <CommandGroup heading={heading}>
            {groupItems.map((item) => (
              <CommandItem
                disabled={item.disabled}
                key={`${groupKey}-${item.id}`}
                value={`${heading} ${labelOf(item)}`}
                onSelect={() => handleSelect(item)}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {item.icon && <item.icon aria-hidden="true" />}
                  <span className="truncate">{labelOf(item)}</span>
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        </React.Fragment>
      );
    });

  return (
    <>
      <Button
        data-testid="console-search-trigger"
        onClick={() => handleOpenChange(true)}
        variant="outline"
        size="sm"
        className="text-muted-foreground hover:text-foreground h-8 gap-2 px-2.5 font-normal"
      >
        <Search data-icon="inline-start" className="size-3.5" aria-hidden="true" />
        <span className="text-xs">{t("button")}</span>
        <kbd className="border-input bg-secondary text-muted-foreground hidden h-5 items-center rounded-[4px] border px-1.5 font-mono text-[10px] font-medium tabular-nums select-none sm:inline-flex">
          Ctrl+K
        </kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={handleOpenChange} title={t("title")} description={t("description")}>
        <Command>
          <CommandInput placeholder={t("placeholder")} value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty>{t("empty")}</CommandEmpty>
            {query ? renderGroups(searchItems) : renderGroups(recommendations)}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
