"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { AlertCircleIcon, PlusIcon, RefreshCwIcon, StarIcon, Trash2Icon, ZapIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { toneClasses } from "@/lib/status";
import type { LLMPoolMember, LLMPoolStatus, LLMProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

import { cooldownText, PoolSheet } from "./_components/pool-sheet";
import { ProfileSheet } from "./_components/profile-sheet";
import { RetryPolicyPanel } from "./_components/retry";

type LLMTab = "profiles" | "retry";
type HealthAlert = { label: string; cls: string; hint?: string } | null;

function LLMPageSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-24" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-36" />
          <Skeleton className="h-8 w-24" />
        </div>
      </div>
      <Skeleton className="h-9 w-52" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Skeleton className="h-40 rounded-lg" />
        <Skeleton className="h-40 rounded-lg" />
        <Skeleton className="h-40 rounded-lg" />
      </div>
    </div>
  );
}

function LLMPageContent() {
  const t = useTranslations("llmPage");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const tab: LLMTab = searchParams.get("tab") === "retry" ? "retry" : "profiles";

  const [profiles, setProfiles] = React.useState<LLMProfile[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [pool, setPool] = React.useState<LLMPoolStatus | null>(null);
  const [poolOpen, setPoolOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<LLMProfile | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<LLMProfile | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const handleTabChange = React.useCallback(
    (value: string) => {
      const nextTab: LLMTab = value === "retry" ? "retry" : "profiles";
      const params = new URLSearchParams(searchParams.toString());
      if (nextTab === "profiles") params.delete("tab");
      else params.set("tab", nextTab);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const openEditor = React.useCallback((p: LLMProfile | null) => {
    setEditing(p);
    setEditOpen(true);
  }, []);

  // 例外状態のみバッジを出し、正常稼働中のカードでは冗長な「正常」バッジを省く。
  const healthAlertOf = React.useCallback(
    (p: LLMProfile, m?: LLMPoolMember): HealthAlert => {
      if (p.key_unreadable) {
        return { label: t("health.keyUnreadable.label"), cls: toneClasses.red, hint: t("health.keyUnreadable.hint") };
      }
      if (p.proxy_unreadable) {
        return {
          label: t("health.proxyUnreadable.label"),
          cls: toneClasses.red,
          hint: t("health.proxyUnreadable.hint"),
        };
      }
      if (!p.api_key_hint) {
        return { label: t("health.noKey.label"), cls: toneClasses.neutral, hint: t("health.noKey.hint") };
      }
      if (m?.state === "tripped") {
        return {
          label:
            m.cooldown_secs > 0
              ? t("health.trippedCooldown", { cooldown: cooldownText(m.cooldown_secs) })
              : t("health.tripped"),
          cls: toneClasses.red,
          hint: m.last_error,
        };
      }
      if (m?.state === "degraded") {
        return { label: t("health.degraded", { fails: m.fails }), cls: toneClasses.amber, hint: m.last_error };
      }
      return null;
    },
    [t],
  );

  const loadPool = React.useCallback(async () => {
    try {
      setPool(await api.llmPool());
    } catch {
      // ローテーション情報の取得失敗はプロファイル一覧の表示を妨げない
    }
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const list = await api.llmProfiles();
      setProfiles(list);
      await loadPool();
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [loadPool]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const health = React.useMemo(() => {
    const m = new Map<string, LLMPoolMember>();
    for (const c of pool?.chain ?? []) m.set(c.profile_id, c);
    return m;
  }, [pool]);

  async function activate(id: string, name: string) {
    try {
      await api.activateLLMProfile(id);
      toast.success(t("page.toast.activated", { name }));
      await load();
    } catch (e) {
      toast.error(t("page.toast.activateFailed", { msg: (e as Error).message }));
    }
  }

  function requestDelete(p: LLMProfile) {
    if (p.is_default) {
      toast.error(t("page.toast.cannotDeleteActive"));
      return;
    }
    setDeleteTarget(p);
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.deleteLLMProfile(deleteTarget.id);
      toast.success(t("page.toast.deleted", { name: deleteTarget.name }));
      setDeleteTarget(null);
      await load();
    } catch (e) {
      toast.error(t("page.toast.deleteFailed", { msg: (e as Error).message }));
    } finally {
      setDeleting(false);
    }
  }

  const poolOn = pool?.enabled ?? false;

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">LLM</h1>
          <p className="text-muted-foreground text-sm">{t("page.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setPoolOpen(true)}>
            <ZapIcon /> {t("page.poolConfig")}
            {poolOn && (
              <Badge variant="outline" className={cn("ml-1", toneClasses.green)}>
                {t("page.enabled")}
              </Badge>
            )}
          </Button>
          <Button size="sm" onClick={() => openEditor(null)}>
            <PlusIcon /> {t("page.new")}
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={handleTabChange} className="flex-1">
        <TabsList>
          <TabsTrigger value="profiles">{t("page.tab.profiles")}</TabsTrigger>
          <TabsTrigger value="retry">{t("page.tab.retry")}</TabsTrigger>
        </TabsList>

        <TabsContent value="profiles" className="mt-4">
          {loadError && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>{t("page.loadErrorTitle")}</AlertTitle>
              <AlertDescription className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span>{loadError}</span>
                <Button size="sm" variant="outline" className="w-fit shrink-0" onClick={() => void load()}>
                  <RefreshCwIcon className="h-3.5 w-3.5" />
                  {t("page.retry")}
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {!loadError && loading && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Skeleton className="h-40 rounded-lg" />
              <Skeleton className="h-40 rounded-lg" />
              <Skeleton className="h-40 rounded-lg" />
            </div>
          )}
          {!loadError && !loading && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {profiles.map((p) => {
                const alert = healthAlertOf(p, health.get(p.id));
                return (
                  <Card
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openEditor(p)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openEditor(p);
                      }
                    }}
                    className={cn(
                      "hover:border-foreground/30 focus-visible:ring-ring cursor-pointer gap-0 py-4 transition-colors outline-none focus-visible:ring-2",
                      p.is_default && "border-input bg-card border-l-2 border-l-[var(--accent-brand)]",
                    )}
                  >
                    <CardContent className="grid gap-2 px-4">
                      <div className="flex items-start gap-2">
                        <StarIcon
                          className={cn(
                            "mt-0.5 size-4 shrink-0",
                            p.is_default
                              ? "fill-[var(--tone-amber)] text-[var(--tone-amber)]"
                              : "text-muted-foreground",
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-medium">{p.name}</span>
                            <span className="text-muted-foreground font-mono text-xs">{p.format}</span>
                            {alert && (
                              <Badge variant="outline" className={cn("ml-auto", alert.cls)} title={alert.hint}>
                                {alert.label}
                              </Badge>
                            )}
                          </div>
                          <code className="text-muted-foreground mt-1 block truncate font-mono text-xs">{p.model}</code>
                        </div>
                      </div>

                      <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 pl-6 text-xs tabular-nums">
                        {p.api_key_hint && <span className="font-mono">{p.api_key_hint}</span>}
                        <span>
                          {p.rate_per_second}/s · {p.rate_per_minute}/min
                        </span>
                        {p.proxy && <span className="truncate">{t("card.proxy", { proxy: p.proxy })}</span>}
                        {p.reasoning_effort && (
                          <span>
                            {t("card.thinking", {
                              effort: p.reasoning_effort === "off" ? t("card.thinkingOff") : p.reasoning_effort,
                            })}
                          </span>
                        )}
                        {poolOn &&
                          !p.is_default &&
                          (p.pool_exclude ? (
                            <span>{t("card.excluded")}</span>
                          ) : (
                            <span>{t("card.priority", { priority: p.priority ?? 0 })}</span>
                          ))}
                      </div>

                      <div className="mt-1 flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1"
                          disabled={p.is_default}
                          onClick={(e) => {
                            e.stopPropagation();
                            void activate(p.id, p.name);
                          }}
                        >
                          {p.is_default ? t("card.active") : t("card.activate")}
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          aria-label={t("card.deleteAriaName", { name: p.name })}
                          onClick={(e) => {
                            e.stopPropagation();
                            requestDelete(p);
                          }}
                        >
                          <Trash2Icon className="text-destructive" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
              {profiles.length === 0 && (
                <div className="text-muted-foreground col-span-full rounded-lg border border-dashed p-10 text-center text-sm">
                  {t("page.empty")}
                </div>
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent value="retry" className="mt-4">
          <RetryPolicyPanel />
        </TabsContent>
      </Tabs>

      <ProfileSheet profile={editing} open={editOpen} onOpenChange={setEditOpen} onSaved={() => void load()} />
      <PoolSheet open={poolOpen} onOpenChange={setPoolOpen} pool={pool} onReload={loadPool} />

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && !deleting && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("page.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget ? t("page.deleteDesc", { name: deleteTarget.name }) : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("page.cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={deleting} onClick={() => void confirmDelete()}>
              {t("page.deleteConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function LLMPage() {
  return (
    <React.Suspense fallback={<LLMPageSkeleton />}>
      <LLMPageContent />
    </React.Suspense>
  );
}
