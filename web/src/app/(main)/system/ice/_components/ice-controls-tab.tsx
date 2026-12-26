"use client";

import type * as React from "react";

import { AlertTriangle, Lock, ShieldAlert, Unlock } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ICEStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

import { fmtDateTime } from "./ice-helpers";

export function ICEControlsTab({
  status,
  statusError,
  loading,
  busy,
  isLockedDown,
  jti,
  setJti,
  revokeCurrent,
  setRevokeCurrent,
  shadowMode,
  setShadowMode,
  revokeReason,
  setRevokeReason,
  confirmWord,
  setConfirmWord,
  lockdownReason,
  setLockdownReason,
  onRevokeSession,
  onLockdownOrRecover,
}: {
  status: ICEStatus | null;
  statusError: string | null;
  loading: boolean;
  busy: boolean;
  isLockedDown: boolean;
  jti: string;
  setJti: (v: string) => void;
  revokeCurrent: boolean;
  setRevokeCurrent: (v: boolean) => void;
  shadowMode: boolean;
  setShadowMode: (v: boolean) => void;
  revokeReason: string;
  setRevokeReason: (v: string) => void;
  confirmWord: string;
  setConfirmWord: (v: string) => void;
  lockdownReason: string;
  setLockdownReason: (v: string) => void;
  onRevokeSession: (e: React.FormEvent) => Promise<void>;
  onLockdownOrRecover: (e: React.FormEvent) => Promise<void>;
}) {
  const t = useTranslations("icePage");
  const loadingText = t.has("loadingState") ? t("loadingState") : "読み込み中…";
  const unavailableText = t.has("unavailableState") ? t("unavailableState") : "未取得（再読み込みしてください）";
  const requiresStatusText = t.has("lockdownRequiresStatus")
    ? t("lockdownRequiresStatus")
    : "ICE 状態を取得できないため、緊急封鎖・復旧操作は無効化されています。";

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* LEVEL 3 RED ICE Session Revocation */}
        <Card className="min-w-0 border-l-2 border-l-[var(--ice-red)]">
          <CardHeader>
            <CardTitle className="text-base">{t("redIceTitle")}</CardTitle>
            <CardDescription className="text-xs leading-relaxed">{t("redIceDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                void onRevokeSession(e);
              }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ice-current-session" className="text-xs">
                  {t("currentSession")}
                </Label>
                <Switch id="ice-current-session" checked={revokeCurrent} onCheckedChange={setRevokeCurrent} />
              </div>

              {!revokeCurrent ? (
                <div className="space-y-1.5">
                  <Label htmlFor="ice-jti" className="text-xs">
                    {t("jtiLabel")}
                  </Label>
                  <Input
                    id="ice-jti"
                    value={jti}
                    onChange={(e) => setJti(e.target.value)}
                    placeholder={t("jtiPlaceholder")}
                    className="font-mono text-xs"
                  />
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ice-shadow-mode" className="text-xs">
                  {t("shadowMode")}
                </Label>
                <Switch id="ice-shadow-mode" checked={shadowMode} onCheckedChange={setShadowMode} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ice-revoke-reason" className="text-xs">
                  {t("reasonLabel")}
                </Label>
                <Input
                  id="ice-revoke-reason"
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  placeholder={t("reasonPlaceholder")}
                  className="text-xs"
                />
              </div>

              <Button type="submit" variant="destructive" size="sm" disabled={busy || (!revokeCurrent && !jti.trim())}>
                <ShieldAlert className="mr-1.5 size-4" aria-hidden="true" />
                {t("revokeSubmit")}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* LEVEL 5 ABSOLUTE ICE Lockdown / Recovery */}
        <Card
          className={cn(
            "min-w-0 border-l-2 border-l-[var(--ice-absolute)]",
            isLockedDown && "border-[var(--ice-absolute)]",
          )}
        >
          <CardHeader>
            <CardTitle className="text-base">{t("absoluteTitle")}</CardTitle>
            <CardDescription className="text-xs leading-relaxed">{t("absoluteDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!status && statusError ? (
              <Alert variant="destructive">
                <AlertTriangle className="size-4" aria-hidden="true" />
                <AlertDescription className="text-xs">{requiresStatusText}</AlertDescription>
              </Alert>
            ) : null}

            <form
              onSubmit={(e) => {
                void onLockdownOrRecover(e);
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="ice-confirm-word" className="text-xs">
                  {isLockedDown ? t("confirmRecoverLabel") : t("confirmLockdownLabel")}
                </Label>
                <Input
                  id="ice-confirm-word"
                  value={confirmWord}
                  disabled={!status || busy}
                  onChange={(e) => setConfirmWord(e.target.value)}
                  placeholder={isLockedDown ? "RECOVER" : "LOCKDOWN"}
                  className="font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ice-lockdown-reason" className="text-xs">
                  {t("reasonLabel")}
                </Label>
                <Input
                  id="ice-lockdown-reason"
                  value={lockdownReason}
                  disabled={!status || busy}
                  onChange={(e) => setLockdownReason(e.target.value)}
                  placeholder={t("reasonPlaceholder")}
                  className="text-xs"
                />
              </div>

              {isLockedDown ? (
                <Button type="submit" size="sm" disabled={!status || busy || confirmWord.trim() !== "RECOVER"}>
                  <Unlock className="mr-1.5 size-4" aria-hidden="true" />
                  {t("recoverButton")}
                </Button>
              ) : (
                <Button
                  type="submit"
                  variant="destructive"
                  size="sm"
                  disabled={!status || busy || confirmWord.trim() !== "LOCKDOWN"}
                >
                  <Lock className="mr-1.5 size-4" aria-hidden="true" />
                  {t("lockdownButton")}
                </Button>
              )}
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Revoked Sessions Table */}
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="text-base">{t("revokedListTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {!status ? (
            <p className="text-muted-foreground text-sm">{loading ? loadingText : unavailableText}</p>
          ) : status.revoked_sessions.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("revokedEmpty")}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("colJti")}</TableHead>
                    <TableHead>{t("colActor")}</TableHead>
                    <TableHead>{t("colReason")}</TableHead>
                    <TableHead>{t("colRevokedAt")}</TableHead>
                    <TableHead>{t("colExpiresAt")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {status.revoked_sessions.map((sess) => (
                    <TableRow key={sess.jti}>
                      <TableCell className="font-mono text-xs [overflow-wrap:anywhere]">{sess.jti}</TableCell>
                      <TableCell className="text-xs [overflow-wrap:anywhere]">{sess.actor}</TableCell>
                      <TableCell className="text-xs [overflow-wrap:anywhere]">{sess.reason || "—"}</TableCell>
                      <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                        {fmtDateTime(sess.revoked_at)}
                      </TableCell>
                      <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                        {fmtDateTime(sess.expires_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
