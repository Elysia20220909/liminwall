"use client";

import * as React from "react";

import { BugIcon, ClockIcon, InfoIcon, ShieldAlertIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { FindingRetestDialog } from "@/components/finding-retest-dialog";
import { TablePagination } from "@/components/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { FindingsDialogs } from "./_components/findings-dialogs";
import type { FindingView } from "./_components/findings-helpers";
import { FindingsTable } from "./_components/findings-table";
import { FindingsToolbar } from "./_components/findings-toolbar";
import { FindingsSecondaryViews } from "./_components/findings-views";
import { useFindingsState } from "./_components/use-findings-state";

function FindingsPageContent() {
  const t = useTranslations("findings");
  const state = useFindingsState();

  const statCards = [
    { label: t("stat.total"), value: state.stats.total, icon: BugIcon },
    { label: t("stat.pending"), value: state.stats.pending, tone: "text-[var(--tone-amber)]", icon: ClockIcon },
    {
      label: t("severity.critical"),
      value: state.stats.critical,
      tone: "text-[var(--tone-rose)]",
      icon: ShieldAlertIcon,
    },
    { label: t("severity.high"), value: state.stats.high, tone: "text-[var(--tone-red)]", icon: TriangleAlertIcon },
    {
      label: t("severity.medium"),
      value: state.stats.medium,
      tone: "text-[var(--tone-amber)]",
      icon: TriangleAlertIcon,
    },
    { label: t("severity.low"), value: state.stats.low, tone: "text-[var(--tone-slate)]", icon: InfoIcon },
  ];

  const rowProps = {
    selectedIds: state.selectedIds,
    onToggleSelected: state.toggleSelected,
    onToggleSelectedPage: state.toggleSelectedPage,
    expandedKey: state.expanded,
    onToggleRow: state.toggleRow,
    reports: state.reports,
    edit: state.edit,
    onEditChange: state.setEdit,
    saving: state.saving,
    onSave: state.saveEdit,
    onStatusChange: state.updateStatus,
    onRetest: state.setRetestFinding,
    activeRetests: state.activeRetests,
    onDeepen: state.openDeepen,
    onDelete: state.deleteFinding,
  };

  const flatListCard = (
    <Card className="gap-0 py-0">
      <CardContent className="px-0">
        {state.flat.loading && !state.flat.loaded ? (
          <div className="flex min-h-36 items-center justify-center">
            <Spinner />
          </div>
        ) : (
          <>
            <FindingsTable items={state.flat.items} selectAllLabel={t("selectAllPage")} {...rowProps} />
            <TablePagination
              page={state.flatPage}
              pageSize={state.flatPageSize}
              total={state.flat.total}
              onPageChange={state.setFlatPage}
              onPageSizeChange={(nextSize) => {
                state.setFlatPageSize(nextSize);
                state.setFlatPage(1);
              }}
              pageSizeOptions={[10, 20, 50, 100]}
            />
          </>
        )}
      </CardContent>
    </Card>
  );

  const loadErrorText = t.has("loadError")
    ? t("loadError", { error: state.loadError })
    : `脆弱性データの読み込みに失敗しました：${state.loadError}`;
  const retryLabel = t.has("common.retry") ? t("common.retry") : "再試行";

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>
        <Tabs value={state.view} onValueChange={(v) => state.setView(v as FindingView)}>
          <TabsList>
            <TabsTrigger value="flat">{t("view.flat")}</TabsTrigger>
            <TabsTrigger value="grouped">{t("view.grouped")}</TabsTrigger>
            <TabsTrigger value="asset">{t("view.asset")}</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {state.loadError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{loadErrorText}</span>
            <Button variant="outline" size="sm" onClick={state.retryLoad}>
              {retryLabel}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-1 flex-col gap-4 md:gap-6">
        <FindingsToolbar
          statCards={statCards}
          search={state.search}
          setSearch={state.setSearch}
          severity={state.severity}
          setSeverity={state.setSeverity}
          status={state.status}
          setStatus={state.setStatus}
          vulnclass={state.vulnclass}
          setVulnclass={state.setVulnclass}
          task={state.task}
          setTask={state.setTask}
          sort={state.sort}
          setSort={state.setSort}
          stats={state.stats}
          selectedIds={state.selectedIds}
          openExport={state.openExport}
        />

        {state.view === "flat" && flatListCard}

        <FindingsSecondaryViews
          view={state.view}
          assetTree={state.assetTree}
          assetScope={state.assetScope}
          setAssetScope={state.setAssetScope}
          assetPath={state.assetPath}
          loadAssetTree={state.loadAssetTree}
          flat={state.flat}
          flatListCard={flatListCard}
          groups={state.groups}
          expandedGroups={state.expandedGroups}
          groupFindings={state.groupFindings}
          toggleGroup={state.toggleGroup}
          loadGroup={state.loadGroup}
          page={state.page}
          setPage={state.setPage}
          pageSize={state.pageSize}
          setPageSize={state.setPageSize}
          groupTotal={state.groupTotal}
          rowProps={rowProps}
        />
      </div>

      {state.retestFinding?.finding_id ? (
        <FindingRetestDialog
          key={state.retestFinding.finding_id}
          findingId={state.retestFinding.finding_id}
          findingName={(state.retestFinding.name ?? "") || state.retestFinding.vulnclass || state.retestFinding.summary}
          onStarted={(retest) => {
            const findingId = state.retestFinding?.finding_id;
            if (findingId) state.registerStartedRetest(findingId, retest);
          }}
          onClose={() => state.setRetestFinding(null)}
        />
      ) : null}

      <FindingsDialogs
        deepenFinding={state.deepenFinding}
        setDeepenFinding={state.setDeepenFinding}
        deepenDescription={state.deepenDescription}
        setDeepenDescription={state.setDeepenDescription}
        deepening={state.deepening}
        submitDeepen={() => void state.submitDeepen()}
        exportOpen={state.exportOpen}
        setExportOpen={state.setExportOpen}
        exportScope={state.exportScope}
        setExportScope={state.setExportScope}
        exportFormat={state.exportFormat}
        setExportFormat={state.setExportFormat}
        filteredTotal={state.filteredTotal}
        selectedIds={state.selectedIds}
        exporting={state.exporting}
        doExport={() => void state.doExport()}
      />
    </div>
  );
}

// useSearchParams requires a Suspense boundary for Next.js static export.
export default function FindingsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex flex-1 flex-col gap-4 md:gap-6">
          <Skeleton className="h-10 w-64 rounded-[8px]" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Skeleton className="h-24 rounded-[8px]" />
            <Skeleton className="h-24 rounded-[8px]" />
            <Skeleton className="h-24 rounded-[8px]" />
            <Skeleton className="h-24 rounded-[8px]" />
            <Skeleton className="h-24 rounded-[8px]" />
            <Skeleton className="h-24 rounded-[8px]" />
          </div>
          <Skeleton className="h-64 w-full rounded-[8px]" />
        </div>
      }
    >
      <FindingsPageContent />
    </React.Suspense>
  );
}
