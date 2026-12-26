"use client";

import * as React from "react";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { InterceptAction, InterceptRule } from "@/lib/types";

export type RuleForm = {
  name: string;
  enabled: boolean;
  priority: number;
  match_target: "tool_name" | "tool_input";
  match_type: "string" | "regex";
  pattern: string;
  action: InterceptAction;
  message: string;
  timeout_enabled: boolean;
  timeout_seconds: number;
  timeout_action: "deny" | "allow";
};

export const defaultRuleForm = (): RuleForm => ({
  name: "",
  enabled: true,
  priority: 0,
  match_target: "tool_name",
  match_type: "string",
  pattern: "",
  action: "deny",
  message: "",
  timeout_enabled: true,
  timeout_seconds: 60,
  timeout_action: "deny",
});

function EditorField({ htmlFor, label, children }: { htmlFor: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-muted-foreground text-xs font-medium">
        {label}
      </Label>
      {children}
    </div>
  );
}

export function RuleEditorSheet({
  open,
  onOpenChange,
  editing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: InterceptRule | null;
  onSaved: () => void;
}) {
  const t = useTranslations("interceptPage");
  const [form, setForm] = React.useState<RuleForm>(defaultRuleForm);
  const [saving, setSaving] = React.useState(false);
  const [regexWarn, setRegexWarn] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    if (editing) {
      setForm({
        name: editing.name,
        enabled: editing.enabled,
        priority: editing.priority,
        match_target: editing.match_target,
        match_type: editing.match_type,
        pattern: editing.pattern,
        action: editing.action,
        message: editing.message,
        timeout_enabled: editing.timeout_enabled,
        timeout_seconds: editing.timeout_seconds,
        timeout_action: editing.timeout_action,
      });
    } else {
      setForm(defaultRuleForm());
    }
    setRegexWarn(false);
  }, [open, editing]);

  React.useEffect(() => {
    if (form.match_type !== "regex" || !form.pattern) {
      setRegexWarn(false);
      return;
    }
    try {
      new RegExp(form.pattern);
      setRegexWarn(false);
    } catch {
      // JS RegExp は Go RE2 の拡張文法（例: (?i) インラインフラグ）をサポートしない。
      // 最終検証はサーバーに任せる。
      setRegexWarn(true);
    }
  }, [form.pattern, form.match_type]);

  function set(patch: Partial<RuleForm>) {
    setForm((f) => ({ ...f, ...patch }));
  }

  async function handleSave() {
    if (!form.name.trim()) {
      toast.error(t("toast.nameRequired"));
      return;
    }
    if (!form.pattern.trim()) {
      toast.error(t("toast.patternRequired"));
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.updateInterceptRule(editing.id, form);
        toast.success(t("toast.ruleUpdated"));
      } else {
        await api.createInterceptRule(form);
        toast.success(t("toast.ruleCreated"));
      }
      onOpenChange(false);
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle>{editing ? t("editor.editTitle") : t("editor.newTitle")}</SheetTitle>
          <SheetDescription className="text-xs">{t("editor.desc")}</SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <EditorField htmlFor="rule-name" label={t("editor.name")}>
            <Input
              id="rule-name"
              placeholder={t("editor.namePlaceholder")}
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
            />
          </EditorField>

          <EditorField htmlFor="rule-priority" label={t("editor.priority")}>
            <Input
              id="rule-priority"
              type="number"
              className="tabular-nums"
              value={form.priority}
              onChange={(e) => set({ priority: Number.parseInt(e.target.value, 10) || 0 })}
            />
          </EditorField>

          <Separator />

          <EditorField htmlFor="rule-match-target" label={t("editor.matchTarget")}>
            <Select
              value={form.match_target}
              onValueChange={(v) => set({ match_target: v as RuleForm["match_target"] })}
            >
              <SelectTrigger id="rule-match-target">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tool_name">{t("editor.targetToolName")}</SelectItem>
                <SelectItem value="tool_input">{t("editor.targetToolInput")}</SelectItem>
              </SelectContent>
            </Select>
          </EditorField>

          <EditorField htmlFor="rule-match-type" label={t("editor.matchTypeLabel")}>
            <Select value={form.match_type} onValueChange={(v) => set({ match_type: v as RuleForm["match_type"] })}>
              <SelectTrigger id="rule-match-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="string">{t("editor.typeStringContains")}</SelectItem>
                <SelectItem value="regex">{t("editor.typeRegex")}</SelectItem>
              </SelectContent>
            </Select>
          </EditorField>

          <EditorField htmlFor="rule-pattern" label={t("editor.pattern")}>
            <Input
              id="rule-pattern"
              className="font-mono"
              placeholder={form.match_type === "regex" ? "^Bash$" : "rm -rf"}
              value={form.pattern}
              onChange={(e) => set({ pattern: e.target.value })}
            />
            {regexWarn && (
              <p className="mt-1 text-xs text-[var(--tone-amber)]">
                {t.rich("editor.regexWarn", { code: (c) => <code className="font-mono">{c}</code> })}
              </p>
            )}
          </EditorField>

          <Separator />

          <EditorField htmlFor="rule-action" label={t("editor.actionLabel")}>
            <Select value={form.action} onValueChange={(v) => set({ action: v as InterceptAction })}>
              <SelectTrigger id="rule-action">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="allow">{t("editor.actionAllow")}</SelectItem>
                <SelectItem value="deny">{t("editor.actionDeny")}</SelectItem>
                <SelectItem value="ask">{t("editor.actionAsk")}</SelectItem>
              </SelectContent>
            </Select>
          </EditorField>

          {form.action !== "allow" && (
            <EditorField
              htmlFor="rule-message"
              label={form.action === "deny" ? t("editor.denyMessage") : t("editor.askMessage")}
            >
              <Textarea
                id="rule-message"
                placeholder={form.action === "deny" ? t("editor.denyMessagePlaceholder") : ""}
                value={form.message}
                onChange={(e) => set({ message: e.target.value })}
                rows={2}
                className="resize-none"
              />
            </EditorField>
          )}

          {form.action === "ask" && (
            <>
              <Separator />
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <Label htmlFor="rule-timeout-enabled" className="cursor-pointer text-sm font-medium">
                    {t("editor.enableTimeout")}
                  </Label>
                  <p className="text-muted-foreground text-xs">{t("editor.enableTimeoutHint")}</p>
                </div>
                <Switch
                  id="rule-timeout-enabled"
                  checked={form.timeout_enabled}
                  onCheckedChange={(v) => set({ timeout_enabled: v })}
                />
              </div>
              {form.timeout_enabled && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <EditorField htmlFor="rule-timeout-seconds" label={t("editor.timeoutSeconds")}>
                    <Input
                      id="rule-timeout-seconds"
                      type="number"
                      min={5}
                      className="tabular-nums"
                      value={form.timeout_seconds}
                      onChange={(e) => {
                        const n = Number.parseInt(e.target.value, 10);
                        if (n > 0) set({ timeout_seconds: n });
                      }}
                    />
                  </EditorField>
                  <EditorField htmlFor="rule-timeout-action" label={t("editor.timeoutAction")}>
                    <Select
                      value={form.timeout_action}
                      onValueChange={(v) => set({ timeout_action: v as "deny" | "allow" })}
                    >
                      <SelectTrigger id="rule-timeout-action">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="deny">{t("editor.timeoutDeny")}</SelectItem>
                        <SelectItem value="allow">{t("editor.timeoutAllow")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </EditorField>
                </div>
              )}
            </>
          )}

          <Separator />

          <div className="flex items-center gap-3">
            <Switch id="rule-enabled" checked={form.enabled} onCheckedChange={(v) => set({ enabled: v })} />
            <Label htmlFor="rule-enabled" className="cursor-pointer">
              {t("editor.enableRule")}
            </Label>
          </div>
        </div>

        <SheetFooter className="flex-row justify-end gap-2 border-t px-5 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("editor.cancel")}
          </Button>
          <Button onClick={() => void handleSave()} disabled={saving}>
            {saving ? t("editor.saving") : t("editor.save")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
