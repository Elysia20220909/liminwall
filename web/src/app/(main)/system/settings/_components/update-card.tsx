"use client";

import * as React from "react";

import {
  CheckCircle2Icon,
  DownloadIcon,
  ExternalLinkIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { api, HttpError, openSse } from "@/lib/api";
import type { UpdateCheck, UpdateProgress } from "@/lib/types";

/** 等待新版本上线的最长时间。一次升级要经过三次进程启动（暂存 → 换装 → 新版），
 *  每次都是秒级，三分钟足够覆盖慢磁盘和 Docker 容器重建。 */
const RESTART_TIMEOUT_MS = 180_000;

function humanSize(n?: number): string {
  if (!n || n <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function UpdateCard() {
  const t = useTranslations("settingsPage");
  // 404（正式リリースなし）はネットワーク障害ではない。プロキシ案内は network のときだけ出す。
  const formatUpdateError = React.useCallback(
    (info: UpdateCheck) => {
      if (info.error_kind === "no_release") return t("update.noRelease", { repo: info.repo });
      if (info.error_kind === "network") return t("update.connectError", { error: info.error ?? "" });
      return info.error ?? "";
    },
    [t],
  );
  const richTags = {
    code: (chunks: React.ReactNode) => <span className="font-mono">{chunks}</span>,
  };
  const [info, setInfo] = React.useState<UpdateCheck | null>(null);
  const [checking, setChecking] = React.useState(true);
  const [progress, setProgress] = React.useState<UpdateProgress | null>(null);
  // 与 progress 分开：暂存完成后进程就没了，SSE 会断，此时要切到轮询 /api/health。
  const [restarting, setRestarting] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [confirmKind, setConfirmKind] = React.useState<"update" | "rollback" | null>(null);

  // quiet 同时决定要不要绕过后端缓存：进页面时的自动检查用缓存（顶栏刚查过），
  // 用户手动点「检查更新」则强制回源，否则刚发布的版本要等缓存过期才看得到。
  const check = React.useCallback(
    (quiet = false) => {
      setChecking(true);
      api
        .checkUpdate(!quiet)
        .then((r) => {
          setInfo(r);
          if (!quiet) {
            if (r.error_kind === "no_release") toast.message(formatUpdateError(r));
            else if (r.error) toast.error(t("update.toast.checkFailed", { error: r.error }));
            else if (r.has_update) toast.success(t("update.toast.found", { latest: r.latest ?? "" }));
            else if (r.comparable) toast.success(t("update.toast.upToDate"));
          }
        })
        .catch((e) => {
          if (!quiet) toast.error(t("update.toast.checkFailed", { error: (e as Error).message }));
        })
        .finally(() => setChecking(false));
    },
    [formatUpdateError, t],
  );

  React.useEffect(() => {
    check(true);
  }, [check]);

  // 轮询 /api/health 直到版本号变化。
  //
  // 判据必须是"版本变了"而不是"能连上了"：换装过程中旧版本会短暂地重新起来一次
  // （那一次只负责把 liminwall.new 换上去然后立刻退出），只看连通性会误判成功。
  const waitForNewVersion = React.useCallback(
    async (fromVersion: string, targetVersion?: string) => {
      setRestarting(true);
      const expected = targetVersion?.replace(/^v/, "");
      const deadline = Date.now() + RESTART_TIMEOUT_MS;
      while (Date.now() < deadline) {
        await sleep(2000);
        try {
          const r = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(3000) });
          if (r.ok) {
            const j = (await r.json()) as { version?: string };
            if (j.version && (expected ? j.version.replace(/^v/, "") === expected : j.version !== fromVersion)) {
              toast.success(t("update.toast.updated", { version: j.version }));
              await sleep(800);
              window.location.reload();
              return;
            }
          }
        } catch {
          // 重启窗口内连不上是预期的，继续轮询。
        }
      }
      setRestarting(false);
      setBusy(false);
      toast.error(t("update.toast.restartTimeout"));
    },
    [t],
  );

  // 订阅更新进度。SSE 不走 Next 的 /api 重写（那层会缓冲，事件推不出来）。
  const openStream = React.useCallback(
    (fromVersion: string, targetVersion: string) => {
      const es = openSse("/api/update/stream");
      let disconnectTimer: ReturnType<typeof setTimeout> | undefined;
      const close = () => {
        clearTimeout(disconnectTimer);
        es.close();
      };
      const checkRunningVersion = () => {
        close();
        void waitForNewVersion(fromVersion, targetVersion);
      };
      es.onmessage = (ev) => {
        let p: UpdateProgress;
        try {
          p = JSON.parse(ev.data) as UpdateProgress;
        } catch {
          return;
        }
        clearTimeout(disconnectTimer);
        disconnectTimer = undefined;
        setProgress(p);
        if (p.phase === "failed") {
          close();
          setBusy(false);
          toast.error(t("update.toast.updateFailed", { error: (p.error ?? "") || p.message }));
          return;
        }
        // An idle snapshot after acceptance means the old process exited
        // before this connection received its staged event.
        if (p.phase === "staged" || p.phase === "idle") {
          checkRunningVersion();
        }
      };
      es.onerror = () => {
        // Allow automatic reconnect first. If it does not resume, the
        // accepted update may already have restarted the backend.
        disconnectTimer ??= setTimeout(checkRunningVersion, 8000);
      };
    },
    [waitForNewVersion, t],
  );

  const executeUpdate = () => {
    if (!info?.latest) return;
    const target = info.latest;
    const from = info.current;
    setBusy(true);
    setProgress({ phase: "downloading", percent: 0, message: t("update.toast.preparing") });
    api
      .applyUpdate(target)
      .then(() => openStream(from, target))
      .catch((e: Error) => {
        setBusy(false);
        setProgress(null);
        toast.error(t("update.toast.startFailed", { error: e.message }));
        if (e instanceof HttpError && e.status === 409) check(true);
      });
  };

  const executeRollback = () => {
    if (!info) return;
    const from = info.current;
    setBusy(true);
    api
      .rollbackUpdate()
      .then(() => {
        toast.success(t("update.toast.rollbackSwitched"));
        void waitForNewVersion(from);
      })
      .catch((e) => {
        setBusy(false);
        toast.error(t("update.toast.rollbackFailed", { error: (e as Error).message }));
      });
  };

  const phase = progress?.phase;
  const showProgress = busy || restarting;
  // ダウンロード段階のみ Content-Length 基準の割合が分かる。検証・展開・再起動待機中は 100% 固定で状態文言を示す。
  const downloading = !restarting && phase === "downloading";
  const pct = downloading ? Math.max(progress?.percent ?? 0, 0) : 100;
  const canUpdate = Boolean(info?.has_update && info.asset_available !== false);

  return (
    <>
      {/* 设置页是多列瀑布流布局，卡片自己负责行间距并禁止跨列断开（见 page.tsx 的注释）。 */}
      <Card className="mb-4 break-inside-avoid md:mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <DownloadIcon className="size-4 shrink-0" />
            {t("update.title")}
          </CardTitle>
          <CardDescription>{t("update.desc")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
            <span className="text-muted-foreground">{t("update.currentVersion")}</span>
            <span className="font-mono font-semibold text-foreground tabular-nums">{info?.current ?? "…"}</span>
            {info && (
              <span className="font-mono text-xs text-muted-foreground">
                {info.os}/{info.arch} · {info.mode === "docker" ? t("update.modeDocker") : t("update.modeStandalone")}
              </span>
            )}
            {info?.latest && (
              <span className="inline-flex items-center gap-1.5">
                <span className="text-muted-foreground text-xs">{t("update.latestVersion")}</span>
                {info.has_update ? (
                  <Badge
                    variant="outline"
                    className="border-l-2 border-l-[var(--tone-blue)] font-mono text-[var(--tone-blue)] tabular-nums"
                  >
                    {info.latest}
                  </Badge>
                ) : (
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">{info.latest}</span>
                )}
              </span>
            )}
            {info?.html_url && (
              <a
                href={info.html_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:underline"
              >
                {t("update.changelog")} <ExternalLinkIcon className="size-3" />
              </a>
            )}
          </div>

          {info?.boot_notice && (
            <p className="flex items-start gap-2 rounded-[6px] border border-input border-l-2 border-l-[var(--tone-amber)] bg-secondary px-3 py-2 text-xs text-[var(--tone-amber)] [overflow-wrap:anywhere]">
              <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
              <span>{info.boot_notice}</span>
            </p>
          )}

          {info?.error && (
            <p className="flex items-start gap-2 rounded-[6px] border border-input border-l-2 border-l-[var(--tone-red)] bg-secondary px-3 py-2 text-xs text-[var(--tone-red)] [overflow-wrap:anywhere]">
              <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
              <span>{formatUpdateError(info)}</span>
            </p>
          )}

          {info && !info.comparable && info.reason && (
            <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{info.reason}</p>
          )}

          {info?.has_update && info.asset_available === false && (
            <p className="flex items-start gap-2 rounded-[6px] border border-input border-l-2 border-l-[var(--tone-red)] bg-secondary px-3 py-2 text-xs text-[var(--tone-red)] [overflow-wrap:anywhere]">
              <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
              <span>
                {t("update.noAsset", {
                  latest: info.latest ?? "",
                  os: info.os,
                  arch: info.arch,
                  asset: info.asset ?? "",
                })}
              </span>
            </p>
          )}

          {info?.has_update && info.asset_available !== false && (
            <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {t("update.willDownloadPrefix")}
              <span className="font-mono">{info.asset}</span>
              {info.size ? (
                <span className="tabular-nums">{t("update.willDownloadSize", { size: humanSize(info.size) })}</span>
              ) : (
                ""
              )}
              {t("update.willDownloadSuffix")}
            </p>
          )}

          {info && !info.has_update && info.comparable && !info.error && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <CheckCircle2Icon className="size-3.5 shrink-0 text-[var(--tone-green)]" />
              <span>{t("update.upToDate")}</span>
            </p>
          )}

          {info?.mode === "docker" && info.has_update && (
            <p className="text-xs text-muted-foreground">{t.rich("update.dockerNote", richTags)}</p>
          )}

          {showProgress && (
            <div className="space-y-1.5">
              <Progress value={pct} />
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {restarting ? t("update.restarting") : progress?.message}
                </span>
                {downloading && <span className="shrink-0 font-mono tabular-nums">{Math.round(pct)}%</span>}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => check(false)} disabled={checking || busy || restarting}>
              <RefreshCwIcon className={checking ? "size-4 animate-spin" : "size-4"} />
              {t("update.check")}
            </Button>
            <Button
              variant={canUpdate ? "default" : "outline"}
              size="sm"
              onClick={() => setConfirmKind("update")}
              disabled={busy || restarting || !canUpdate}
            >
              <DownloadIcon className="size-4" />
              {info?.has_update ? t("update.updateToVersion", { latest: info.latest ?? "" }) : t("update.updateNow")}
            </Button>
            {info?.has_backup && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmKind("rollback")}
                disabled={busy || restarting}
              >
                <RotateCcwIcon className="size-4" />
                {t("update.rollback")}
              </Button>
            )}
          </div>

          <p className="text-xs text-muted-foreground">{t.rich("update.footer", richTags)}</p>
        </CardContent>
      </Card>

      <AlertDialog
        open={confirmKind !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmKind(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmKind === "update"
                ? t("update.confirm.title", { latest: info?.latest ?? "" })
                : t("update.confirm.rollbackTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                {confirmKind === "update" ? (
                  <>
                    <p>{t("update.confirm.restart")}</p>
                    {info?.mode === "docker" && <p>{t("update.confirm.docker")}</p>}
                  </>
                ) : (
                  <p className="whitespace-pre-line">{t("update.confirm.rollback")}</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("update.confirm.cancel")}</AlertDialogCancel>
            {confirmKind === "update" ? (
              <AlertDialogAction
                onClick={() => {
                  setConfirmKind(null);
                  executeUpdate();
                }}
              >
                {t("update.updateToVersion", { latest: info?.latest ?? "" })}
              </AlertDialogAction>
            ) : (
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  setConfirmKind(null);
                  executeRollback();
                }}
              >
                {t("update.rollback")}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
