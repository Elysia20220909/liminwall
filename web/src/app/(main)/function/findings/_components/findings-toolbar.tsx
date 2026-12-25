"use client";

import type * as React from "react";

import { BugIcon, DownloadIcon, SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { FindingStats, FindingStatus, Severity } from "@/lib/types";
import { cn } from "@/lib/utils";

import { FINDING_STATUSES, UNASSIGNED_TASK } from "./findings-table";

export interface FindingStatCardItem {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  tone?: string;
}

export function FindingsToolbar({
  statCards,
  search,
  setSearch,
  severity,
  setSeverity,
  status,
  setStatus,
  vulnclass,
  setVulnclass,
  task,
  setTask,
  sort,
  setSort,
  stats,
  selectedIds,
  openExport,
}: {
  statCards: FindingStatCardItem[];
  search: string;
  setSearch: (v: string) => void;
  severity: "all" | Severity;
  setSeverity: (v: "all" | Severity) => void;
  status: "all" | FindingStatus;
  setStatus: (v: "all" | FindingStatus) => void;
  vulnclass: string;
  setVulnclass: (v: string) => void;
  task: string;
  setTask: (v: string) => void;
  sort: "severity" | "time";
  setSort: (v: "severity" | "time") => void;
  stats: FindingStats;
  selectedIds: Set<string>;
  openExport: () => void;
}) {
  const t = useTranslations("findings");
  const tStatus = useTranslations("status");
  return (
    <>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {statCards.map((stat) => {
            const StatIcon = stat.icon;
            return (
              <Card key={stat.label} className="gap-1 py-4">
                <CardHeader className="px-4">
                  <CardDescription>{stat.label}</CardDescription>
                  <CardTitle className={cn("flex items-center gap-2 text-2xl tabular-nums", stat.tone)}>
                    <StatIcon className="size-5" aria-hidden="true" />
                    {stat.value}
                  </CardTitle>
                </CardHeader>
              </Card>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <InputGroup className="w-full sm:w-72">
            <InputGroupInput
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("search.placeholder")}
              aria-label={t("search.placeholder")}
            />
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
          </InputGroup>

          <ToggleGroup
            type="single"
            value={severity}
            onValueChange={(value) => value && setSeverity(value as "all" | Severity)}
            variant="outline"
            size="sm"
            spacing={0}
          >
            {(
              [
                ["all", t("severity.all")],
                ["critical", t("severity.critical")],
                ["high", t("severity.high")],
                ["medium", t("severity.medium")],
                ["low", t("severity.low")],
              ] as const
            ).map(([val, label]) => (
              <ToggleGroupItem key={val} value={val} aria-label={t("severity.ariaFilter", { label })}>
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <Select value={status} onValueChange={(v) => setStatus(v as "all" | FindingStatus)}>
            <SelectTrigger size="sm" className="w-32">
              <SelectValue placeholder={t("status.placeholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("status.all")}</SelectItem>
              {FINDING_STATUSES.map((st) => (
                <SelectItem key={st} value={st}>
                  {tStatus(`finding.${st}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={vulnclass} onValueChange={setVulnclass}>
            <SelectTrigger size="sm" className="w-40">
              <SelectValue placeholder={t("vulnclass.placeholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("vulnclass.all")}</SelectItem>
              {stats.vulnclasses.map((vc) => (
                <SelectItem key={vc} value={vc}>
                  {vc}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={task} onValueChange={setTask}>
            <SelectTrigger size="sm" className="w-48">
              <SelectValue placeholder={t("task.placeholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("task.all")}</SelectItem>
              <SelectItem value={UNASSIGNED_TASK}>{t("task.unassigned")}</SelectItem>
              {(stats.tasks ?? []).map((taskOpt) => {
                const id = String(taskOpt.id);
                const label = taskOpt.name || taskOpt.description || t("task.deletedShort", { id });
                return (
                  <SelectItem key={id} value={id}>
                    <span className="flex w-full items-center gap-2">
                      <span className="max-w-[14rem] truncate" title={label}>
                        {label}
                      </span>
                      <span className="text-muted-foreground inline-flex items-center gap-1 tabular-nums">
                        <BugIcon className="size-3.5" aria-hidden="true" />
                        {taskOpt.count}
                      </span>
                    </span>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>

          <Select value={sort} onValueChange={(v) => setSort(v as "severity" | "time")}>
            <SelectTrigger size="sm" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="severity">{t("sort.severity")}</SelectItem>
              <SelectItem value="time">{t("sort.time")}</SelectItem>
            </SelectContent>
          </Select>

          <div className="ml-auto flex items-center gap-3">
            {selectedIds.size > 0 && (
              <span className="text-muted-foreground text-xs tabular-nums">
                {t("selectedCount", { count: selectedIds.size })}
              </span>
            )}
            <Button size="sm" variant="outline" onClick={openExport}>
              <DownloadIcon /> {t("export")}
            </Button>
          </div>
        </div>
    </>
  );
}
