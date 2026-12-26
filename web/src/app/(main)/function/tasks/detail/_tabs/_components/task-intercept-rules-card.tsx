"use client";

import * as React from "react";

import { CheckIcon, PencilIcon, PlusIcon, ShieldCheckIcon, Trash2Icon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { toneClasses } from "@/lib/status";
import type { AssetInterceptKind, AssetInterceptRule } from "@/lib/types";
import { cn } from "@/lib/utils";

import { TASK_INTERCEPT_RULES_CHANGED } from "../../containment";

const TASK_RULE_KIND_OPTIONS: { value: AssetInterceptKind; placeholder: string }[] = [
  { value: "exact_domain", placeholder: "example.gov.cn" },
  { value: "exact_ip", placeholder: "203.0.113.10" },
  { value: "exact_url", placeholder: "https://example.com/login" },
  { value: "fuzzy_domain", placeholder: ".gov.cn" },
  { value: "fuzzy_ip", placeholder: "203.0.113." },
  { value: "fuzzy_url", placeholder: "/admin" },
  { value: "cidr", placeholder: "192.168.0.0/16" },
];

// TaskInterceptRulesCard はタスク詳細の概要で「タスク単位の資産インターセプト / 許可ルール」を管理する。
export function TaskInterceptRulesCard({ taskId }: { taskId: string }) {
  const t = useTranslations("taskDetail.overviewTab");
  const [rules, setRules] = React.useState<AssetInterceptRule[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [newAction, setNewAction] = React.useState<"block" | "allow">("block");
  const [newKind, setNewKind] = React.useState<AssetInterceptKind>("fuzzy_domain");
  const [newPattern, setNewPattern] = React.useState("");
  const [newNote, setNewNote] = React.useState("");
  const [editId, setEditId] = React.useState<number | null>(null);
  const [editAction, setEditAction] = React.useState<"block" | "allow">("block");
  const [editKind, setEditKind] = React.useState<AssetInterceptKind>("fuzzy_domain");
  const [editPattern, setEditPattern] = React.useState("");
  const [editNote, setEditNote] = React.useState("");

  const saveLabel = t.has("action.save") ? t("action.save") : "変更を保存";
  const cancelLabel = t.has("action.cancel") ? t("action.cancel") : "編集をキャンセル";
  const editLabel = t.has("action.edit") ? t("action.edit") : "編集";
  const deleteLabel = t.has("action.delete") ? t("action.delete") : "削除";
  const actionAria = t.has("rule.actionAria") ? t("rule.actionAria") : "ルールの動作";
  const kindAria = t.has("rule.kindAria") ? t("rule.kindAria") : "ルールの種類";

  const load = React.useCallback(async () => {
    try {
      setRules(await api.taskInterceptRules(taskId));
    } catch {
      // 一瞬のエラーは無視
    }
  }, [taskId]);

  React.useEffect(() => {
    void load();
    const reload = () => void load();
    window.addEventListener(TASK_INTERCEPT_RULES_CHANGED, reload);
    return () => window.removeEventListener(TASK_INTERCEPT_RULES_CHANGED, reload);
  }, [load]);

  async function add() {
    if (!newPattern.trim()) return;
    setBusy(true);
    setErr("");
    try {
      await api.createTaskInterceptRule(taskId, {
        action: newAction,
        kind: newKind,
        pattern: newPattern.trim(),
        note: newNote.trim(),
        enabled: true,
      });
      setNewPattern("");
      setNewNote("");
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function startEdit(r: AssetInterceptRule) {
    setEditId(r.id);
    setEditAction(r.action ?? "block");
    setEditKind(r.kind);
    setEditPattern(r.pattern);
    setEditNote(r.note);
    setErr("");
  }

  async function saveEdit(r: AssetInterceptRule) {
    if (!editPattern.trim()) return;
    setBusy(true);
    setErr("");
    try {
      await api.updateTaskInterceptRule(taskId, r.id, {
        action: editAction,
        kind: editKind,
        pattern: editPattern.trim(),
        note: editNote.trim(),
        enabled: r.enabled,
      });
      setEditId(null);
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: AssetInterceptRule) {
    setRules((prev) => prev.filter((x) => x.id !== r.id));
    try {
      await api.deleteTaskInterceptRule(taskId, r.id);
    } catch {
      await load();
    }
  }

  async function toggle(r: AssetInterceptRule) {
    setRules((prev) => prev.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)));
    setErr("");
    try {
      await api.toggleTaskInterceptRule(taskId, r.id, !r.enabled);
    } catch (e) {
      setErr((e as Error).message);
      await load();
    }
  }

  const placeholder = TASK_RULE_KIND_OPTIONS.find((o) => o.value === newKind)?.placeholder ?? "";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <ShieldCheckIcon className="text-muted-foreground size-4" /> {t("rule.title")}
          <span className="text-muted-foreground text-xs font-normal tabular-nums">
            {t("rule.hint", { count: rules.length })}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={newAction} onValueChange={(v) => setNewAction(v as "block" | "allow")} disabled={busy}>
            <SelectTrigger size="sm" className="h-8 w-32" aria-label={actionAria}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="block">{t("rule.block")}</SelectItem>
                <SelectItem value="allow">{t("rule.allow")}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select value={newKind} onValueChange={(v) => setNewKind(v as AssetInterceptKind)} disabled={busy}>
            <SelectTrigger size="sm" className="h-8 w-44" aria-label={kindAria}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {TASK_RULE_KIND_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {t(`rule.kind.${o.value}`)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Input
            className="h-8 min-w-56 flex-1 text-sm"
            placeholder={placeholder}
            value={newPattern}
            onChange={(e) => setNewPattern(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void add();
            }}
            disabled={busy}
          />
          <Input
            className="h-8 w-36 text-sm"
            placeholder={t("rule.notePlaceholder")}
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            disabled={busy}
          />
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            disabled={busy || !newPattern.trim()}
            onClick={() => void add()}
          >
            <PlusIcon className="size-3.5" /> {t("add")}
          </Button>
          {err && <span className="text-xs [overflow-wrap:anywhere] text-[var(--tone-red)]">{err}</span>}
        </div>
        {rules.length > 0 ? (
          <div className="divide-border border-border divide-y border-t">
            {rules.map((r) =>
              editId === r.id ? (
                <div key={r.id} className="flex flex-wrap items-center gap-2 py-2">
                  <Select
                    value={editAction}
                    onValueChange={(v) => setEditAction(v as "block" | "allow")}
                    disabled={busy}
                  >
                    <SelectTrigger size="sm" className="h-8 w-32" aria-label={actionAria}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="block">{t("rule.block")}</SelectItem>
                        <SelectItem value="allow">{t("rule.allow")}</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <Select value={editKind} onValueChange={(v) => setEditKind(v as AssetInterceptKind)} disabled={busy}>
                    <SelectTrigger size="sm" className="h-8 w-44" aria-label={kindAria}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {TASK_RULE_KIND_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {t(`rule.kind.${o.value}`)}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <Input
                    className="h-8 min-w-56 flex-1 text-sm"
                    value={editPattern}
                    onChange={(e) => setEditPattern(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void saveEdit(r);
                      if (e.key === "Escape") setEditId(null);
                    }}
                    disabled={busy}
                    autoFocus
                  />
                  <Input
                    className="h-8 w-36 text-sm"
                    placeholder={t("rule.notePlaceholder")}
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    disabled={busy}
                  />
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="size-8 shrink-0"
                    disabled={busy || !editPattern.trim()}
                    aria-label={saveLabel}
                    title={saveLabel}
                    onClick={() => void saveEdit(r)}
                  >
                    <CheckIcon className="size-3.5 text-[var(--tone-green)]" />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="size-8 shrink-0"
                    disabled={busy}
                    aria-label={cancelLabel}
                    title={cancelLabel}
                    onClick={() => setEditId(null)}
                  >
                    <XIcon className="size-3.5" />
                  </Button>
                </div>
              ) : (
                <div key={r.id} className="flex items-center gap-2 py-2 text-sm">
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap",
                      r.action === "allow" ? toneClasses.green : toneClasses.red,
                    )}
                  >
                    {r.action === "allow" ? t("rule.allow") : t("rule.block")}
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs">{t(`rule.kind.${r.kind}`)}</span>
                  <code className="bg-muted min-w-0 flex-1 truncate rounded-[4px] px-1.5 py-0.5 font-mono text-xs">
                    {r.pattern}
                  </code>
                  {r.note && (
                    <span className="text-muted-foreground max-w-[120px] shrink-0 truncate text-xs" title={r.note}>
                      {r.note}
                    </span>
                  )}
                  <Switch
                    checked={r.enabled}
                    aria-label={
                      t.has("rule.toggleAria")
                        ? t("rule.toggleAria", { pattern: r.pattern })
                        : `ルール ${r.pattern} の有効化を切り替え`
                    }
                    onCheckedChange={() => void toggle(r)}
                  />
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="size-8 shrink-0"
                    disabled={busy}
                    aria-label={editLabel}
                    title={editLabel}
                    onClick={() => startEdit(r)}
                  >
                    <PencilIcon className="size-3.5" />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="size-8 shrink-0"
                    disabled={busy}
                    aria-label={deleteLabel}
                    title={deleteLabel}
                    onClick={() => void remove(r)}
                  >
                    <Trash2Icon className="text-destructive size-3.5" />
                  </Button>
                </div>
              ),
            )}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{t("rule.empty")}</p>
        )}
      </CardContent>
    </Card>
  );
}
