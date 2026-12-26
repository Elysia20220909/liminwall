"use client";

import * as React from "react";

import {
  CircleAlertIcon,
  GlobeIcon,
  LayoutTemplateIcon,
  LinkIcon,
  type LucideIcon,
  NetworkIcon,
  PlusIcon,
  SmartphoneIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { ScopeTextEditor } from "@/components/scope-text-editor";
import { TablePagination } from "@/components/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { parseCompanyScopeText } from "@/lib/company-scope";
import { fmtBytes as formatBytes } from "@/lib/format";
import { statusMeta, toneClasses } from "@/lib/status";
import type { Asset, NewAssetType } from "@/lib/types";
import { cn } from "@/lib/utils";

export const PAGE_SIZES = [25, 50, 100, 200];

const SKELETON_ROWS = ["a0", "a1", "a2", "a3", "a4", "a5"] as const;

export const TABS: { key: NewAssetType; icon: LucideIcon }[] = [
  { key: "root_domain", icon: GlobeIcon },
  { key: "ip", icon: NetworkIcon },
  { key: "subdomain", icon: GlobeIcon },
  { key: "app", icon: SmartphoneIcon },
  { key: "service", icon: LayoutTemplateIcon },
  { key: "endpoint", icon: LinkIcon },
];

export const VALID_ASSET_TABS = new Set<string>(TABS.map((item) => item.key));

export function firstText(values: Array<string | undefined>, fallback: string): string {
  return values.find((value) => value?.trim()) ?? fallback;
}

export function assetLabel(asset: Asset): string {
  switch (asset.type) {
    case "root_domain":
    case "subdomain":
      return firstText([asset.domain], `#${asset.id}`);
    case "ip":
      return firstText([asset.ip], `#${asset.id}`);
    case "app":
      return firstText([asset.app_name, asset.url], `#${asset.id}`);
    case "service": {
      const host = firstText([asset.ip, asset.domain], "");
      const address = [host, asset.port].filter((value) => value !== undefined && value !== "").join(":");
      return firstText([asset.url, address, asset.service_name], `#${asset.id}`);
    }
    case "endpoint":
      return firstText([[asset.method, asset.url].filter(Boolean).join(" ")], `#${asset.id}`);
  }
}

export function MethodBadge({ method }: { method: string }) {
  const normalized = method.toUpperCase();
  const tone = normalized ? statusMeta("httpMethod", normalized).tone : "neutral";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold whitespace-nowrap",
        toneClasses[tone],
      )}
    >
      {normalized || "—"}
    </span>
  );
}

export function statusTone(code: number) {
  if (code >= 500) return "text-[var(--tone-red)]";
  if (code >= 400) return "text-[var(--tone-amber)]";
  if (code >= 300) return "text-[var(--tone-blue)]";
  if (code >= 200) return "text-[var(--tone-green)]";
  return "text-muted-foreground";
}

export function fmtAssetBytes(value?: number | null) {
  if (!value || !Number.isFinite(value) || value <= 0) return "—";
  return formatBytes(value);
}

export function Chips({ items, mono }: { items: string[]; mono?: boolean }) {
  const clean = items.filter(Boolean);
  if (clean.length === 0) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {clean.map((item) => (
        <Badge key={item} variant="outline" className={cn(mono && "font-mono")}>
          {item}
        </Badge>
      ))}
    </div>
  );
}

export function SourceCell({ asset }: { asset: Asset }) {
  const t = useTranslations("taskDetail.assetsTab");
  const source = firstText([asset.task_source], "legacy");
  const sourceLabel = t.has(`source.label.${source}`) ? t(`source.label.${source}`) : source;
  const summary = firstText([asset.task_source_summary], t("source.legacySummary"));
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className="max-w-28 shrink-0 font-normal">
          <span className="truncate">{sourceLabel}</span>
        </Badge>
      </TooltipTrigger>
      <TooltipContent side="left" align="start" className="max-w-sm">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="font-medium">{sourceLabel}</span>
          <span className="[overflow-wrap:anywhere]">{summary}</span>
          {asset.task_source_node_id ? (
            <span className="font-mono tabular-nums opacity-80">
              {t("source.node", { id: asset.task_source_node_id })}
            </span>
          ) : null}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

export function AssetCard({
  children,
  cols,
  error,
  loaded,
  onPage,
  onRetry,
  onSize,
  page,
  size,
  total,
}: {
  children: React.ReactNode;
  cols: string[];
  error: string;
  loaded: boolean;
  onPage: (page: number) => void;
  onRetry: () => void;
  onSize: (size: number) => void;
  page: number;
  size: number;
  total: number;
}) {
  const t = useTranslations("taskDetail.assetsTab");
  const rows = React.Children.toArray(children);
  const retryLabel = t.has("retry") ? t("retry") : "再試行";

  let tableRows: React.ReactNode;
  if (!loaded) {
    tableRows = SKELETON_ROWS.map((key) => (
      <TableRow key={key}>
        <TableCell colSpan={cols.length}>
          <Skeleton className="h-7 w-full" />
        </TableCell>
      </TableRow>
    ));
  } else if (rows.length > 0) {
    tableRows = rows;
  } else if (!error) {
    tableRows = (
      <TableRow>
        <TableCell colSpan={cols.length} className="text-muted-foreground py-10 text-center text-sm">
          {t("empty")}
        </TableCell>
      </TableRow>
    );
  } else {
    tableRows = null;
  }

  return (
    <Card className="flex min-h-0 flex-1 flex-col overflow-hidden py-0">
      {error && (
        <div className="border-b p-3">
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
              <span>{t("loadError", { message: error })}</span>
              <Button size="sm" variant="outline" onClick={onRetry}>
                {retryLabel}
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      )}
      <CardContent className="min-h-0 flex-1 scrollbar-thin scrollbar-track-transparent overflow-auto p-0">
        <Table>
          <TableHeader className="bg-card sticky top-0 z-10">
            <TableRow>
              {cols.map((column) => (
                <TableHead key={column}>{column}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>{tableRows}</TableBody>
        </Table>
      </CardContent>
      <TablePagination
        page={page + 1}
        pageSize={size}
        total={total}
        pageSizeOptions={PAGE_SIZES}
        onPageChange={(nextPage) => onPage(nextPage - 1)}
        onPageSizeChange={(nextSize) => {
          onSize(nextSize);
          onPage(0);
        }}
      />
    </Card>
  );
}

export function AddTaskAssetsSheet({
  onAttached,
  onOpenChange,
  open,
  taskId,
}: {
  onAttached: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  taskId: string;
}) {
  const t = useTranslations("taskDetail.assetsTab");
  const [scopeText, setScopeText] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const parsedScope = React.useMemo(() => parseCompanyScopeText(scopeText), [scopeText]);

  React.useEffect(() => {
    if (!open) return;
    setScopeText("");
  }, [open]);

  const attach = async () => {
    if (parsedScope.rules.length === 0 || parsedScope.errors.length > 0) return;
    setSaving(true);
    try {
      const result = await api.registerTaskAssetScopes(taskId, parsedScope.rules);
      const assetSummary = result.assets_linked + result.assets_existing;
      toast.success(t("addSheet.success", { requested: result.requested, assetSummary }));
      onAttached();
      onOpenChange(false);
    } catch (reason) {
      toast.error(t("addSheet.error", { message: String((reason as Error)?.message ?? reason) }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{t("addSheet.title")}</SheetTitle>
          <SheetDescription>{t("addSheet.description")}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4">
          <ScopeTextEditor
            id="task-asset-scope"
            value={scopeText}
            onValueChange={setScopeText}
            parsed={parsedScope}
            label={t("addSheet.editorLabel")}
            description={t("addSheet.editorDescription")}
          />
        </div>
        <SheetFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            {t("addSheet.cancel")}
          </Button>
          <Button
            onClick={() => void attach()}
            disabled={saving || parsedScope.rules.length === 0 || parsedScope.errors.length > 0}
          >
            {saving ? <Spinner data-icon="inline-start" /> : <PlusIcon data-icon="inline-start" />}
            {parsedScope.rules.length > 0
              ? t("addSheet.submitN", { count: parsedScope.rules.length })
              : t("addSheet.submit")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
