"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { AlertTriangle, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import { LiminwallMark } from "@/components/liminwall-mark";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, HttpError } from "@/lib/api";
import { auth } from "@/lib/auth";

interface TermsArticleProps {
  readonly index: number;
  readonly title: string;
  readonly children: ReactNode;
}

function TermsArticle({ index, title, children }: TermsArticleProps) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-foreground flex items-center gap-2 font-medium">
        <span className="border-border bg-secondary text-foreground flex size-5 shrink-0 items-center justify-center rounded-[4px] border font-mono text-xs font-semibold tabular-nums">
          {index}
        </span>
        <span className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
      </h3>
      <p className="pl-7 [overflow-wrap:anywhere]">{children}</p>
    </section>
  );
}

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

  // 規約本文の末尾までスクロールした（またはスクロール不要で全文表示できる）場合に同意を有効化する。
  function handleTermsScroll() {
    const el = termsBodyRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setReadToEnd(true);
  }

  useEffect(() => {
    if (!termsOpen) return;
    setReadToEnd(false);
    // Dialog は Portal でマウントされるため、次フレームでスクロール可能高さを計測する。
    const frameId = requestAnimationFrame(() => {
      const el = termsBodyRef.current;
      if (el && el.scrollHeight <= el.clientHeight + 8) setReadToEnd(true);
    });
    return () => cancelAnimationFrame(frameId);
  }, [termsOpen]);

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_MOCK === "1") {
      auth.markAuthenticated("Liminwall");
      window.location.replace("/dashboard");
      return;
    }
    let redirected = false;
    void api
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
      setError(
        err instanceof HttpError && err.status !== 401 && err.message ? err.message : t("login.errorCredential"),
      );
    } finally {
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <div role="status" className="text-muted-foreground flex min-h-dvh items-center justify-center px-6 text-sm">
        {t("login.checking")}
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
          <p className="font-mono text-xs font-medium tracking-[0.06em] text-[#7aa7ff]">SOVEREIGN DEFENSE CONSOLE</p>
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
            <h1 className="text-2xl font-semibold tracking-tight">{t("login.title")}</h1>
            <p className="text-muted-foreground mx-auto max-w-xl text-sm leading-relaxed">{t("login.welcome")}</p>
          </div>
          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="username">{t("login.username")}</Label>
              <Input
                id="username"
                value="Liminwall"
                readOnly
                className="bg-secondary text-muted-foreground dark:bg-secondary"
              />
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
                      className="text-primary focus-visible:ring-ring mx-0.5 rounded-[4px] font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2"
                    >
                      {chunks}
                    </button>
                  ),
                })}
              </Label>
            </div>
            {error ? (
              <p role="alert" className="text-destructive text-sm [overflow-wrap:anywhere]">
                {error}
              </p>
            ) : null}
            <Button type="submit" className="w-full" disabled={loading || !password || !agreed}>
              {loading ? t("login.submitting") : t("login.submit")}
            </Button>
          </form>
        </div>
      </div>

      <Dialog open={termsOpen} onOpenChange={setTermsOpen}>
        <DialogContent className="gap-0 rounded-[8px] p-0 sm:max-w-2xl">
          <DialogHeader className="border-border flex-row items-center gap-3 border-b px-6 py-4">
            <div className="border-input bg-secondary flex size-9 shrink-0 items-center justify-center rounded-[6px] border text-[var(--accent-brand)]">
              <ShieldCheck aria-hidden="true" className="size-4" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <DialogTitle className="text-base">{t("terms.title")}</DialogTitle>
              <DialogDescription className="text-xs tabular-nums">{t("terms.meta")}</DialogDescription>
            </div>
          </DialogHeader>

          <div
            ref={termsBodyRef}
            onScroll={handleTermsScroll}
            className="text-muted-foreground max-h-[60vh] [scrollbar-gutter:stable] space-y-5 overflow-y-auto px-6 py-5 text-sm leading-relaxed"
          >
            <p className="border-border bg-secondary text-foreground rounded-[6px] border p-3.5 [overflow-wrap:anywhere]">
              {t("terms.intro")}
              <span className="font-semibold"> {t("terms.introEmphasis")}</span>
            </p>

            <TermsArticle index={1} title={t("terms.a1Title")}>
              {t("terms.a1Body")}
            </TermsArticle>

            <TermsArticle index={2} title={t("terms.a2Title")}>
              {t("terms.a2Body")}
            </TermsArticle>

            <section className="space-y-2">
              <h3 className="flex items-center gap-2 font-medium text-[var(--tone-red)]">
                <span className="border-input bg-card flex size-5 shrink-0 items-center justify-center rounded-[4px] border font-mono text-xs font-semibold text-[var(--tone-red)] tabular-nums">
                  3
                </span>
                <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 [overflow-wrap:anywhere]">{t("terms.a3Title")}</span>
              </h3>
              <ol className="border-input bg-card text-foreground ml-7 list-decimal space-y-1.5 rounded-[6px] border border-l-2 border-l-[var(--tone-red)] p-3.5 pl-8 marker:font-mono marker:text-[var(--tone-red)] marker:tabular-nums">
                <li>{t("terms.a3Item1")}</li>
                <li>{t("terms.a3Item2")}</li>
                <li>{t("terms.a3Item3")}</li>
                <li>{t("terms.a3Item4")}</li>
                <li>{t("terms.a3Item5")}</li>
              </ol>
            </section>

            <TermsArticle index={4} title={t("terms.a4Title")}>
              {t("terms.a4Body")}
            </TermsArticle>

            <TermsArticle index={5} title={t("terms.a5Title")}>
              {t("terms.a5Body")}
            </TermsArticle>

            <TermsArticle index={6} title={t("terms.a6Title")}>
              {t("terms.a6Body")}
              <span className="text-foreground font-medium"> {t("terms.a6Emphasis")}</span>
            </TermsArticle>

            <TermsArticle index={7} title={t("terms.a7Title")}>
              {t("terms.a7Body")}
            </TermsArticle>

            <TermsArticle index={8} title={t("terms.a8Title")}>
              {t("terms.a8Body")}
            </TermsArticle>
          </div>

          <DialogFooter className="border-border bg-secondary mx-0 mb-0 flex-col items-stretch gap-2 rounded-b-[8px] border-t px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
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
