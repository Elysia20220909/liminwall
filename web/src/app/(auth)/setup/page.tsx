"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { useTranslations } from "next-intl";

import { LiminwallMark } from "@/components/liminwall-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { auth } from "@/lib/auth";
import { passwordTooShort } from "@/lib/password-policy";

export default function SetupPage() {
  const router = useRouter();
  const t = useTranslations("auth");
  const [setupToken, setSetupToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let redirected = false;
    void api
      .authStatus()
      .then(({ initialized }) => {
        if (initialized) {
          redirected = true;
          router.replace("/login");
        }
      })
      .catch(() => setError(t("setup.errorBackend")))
      .finally(() => {
        if (!redirected) setChecking(false);
      });
  }, [router, t]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError(t("setup.errorMismatch"));
      return;
    }
    if (passwordTooShort(password)) {
      setError(t("setup.errorTooShort"));
      return;
    }
    setLoading(true);
    setError("");
    try {
      await api.initPassword(password, setupToken.trim());
      auth.markAuthenticated("Liminwall");
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("setup.errorInit"));
    } finally {
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <div role="status" className="text-muted-foreground flex min-h-dvh items-center justify-center px-6 text-sm">
        {t.has("setup.checking") ? t("setup.checking") : t("login.checking")}
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh">
      {/* Left panel: Monolith Obsidian Blueprint Spine */}
      <aside className="hidden flex-col justify-between border-r border-[#252b36] bg-[#090b0e] p-10 text-[#eef1f6] lg:flex lg:w-[38%]">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-[6px] border border-[#394252] bg-[#111419] text-[#eef1f6]">
            <LiminwallMark size={20} />
          </span>
          <span className="font-mono text-sm font-semibold tracking-[0.12em]">LIMINWALL</span>
        </div>
        <div className="space-y-3">
          <p className="font-mono text-xs font-medium tracking-[0.06em] text-[#7aa7ff]">INITIAL OPERATOR SETUP</p>
          <p className="font-mono text-lg leading-snug font-semibold text-[#eef1f6]">
            Defense-First Operations. Fail-Closed Containment.
          </p>
        </div>
        <p className="font-mono text-xs text-[#94a0b2] tabular-nums">
          Defense-Only Default (RFC 0003 / RFC 0008 / RFC 0009)
        </p>
      </aside>

      {/* Right panel */}
      <div className="bg-background flex w-full items-center justify-center px-6 py-12 sm:px-8 lg:w-[62%]">
        <div className="w-full max-w-md space-y-8">
          <div className="space-y-3 text-center">
            <div className="flex items-center justify-center gap-2.5 lg:hidden">
              <span className="border-input bg-card text-foreground flex size-8 shrink-0 items-center justify-center rounded-[6px] border">
                <LiminwallMark size={18} />
              </span>
              <span className="font-mono text-sm font-semibold tracking-[0.12em]">LIMINWALL</span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">{t("setup.title")}</h1>
            <p className="text-muted-foreground mx-auto max-w-xl text-sm leading-relaxed">{t("setup.desc")}</p>
          </div>
          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="setup-token">{t("setup.setupToken")}</Label>
              <Input
                id="setup-token"
                type="password"
                value={setupToken}
                onChange={(e) => setSetupToken(e.target.value)}
                placeholder={t("setup.setupTokenPlaceholder")}
                autoFocus
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">{t("setup.newPassword")}</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("setup.newPasswordPlaceholder")}
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm">{t("setup.confirmPassword")}</Label>
              <Input
                id="confirm"
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder={t("setup.confirmPlaceholder")}
                autoComplete="new-password"
              />
            </div>
            {error ? (
              <p role="alert" className="text-destructive text-sm [overflow-wrap:anywhere]">
                {error}
              </p>
            ) : null}
            <Button type="submit" className="w-full" disabled={loading || !setupToken.trim() || !password || !confirm}>
              {loading ? t("setup.submitting") : t("setup.submit")}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
