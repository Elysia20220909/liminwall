"use client";

import type * as React from "react";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EraserIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { TrafficHost } from "@/lib/types";

import { TrafficAdvancedFilters } from "./traffic-advanced-filters";
import { METHODS, PAGE_SIZES } from "./traffic-helpers";
import { TrafficHostPicker } from "./traffic-host-picker";

interface TrafficToolbarProps {
  pickerOpen: boolean;
  onPickerOpenChange: (open: boolean) => void;
  hosts: TrafficHost[];
  selectedHosts: string[];
  onSelectedHostsChange: React.Dispatch<React.SetStateAction<string[]>>;
  onDeleteSelectedHosts: () => void;
  host: string;
  onHostChange: (value: string) => void;
  hostQ: string;
  deleting: boolean;
  totalCount: number;
  onDeleteHostFilter: () => void;
  onPurgeAll: () => void;
  query: string;
  onQueryChange: (value: string) => void;
  method: string;
  onMethodChange: (value: string) => void;
  advancedOpen: boolean;
  onAdvancedOpenChange: (open: boolean) => void;
  activeAdvancedCount: number;
  body: string;
  onBodyChange: (value: string) => void;
  path: string;
  onPathChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  respMin: string;
  onRespMinChange: (value: string) => void;
  respMax: string;
  onRespMaxChange: (value: string) => void;
  onResetAdvanced: () => void;
  size: number;
  onSizeChange: (size: number) => void;
  page: number;
  pageCount: number;
  rangeStart: number;
  rangeEnd: number;
  total: number;
  onPrevPage: () => void;
  onNextPage: () => void;
}

export function TrafficToolbar({
  pickerOpen,
  onPickerOpenChange,
  hosts,
  selectedHosts,
  onSelectedHostsChange,
  onDeleteSelectedHosts,
  host,
  onHostChange,
  hostQ,
  deleting,
  totalCount,
  onDeleteHostFilter,
  onPurgeAll,
  query,
  onQueryChange,
  method,
  onMethodChange,
  advancedOpen,
  onAdvancedOpenChange,
  activeAdvancedCount,
  body,
  onBodyChange,
  path,
  onPathChange,
  statusFilter,
  onStatusFilterChange,
  respMin,
  onRespMinChange,
  respMax,
  onRespMaxChange,
  onResetAdvanced,
  size,
  onSizeChange,
  page,
  pageCount,
  rangeStart,
  rangeEnd,
  total,
  onPrevPage,
  onNextPage,
}: TrafficToolbarProps) {
  const t = useTranslations("traffic");
  const tp = useTranslations("pagination");

  const hasAdvancedFilter = activeAdvancedCount > 0;
  const hostInputLabel = t.has("toolbar.hostAria") ? t("toolbar.hostAria") : "ホストで絞り込み";
  const pageSizeLabel = t.has("toolbar.pageSizeAria") ? t("toolbar.pageSizeAria") : "1ページあたりの表示件数";

  return (
    <Collapsible open={advancedOpen} onOpenChange={onAdvancedOpenChange} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <TrafficHostPicker
          open={pickerOpen}
          onOpenChange={onPickerOpenChange}
          hosts={hosts}
          selectedHosts={selectedHosts}
          onSelectedHostsChange={onSelectedHostsChange}
          onDeleteSelected={onDeleteSelectedHosts}
        />
        <div className="relative w-44 sm:w-48">
          <Input
            placeholder="host…"
            aria-label={hostInputLabel}
            value={host}
            onChange={(e) => onHostChange(e.target.value)}
            className="h-8 font-mono text-xs"
          />
        </div>
        <Button
          variant="destructive"
          size="sm"
          className="h-8"
          disabled={!hostQ || deleting}
          title={hostQ ? undefined : t("toolbar.hostHint")}
          onClick={onDeleteHostFilter}
        >
          <Trash2Icon className="size-3.5" aria-hidden="true" />
          {t("toolbar.deleteHost")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="hover:bg-destructive/10 h-8 text-[var(--tone-red)] hover:text-[var(--tone-red)]"
          disabled={!totalCount || deleting}
          title={totalCount ? t("toolbar.purgeTitle") : t("toolbar.purgeEmptyTitle")}
          onClick={onPurgeAll}
        >
          <EraserIcon className="size-3.5" aria-hidden="true" />
          {t("toolbar.purgeAll")}
        </Button>
        <div className="relative min-w-44 flex-1 sm:max-w-sm">
          <SearchIcon
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            placeholder={t("toolbar.search")}
            aria-label={t("toolbar.search")}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            className="h-8 pl-8"
          />
        </div>
        <Select value={method} onValueChange={onMethodChange}>
          <SelectTrigger size="sm" className="w-40" aria-label={t("toolbar.method")}>
            <SelectValue placeholder={t("toolbar.method")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("toolbar.allMethods")}</SelectItem>
            {METHODS.map((m) => (
              <SelectItem key={m} value={m}>
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <CollapsibleTrigger asChild>
          <Button variant={hasAdvancedFilter ? "secondary" : "outline"} size="sm" className="h-8">
            <SlidersHorizontalIcon className="size-3.5" aria-hidden="true" />
            {t("filters.advanced")}
            {hasAdvancedFilter ? (
              <span className="font-mono text-[11px] tabular-nums">({activeAdvancedCount})</span>
            ) : null}
          </Button>
        </CollapsibleTrigger>
        <Select value={String(size)} onValueChange={(v) => onSizeChange(Number(v))}>
          <SelectTrigger size="sm" className="w-36" aria-label={pageSizeLabel}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_SIZES.map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n}
                {tp("perPage")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="text-muted-foreground ml-auto flex items-center gap-2 text-xs">
          <span className="tabular-nums">
            {rangeStart}–{rangeEnd} / {total}
          </span>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label={tp("prev")}
            disabled={page <= 0}
            onClick={onPrevPage}
          >
            <ChevronLeftIcon />
          </Button>
          <span className="tabular-nums">
            {page + 1} / {pageCount}
          </span>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label={tp("next")}
            disabled={page + 1 >= pageCount}
            onClick={onNextPage}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      </div>

      <CollapsibleContent>
        <TrafficAdvancedFilters
          body={body}
          onBodyChange={onBodyChange}
          path={path}
          onPathChange={onPathChange}
          statusFilter={statusFilter}
          onStatusFilterChange={onStatusFilterChange}
          respMin={respMin}
          onRespMinChange={onRespMinChange}
          respMax={respMax}
          onRespMaxChange={onRespMaxChange}
          hasActiveFilter={hasAdvancedFilter}
          onReset={onResetAdvanced}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}
