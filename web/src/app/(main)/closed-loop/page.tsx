"use client";

import * as React from "react";

import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OFFENSIVE } from "@/config/app-config";

function ClosedLoopPanelSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true">
      <Skeleton className="h-24 w-full rounded-[8px]" />
      <Skeleton className="h-64 w-full rounded-[8px]" />
    </div>
  );
}

const ClosedLoopLivePanel = dynamic(
  () => import("@/components/closed-loop-live-panel").then((m) => m.ClosedLoopLivePanel),
  { ssr: false, loading: () => <ClosedLoopPanelSkeleton /> },
);
const ClosedLoopRangePanel = dynamic(
  () => import("@/components/closed-loop-range-panel").then((m) => m.ClosedLoopRangePanel),
  { ssr: false, loading: () => <ClosedLoopPanelSkeleton /> },
);
const OfflineClosedLoopPanel = dynamic(
  () => import("@/components/closed-loop/offline-closed-loop-panel").then((m) => m.OfflineClosedLoopPanel),
  { ssr: false, loading: () => <ClosedLoopPanelSkeleton /> },
);

type ClosedLoopTab = "live" | "range" | "offline";

const DEFAULT_TAB: ClosedLoopTab = OFFENSIVE ? "live" : "offline";

function resolveTab(raw: string | null): ClosedLoopTab {
  if (!OFFENSIVE) return "offline";
  if (raw === "range" || raw === "offline" || raw === "live") return raw;
  return DEFAULT_TAB;
}

function ClosedLoopPageSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      <Skeleton className="h-9 w-72 rounded-[6px]" />
      <Skeleton className="h-24 w-full rounded-[8px]" />
      <Skeleton className="h-64 w-full rounded-[8px]" />
    </div>
  );
}

function ClosedLoopPageContent() {
  const t = useTranslations("LiveLoop");
  const tr = useTranslations("RangeLoop");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // 防御専用のビルド（RFC 0003）は、攻撃を実行する live・range のタブを出さない。
  const tab = resolveTab(searchParams.get("tab"));
  const cycleId = searchParams.get("cycle");

  const replaceQuery = React.useCallback(
    (nextTab: ClosedLoopTab, nextCycleId: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextTab === DEFAULT_TAB) params.delete("tab");
      else params.set("tab", nextTab);
      if (nextCycleId) params.set("cycle", nextCycleId);
      else params.delete("cycle");
      const nextSearch = params.toString();
      const currentSearch = searchParams.toString();
      if (nextSearch !== currentSearch) {
        router.replace(nextSearch ? `${pathname}?${nextSearch}` : pathname, { scroll: false });
      }
    },
    [pathname, router, searchParams],
  );

  const handleTabChange = React.useCallback(
    (value: string) => {
      const nextTab = resolveTab(value);
      // タブ切替時は別タブの cycle ID を掃除する。
      replaceQuery(nextTab, null);
    },
    [replaceQuery],
  );

  const handleCycleChange = React.useCallback(
    (nextCycleId: string | null) => {
      replaceQuery(tab, nextCycleId);
    },
    [replaceQuery, tab],
  );

  return (
    <div className="mx-auto flex w-full max-w-7xl [scrollbar-gutter:stable] flex-col gap-5">
      <Tabs value={tab} onValueChange={handleTabChange} className="flex flex-1 flex-col gap-5">
        <div className="border-border border-b pb-3">
          <TabsList className="h-auto flex-wrap">
            {OFFENSIVE ? <TabsTrigger value="live">{t("liveTab")}</TabsTrigger> : null}
            {OFFENSIVE ? <TabsTrigger value="range">{tr("tab")}</TabsTrigger> : null}
            <TabsTrigger value="offline">{t("offlineTab")}</TabsTrigger>
          </TabsList>
        </div>

        {OFFENSIVE ? (
          <TabsContent value="live" className="mt-0">
            {tab === "live" ? <ClosedLoopLivePanel cycleId={cycleId} onCycleChange={handleCycleChange} /> : null}
          </TabsContent>
        ) : null}

        {OFFENSIVE ? (
          <TabsContent value="range" className="mt-0">
            {tab === "range" ? <ClosedLoopRangePanel cycleId={cycleId} onCycleChange={handleCycleChange} /> : null}
          </TabsContent>
        ) : null}

        <TabsContent value="offline" className="mt-0">
          {tab === "offline" ? <OfflineClosedLoopPanel cycleId={cycleId} onCycleChange={handleCycleChange} /> : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}

// 静的エクスポート（next.config output: "export"）対応のため useSearchParams を Suspense で包む。
export default function ClosedLoopPage() {
  return (
    <React.Suspense fallback={<ClosedLoopPageSkeleton />}>
      <ClosedLoopPageContent />
    </React.Suspense>
  );
}
