"use client";

import * as React from "react";

import { useSearchParams } from "next/navigation";

import { AlertTriangle, Copy, KeyRound, Lock, Radio, RefreshCw, Shield, ShieldAlert, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OFFENSIVE } from "@/config/app-config";
import { api } from "@/lib/api";
import type { ICEDecoysResponse, ICEEvidenceResponse, ICEStatus } from "@/lib/types";

import { ICEControlsTab } from "./_components/ice-controls-tab";
import { errMessage, fmtDateTime, type ICETab, isICETab, postureBadgeClass } from "./_components/ice-helpers";
import { ICEDeceptionTab, ICEEvidenceTab, ICELedgerTab } from "./_components/ice-observability-tabs";

function ICEConsoleContent() {
  const t = useTranslations("icePage");
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab");

  const [activeTab, setActiveTab] = React.useState<ICETab>(() => (isICETab(requestedTab) ? requestedTab : "controls"));
  React.useEffect(() => {
    if (isICETab(requestedTab)) {
      setActiveTab(requestedTab);
    }
  }, [requestedTab]);

  const handleTabChange = (value: string) => {
    if (!isICETab(value)) return;
    setActiveTab(value);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (value === "controls") url.searchParams.delete("tab");
      else url.searchParams.set("tab", value);
      window.history.replaceState(window.history.state, "", url);
    }
  };

  const [status, setStatus] = React.useState<ICEStatus | null>(null);
  const [decoys, setDecoys] = React.useState<ICEDecoysResponse | null>(null);
  const [evidence, setEvidence] = React.useState<ICEEvidenceResponse | null>(null);
  const [statusError, setStatusError] = React.useState<string | null>(null);
  const [decoysError, setDecoysError] = React.useState<string | null>(null);
  const [evidenceError, setEvidenceError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);

  // RED ICE revoke form
  const [jti, setJti] = React.useState("");
  const [revokeCurrent, setRevokeCurrent] = React.useState(false);
  const [shadowMode, setShadowMode] = React.useState(true);
  const [revokeReason, setRevokeReason] = React.useState("");

  // ABSOLUTE ICE lockdown / recovery form
  const [confirmWord, setConfirmWord] = React.useState("");
  const [lockdownReason, setLockdownReason] = React.useState("");

  const requestSeq = React.useRef(0);

  const loadAll = React.useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    const [statusRes, decoysRes, evidenceRes] = await Promise.allSettled([
      api.iceStatus(),
      api.iceDecoys(),
      api.iceEvidence(),
    ]);
    if (seq !== requestSeq.current) return;

    if (statusRes.status === "fulfilled") {
      setStatus(statusRes.value);
      setStatusError(null);
    } else {
      const msg = errMessage(statusRes.reason, t("loadError"));
      setStatusError(msg);
      toast.error(msg);
    }

    if (decoysRes.status === "fulfilled") {
      setDecoys(decoysRes.value);
      setDecoysError(null);
    } else {
      setDecoysError(errMessage(decoysRes.reason, t("loadError")));
    }

    if (evidenceRes.status === "fulfilled") {
      setEvidence(evidenceRes.value);
      setEvidenceError(null);
    } else {
      setEvidenceError(errMessage(evidenceRes.reason, t("loadError")));
    }

    setLoading(false);
  }, [t]);

  React.useEffect(() => {
    void loadAll();
    return () => {
      requestSeq.current++;
    };
  }, [loadAll]);

  async function handleCopy(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(message);
    } catch {
      toast.error(t("loadError"));
    }
  }

  async function handleRevokeSession(e: React.FormEvent) {
    e.preventDefault();
    if (!revokeCurrent && !jti.trim()) return;
    setBusy(true);
    try {
      const res = await api.iceRevokeSession({
        jti: revokeCurrent ? undefined : jti.trim(),
        current: revokeCurrent,
        shadow: shadowMode,
        reason: revokeReason.trim() || undefined,
      });
      toast.success(t("revokeSuccess", { count: res.ejected_streams }));
      setJti("");
      setRevokeReason("");
      await loadAll();
    } catch (err) {
      toast.error(errMessage(err, t("loadError")));
    } finally {
      setBusy(false);
    }
  }

  async function handleLockdownOrRecover(e: React.FormEvent) {
    e.preventDefault();
    if (!status) return;
    setBusy(true);
    try {
      if (status.lockdown.active) {
        const next = await api.iceRecover(confirmWord.trim(), lockdownReason.trim());
        setStatus(next);
        toast.success(t("recoverSuccess"));
      } else {
        const next = await api.iceLockdown(confirmWord.trim(), lockdownReason.trim());
        setStatus(next);
        toast.success(t("lockdownSuccess"));
      }
      setConfirmWord("");
      setLockdownReason("");
      await loadAll();
    } catch (err) {
      toast.error(errMessage(err, t("loadError")));
    } finally {
      setBusy(false);
    }
  }

  const isLockedDown = Boolean(status?.lockdown.active);
  const eventsNewest = React.useMemo(() => {
    const list = status?.recent_events ?? [];
    return [...list].reverse();
  }, [status?.recent_events]);

  const statusErrorMsg = statusError
    ? t.has("statusLoadError")
      ? t("statusLoadError", { detail: statusError })
      : `ICE 状態の取得に失敗しました：${statusError}`
    : null;
  const runnerDefenseOnlyBadge = t.has("runnerDefenseOnly") ? t("runnerDefenseOnly") : "Defense-Only 対象外";
  const runnerDefenseOnlyDesc = t.has("runnerDefenseOnlyDesc")
    ? t("runnerDefenseOnlyDesc")
    : "攻撃ランナー非搭載ビルド（RFC 0003）のため対象外";

  const evidenceTabCount = evidence ? evidence.count : status ? status.evidence_count : "—";
  const ledgerTabCount = status ? eventsNewest.length : "—";

  return (
    <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5">
      {/* Build Boundary & Deterministic Policy Spec Bar */}
      <div className="lw-spec-bar border-border rounded-[8px] border">
        <span className="text-foreground inline-flex items-center gap-2 font-semibold">
          <span
            aria-hidden="true"
            className="lw-pip"
            style={{ ["--badge-accent" as string]: OFFENSIVE ? "var(--ice-black)" : "var(--accent-brand)" }}
          />
          <span>{OFFENSIVE ? "FULL BUILD · RFC 0004" : "DEFENSE-ONLY · RFC 0003"}</span>
        </span>
        <span className="text-foreground font-semibold">AI_OVERRIDE: DENIED</span>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Shield className="text-primary size-5 shrink-0" aria-hidden="true" />
            <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
            {status ? (
              <Badge variant="outline" className={postureBadgeClass(status.level_tag)}>
                {status.level_tag}
              </Badge>
            ) : null}
            {status ? (
              <Badge
                variant={status.chain_valid ? "outline" : "destructive"}
                className={
                  status.chain_valid
                    ? "border-input bg-card border-l-2 border-l-[var(--tone-green)] text-[var(--tone-green)]"
                    : undefined
                }
              >
                {status.chain_valid ? (
                  <>
                    <ShieldCheck className="mr-1 size-3.5 text-[var(--tone-green)]" aria-hidden="true" />
                    {t("chainValid")}
                  </>
                ) : (
                  <>
                    <ShieldAlert className="mr-1 size-3.5" aria-hidden="true" />
                    {t("chainInvalid")}
                  </>
                )}
              </Badge>
            ) : null}
          </div>
          <p className="text-muted-foreground text-sm leading-relaxed">{t("description")}</p>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading || busy}>
          <RefreshCw className={`mr-1.5 size-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          {t("refresh")}
        </Button>
      </div>

      {/* Active Lockdown Banner — preserved even if decoys or evidence endpoints fail */}
      {isLockedDown && status ? (
        <Alert variant="destructive" className="border-l-2 border-[var(--ice-absolute)] border-l-[var(--ice-absolute)]">
          <Lock className="size-4" aria-hidden="true" />
          <AlertTitle className="flex flex-wrap items-center gap-2">
            <span>{t("lockdownActiveBanner")}</span>
            {status.lockdown.fail_closed ? <Badge variant="destructive">{t("failClosedTag")}</Badge> : null}
          </AlertTitle>
          <AlertDescription className="mt-1 font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
            {t("lockdownMeta", {
              time: fmtDateTime(status.lockdown.locked_at),
              actor: status.lockdown.actor || "system",
              reason: status.lockdown.reason || "—",
            })}
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Resource-specific status error alert */}
      {statusErrorMsg ? (
        <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertDescription className="text-xs [overflow-wrap:anywhere]">{statusErrorMsg}</AlertDescription>
        </Alert>
      ) : null}

      {/* Reverse Proxy Client-ID Visibility Banner */}
      {status && !status.trusted_proxies_configured && status.untrusted_proxy_headers_seen > 0 ? (
        <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertTitle className="tabular-nums">
            {t("proxyDetectedTitle", { count: status.untrusted_proxy_headers_seen })}
          </AlertTitle>
          <AlertDescription className="mt-1 flex flex-col gap-2 text-xs leading-relaxed sm:flex-row sm:items-center sm:justify-between">
            <span className="[overflow-wrap:anywhere]">
              {t("proxyDetectedBody", { peer: status.untrusted_proxy_peer || "127.0.0.1" })}
            </span>
            {status.untrusted_proxy_peer ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0 font-mono text-xs"
                aria-label={
                  t.has("copyProxyEnvAria")
                    ? t("copyProxyEnvAria", { peer: status.untrusted_proxy_peer })
                    : `環境変数 LIMINWALL_TRUSTED_PROXIES=${status.untrusted_proxy_peer} をコピー`
                }
                onClick={() =>
                  void handleCopy(`LIMINWALL_TRUSTED_PROXIES=${status.untrusted_proxy_peer}`, t("copiedProxyEnv"))
                }
              >
                <Copy className="mr-1.5 size-3.5" aria-hidden="true" />
                {t("copyProxyEnv")}
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      {status && !status.trusted_proxies_configured && status.untrusted_proxy_headers_seen === 0 ? (
        <Alert className="border-input border-l-2 border-l-[var(--tone-amber)]">
          <AlertTriangle className="size-4 text-[var(--tone-amber)]" aria-hidden="true" />
          <AlertTitle>{t("proxyWarnTitle")}</AlertTitle>
          <AlertDescription className="text-xs leading-relaxed">{t("proxyWarnBody")}</AlertDescription>
        </Alert>
      ) : null}

      {/* Strict PQ Evidence Missing Key Banner */}
      {status?.pq_evidence_required && !status.pq_evidence_configured ? (
        <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
          <KeyRound className="size-4" aria-hidden="true" />
          <AlertTitle>{t("pqStrictMissingTitle")}</AlertTitle>
          <AlertDescription className="text-xs leading-relaxed">{t("pqStrictMissingBody")}</AlertDescription>
        </Alert>
      ) : null}

      {/* Operational Readiness Metrics */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Radio className="size-3.5 shrink-0" aria-hidden="true" />
              {t("metricStreams")}
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {status ? status.active_stream_count : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-xs [overflow-wrap:anywhere] tabular-nums">
            {!status
              ? "—"
              : status.trusted_proxies_configured
                ? t("proxyConfigured", { count: status.trusted_proxy_count })
                : "LIMINWALL_TRUSTED_PROXIES: —"}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />
              {t("metricRevoked")}
            </CardDescription>
            <CardTitle className="font-mono text-2xl tabular-nums">
              {status ? status.revoked_session_count : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-xs tabular-nums">
            {t("liminalShadow")}: {status?.liminal ? status.liminal.shadow_trapped : "—"}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <Lock className="size-3.5 shrink-0" aria-hidden="true" />
              {t("metricRunner")}
            </CardDescription>
            <CardTitle className="text-lg">
              {!status ? (
                <span className="text-muted-foreground font-mono text-2xl">—</span>
              ) : status.runner_configured ? (
                <Badge
                  variant="outline"
                  className="border-input bg-card border-l-2 border-l-[var(--tone-green)] font-mono text-[var(--tone-green)]"
                >
                  {t("configured")}
                </Badge>
              ) : !OFFENSIVE ? (
                <Badge
                  variant="outline"
                  className="border-input bg-card border-l-2 border-l-[var(--tone-slate)] font-mono text-[var(--tone-slate)]"
                >
                  {runnerDefenseOnlyBadge}
                </Badge>
              ) : (
                <Badge variant="secondary">{t("notConfigured")}</Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
            {!status
              ? "—"
              : status.runner_resync_active
                ? t("runnerResyncOn")
                : !OFFENSIVE && !status.runner_configured
                  ? runnerDefenseOnlyDesc
                  : "LIMINWALL_RUNNER_ADDR"}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5 text-xs">
              <KeyRound className="size-3.5 shrink-0" aria-hidden="true" />
              {t("metricPQEvidence")}
            </CardDescription>
            <CardTitle className="flex flex-wrap items-center gap-1.5 text-lg">
              {!status ? (
                <span className="text-muted-foreground font-mono text-2xl">—</span>
              ) : status.pq_evidence_configured ? (
                <Badge
                  variant="outline"
                  className="border-input bg-card border-l-2 border-l-[var(--tone-green)] font-mono text-[var(--tone-green)]"
                >
                  {status.pq_evidence_suite || t("configured")}
                </Badge>
              ) : (
                <Badge variant="outline">{t("notConfigured")}</Badge>
              )}
              {status?.pq_evidence_required ? <Badge variant="secondary">{t("pqStrictBadge")}</Badge> : null}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
            {!status
              ? "—"
              : !status.pq_evidence_configured
                ? t("plaintextFallback")
                : status.pq_evidence_source === "keydir"
                  ? t("pqSourceKeyDir")
                  : t("pqSourceEnv")}
          </CardContent>
        </Card>
      </div>

      {/* Main Tabs (URL ?tab= synchronized) */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="controls">{t("tabControls")}</TabsTrigger>
          <TabsTrigger value="deception">{t("tabDeception")}</TabsTrigger>
          <TabsTrigger value="evidence" className="tabular-nums">
            {t("tabEvidence")} ({evidenceTabCount})
          </TabsTrigger>
          <TabsTrigger value="ledger" className="tabular-nums">
            {t("tabLedger")} ({ledgerTabCount})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="controls" className="mt-4">
          <ICEControlsTab
            status={status}
            statusError={statusError}
            loading={loading}
            busy={busy}
            isLockedDown={isLockedDown}
            jti={jti}
            setJti={setJti}
            revokeCurrent={revokeCurrent}
            setRevokeCurrent={setRevokeCurrent}
            shadowMode={shadowMode}
            setShadowMode={setShadowMode}
            revokeReason={revokeReason}
            setRevokeReason={setRevokeReason}
            confirmWord={confirmWord}
            setConfirmWord={setConfirmWord}
            lockdownReason={lockdownReason}
            setLockdownReason={setLockdownReason}
            onRevokeSession={handleRevokeSession}
            onLockdownOrRecover={handleLockdownOrRecover}
          />
        </TabsContent>

        <TabsContent value="deception" className="mt-4">
          <ICEDeceptionTab
            decoys={decoys}
            decoysError={decoysError}
            loading={loading}
            onCopy={handleCopy}
            onReload={loadAll}
          />
        </TabsContent>

        <TabsContent value="evidence" className="mt-4">
          <ICEEvidenceTab evidence={evidence} evidenceError={evidenceError} loading={loading} onCopy={handleCopy} />
        </TabsContent>

        <TabsContent value="ledger" className="mt-4">
          <ICELedgerTab status={status} eventsNewest={eventsNewest} loading={loading} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function ICEConsolePage() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5">
          <Skeleton className="h-9 w-full rounded-[8px]" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-28 w-full rounded-[8px]" />
            <Skeleton className="h-28 w-full rounded-[8px]" />
            <Skeleton className="h-28 w-full rounded-[8px]" />
            <Skeleton className="h-28 w-full rounded-[8px]" />
          </div>
          <Skeleton className="h-64 w-full rounded-[8px]" />
        </div>
      }
    >
      <ICEConsoleContent />
    </React.Suspense>
  );
}
