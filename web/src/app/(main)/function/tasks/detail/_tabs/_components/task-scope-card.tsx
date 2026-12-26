"use client";

import * as React from "react";

import { PlusIcon, ShieldCheckIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import type { TaskScopeRow } from "@/lib/types";

import { scopeValue } from "./task-overview-cards";

const SCOPE_KINDS: TaskScopeRow["kind"][] = ["root_domain", "subdomain", "ip", "cidr", "icp", "keyword", "company"];

function scopePlaceholderKey(kind: TaskScopeRow["kind"]): string {
  if (kind === "company") return "scope.placeholder.company";
  if (kind === "ip" || kind === "cidr") return "scope.placeholder.ipCidr";
  if (kind === "icp") return "scope.placeholder.icp";
  if (kind === "keyword") return "scope.placeholder.keyword";
  return "scope.placeholder.domain";
}

export function TaskScopeCard({
  taskId,
  scope,
  setScope,
  reload,
}: {
  taskId: string;
  scope: TaskScopeRow[];
  setScope: React.Dispatch<React.SetStateAction<TaskScopeRow[]>>;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("taskDetail.overviewTab");
  const [scopeKind, setScopeKind] = React.useState<TaskScopeRow["kind"]>("root_domain");
  const [scopeValueInput, setScopeValueInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");

  const deleteLabel = t.has("action.delete") ? t("action.delete") : "削除";
  const kindAria = t.has("scope.kindAria") ? t("scope.kindAria") : "テスト範囲の種類";

  const addScope = async () => {
    const value = scopeValueInput.trim();
    if (!value) return;
    setBusy(true);
    setErr("");
    try {
      await api.addTaskScope(taskId, scopeKind, value);
      setScopeValueInput("");
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("addFailed"));
    } finally {
      setBusy(false);
    }
  };

  const removeScope = async (row: TaskScopeRow) => {
    setScope((prev) => prev.filter((s) => s.id !== row.id));
    try {
      await api.deleteTaskScope(taskId, row.id);
    } catch {
      await reload();
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <ShieldCheckIcon className="text-muted-foreground size-4" /> {t("scope.title")}
          <span className="text-muted-foreground text-xs font-normal tabular-nums">
            {t("scope.hint", { count: scope.length })}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={scopeKind} onValueChange={(v) => setScopeKind(v as TaskScopeRow["kind"])} disabled={busy}>
            <SelectTrigger size="sm" className="h-8 w-36" aria-label={kindAria}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {SCOPE_KINDS.map((kind) => (
                  <SelectItem key={kind} value={kind}>
                    {t(`scope.kind.${kind}`)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Input
            className="h-8 w-56 text-sm"
            placeholder={t(scopePlaceholderKey(scopeKind))}
            value={scopeValueInput}
            onChange={(e) => setScopeValueInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void addScope();
            }}
            disabled={busy}
          />
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            disabled={busy || !scopeValueInput.trim()}
            onClick={() => void addScope()}
          >
            <PlusIcon className="size-3.5" /> {t("add")}
          </Button>
          {err && <span className="text-xs [overflow-wrap:anywhere] text-[var(--tone-red)]">{err}</span>}
        </div>
        {scope.length > 0 ? (
          <div className="divide-border border-border divide-y border-t">
            {scope.map((row) => (
              <div key={row.id} className="flex items-center gap-2 py-2 text-sm">
                <span className="bg-muted text-muted-foreground shrink-0 rounded-[4px] px-1.5 py-0.5 text-xs">
                  {t(`scope.kind.${row.kind}`)}
                </span>
                <span className="min-w-0 flex-1 truncate font-mono text-xs">
                  {scopeValue(row, (id) => t("scope.companyFallback", { id }))}
                </span>
                <span className="text-muted-foreground shrink-0 text-xs">{t(`scope.source.${row.source}`)}</span>
                {row.task_id.toString() === taskId ? (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="size-8 shrink-0"
                    aria-label={deleteLabel}
                    title={deleteLabel}
                    onClick={() => void removeScope(row)}
                  >
                    <Trash2Icon className="text-destructive size-3.5" />
                  </Button>
                ) : (
                  <span className="text-muted-foreground shrink-0 text-xs">{t("scope.inherited")}</span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{t("scope.empty")}</p>
        )}
      </CardContent>
    </Card>
  );
}
