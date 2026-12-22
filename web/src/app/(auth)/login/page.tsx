"use client";

import { useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { AlertTriangle, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import { LiminwallMark } from "@/components/liminwall-mark";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, HttpError } from "@/lib/api";
import { auth } from "@/lib/auth";

export default function LoginPage() {
  const router = useRouter();
  const t = useTranslations("auth");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [agreed, setAgreed] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [readToEnd, setReadToEnd] = useState(false);
  const termsBodyRef = useRef<HTMLDivElement>(null);

  // 滚动到条款底部（含无需滚动即可完整展示的情况）方可点击「同意」。
  function handleTermsScroll() {
    const el = termsBodyRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setReadToEnd(true);
  }

  useEffect(() => {
    if (!termsOpen) return;
    // 打开时重置，并处理内容本就不足一屏、无法触发滚动的场景。
    setReadToEnd(false);
    const el = termsBodyRef.current;
    if (el && el.scrollHeight <= el.clientHeight + 8) setReadToEnd(true);
  }, [termsOpen]);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_MOCK === "1") {
      auth.markAuthenticated("Liminwall");
      window.location.replace("/dashboard");
      return;
    }
    let redirected = false;
    api
      .authSession()
      .then((session) => {
        if (session.authenticated) {
          redirected = true;
          auth.markAuthenticated(session.user ?? "Liminwall");
          window.location.replace("/dashboard");
          return null;
        }
        return api.authStatus();
      })
      .then((status) => {
        if (status && !status.initialized) {
          redirected = true;
          router.replace("/setup");
        }
      })
      .catch(() => setError(t("login.errorBackend")))
      .finally(() => {
        if (!redirected) setChecking(false);
      });
  }, [router, t]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!agreed) {
      setError(t("login.errorAgree"));
      return;
    }
    setLoading(true);
    setError("");
    try {
      await api.login("Liminwall", password);
      auth.markAuthenticated("Liminwall");
      window.location.replace("/dashboard");
    } catch (err) {
      setError(err instanceof HttpError && err.status === 429 ? err.message : t("login.errorCredential"));
    } finally {
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <div role="status" className="text-muted-foreground flex min-h-dvh items-center justify-center">
        {t("login.checking")}
      </div>
    );
  }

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
            {"00 // SOVEREIGN DEFENSE CONSOLE"}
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
            <h2 className="text-2xl font-medium tracking-tight">{t("login.title")}</h2>
            <p className="text-muted-foreground mx-auto max-w-xl">{t("login.welcome")}</p>
          </div>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="username">{t("login.username")}</Label>
              <Input id="username" value="Liminwall" readOnly className="bg-muted text-muted-foreground" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">{t("login.password")}</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("login.passwordPlaceholder")}
                autoFocus
                autoComplete="current-password"
              />
            </div>
            <div className="flex items-start gap-2">
              <Checkbox
                id="agree-terms"
                checked={agreed}
                onCheckedChange={(v) => setAgreed(v === true)}
                className="mt-0.5"
              />
              <Label htmlFor="agree-terms" className="text-muted-foreground text-sm leading-relaxed font-normal">
                {t.rich("login.agree", {
                  terms: (chunks) => (
                    <button
                      type="button"
                      onClick={() => setTermsOpen(true)}
                      className="text-primary mx-0.5 font-medium underline-offset-4 hover:underline"
                    >
                      {chunks}
                    </button>
                  ),
                })}
              </Label>
            </div>
            {error && <p className="text-destructive text-sm">{error}</p>}
            <Button type="submit" className="w-full" disabled={loading || !password || !agreed}>
              {loading ? t("login.submitting") : t("login.submit")}
            </Button>
          </form>
        </div>
      </div>

      <Dialog open={termsOpen} onOpenChange={setTermsOpen}>
        <DialogContent className="gap-0 p-0 sm:max-w-2xl">
          <DialogHeader className="flex-row items-center gap-3 border-b px-6 py-4">
            <div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
              <ShieldCheck className="size-5" />
            </div>
            <div className="space-y-0.5">
              <DialogTitle className="text-base">{t("terms.title")}</DialogTitle>
              <p className="text-muted-foreground text-xs">{t("terms.meta")}</p>
            </div>
          </DialogHeader>

          <div
            ref={termsBodyRef}
            onScroll={handleTermsScroll}
            className="text-muted-foreground max-h-[60vh] space-y-5 overflow-y-auto px-6 py-5 text-sm leading-relaxed"
          >
            <p className="bg-muted/40 text-foreground/80 rounded-lg border p-3">
              {t("terms.intro")}
              <span className="text-foreground font-medium"> {t("terms.introEmphasis")}</span>
            </p>

            <section className="space-y-1.5">
              <h4 className="text-foreground flex items-center gap-2 font-medium">
                <span className="bg-muted text-muted-foreground flex size-5 items-center justify-center rounded-md text-xs font-semibold">
                  1
                </span>
                {t("terms.a1Title")}
              </h4>
              <p className="pl-7">{t("terms.a1Body")}</p>
            </section>

            <section className="space-y-1.5">
              <h4 className="text-foreground flex items-center gap-2 font-medium">
                <span className="bg-muted text-muted-foreground flex size-5 items-center justify-center rounded-md text-xs font-semibold">
                  2
                </span>
                {t("terms.a2Title")}
              </h4>
              <p className="pl-7">{t("terms.a2Body")}</p>
            </section>

            <section className="space-y-2">
              <h4 className="text-destructive flex items-center gap-2 font-medium">
                <span className="bg-destructive/10 text-destructive flex size-5 items-center justify-center rounded-md text-xs font-semibold">
                  3
                </span>
                <AlertTriangle className="size-4" />
                {t("terms.a3Title")}
              </h4>
              <ul className="border-destructive/20 bg-destructive/5 text-foreground/80 marker:text-destructive/70 ml-7 list-decimal space-y-1.5 rounded-lg border p-3 pl-8">
                <li>{t("terms.a3Item1")}</li>
                <li>{t("terms.a3Item2")}</li>
                <li>{t("terms.a3Item3")}</li>
                <li>{t("terms.a3Item4")}</li>
                <li>{t("terms.a3Item5")}</li>
              </ul>
            </section>

            <section className="space-y-1.5">
              <h4 className="text-foreground flex items-center gap-2 font-medium">
                <span className="bg-muted text-muted-foreground flex size-5 items-center justify-center rounded-md text-xs font-semibold">
                  4
                </span>
                {t("terms.a4Title")}
              </h4>
              <p className="pl-7">{t("terms.a4Body")}</p>
            </section>

            <section className="space-y-1.5">
              <h4 className="text-foreground flex items-center gap-2 font-medium">
                <span className="bg-muted text-muted-foreground flex size-5 items-center justify-center rounded-md text-xs font-semibold">
                  5
                </span>
                {t("terms.a5Title")}
              </h4>
              <p className="pl-7">{t("terms.a5Body")}</p>
            </section>

            <section className="space-y-1.5">
              <h4 className="text-foreground flex items-center gap-2 font-medium">
                <span className="bg-muted text-muted-foreground flex size-5 items-center justify-center rounded-md text-xs font-semibold">
                  6
                </span>
                {t("terms.a6Title")}
              </h4>
              <p className="pl-7">
                {t("terms.a6Body")}
                <span className="text-foreground font-medium"> {t("terms.a6Emphasis")}</span>
              </p>
            </section>

            <section className="space-y-1.5">
              <h4 className="text-foreground flex items-center gap-2 font-medium">
                <span className="bg-muted text-muted-foreground flex size-5 items-center justify-center rounded-md text-xs font-semibold">
                  7
                </span>
                {t("terms.a7Title")}
              </h4>
              <p className="pl-7">{t("terms.a7Body")}</p>
            </section>

            <section className="space-y-1.5">
              <h4 className="text-foreground flex items-center gap-2 font-medium">
                <span className="bg-muted text-muted-foreground flex size-5 items-center justify-center rounded-md text-xs font-semibold">
                  8
                </span>
                {t("terms.a8Title")}
              </h4>
              <p className="pl-7">{t("terms.a8Body")}</p>
            </section>
          </div>

          <DialogFooter className="mx-0 mb-0 flex-col items-stretch gap-2 rounded-b-xl px-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground text-xs">
              {readToEnd ? t("terms.footerRead") : t("terms.footerNotRead")}
            </p>
            <DialogClose asChild>
              <Button
                type="button"
                disabled={!readToEnd}
                onClick={() => {
                  setAgreed(true);
                  setError("");
                }}
              >
                {t("terms.agreeButton")}
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
