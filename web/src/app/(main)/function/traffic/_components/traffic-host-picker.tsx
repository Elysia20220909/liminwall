"use client";

import * as React from "react";

import { ArrowDownWideNarrowIcon, ArrowUpNarrowWideIcon, ListChecksIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { TrafficHost } from "@/lib/types";

import type { HostCountSortDirection } from "./traffic-helpers";

interface TrafficHostPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hosts: TrafficHost[];
  selectedHosts: string[];
  onSelectedHostsChange: React.Dispatch<React.SetStateAction<string[]>>;
  onDeleteSelected: () => void;
}

export function TrafficHostPicker({
  open,
  onOpenChange,
  hosts,
  selectedHosts,
  onSelectedHostsChange,
  onDeleteSelected,
}: TrafficHostPickerProps) {
  const t = useTranslations("traffic");
  const [sortDirection, setSortDirection] = React.useState<HostCountSortDirection>("desc");

  const allSelected = hosts.length > 0 && hosts.every((h) => selectedHosts.includes(h.host));
  const sortedHosts = React.useMemo(
    () =>
      [...hosts].sort((a, b) => {
        const countOrder = sortDirection === "asc" ? a.count - b.count : b.count - a.count;
        return countOrder || a.host.localeCompare(b.host);
      }),
    [hosts, sortDirection],
  );

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8">
          <ListChecksIcon className="size-3.5" aria-hidden="true" />
          {selectedHosts.length > 0
            ? t("picker.selectTargetCount", { count: selectedHosts.length })
            : t("picker.selectTarget")}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[calc(100vw-2rem)] p-0 data-closed:animate-none data-open:animate-none sm:w-80"
        align="start"
        collisionPadding={16}
      >
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-muted-foreground text-xs font-medium">{t("picker.batchByTarget")}</span>
          <div className="flex items-center gap-1">
            {hosts.length > 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => setSortDirection((current) => (current === "desc" ? "asc" : "desc"))}
                    aria-label={sortDirection === "desc" ? t("picker.sortAriaDesc") : t("picker.sortAriaAsc")}
                  >
                    {sortDirection === "desc" ? <ArrowDownWideNarrowIcon /> : <ArrowUpNarrowWideIcon />}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {sortDirection === "desc" ? t("picker.sortTipDesc") : t("picker.sortTipAsc")}
                </TooltipContent>
              </Tooltip>
            )}
            {hosts.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() => onSelectedHostsChange(allSelected ? [] : hosts.map((h) => h.host))}
              >
                {allSelected ? t("picker.deselectAll") : t("picker.selectAll")}
              </Button>
            )}
          </div>
        </div>
        <div className="max-h-64 overflow-y-auto">
          {hosts.length === 0 ? (
            <div className="text-muted-foreground px-3 py-6 text-center text-xs">{t("picker.empty")}</div>
          ) : (
            sortedHosts.map((h, index) => (
              <label
                key={h.host}
                htmlFor={`traffic-host-${index}`}
                className="hover:bg-accent flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs"
              >
                <Checkbox
                  id={`traffic-host-${index}`}
                  checked={selectedHosts.includes(h.host)}
                  onCheckedChange={() =>
                    onSelectedHostsChange((prev) =>
                      prev.includes(h.host) ? prev.filter((x) => x !== h.host) : [...prev, h.host],
                    )
                  }
                />
                <span className="min-w-0 truncate font-mono">{h.host}</span>
                <span className="text-muted-foreground ml-auto shrink-0 tabular-nums">{h.count}</span>
              </label>
            ))
          )}
        </div>
        <div className="border-t p-2">
          <Button
            variant="destructive"
            size="sm"
            className="w-full"
            disabled={selectedHosts.length === 0}
            onClick={() => {
              onDeleteSelected();
              onOpenChange(false);
            }}
          >
            {t("picker.deleteSelected", { count: selectedHosts.length })}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
