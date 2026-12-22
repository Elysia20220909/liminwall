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
    api
      .authStatus()
      .then(({ initialized }) => {
        if (initialized) router.replace("/login");
      })
      .catch(() => setError(t("setup.errorBackend")))
      .finally(() => setChecking(false));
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

  if (checking) return null;

  return (
    <div className="flex h-dvh">
      {/* Left panel: Monolith Obsidian Blueprint Spine */}
      <div className="hidden flex-col justify-between border-r border-[#252b36] bg-[#090b0e] p-10 text-[#eef1f6] lg:flex lg:w-[38%]">
        <div className="flex items-center gap-3">
          <span className="flex size-9 items-center justify-center rounded-[6px] border border-[#394252] bg-[#111419] text-[#eef1f6]">
            <LiminwallMark size={20} />
          </span>
          <span className="font-mono text-sm font-semibold tracking-[0.12em]">LIMINWALL</span>
        </div>
        <div className="space-y-4">
          <div className="font-mono text-[11px] font-semibold tracking-[0.08em] text-[#7aa7ff]">
            {"00 // INITIAL OPERATOR SETUP"}
          </div>
          <p className="font-mono text-lg leading-snug font-semibold text-[#eef1f6]">
            Defense-First Operations. Fail-Closed Containment.
          </p>
          <div className="grid grid-cols-5 gap-1.5 pt-2" aria-hidden="true">
            <span className="h-1 bg-[#cbd5e1]" />
            <span className="h-1 bg-[#7aa7ff]" />
            <span className="h-1 bg-[#fb7185]" />
            <span className="h-1 bg-[#fbbf24]" />
            <span className="h-1 bg-[#f87171]" />
          </div>
        </div>
        <div className="font-mono text-[11px] text-[#94a0b2]">
          RFC 0003 · RFC 0008 · RFC 0009 · NO HACK BACK
        </div>
      </div>

      {/* Right panel */}
      <div className="bg-background flex w-full items-center justify-center p-8 lg:w-[62%]">
        <div className="w-full max-w-md space-y-10 py-24 lg:py-32">
          <div className="space-y-4 text-center">
            <h2 className="text-2xl font-medium tracking-tight">{t("setup.title")}</h2>
            <p className="text-muted-foreground mx-auto max-w-xl">{t("setup.desc")}</p>
          </div>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
            {error && <p className="text-destructive text-sm">{error}</p>}
            <Button type="submit" className="w-full" disabled={loading || !setupToken.trim() || !password || !confirm}>
              {loading ? t("setup.submitting") : t("setup.submit")}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
