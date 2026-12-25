"use client";

import * as React from "react";

import Link from "next/link";

import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/status-badge";
import { TablePagination } from "@/components/table-pagination";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { safeInternalHref } from "@/lib/safe-url";
import type { FindingGroup } from "@/lib/types";
import { cn } from "@/lib/utils";

import { AssetTree, type assetPathOf } from "./asset-tree";
import {
  type AssetTreeState,
  type FindingView,
  type FlatFindingsState,
  findingGroupKey,
  type GroupFindingsState,
} from "./findings-helpers";
import { FindingsTable, fmtTime, SEVERITIES } from "./findings-table";

export function FindingsSecondaryViews({
  view,
  assetTree,
  assetScope,
  setAssetScope,
  assetPath,
  loadAssetTree,
  flat,
  flatListCard,
  groups,
  expandedGroups,
  groupFindings,
  toggleGroup,
  loadGroup,
  page,
  setPage,
  pageSize,
  setPageSize,
  groupTotal,
  rowProps,
}: {
  view: FindingView;
  assetTree: AssetTreeState;
  assetScope: string | null;
  setAssetScope: React.Dispatch<React.SetStateAction<string | null>>;
  assetPath: ReturnType<typeof assetPathOf>;
  loadAssetTree: () => Promise<void>;
  flat: FlatFindingsState;
  flatListCard: React.ReactNode;
  groups: FindingGroup[];
  expandedGroups: Set<string>;
  groupFindings: Record<string, GroupFindingsState>;
  toggleGroup: (key: string) => void;
  loadGroup: (key: string, page: number, pageSize: number) => Promise<void>;
  page: number;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  pageSize: number;
  setPageSize: React.Dispatch<React.SetStateAction<number>>;
  groupTotal: number;
  rowProps: Omit<React.ComponentProps<typeof FindingsTable>, "items" | "selectAllLabel">;
}) {
  const t = useTranslations("findings");
  return (
    <>
        {view === "asset" && (
          <div className="grid min-h-0 items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[24rem_minmax(0,1fr)]">
            <Card className="gap-0 py-3 lg:sticky lg:top-4">
              <CardContent className="flex flex-col px-3">
                {assetTree.loading && !assetTree.loaded ? (
                  <div className="flex min-h-36 items-center justify-center">
                    <Spinner />
                  </div>
                ) : (
                  <AssetTree
                    nodes={assetTree.nodes}
                    selected={assetScope}
                    onSelect={setAssetScope}
                    loading={assetTree.loading}
                    truncated={assetTree.truncated}
                    droppedKinds={assetTree.droppedKinds}
                    findingTotal={assetTree.findingTotal}
                    onRefresh={() => void loadAssetTree()}
                  />
                )}
              </CardContent>
            </Card>
            <div className="flex min-w-0 flex-col gap-2">
              <div className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-1 text-sm">
                <button
                  type="button"
                  className={cn("hover:text-foreground", assetScope === null && "text-foreground font-medium")}
                  onClick={() => setAssetScope(null)}
                >
                  {t("asset.all")}
                </button>
                {assetPath.map((node) => (
                  <React.Fragment key={node.key}>
                    <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
                    <button
                      type="button"
                      className={cn(
                        "hover:text-foreground max-w-[16rem] truncate",
                        node.key === assetScope && "text-foreground font-medium",
                      )}
                      title={node.label}
                      onClick={() => setAssetScope(node.key)}
                    >
                      {node.display}
                    </button>
                  </React.Fragment>
                ))}
                <span className="ml-auto shrink-0 text-xs tabular-nums">
                  {t("asset.totalCount", { count: flat.total })}
                </span>
              </div>
              {flatListCard}
            </div>
          </div>
        )}

        {view === "grouped" && (
          <div className="flex flex-col gap-3">
            {groups.map((group) => {
              const key = findingGroupKey(group);
              const groupOpen = expandedGroups.has(key);
              const state = groupFindings[key] ?? {
                items: [],
                total: group.count,
                page: 1,
                pageSize: 10,
                loaded: false,
                loading: false,
              };
              return (
                <Card key={key} className="gap-0 py-0">
                  <CardHeader className="px-4 py-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-3">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        aria-expanded={groupOpen}
                        onClick={() => toggleGroup(key)}
                      >
                        <ChevronRightIcon
                          className={cn(
                            "text-muted-foreground size-4 shrink-0 transition-transform",
                            groupOpen && "rotate-90",
                          )}
                        />
                        <div className="flex min-w-0 flex-col gap-1">
                          <CardTitle className="truncate text-sm">
                            {group.task_id === null
                              ? t("task.unassigned")
                              : group.task_name
                                ? t("group.withName", { name: group.task_name, id: group.task_id })
                                : t("group.taskOnly", { id: group.task_id })}
                          </CardTitle>
                          <CardDescription className="truncate" title={group.task_description}>
                            {group.task_description || t("group.sourceUnavailable")}
                          </CardDescription>
                        </div>
                      </button>
                      <div className="flex flex-wrap items-center gap-2">
                        {group.task_status && <StatusBadge domain="task" value={group.task_status} dot />}
                        {SEVERITIES.map((level) => {
                          const count = group[level];
                          if (count === 0) return null;
                          return (
                            <span key={level} className="inline-flex items-center gap-1">
                              <StatusBadge domain="severity" value={level} dot />
                              <span className="text-muted-foreground text-xs tabular-nums">{count}</span>
                            </span>
                          );
                        })}
                        <span className="text-muted-foreground text-xs tabular-nums">
                          {fmtTime(group.last_found_at)}
                        </span>
                        {group.task_id !== null && (
                          <Button size="icon-sm" variant="ghost" asChild>
                            <Link
                              href={safeInternalHref("/function/tasks/detail", "id", group.task_id)}
                              aria-label={t("group.viewTask", { id: group.task_id })}
                            >
                              <ArrowUpRightIcon />
                            </Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardHeader>
                  {groupOpen && (
                    <CardContent className="px-0">
                      {state.loading && !state.loaded ? (
                        <div className="flex min-h-36 items-center justify-center">
                          <Spinner />
                        </div>
                      ) : (
                        <>
                          <FindingsTable items={state.items} selectAllLabel={t("selectAllGroup")} {...rowProps} />
                          <TablePagination
                            page={state.page}
                            pageSize={state.pageSize}
                            total={state.total}
                            onPageChange={(nextPage) => void loadGroup(key, nextPage, state.pageSize)}
                            onPageSizeChange={(nextSize) => void loadGroup(key, 1, nextSize)}
                          />
                        </>
                      )}
                    </CardContent>
                  )}
                </Card>
              );
            })}
            {groups.length === 0 && (
              <Card>
                <CardContent className="text-muted-foreground py-12 text-center text-sm">{t("empty")}</CardContent>
              </Card>
            )}
            <TablePagination
              page={page}
              pageSize={pageSize}
              total={groupTotal}
              onPageChange={setPage}
              onPageSizeChange={(nextPageSize) => {
                setPageSize(nextPageSize);
                setPage(1);
              }}
              pageSizeOptions={[5, 10, 20]}
            />
          </div>
        )}
    </>
  );
}
