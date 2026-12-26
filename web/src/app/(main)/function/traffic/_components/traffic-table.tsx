"use client";

import type * as React from "react";

import { useTranslations } from "next-intl";

import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { SortableHead } from "@/components/ui/sortable-head";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtBytes } from "@/lib/format";
import type { SortPreference } from "@/lib/sort-preference";
import type { TrafficExchange } from "@/lib/types";
import { cn } from "@/lib/utils";

import { fmtTrafficTime, MethodBadge, type SortField, statusTone } from "./traffic-helpers";

interface TrafficTableProps {
  exchanges: TrafficExchange[];
  selected: TrafficExchange | null;
  selectedFlows: Set<string>;
  onSelectedFlowsChange: React.Dispatch<React.SetStateAction<Set<string>>>;
  onSelectExchange: (exchange: TrafficExchange) => void;
  sort: SortPreference<SortField>;
  onToggleSort: (field: SortField) => void;
  emptyMessage: string;
}

export function TrafficTable({
  exchanges,
  selected,
  selectedFlows,
  onSelectedFlowsChange,
  onSelectExchange,
  sort,
  onToggleSort,
  emptyMessage,
}: TrafficTableProps) {
  const t = useTranslations("traffic");

  return (
    <div className="flex min-h-[24rem] flex-1 flex-col lg:h-[calc(100vh-15rem)]">
      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden py-0">
        <div className="min-h-0 flex-1 overflow-auto">
          <Table>
            <TableHeader className="bg-card sticky top-0 z-10">
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label={t("table.selectPage")}
                    checked={exchanges.length > 0 && exchanges.every((e) => selectedFlows.has(e.id))}
                    onCheckedChange={(checked) =>
                      onSelectedFlowsChange((previous) => {
                        const next = new Set(previous);
                        for (const e of exchanges) {
                          if (checked === true) next.add(e.id);
                          else next.delete(e.id);
                        }
                        return next;
                      })
                    }
                  />
                </TableHead>
                <SortableHead
                  field="ts"
                  label={t("table.time")}
                  activeField={sort.field}
                  direction={sort.direction}
                  onSort={onToggleSort}
                  className="w-36"
                />
                <TableHead className="w-44">host</TableHead>
                <TableHead className="w-20">{t("table.method")}</TableHead>
                <TableHead>URL</TableHead>
                <SortableHead
                  field="status"
                  label={t("table.status")}
                  activeField={sort.field}
                  direction={sort.direction}
                  onSort={onToggleSort}
                  className="w-20"
                />
                <TableHead className="w-36">content-type</TableHead>
                <SortableHead
                  field="resp_len"
                  label={t("table.respLen")}
                  activeField={sort.field}
                  direction={sort.direction}
                  onSort={onToggleSort}
                  align="right"
                  className="w-24 text-right"
                />
              </TableRow>
            </TableHeader>
            <TableBody>
              {exchanges.map((e) => (
                <TableRow
                  key={e.id}
                  tabIndex={0}
                  aria-selected={selected?.id === e.id}
                  className={cn(
                    "focus-visible:bg-accent focus-visible:ring-ring cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset",
                    selected?.id === e.id && "bg-accent hover:bg-accent",
                  )}
                  onClick={() => onSelectExchange(e)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelectExchange(e);
                    }
                  }}
                >
                  <TableCell>
                    <Checkbox
                      aria-label={t("table.selectRow", { id: e.id })}
                      checked={selectedFlows.has(e.id)}
                      onClick={(event) => event.stopPropagation()}
                      onCheckedChange={(checked) =>
                        onSelectedFlowsChange((previous) => {
                          const next = new Set(previous);
                          if (checked === true) next.add(e.id);
                          else next.delete(e.id);
                          return next;
                        })
                      }
                    />
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs tabular-nums">{fmtTrafficTime(e.ts)}</TableCell>
                  <TableCell className="max-w-44 truncate font-mono text-xs">{e.host}</TableCell>
                  <TableCell>
                    <MethodBadge method={e.method} />
                  </TableCell>
                  <TableCell className="max-w-0 min-w-48">
                    <span className="block truncate font-mono text-xs">{e.url}</span>
                  </TableCell>
                  <TableCell>
                    <span className={cn("font-mono text-xs font-semibold tabular-nums", statusTone(e.status))}>
                      {e.status}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground max-w-36 truncate text-xs">{e.content_type}</TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{fmtBytes(e.resp_len)}</TableCell>
                </TableRow>
              ))}
              {exchanges.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-muted-foreground py-12 text-center text-sm">
                    {emptyMessage}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
