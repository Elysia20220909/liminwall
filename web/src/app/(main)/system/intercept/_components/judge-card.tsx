"use client";

import * as React from "react";

import { AlertCircleIcon, BotIcon, RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { JudgeConfig, LLMProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

const FOLLOW_ACTIVE = "0"; // profile_id 0 = 有効な設定 / 既定の設定に従う

const defaultJudge = (): JudgeConfig => ({
  enabled: false,
  profile_id: 0,
  prompt: "",
  timeout_seconds: 15,
  fail_action: "allow",
  ask_timeout_seconds: 300,
  ask_timeout_action: "deny",
});

function JudgeField({ htmlFor, label, children }: { htmlFor: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-muted-foreground text-xs font-medium">
        {label}
      </Label>
      {children}
    </div>
  );
}

export function JudgeCard() {
  const t = useTranslations("interceptPage");
  const [cfg, setCfg] = React.useState<JudgeConfig>(defaultJudge());
  const [profiles, setProfiles] = React.useState<LLMProfile[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [j, ps] = await Promise.all([api.interceptGetJudgeConfig(), api.llmProfiles()]);
      setCfg(j);
      setProfiles(ps);
    } catch (e) {
      const msg = (e as Error).message;
      setLoadError(msg);
      toast.error(t("judge.loadConfigFailed", { error: msg }));
    } finally {
      setLoading(false);
    }
  }, [t]);

  React.useEffect(() => {
    void load();
  }, [load]);

  function patch(p: Partial<JudgeConfig>) {
    setCfg((c) => ({ ...c, ...p }));
  }

  async function save() {
    setSaving(true);
    try {
      await api.interceptSetJudgeConfig(cfg);
      toast.success(t("judge.configSaved"));
      await load(); // 読み直し: プロンプトを空にすると、組み込みテンプレートを再び埋める
    } catch (e) {
      toast.error(t("toast.saveFailed", { error: (e as Error).message }));
    } finally {
      setSaving(false);
    }
  }

  async function restorePrompt() {
    setSaving(true);
    try {
      await api.interceptSetJudgeConfig({ ...cfg, prompt: "" });
      const j = await api.interceptGetJudgeConfig();
      setCfg(j);
      toast.success(t("judge.restored"));
    } catch (e) {
      toast.error(t("judge.restoreFailed", { error: (e as Error).message }));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full rounded-lg" />
        <div className="grid gap-4 lg:grid-cols-5">
          <Skeleton className="h-80 w-full rounded-lg lg:col-span-3" />
          <Skeleton className="h-80 w-full rounded-lg lg:col-span-2" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <Alert variant="destructive">
        <AlertCircleIcon />
        <AlertTitle>{t("judge.loadErrorTitle")}</AlertTitle>
        <AlertDescription className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span>{loadError}</span>
          <Button size="sm" variant="outline" className="w-fit shrink-0" onClick={() => void load()}>
            <RefreshCwIcon className="h-3.5 w-3.5" />
            {t("judge.retry")}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-4">
      <div
        className={cn(
          "flex flex-col gap-3 rounded-lg border px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
          cfg.enabled ? "border-input bg-card border-l-2 border-l-[var(--tone-violet)]" : "border-border bg-secondary",
        )}
      >
        <div className="flex items-start gap-2.5 sm:items-center">
          <BotIcon
            className={cn(
              "mt-0.5 h-5 w-5 shrink-0 sm:mt-0",
              cfg.enabled ? "text-[var(--tone-violet)]" : "text-muted-foreground",
            )}
          />
          <div>
            <Label htmlFor="judge-enabled" className="cursor-pointer text-sm leading-tight font-semibold">
              {t("judge.title")}
            </Label>
            <p className="text-muted-foreground mt-0.5 text-xs">
              {t.rich("judge.desc", {
                scope: (c) => <span className="text-foreground font-medium">{c}</span>,
                norule: (c) => <span className="text-foreground font-medium">{c}</span>,
              })}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
          <span className="text-muted-foreground text-xs">
            {cfg.enabled ? t("judge.enabled") : t("judge.disabled")}
          </span>
          <Switch
            id="judge-enabled"
            checked={cfg.enabled}
            aria-label={t("judge.toggleAria")}
            onCheckedChange={(v) => patch({ enabled: v })}
          />
        </div>
      </div>

      {cfg.enabled && (
        <div className="grid gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardContent className="flex h-full flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Label htmlFor="judge-prompt" className="text-sm font-medium">
                    {t("judge.promptTitle")}
                  </Label>
                  <p className="text-muted-foreground text-xs">{t("judge.promptDesc")}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => void restorePrompt()}
                  disabled={saving}
                >
                  {t("judge.restoreTemplate")}
                </Button>
              </div>
              <Textarea
                id="judge-prompt"
                className="min-h-[22rem] flex-1 resize-none font-mono text-xs leading-relaxed"
                value={cfg.prompt}
                onChange={(e) => patch({ prompt: e.target.value })}
                placeholder={t("judge.promptPlaceholder")}
                spellCheck={false}
              />
              <p className="text-muted-foreground text-right text-xs tabular-nums">
                {t("judge.charCount", { count: cfg.prompt.length })}
              </p>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardContent className="space-y-5 p-4">
              <div className="space-y-4">
                <h2 className="text-foreground text-xs font-semibold">{t("judge.modelAndPolicy")}</h2>
                <JudgeField htmlFor="judge-profile" label={t("judge.approvalModel")}>
                  <Select value={String(cfg.profile_id || 0)} onValueChange={(v) => patch({ profile_id: Number(v) })}>
                    <SelectTrigger id="judge-profile">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={FOLLOW_ACTIVE}>{t("judge.followActive")}</SelectItem>
                      {profiles.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name} ({p.model})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </JudgeField>
                <JudgeField htmlFor="judge-timeout" label={t("judge.judgeTimeout")}>
                  <Input
                    id="judge-timeout"
                    type="number"
                    min={1}
                    className="tabular-nums"
                    value={cfg.timeout_seconds}
                    onChange={(e) => {
                      const n = Number.parseInt(e.target.value, 10);
                      if (n > 0) patch({ timeout_seconds: n });
                    }}
                  />
                </JudgeField>
                <JudgeField htmlFor="judge-fail-action" label={t("judge.failAction")}>
                  <Select
                    value={cfg.fail_action}
                    onValueChange={(v) => patch({ fail_action: v as JudgeConfig["fail_action"] })}
                  >
                    <SelectTrigger id="judge-fail-action">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="allow">{t("judge.failAllow")}</SelectItem>
                      <SelectItem value="ask">{t("judge.failAsk")}</SelectItem>
                      <SelectItem value="deny">{t("judge.failDeny")}</SelectItem>
                    </SelectContent>
                  </Select>
                </JudgeField>
              </div>

              <Separator />

              <div className="space-y-4">
                <h2 className="text-foreground text-xs font-semibold">{t("judge.manualApproval")}</h2>
                <JudgeField htmlFor="judge-ask-timeout" label={t("judge.askTimeout")}>
                  <Input
                    id="judge-ask-timeout"
                    type="number"
                    min={5}
                    className="tabular-nums"
                    value={cfg.ask_timeout_seconds}
                    onChange={(e) => {
                      const n = Number.parseInt(e.target.value, 10);
                      if (n > 0) patch({ ask_timeout_seconds: n });
                    }}
                  />
                </JudgeField>
                <JudgeField htmlFor="judge-ask-timeout-action" label={t("judge.askTimeoutAction")}>
                  <Select
                    value={cfg.ask_timeout_action}
                    onValueChange={(v) => patch({ ask_timeout_action: v as JudgeConfig["ask_timeout_action"] })}
                  >
                    <SelectTrigger id="judge-ask-timeout-action">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="deny">{t("judge.askTimeoutDeny")}</SelectItem>
                      <SelectItem value="allow">{t("judge.askTimeoutAllow")}</SelectItem>
                    </SelectContent>
                  </Select>
                </JudgeField>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="flex justify-end">
        <Button size="sm" onClick={() => void save()} disabled={saving}>
          {saving ? t("judge.saving") : t("judge.saveConfig")}
        </Button>
      </div>
    </div>
  );
}
