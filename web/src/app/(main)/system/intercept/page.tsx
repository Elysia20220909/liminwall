"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import {
  AlertCircleIcon,
  ListFilterIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  ShieldAlertIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { toneClasses } from "@/lib/status";
import type { InterceptAction, InterceptRule } from "@/lib/types";
import { cn } from "@/lib/utils";

import { JudgeCard } from "./_components/judge-card";
import { RuleEditorSheet } from "./_components/rule-editor-sheet";
import { ScopeDialog } from "./_components/scope-dialog";

type InterceptTab = "rules" | "judge";

function ActionBadge({ action, label }: { action: InterceptAction; label: string }) {
  if (action === "allow") return <Badge variant="secondary">{label}</Badge>;
  if (action === "deny") return <Badge variant="destructive">{label}</Badge>;
  return (
    <Badge variant="outline" className={toneClasses.amber}>
      {label}
    </Badge>
  );
}

function InterceptPageSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="space-y-1.5">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-12 w-full rounded-lg" />
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  );
}

function InterceptPageContent() {
  const t = useTranslations("interceptPage");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const tab: InterceptTab = searchParams.get("tab") === "judge" ? "judge" : "rules";

  const [rules, setRules] = React.useState<InterceptRule[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<InterceptRule | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<InterceptRule | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [scopeOpen, setScopeOpen] = React.useState(false);
  const [scopeTools, setScopeTools] = React.useState<string[]>([]);

  const handleTabChange = React.useCallback(
    (value: string) => {
      const nextTab: InterceptTab = value === "judge" ? "judge" : "rules";
      const params = new URLSearchParams(searchParams.toString());
      if (nextTab === "rules") params.delete("tab");
      else params.set("tab", nextTab);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const loadScope = React.useCallback(async () => {
    try {
      const cfg = await api.interceptGetToolConfig();
      setScopeTools(cfg.enabled_tools);
    } catch {
      // 範囲情報バーの取得失敗はルール一覧を妨げない
    }
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const r = await api.interceptRules();
      setRules(r);
    } catch (e) {
      const msg = (e as Error).message;
      setLoadError(msg);
      toast.error(t("toast.loadRulesFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  React.useEffect(() => {
    void load();
    void loadScope();
  }, [load, loadScope]);

  function openNew() {
    setEditing(null);
    setEditorOpen(true);
  }

  function openEdit(rule: InterceptRule) {
    setEditing(rule);
    setEditorOpen(true);
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.deleteInterceptRule(deleteTarget.id);
      toast.success(t("toast.ruleDeleted"));
      setDeleteTarget(null);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  async function handleToggle(rule: InterceptRule) {
    try {
      await api.toggleInterceptRule(rule.id, !rule.enabled);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="flex items-start gap-2.5">
        <ShieldAlertIcon className="mt-1 h-5 w-5 shrink-0" />
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground mt-0.5 text-sm">{t("subtitle")}</p>
        </div>
      </div>

      {/* インターセプト範囲の情報バー（ルール照合とモデルフォールバック共用） */}
      <div
        className={cn(
          "flex flex-col gap-3 rounded-lg border px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between",
          scopeTools.length === 0
            ? "border-input bg-card border-l-2 border-l-[var(--tone-amber)]"
            : "border-border bg-card",
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <ListFilterIcon className="text-muted-foreground h-4 w-4 shrink-0" />
          <span className="shrink-0 font-medium">{t("scope.label")}</span>
          {scopeTools.length === 0 ? (
            <span className="text-[var(--tone-amber)]">{t("scope.empty")}</span>
          ) : (
            <>
              <Badge variant="secondary" className="shrink-0 tabular-nums">
                {t("scope.toolCount", { count: scopeTools.length })}
              </Badge>
              <span className="text-muted-foreground min-w-0 truncate" title={scopeTools.join(" · ")}>
                {scopeTools.join(" · ")}
              </span>
            </>
          )}
        </div>
        <Button variant="outline" size="sm" className="w-fit shrink-0" onClick={() => setScopeOpen(true)}>
          <ListFilterIcon className="h-4 w-4" />
          {t("scope.adjust")}
        </Button>
      </div>

      <Tabs value={tab} onValueChange={handleTabChange} className="flex-1">
        <TabsList>
          <TabsTrigger value="rules">{t("tab.rules")}</TabsTrigger>
          <TabsTrigger value="judge">{t("tab.model")}</TabsTrigger>
        </TabsList>

        <TabsContent value="rules" className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground text-xs">{t("rules.priorityHint")}</p>
            <Button onClick={openNew} size="sm" className="w-fit shrink-0">
              <PlusIcon className="h-4 w-4" />
              {t("rules.add")}
            </Button>
          </div>

          {loadError ? (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>{t("rules.loadErrorTitle")}</AlertTitle>
              <AlertDescription className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span>{loadError}</span>
                <Button size="sm" variant="outline" className="w-fit shrink-0" onClick={() => void load()}>
                  <RefreshCwIcon className="h-3.5 w-3.5" />
                  {t("rules.retry")}
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <Card>
              <CardContent className="p-0">
                {loading && (
                  <div className="space-y-3 p-4">
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                )}
                {!loading && rules.length === 0 && (
                  <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                    <ShieldAlertIcon className="text-muted-foreground/40 h-8 w-8" />
                    <p className="text-muted-foreground text-sm">{t("rules.empty")}</p>
                    <Button size="sm" variant="outline" onClick={openNew}>
                      <PlusIcon className="h-4 w-4" />
                      {t("rules.addFirst")}
                    </Button>
                  </div>
                )}
                {!loading && rules.length > 0 && (
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-[72px]">{t("rules.colPriority")}</TableHead>
                        <TableHead>{t("rules.colName")}</TableHead>
                        <TableHead className="w-[90px]">{t("rules.colTarget")}</TableHead>
                        <TableHead className="w-[80px]">{t("rules.colType")}</TableHead>
                        <TableHead>{t("rules.colPattern")}</TableHead>
                        <TableHead className="w-[100px]">{t("rules.colAction")}</TableHead>
                        <TableHead className="w-[64px] text-center">{t("rules.colEnabled")}</TableHead>
                        <TableHead className="w-[80px]" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rules.map((rule) => (
                        <TableRow key={rule.id} className={!rule.enabled ? "opacity-45" : ""}>
                          <TableCell>
                            <span className="font-mono text-xs tabular-nums">{rule.priority}</span>
                          </TableCell>
                          <TableCell className="text-sm font-medium">{rule.name}</TableCell>
                          <TableCell>
                            <span className="text-muted-foreground text-xs">
                              {rule.match_target === "tool_name" ? t("target.tool_name") : t("target.tool_input")}
                            </span>
                          </TableCell>
                          <TableCell>
                            <span className="text-muted-foreground text-xs">
                              {rule.match_type === "regex" ? t("matchType.regex") : t("matchType.string")}
                            </span>
                          </TableCell>
                          <TableCell className="max-w-[220px]">
                            <code className="bg-muted block truncate rounded px-1.5 py-0.5 font-mono text-xs">
                              {rule.pattern}
                            </code>
                          </TableCell>
                          <TableCell>
                            <ActionBadge action={rule.action} label={t(`action.${rule.action}`)} />
                          </TableCell>
                          <TableCell className="text-center">
                            <Switch
                              id={`rule-toggle-${rule.id}`}
                              checked={rule.enabled}
                              aria-label={t("rules.toggleAria", { name: rule.name })}
                              onCheckedChange={() => void handleToggle(rule)}
                            />
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-0.5">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7"
                                aria-label={t("rules.editAria", { name: rule.name })}
                                onClick={() => openEdit(rule)}
                              >
                                <PencilIcon className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="text-destructive hover:text-destructive h-7 w-7"
                                aria-label={t("rules.deleteAria", { name: rule.name })}
                                onClick={() => setDeleteTarget(rule)}
                              >
                                <Trash2Icon className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="judge" className="mt-4">
          <JudgeCard />
        </TabsContent>
      </Tabs>

      <RuleEditorSheet open={editorOpen} onOpenChange={setEditorOpen} editing={editing} onSaved={() => void load()} />

      <ScopeDialog open={scopeOpen} onOpenChange={setScopeOpen} onSaved={(next) => setScopeTools(next)} />

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && !deleting && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("rules.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget ? t("rules.deleteDesc", { name: deleteTarget.name }) : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("editor.cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={deleting} onClick={() => void confirmDelete()}>
              {t("rules.deleteConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function InterceptPage() {
  return (
    <React.Suspense fallback={<InterceptPageSkeleton />}>
      <InterceptPageContent />
    </React.Suspense>
  );
}
