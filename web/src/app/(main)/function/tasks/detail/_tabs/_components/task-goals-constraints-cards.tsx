"use client";

import * as React from "react";

import { CheckIcon, ListChecksIcon, PencilIcon, PlusIcon, ShieldAlertIcon, Trash2Icon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { toneClasses } from "@/lib/status";
import type { TaskConstraint, TaskGoal } from "@/lib/types";
import { cn } from "@/lib/utils";

export function TaskGoalsCard({
  taskId,
  goals,
  setGoals,
  reload,
}: {
  taskId: string;
  goals: TaskGoal[];
  setGoals: React.Dispatch<React.SetStateAction<TaskGoal[]>>;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("taskDetail.overviewTab");
  const [goalText, setGoalText] = React.useState("");
  const [goalVuln, setGoalVuln] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editText, setEditText] = React.useState("");
  const [editVuln, setEditVuln] = React.useState("");

  const saveLabel = t.has("action.save") ? t("action.save") : "変更を保存";
  const cancelLabel = t.has("action.cancel") ? t("action.cancel") : "編集をキャンセル";
  const editLabel = t.has("action.edit") ? t("action.edit") : "編集";
  const deleteLabel = t.has("action.delete") ? t("action.delete") : "削除";

  const addGoal = async () => {
    const text = goalText.trim();
    if (!text) return;
    setBusy(true);
    setErr("");
    try {
      await api.addGoal(taskId, text, goalVuln.trim() || undefined);
      setGoalText("");
      setGoalVuln("");
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("addFailed"));
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (g: TaskGoal) => {
    setEditingId(g.id);
    setEditText(g.text);
    setEditVuln(g.vulnclass ?? "");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
    setEditVuln("");
  };

  const saveEdit = async (g: TaskGoal) => {
    const text = editText.trim();
    if (!text) return;
    setBusy(true);
    setErr("");
    try {
      await api.updateGoal(taskId, g.id, text, editVuln.trim() || undefined);
      cancelEdit();
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const removeGoal = async (g: TaskGoal) => {
    setGoals((prev) => prev.filter((x) => x.id !== g.id));
    try {
      await api.deleteGoal(taskId, g.id);
    } catch {
      await reload();
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <ListChecksIcon className="text-muted-foreground size-4" /> {t("goals.title")}
          <span className="text-muted-foreground text-xs font-normal tabular-nums">
            {t("goals.hint", { count: goals.length })}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="h-8 min-w-56 flex-1 text-sm"
            placeholder={t("goals.addPlaceholder")}
            value={goalText}
            onChange={(e) => setGoalText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void addGoal();
            }}
            disabled={busy}
          />
          <Input
            className="h-8 w-36 text-sm"
            placeholder={t("goals.vulnPlaceholder")}
            value={goalVuln}
            onChange={(e) => setGoalVuln(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void addGoal();
            }}
            disabled={busy}
          />
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            disabled={busy || !goalText.trim()}
            onClick={() => void addGoal()}
          >
            <PlusIcon className="size-3.5" /> {t("add")}
          </Button>
          {err && <span className="text-xs [overflow-wrap:anywhere] text-[var(--tone-red)]">{err}</span>}
        </div>
        {goals.length > 0 ? (
          <div className="divide-border border-border divide-y border-t">
            {goals.map((g) =>
              editingId === g.id ? (
                <div key={g.id} className="flex flex-wrap items-center gap-2 py-2">
                  <Input
                    className="h-8 min-w-56 flex-1 text-sm"
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void saveEdit(g);
                      if (e.key === "Escape") cancelEdit();
                    }}
                    disabled={busy}
                    autoFocus
                  />
                  <Input
                    className="h-8 w-36 text-sm"
                    placeholder={t("goals.vulnPlaceholder")}
                    value={editVuln}
                    onChange={(e) => setEditVuln(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void saveEdit(g);
                      if (e.key === "Escape") cancelEdit();
                    }}
                    disabled={busy}
                  />
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="size-8 shrink-0"
                    disabled={busy || !editText.trim()}
                    aria-label={saveLabel}
                    title={saveLabel}
                    onClick={() => void saveEdit(g)}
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
                    onClick={cancelEdit}
                  >
                    <XIcon className="size-3.5" />
                  </Button>
                </div>
              ) : (
                <div key={g.id} className="flex items-center gap-2 py-2 text-sm">
                  <StatusBadge domain="goal" value={g.state} />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{g.text}</span>
                  {g.vulnclass && (
                    <span className="bg-muted text-muted-foreground shrink-0 rounded-[4px] px-1.5 py-0.5 font-mono text-xs">
                      {g.vulnclass}
                    </span>
                  )}
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="size-8 shrink-0"
                    disabled={busy}
                    aria-label={editLabel}
                    title={editLabel}
                    onClick={() => startEdit(g)}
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
                    onClick={() => void removeGoal(g)}
                  >
                    <Trash2Icon className="text-destructive size-3.5" />
                  </Button>
                </div>
              ),
            )}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{t("goals.empty")}</p>
        )}
      </CardContent>
    </Card>
  );
}

export function TaskConstraintsCard({
  taskId,
  constraints,
  setConstraints,
  reload,
}: {
  taskId: string;
  constraints: TaskConstraint[];
  setConstraints: React.Dispatch<React.SetStateAction<TaskConstraint[]>>;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("taskDetail.overviewTab");
  const [conText, setConText] = React.useState("");
  const [conKind, setConKind] = React.useState<TaskConstraint["kind"]>("deny");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editText, setEditText] = React.useState("");
  const [editKind, setEditKind] = React.useState<TaskConstraint["kind"]>("deny");

  const saveLabel = t.has("action.save") ? t("action.save") : "変更を保存";
  const cancelLabel = t.has("action.cancel") ? t("action.cancel") : "編集をキャンセル";
  const editLabel = t.has("action.edit") ? t("action.edit") : "編集";
  const deleteLabel = t.has("action.delete") ? t("action.delete") : "削除";
  const kindAria = t.has("constraints.kindAria") ? t("constraints.kindAria") : "制約の種類";

  const addConstraint = async () => {
    const text = conText.trim();
    if (!text) return;
    setBusy(true);
    setErr("");
    try {
      await api.addConstraint(taskId, text, conKind);
      setConText("");
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("addFailed"));
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (c: TaskConstraint) => {
    setEditingId(c.id);
    setEditText(c.text);
    setEditKind(c.kind);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
    setEditKind("deny");
  };

  const saveEdit = async (c: TaskConstraint) => {
    const text = editText.trim();
    if (!text) return;
    setBusy(true);
    setErr("");
    try {
      await api.updateConstraint(taskId, c.id, text, editKind);
      cancelEdit();
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const removeConstraint = async (c: TaskConstraint) => {
    setConstraints((prev) => prev.filter((x) => x.id !== c.id));
    try {
      await api.deleteConstraint(taskId, c.id);
    } catch {
      await reload();
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <ShieldAlertIcon className="size-4 text-[var(--tone-amber)]" /> {t("constraints.title")}
          <span className="text-muted-foreground text-xs font-normal tabular-nums">
            {t("constraints.hint", { count: constraints.length })}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={conKind} onValueChange={(v) => setConKind(v as TaskConstraint["kind"])} disabled={busy}>
            <SelectTrigger size="sm" className="h-8 w-24" aria-label={kindAria}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="deny">{t("constraints.deny")}</SelectItem>
                <SelectItem value="allow">{t("constraints.allow")}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
          <Input
            className="h-8 min-w-56 flex-1 text-sm"
            placeholder={t("constraints.addPlaceholder")}
            value={conText}
            onChange={(e) => setConText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void addConstraint();
            }}
            disabled={busy}
          />
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            disabled={busy || !conText.trim()}
            onClick={() => void addConstraint()}
          >
            <PlusIcon className="size-3.5" /> {t("add")}
          </Button>
          {err && <span className="text-xs [overflow-wrap:anywhere] text-[var(--tone-red)]">{err}</span>}
        </div>
        {constraints.length > 0 ? (
          <div className="divide-border border-border divide-y border-t">
            {constraints.map((c) =>
              editingId === c.id ? (
                <div key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                  <Select
                    value={editKind}
                    onValueChange={(v) => setEditKind(v as TaskConstraint["kind"])}
                    disabled={busy}
                  >
                    <SelectTrigger size="sm" className="h-8 w-24" aria-label={kindAria}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="deny">{t("constraints.deny")}</SelectItem>
                        <SelectItem value="allow">{t("constraints.allow")}</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <Input
                    className="h-8 min-w-56 flex-1 text-sm"
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void saveEdit(c);
                      if (e.key === "Escape") cancelEdit();
                    }}
                    disabled={busy}
                    autoFocus
                  />
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="size-8 shrink-0"
                    disabled={busy || !editText.trim()}
                    aria-label={saveLabel}
                    title={saveLabel}
                    onClick={() => void saveEdit(c)}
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
                    onClick={cancelEdit}
                  >
                    <XIcon className="size-3.5" />
                  </Button>
                </div>
              ) : (
                <div key={c.id} className="flex items-center gap-2 py-2 text-sm">
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap",
                      c.kind === "allow" ? toneClasses.green : toneClasses.red,
                    )}
                  >
                    {c.kind === "allow" ? t("constraints.allow") : t("constraints.deny")}
                  </span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{c.text}</span>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="size-8 shrink-0"
                    disabled={busy}
                    aria-label={editLabel}
                    title={editLabel}
                    onClick={() => startEdit(c)}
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
                    onClick={() => void removeConstraint(c)}
                  >
                    <Trash2Icon className="text-destructive size-3.5" />
                  </Button>
                </div>
              ),
            )}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{t("constraints.empty")}</p>
        )}
      </CardContent>
    </Card>
  );
}
