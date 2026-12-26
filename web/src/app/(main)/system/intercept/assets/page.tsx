"use client";

import * as React from "react";

import { AlertCircleIcon, BanIcon, PencilIcon, PlusIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { toneClasses } from "@/lib/status";
import type { AssetInterceptKind, AssetInterceptRule } from "@/lib/types";

type KindGroup = "exact" | "fuzzy" | "cidr";

const KIND_OPTIONS: { value: AssetInterceptKind; group: KindGroup; placeholder: string }[] = [
  { value: "exact_domain", group: "exact", placeholder: "example.gov.cn" },
  { value: "exact_ip", group: "exact", placeholder: "203.0.113.10" },
  { value: "exact_url", group: "exact", placeholder: "https://example.gov.cn/login" },
  { value: "fuzzy_domain", group: "fuzzy", placeholder: ".gov.cn" },
  { value: "fuzzy_ip", group: "fuzzy", placeholder: "203.0.113." },
  { value: "fuzzy_url", group: "fuzzy", placeholder: "/admin" },
  { value: "cidr", group: "cidr", placeholder: "192.168.0.0/16" },
];

const KIND_GROUPS: KindGroup[] = ["exact", "fuzzy", "cidr"];

function kindToneClass(kind: AssetInterceptKind): string {
  if (kind === "cidr") return toneClasses.blue;
  if (kind.startsWith("fuzzy_")) return toneClasses.amber;
  return toneClasses.green;
}

function kindHintKey(kind: AssetInterceptKind): "editor.hintCidr" | "editor.hintFuzzy" | "editor.hintExact" {
  if (kind === "cidr") return "editor.hintCidr";
  if (kind.startsWith("fuzzy_")) return "editor.hintFuzzy";
  return "editor.hintExact";
}

function KindBadge({ kind, label }: { kind: AssetInterceptKind; label: string }) {
  return (
    <Badge variant="outline" className={kindToneClass(kind)}>
      {label}
    </Badge>
  );
}

function Field({
  htmlFor,
  label,
  hint,
  children,
}: {
  htmlFor: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-muted-foreground text-xs font-medium">
        {label}
      </Label>
      {children}
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  );
}

type RuleForm = {
  enabled: boolean;
  kind: AssetInterceptKind;
  pattern: string;
  note: string;
};

const defaultForm = (): RuleForm => ({ enabled: true, kind: "fuzzy_domain", pattern: "", note: "" });

function frontValidate(form: RuleForm): "contentRequired" | "cidrInvalid" | null {
  const p = form.pattern.trim();
  if (!p) return "contentRequired";
  if (form.kind === "cidr" && !/^[0-9a-fA-F:.]+\/\d{1,3}$/.test(p)) {
    return "cidrInvalid";
  }
  return null;
}

export default function AssetInterceptPage() {
  const t = useTranslations("assetInterceptPage");
  const tr = useTranslations("assetInterceptRules");
  const [rules, setRules] = React.useState<AssetInterceptRule[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<AssetInterceptRule | null>(null);
  const [form, setForm] = React.useState<RuleForm>(defaultForm());
  const [saving, setSaving] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<AssetInterceptRule | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      setRules(await api.assetInterceptRules());
    } catch (e) {
      setLoadError((e as Error).message);
      toast.error(t("toast.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  React.useEffect(() => {
    void load();
  }, [load]);

  function set(patch: Partial<RuleForm>) {
    setForm((f) => ({ ...f, ...patch }));
  }

  function openNew() {
    setEditing(null);
    setForm(defaultForm());
    setOpen(true);
  }

  function openEdit(rule: AssetInterceptRule) {
    setEditing(rule);
    setForm({ enabled: rule.enabled, kind: rule.kind, pattern: rule.pattern, note: rule.note });
    setOpen(true);
  }

  async function handleSave() {
    const err = frontValidate(form);
    if (err) {
      toast.error(t(`toast.${err}`));
      return;
    }
    const payload = { ...form, pattern: form.pattern.trim() };
    setSaving(true);
    try {
      if (editing) {
        await api.updateAssetInterceptRule(editing.id, payload);
        toast.success(t("toast.ruleUpdated"));
      } else {
        await api.createAssetInterceptRule(payload);
        toast.success(t("toast.ruleCreated"));
      }
      setOpen(false);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.deleteAssetInterceptRule(deleteTarget.id);
      toast.success(t("toast.ruleDeleted"));
      setDeleteTarget(null);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  async function handleToggle(rule: AssetInterceptRule) {
    try {
      await api.toggleAssetInterceptRule(rule.id, !rule.enabled);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const placeholder = KIND_OPTIONS.find((o) => o.value === form.kind)?.placeholder ?? "";

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="flex items-start gap-2.5">
        <BanIcon className="mt-1 h-5 w-5 shrink-0" />
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground mt-0.5 text-sm">{t("subtitle")}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-xs">{t("intro")}</p>
        <Button onClick={openNew} size="sm" className="w-fit shrink-0">
          <PlusIcon className="h-4 w-4" />
          {t("add")}
        </Button>
      </div>

      {loadError ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span>{loadError}</span>
            <Button size="sm" variant="outline" className="w-fit shrink-0" onClick={() => void load()}>
              <RefreshCwIcon className="h-3.5 w-3.5" />
              {t("retry")}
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
                <BanIcon className="text-muted-foreground/40 h-8 w-8" />
                <p className="text-muted-foreground text-sm">{t("empty")}</p>
                <Button size="sm" variant="outline" onClick={openNew}>
                  <PlusIcon className="h-4 w-4" />
                  {t("addFirst")}
                </Button>
              </div>
            )}
            {!loading && rules.length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-[140px]">{t("colType")}</TableHead>
                    <TableHead>{t("colPattern")}</TableHead>
                    <TableHead>{t("colNote")}</TableHead>
                    <TableHead className="w-[64px] text-center">{t("colEnabled")}</TableHead>
                    <TableHead className="w-[80px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rules.map((rule) => (
                    <TableRow key={rule.id} className={!rule.enabled ? "opacity-45" : ""}>
                      <TableCell>
                        <KindBadge kind={rule.kind} label={tr(`kind.${rule.kind}`)} />
                      </TableCell>
                      <TableCell className="max-w-[280px]">
                        <code className="bg-muted block truncate rounded px-1.5 py-0.5 font-mono text-xs">
                          {rule.pattern}
                        </code>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        <div className="flex items-center gap-1.5">
                          {rule.builtin && (
                            <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-[10px]">
                              {t("builtin")}
                            </Badge>
                          )}
                          <span className="truncate">{rule.note}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <Switch
                          id={`asset-rule-toggle-${rule.id}`}
                          checked={rule.enabled}
                          aria-label={t("toggleAria", { pattern: rule.pattern })}
                          onCheckedChange={() => void handleToggle(rule)}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-0.5">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            aria-label={t("editAria", { pattern: rule.pattern })}
                            onClick={() => openEdit(rule)}
                          >
                            <PencilIcon className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-destructive hover:text-destructive h-7 w-7"
                            aria-label={t("deleteAria", { pattern: rule.pattern })}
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

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle>{editing ? t("editor.editTitle") : t("editor.newTitle")}</SheetTitle>
            <SheetDescription className="text-xs">{t("editor.desc")}</SheetDescription>
          </SheetHeader>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
            <Field htmlFor="asset-rule-kind" label={t("editor.matchType")}>
              <Select value={form.kind} onValueChange={(v) => set({ kind: v as AssetInterceptKind })}>
                <SelectTrigger id="asset-rule-kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KIND_GROUPS.map((g) => (
                    <React.Fragment key={g}>
                      <div className="text-muted-foreground px-2 py-1 text-xs font-semibold">{t(`group.${g}`)}</div>
                      {KIND_OPTIONS.filter((o) => o.group === g).map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {tr(`kind.${o.value}`)}
                        </SelectItem>
                      ))}
                    </React.Fragment>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field htmlFor="asset-rule-pattern" label={t("editor.matchContent")} hint={t(kindHintKey(form.kind))}>
              <Input
                id="asset-rule-pattern"
                className="font-mono"
                placeholder={placeholder}
                value={form.pattern}
                onChange={(e) => set({ pattern: e.target.value })}
              />
            </Field>

            <Field htmlFor="asset-rule-note" label={t("editor.note")}>
              <Textarea
                id="asset-rule-note"
                placeholder={t("editor.notePlaceholder")}
                value={form.note}
                onChange={(e) => set({ note: e.target.value })}
                rows={2}
                className="resize-none"
              />
            </Field>

            <Separator />

            <div className="flex items-center gap-3">
              <Switch id="asset-rule-enabled" checked={form.enabled} onCheckedChange={(v) => set({ enabled: v })} />
              <Label htmlFor="asset-rule-enabled" className="cursor-pointer">
                {t("editor.enableRule")}
              </Label>
            </div>
          </div>

          <SheetFooter className="flex-row justify-end gap-2 border-t px-5 py-4">
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("editor.cancel")}
            </Button>
            <Button onClick={() => void handleSave()} disabled={saving}>
              {saving ? t("editor.saving") : t("editor.save")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && !deleting && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget ? t("deleteConfirm", { pattern: deleteTarget.pattern }) : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("editor.cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={deleting} onClick={() => void confirmDelete()}>
              {t("deleteAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
