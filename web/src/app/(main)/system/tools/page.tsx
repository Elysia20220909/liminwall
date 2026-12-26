"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { AlertCircleIcon, PlusIcon, RefreshCwIcon, SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { toneClasses } from "@/lib/status";
import type { Agent, Tool } from "@/lib/types";
import { cn } from "@/lib/utils";

import { CustomToolSheet } from "./_components/custom-tool-sheet";
import { ToolEditor } from "./_components/tool-editor";

type ToolsTab = "system" | "custom";

function ToolGridCard({ tool, onClick }: { tool: Tool; onClick: () => void }) {
  const t = useTranslations("toolsPage");
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "bg-card hover:border-foreground/30 focus-visible:ring-ring flex flex-col gap-2 rounded-lg border p-4 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none",
        !tool.enabled && "opacity-65",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-medium">{tool.key}</span>
        {!tool.system && tool.kind && <span className="text-muted-foreground font-mono text-xs">{tool.kind}</span>}
        {tool.deferred && (
          <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
            deferred
          </Badge>
        )}
        {!tool.enabled && (
          <Badge variant="outline" className={cn("px-1.5 py-0 text-[10px]", toneClasses.red)}>
            {t("badgeDisabled")}
          </Badge>
        )}
        <span
          className="text-muted-foreground ml-auto font-mono text-xs tabular-nums"
          title={t("callsTitle", { count: tool.calls ?? 0 })}
        >
          {t("callsBadge", { count: tool.calls ?? 0 })}
        </span>
      </div>
      <p className="text-muted-foreground line-clamp-1 h-4 text-xs">{tool.description || t("noDescription")}</p>
      <p className="text-muted-foreground mt-auto truncate pt-1 font-mono text-[11px]">
        {tool.agents.length === 0 ? t("noBoundAgents") : tool.agents.join(" · ")}
      </p>
    </button>
  );
}

function ToolsPageSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-8 w-full sm:w-64" />
      </div>
      <Skeleton className="h-9 w-56" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-28 rounded-lg" />
        <Skeleton className="h-28 rounded-lg" />
        <Skeleton className="h-28 rounded-lg" />
        <Skeleton className="h-28 rounded-lg" />
        <Skeleton className="h-28 rounded-lg" />
        <Skeleton className="h-28 rounded-lg" />
      </div>
    </div>
  );
}

function ToolsPageContent() {
  const t = useTranslations("toolsPage");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const tab: ToolsTab = searchParams.get("tab") === "custom" ? "custom" : "system";
  const urlQuery = searchParams.get("q") ?? "";

  const [tools, setTools] = React.useState<Tool[]>([]);
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [captureOn, setCaptureOn] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [selectedKey, setSelectedKey] = React.useState<string | null>(null);
  const [customEdit, setCustomEdit] = React.useState<Tool | "new" | null>(null);
  const [query, setQuery] = React.useState(urlQuery);

  React.useEffect(() => {
    setQuery(urlQuery);
  }, [urlQuery]);

  const updateUrl = React.useCallback(
    (nextTab: ToolsTab, nextQuery: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextTab === "system") params.delete("tab");
      else params.set("tab", nextTab);
      const trimmed = nextQuery.trim();
      if (trimmed) params.set("q", trimmed);
      else params.delete("q");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const handleTabChange = (value: string) => {
    const nextTab: ToolsTab = value === "custom" ? "custom" : "system";
    updateUrl(nextTab, query);
  };

  const handleQueryChange = (value: string) => {
    setQuery(value);
    updateUrl(tab, value);
  };

  const loadTools = React.useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const list = await api.tools();
      setTools(list);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadTools();
    void api
      .agents()
      .then(setAgents)
      .catch(() => {
        // エージェント一覧の取得失敗はツール一覧の表示を妨げない
      });
    void api
      .settings()
      .then((s) => setCaptureOn(Boolean(s.traffic_capture)))
      .catch(() => {
        // 設定取得失敗時は既定値（false）を維持する
      });
  }, [loadTools]);

  const selected = tools.find((item) => item.key === selectedKey) ?? null;

  const matchTool = React.useCallback(
    (item: Tool) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return (
        item.key.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.agents.some((a) => a.toLowerCase().includes(q))
      );
    },
    [query],
  );

  const systemTools = tools.filter((item) => item.system && matchTool(item));
  const customTools = tools.filter((item) => !item.system && matchTool(item));
  const allSystemCount = tools.filter((item) => item.system).length;
  const allCustomCount = tools.filter((item) => !item.system).length;

  const openTool = (tool: Tool) => (tool.system ? setSelectedKey(tool.key) : setCustomEdit(tool));

  const renderGridOrState = (items: Tool[], emptyText: string) => {
    if (loadError) {
      return (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{loadError}</span>
            <Button size="sm" variant="outline" className="w-fit shrink-0" onClick={() => void loadTools()}>
              <RefreshCwIcon className="h-3.5 w-3.5" />
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      );
    }
    if (loading) {
      return (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
        </div>
      );
    }
    if (items.length === 0) {
      return (
        <div className="text-muted-foreground rounded-lg border border-dashed py-12 text-center text-sm">
          {emptyText}
        </div>
      );
    }
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((tool) => (
          <ToolGridCard key={tool.key} tool={tool} onClick={() => openTool(tool)} />
        ))}
      </div>
    );
  };

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>
        <div className="relative w-full sm:w-64">
          <SearchIcon className="text-muted-foreground absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
          <Input
            className="h-8 pl-8 text-sm"
            aria-label={t("searchAria")}
            placeholder={t("searchPlaceholder")}
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
          />
        </div>
      </div>

      <Tabs value={tab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="system">{t("tabSystem")}</TabsTrigger>
          <TabsTrigger value="custom">{t("tabCustom")}</TabsTrigger>
        </TabsList>

        <TabsContent value="system" className="mt-4 flex flex-col gap-4">
          <p className="text-muted-foreground text-xs tabular-nums">
            {query.trim()
              ? t("systemMatched", { shown: systemTools.length, total: allSystemCount })
              : t("systemTotal", { total: allSystemCount })}
          </p>
          {renderGridOrState(systemTools, query.trim() ? t("systemNoMatch") : t("systemEmpty"))}
        </TabsContent>

        <TabsContent value="custom" className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground text-xs tabular-nums">
              {query.trim()
                ? t("customMatched", { shown: customTools.length, total: allCustomCount })
                : t("customTotal", { total: allCustomCount })}
            </p>
            <Button size="sm" className="w-fit shrink-0" onClick={() => setCustomEdit("new")}>
              <PlusIcon /> {t("newCustom")}
            </Button>
          </div>
          {renderGridOrState(customTools, query.trim() ? t("customNoMatch") : t("customEmpty"))}
        </TabsContent>
      </Tabs>

      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelectedKey(null)}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
          {selected && (
            <>
              <SheetHeader className="border-b px-5 py-4">
                <SheetTitle className="font-mono">{selected.key}</SheetTitle>
                <SheetDescription className="text-xs">{t("editSheetDesc")}</SheetDescription>
              </SheetHeader>
              <ToolEditor
                key={selected.key}
                tool={selected}
                agents={agents}
                captureOn={captureOn}
                onSaved={() => void loadTools()}
                onClose={() => setSelectedKey(null)}
              />
            </>
          )}
        </SheetContent>
      </Sheet>

      <CustomToolSheet
        edit={customEdit}
        agents={agents}
        onClose={() => setCustomEdit(null)}
        onSaved={() => {
          setCustomEdit(null);
          void loadTools();
        }}
      />
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function ToolsPage() {
  return (
    <React.Suspense fallback={<ToolsPageSkeleton />}>
      <ToolsPageContent />
    </React.Suspense>
  );
}
