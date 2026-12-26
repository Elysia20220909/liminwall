"use client";

import { FilterXIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { STATUS_BUCKETS } from "./traffic-helpers";

interface TrafficAdvancedFiltersProps {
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
  hasActiveFilter: boolean;
  onReset: () => void;
}

export function TrafficAdvancedFilters({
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
  hasActiveFilter,
  onReset,
}: TrafficAdvancedFiltersProps) {
  const t = useTranslations("traffic");

  return (
    <div className="bg-card flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-2">
      <div className="relative min-w-44 flex-1 sm:max-w-60">
        <Input
          placeholder={t("filters.body")}
          aria-label={t("filters.body")}
          value={body}
          onChange={(e) => onBodyChange(e.target.value)}
          className="h-8"
        />
      </div>
      <div className="relative min-w-40 flex-1 sm:max-w-52">
        <Input
          placeholder={t("filters.path")}
          aria-label={t("filters.path")}
          value={path}
          onChange={(e) => onPathChange(e.target.value)}
          className="h-8 font-mono text-xs"
        />
      </div>
      <Select value={statusFilter} onValueChange={onStatusFilterChange}>
        <SelectTrigger size="sm" className="w-32" aria-label={t("filters.status")}>
          <SelectValue placeholder={t("filters.status")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t("filters.allStatus")}</SelectItem>
          {STATUS_BUCKETS.map((s) => (
            <SelectItem key={s} value={s}>
              {s}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs">
        <span>{t("filters.respLen")}</span>
        <Input
          type="number"
          min={0}
          placeholder={t("filters.min")}
          aria-label={`${t("filters.respLen")} ${t("filters.min")}`}
          value={respMin}
          onChange={(e) => onRespMinChange(e.target.value)}
          className="h-8 w-24 tabular-nums"
        />
        <span aria-hidden="true">–</span>
        <Input
          type="number"
          min={0}
          placeholder={t("filters.max")}
          aria-label={`${t("filters.respLen")} ${t("filters.max")}`}
          value={respMax}
          onChange={(e) => onRespMaxChange(e.target.value)}
          className="h-8 w-24 tabular-nums"
        />
      </div>
      {hasActiveFilter ? (
        <Button variant="ghost" size="sm" className="h-8" onClick={onReset}>
          <FilterXIcon className="size-3.5" aria-hidden="true" />
          {t("filters.clear")}
        </Button>
      ) : null}
    </div>
  );
}
