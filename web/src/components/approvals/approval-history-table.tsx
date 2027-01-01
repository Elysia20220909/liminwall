"use client";

import * as React from "react";

import Link from "next/link";

import { ChevronDownIcon, ClipboardListIcon, RefreshCwIcon, SlidersHorizontalIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toneClasses, toneDot } from "@/lib/status";
import type { InterceptApprovalFilter, InterceptApprovalRow } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  ApprovalOrigin,
  fmtTime,
  isTextSelectionActive,
  MatchCell,
  originLabel,
  StatusBadge,
  tr,
} from "./approval-primitives";

export function ApprovalToolbar({
  taskId,
  pendingCount,
  loading,
  refreshing,
  filter,
  filtered,
  onRefresh,
  onChangeFilter,
}: {
  taskId?: string;
  pendingCount: number;
  loading: boolean;
  refreshing: boolean;
  filter: InterceptApprovalFilter;
  filtered: boolean;
  onRefresh: () => void;
  onChangeFilter: (next: InterceptApprovalFilter) => void;
}) {
  const t = useTranslations("approval");
  const filterID = React.useId();
  const title = taskId ? t("title.task") : t("title.history");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <ClipboardListIcon className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {pendingCount > 0 ? (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums",
                toneClasses.amber,
              )}
            >
              <span aria-hidden="true" className={cn("size-1.5 shrink-0", toneDot.amber)} />
              {t("pendingBadge", { count: pendingCount })}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!taskId ? (
            <Button variant="outline" size="sm" asChild>
              <Link href="/system/intercept">
                <SlidersHorizontalIcon data-icon="inline-start" />
                {tr(t, "manageRules", "ルール・モデル設定")}
              </Link>
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading || refreshing}>
            <RefreshCwIcon
              data-icon="inline-start"
              className={cn(refreshing && "animate-spin motion-reduce:animate-none")}
            />
            {t("refresh")}
          </Button>
        </div>
      </div>

      <p className="text-muted-foreground text-sm">{t("intro")}</p>

      <FieldGroup className="flex-row flex-wrap items-end gap-3" aria-label={t("filter.label")}>
        <Field className="w-full sm:w-40">
          <FieldLabel htmlFor={`${filterID}-status`}>{t("filter.status")}</FieldLabel>
          <Select
            value={filter.status ?? "all"}
            onValueChange={(value) =>
              onChangeFilter({
                ...filter,
                status: value === "all" ? undefined : (value as InterceptApprovalFilter["status"]),
              })
            }
          >
            <SelectTrigger id={`${filterID}-status`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">{t("filter.statusAll")}</SelectItem>
                <SelectItem value="denied">{t("status.denied")}</SelectItem>
                <SelectItem value="pending">{t("status.pending")}</SelectItem>
                <SelectItem value="allowed">{t("status.allowed")}</SelectItem>
                <SelectItem value="timeout">{t("status.timeout")}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field className="w-full sm:w-40">
          <FieldLabel htmlFor={`${filterID}-source`}>{t("filter.source")}</FieldLabel>
          <Select
            value={filter.decision_source ?? "all"}
            onValueChange={(value) =>
              onChangeFilter({
                ...filter,
                decision_source: value === "all" ? undefined : (value as InterceptApprovalFilter["decision_source"]),
              })
            }
          >
            <SelectTrigger id={`${filterID}-source`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">{t("filter.sourceAll")}</SelectItem>
                <SelectItem value="model">{t("sourceOption.model")}</SelectItem>
                <SelectItem value="rule">{t("sourceOption.rule")}</SelectItem>
                <SelectItem value="policy">{t("sourceOption.policy")}</SelectItem>
                <SelectItem value="unknown">{t("sourceOption.unknown")}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {filtered ? (
          <Button variant="ghost" size="sm" onClick={() => onChangeFilter({})}>
            {t("filter.clear")}
          </Button>
        ) : null}
      </FieldGroup>
    </>
  );
}

// Hidden cells do not occupy table columns. Keep the detail span in sync so
// expansion cannot create empty columns and leave a gap in the selected row.
const approvalBreakpoints = ["(min-width: 40rem)", "(min-width: 48rem)", "(min-width: 64rem)", "(min-width: 80rem)"];
function subscribeColumns(onChange: () => void) {
  const queries = approvalBreakpoints.map((query) => window.matchMedia(query));
  for (const query of queries) query.addEventListener("change", onChange);
  return () => {
    for (const query of queries) query.removeEventListener("change", onChange);
  };
}
function visibleColumnCount() {
  const matches = approvalBreakpoints.map((query) => window.matchMedia(query).matches);
  return 3 + Number(matches[0]) + Number(matches[1]) + 2 * Number(matches[2]) + 2 * Number(matches[3]);
}
function serverColumnCount() {
  return 9;
}

export function ApprovalHistoryTable({
  rows,
  label,
  focusId,
  decidingId,
  renderDetail,
}: {
  rows: InterceptApprovalRow[];
  label: string;
  focusId?: number | null;
  decidingId?: number | null;
  renderDetail: (row: InterceptApprovalRow) => React.ReactNode;
}) {
  const t = useTranslations("approval");
  const [expanded, setExpanded] = React.useState<Set<number>>(() => new Set(focusId ? [focusId] : []));
  const columns = React.useSyncExternalStore(subscribeColumns, visibleColumnCount, serverColumnCount);
  const prefix = React.useId();
  const appliedFocusRef = React.useRef<number | null>(focusId ?? null);
  const toolInputPreviews = React.useMemo(
    () => new Map(rows.map((row) => [row.id, JSON.stringify(row.tool_input)])),
    [rows],
  );

  React.useEffect(() => {
    if (!focusId || focusId === appliedFocusRef.current) return;
    if (rows.some((r) => r.id === focusId)) {
      appliedFocusRef.current = focusId;
      setExpanded((prev) => {
        if (prev.has(focusId)) return prev;
        const next = new Set(prev);
        next.add(focusId);
        return next;
      });
    }
  }, [focusId, rows]);

  function toggle(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <Table className="table-fixed" aria-label={label}>
      <TableHeader>
        <TableRow className="bg-secondary hover:bg-secondary">
          <TableHead className="w-10">
            <span className="sr-only">{t("table.expandDetail")}</span>
          </TableHead>
          <TableHead className="hidden w-14 tabular-nums sm:table-cell">#</TableHead>
          <TableHead className="w-28">{t("table.tool")}</TableHead>
          <TableHead className="hidden md:table-cell">{t("table.source")}</TableHead>
          <TableHead className="hidden lg:table-cell">{t("table.matchRule")}</TableHead>
          <TableHead className="hidden xl:table-cell">{t("table.params")}</TableHead>
          <TableHead className="w-28">{t("table.status")}</TableHead>
          <TableHead className="hidden w-36 lg:table-cell">{t("requestedAt")}</TableHead>
          <TableHead className="hidden w-36 xl:table-cell">{t("decidedAt")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const open = expanded.has(row.id);
          const panelID = `${prefix}-${row.id}`;
          const rowDeciding = decidingId === row.id;
          return (
            <React.Fragment key={row.id}>
              <TableRow
                data-state={open ? "selected" : undefined}
                aria-busy={rowDeciding || undefined}
                className="cursor-pointer"
                onClick={(e) => {
                  if (isTextSelectionActive()) return;
                  if ((e.target as HTMLElement | null)?.closest("a, button, input, select, textarea")) return;
                  toggle(row.id);
                }}
              >
                <TableCell>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("row.toggleAria", { action: open ? t("collapse") : t("expand"), id: row.id })}
                    aria-expanded={open}
                    aria-controls={open ? panelID : undefined}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle(row.id);
                    }}
                  >
                    <ChevronDownIcon
                      className={cn(
                        "transition-transform duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                        !open && "-rotate-90",
                      )}
                    />
                  </Button>
                </TableCell>
                <TableCell className="text-muted-foreground hidden font-mono text-xs tabular-nums sm:table-cell">
                  {row.id}
                </TableCell>
                <TableCell>
                  <code className="block truncate font-mono text-xs">{row.tool_name}</code>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate" title={originLabel(row, t)}>
                      <ApprovalOrigin row={row} />
                    </span>
                    <span className="text-muted-foreground truncate text-xs">
                      {row.agent_name || row.conv_agent_key}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  <MatchCell row={row} />
                </TableCell>
                <TableCell className="hidden xl:table-cell">
                  <code className="text-muted-foreground block truncate font-mono text-xs">
                    {toolInputPreviews.get(row.id) ?? ""}
                  </code>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge status={row.status} />
                    {rowDeciding ? <Spinner aria-hidden="true" className="text-muted-foreground size-3.5" /> : null}
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground hidden font-mono text-xs tabular-nums lg:table-cell">
                  {fmtTime(row.created_at)}
                </TableCell>
                <TableCell className="text-muted-foreground hidden font-mono text-xs tabular-nums xl:table-cell">
                  {fmtTime(row.decided_at)}
                </TableCell>
              </TableRow>
              {open ? (
                <TableRow className="bg-card hover:bg-card">
                  <TableCell colSpan={columns} className="p-0 whitespace-normal">
                    <section id={panelID} aria-label={t("detailAria", { id: row.id })}>
                      {renderDetail(row)}
                    </section>
                  </TableCell>
                </TableRow>
              ) : null}
            </React.Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}

const SKELETON_ROWS = [1, 2, 3, 4, 5];

export function ApprovalTableSkeleton({ label }: { label: string }) {
  const t = useTranslations("approval");
  return (
    <Table className="table-fixed" aria-label={label} aria-busy="true">
      <TableHeader>
        <TableRow className="bg-secondary hover:bg-secondary">
          <TableHead className="w-10">
            <span className="sr-only">{t("table.expandDetail")}</span>
          </TableHead>
          <TableHead className="hidden w-14 sm:table-cell">#</TableHead>
          <TableHead className="w-28">{t("table.tool")}</TableHead>
          <TableHead className="hidden md:table-cell">{t("table.source")}</TableHead>
          <TableHead className="hidden lg:table-cell">{t("table.matchRule")}</TableHead>
          <TableHead className="hidden xl:table-cell">{t("table.params")}</TableHead>
          <TableHead className="w-28">{t("table.status")}</TableHead>
          <TableHead className="hidden w-36 lg:table-cell">{t("requestedAt")}</TableHead>
          <TableHead className="hidden w-36 xl:table-cell">{t("decidedAt")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {SKELETON_ROWS.map((idx) => (
          <TableRow key={idx} className="hover:bg-transparent">
            <TableCell>
              <Skeleton className="size-6 rounded-[4px]" />
            </TableCell>
            <TableCell className="hidden sm:table-cell">
              <Skeleton className="h-4 w-8" />
            </TableCell>
            <TableCell>
              <Skeleton className="h-4 w-20" />
            </TableCell>
            <TableCell className="hidden md:table-cell">
              <div className="flex flex-col gap-1">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-16" />
              </div>
            </TableCell>
            <TableCell className="hidden lg:table-cell">
              <div className="flex flex-col gap-1">
                <Skeleton className="h-5 w-28" />
                <Skeleton className="h-3 w-36" />
              </div>
            </TableCell>
            <TableCell className="hidden xl:table-cell">
              <Skeleton className="h-4 w-44" />
            </TableCell>
            <TableCell>
              <Skeleton className="h-5 w-20 rounded-[4px]" />
            </TableCell>
            <TableCell className="hidden lg:table-cell">
              <Skeleton className="h-4 w-28" />
            </TableCell>
            <TableCell className="hidden xl:table-cell">
              <Skeleton className="h-4 w-28" />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
