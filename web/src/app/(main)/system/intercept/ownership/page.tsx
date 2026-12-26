"use client";

import * as React from "react";

import { AlertCircleIcon, BadgeCheckIcon, PlusIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { CopyButton } from "@/components/copy-button";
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
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DATE_LOCALE } from "@/i18n/config";
import { api } from "@/lib/api";
import { toneClasses } from "@/lib/status";
import type { TargetOwnership } from "@/lib/types";

// The server decides; this only mirrors its 90-day validity (db.OwnershipValidity) for display.
const VALIDITY_MS = 90 * 24 * 60 * 60 * 1000;

type Status = { key: "verified" | "expired" | "unverified"; until?: Date };

function statusOf(o: TargetOwnership, now: number | null): Status {
  if (!o.verified_at) return { key: "unverified" };
  const until = new Date(new Date(o.verified_at).getTime() + VALIDITY_MS);
  if (now === null) return { key: "verified", until };
  return until.getTime() > now ? { key: "verified", until } : { key: "expired", until };
}

const STATUS_TONE: Record<Status["key"], string> = {
  verified: toneClasses.green,
  expired: toneClasses.amber,
  unverified: toneClasses.neutral,
};

function StatusBadge({ status, label }: { status: Status; label: string }) {
  return (
    <Badge variant="outline" className={STATUS_TONE[status.key]}>
      {label}
    </Badge>
  );
}

function Challenge({ o }: { o: TargetOwnership }) {
  const t = useTranslations("targetOwnershipPage");
  const rows: [string, string][] =
    o.method === "dns"
      ? [
          [t("challenge.dnsName"), o.challenge.dns_name ?? ""],
          [t("challenge.dnsValue"), o.challenge.dns_value ?? ""],
        ]
      : [
          [t("challenge.url"), o.challenge.url ?? ""],
          [t("challenge.body"), o.token],
        ];
  return (
    <div className="space-y-1">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-center gap-1.5">
          <span className="text-muted-foreground w-24 shrink-0 text-xs">{label}</span>
          <code
            className="bg-muted min-w-0 flex-1 truncate rounded px-1.5 py-0.5 font-mono text-xs [overflow-wrap:anywhere]"
            title={value}
          >
            {value}
          </code>
          <CopyButton text={value} variant="ghost" className="h-6 shrink-0 px-1.5" />
        </div>
      ))}
    </div>
  );
}

type Form = { kind: TargetOwnership["kind"]; value: string; method: TargetOwnership["method"] };

const defaultForm = (): Form => ({ kind: "domain", value: "", method: "dns" });

export default function TargetOwnershipPage() {
  const t = useTranslations("targetOwnershipPage");
  const [items, setItems] = React.useState<TargetOwnership[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [now, setNow] = React.useState<number | null>(null);
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState<Form>(defaultForm());
  const [busy, setBusy] = React.useState<number | "create" | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<TargetOwnership | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await api.targetOwnerships();
      setItems(data);
      setNow(Date.now());
    } catch (e) {
      setLoadError((e as Error).message);
      toast.error(t("toast.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  React.useEffect(() => {
    setNow(Date.now());
    void load();
  }, [load]);

  function setKind(kind: Form["kind"]) {
    // An IP can only be proven by a file on its web server.
    setForm((f) => ({ ...f, kind, method: kind === "ip" ? "http" : f.method }));
  }

  async function handleCreate() {
    if (!form.value.trim()) {
      toast.error(t("toast.valueRequired"));
      return;
    }
    setBusy("create");
    try {
      await api.createTargetOwnership({ ...form, value: form.value.trim() });
      toast.success(t("toast.created"));
      setOpen(false);
      setForm(defaultForm());
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function handleVerify(o: TargetOwnership) {
    setBusy(o.id);
    try {
      await api.verifyTargetOwnership(o.id);
      toast.success(t("toast.verified", { value: o.value }));
    } catch {
      toast.error(t("toast.verifyFailed", { value: o.value }));
    } finally {
      setBusy(null);
      await load(); // the server records the outcome either way
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.deleteTargetOwnership(deleteTarget.id);
      toast.success(t("toast.deleted"));
      setDeleteTarget(null);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="flex items-start gap-2.5">
        <BadgeCheckIcon className="mt-1 h-5 w-5 shrink-0" />
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground mt-0.5 text-sm">{t("subtitle")}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-xs">{t("intro")}</p>
        <Button onClick={() => setOpen(true)} size="sm" className="w-fit shrink-0">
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
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            )}
            {!loading && items.length === 0 && (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                <BadgeCheckIcon className="text-muted-foreground/40 h-8 w-8" />
                <p className="text-muted-foreground text-sm">{t("empty")}</p>
              </div>
            )}
            {!loading && items.length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>{t("colTarget")}</TableHead>
                    <TableHead className="w-[240px]">{t("colStatus")}</TableHead>
                    <TableHead>{t("colChallenge")}</TableHead>
                    <TableHead className="w-[150px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((o) => {
                    const status = statusOf(o, now);
                    const untilLabel = status.until ? status.until.toLocaleDateString(DATE_LOCALE) : "";
                    return (
                      <TableRow key={o.id}>
                        <TableCell className="align-top">
                          <code className="font-mono text-sm [overflow-wrap:anywhere]">{o.value}</code>
                          <p className="text-muted-foreground mt-1 text-xs">
                            {t(`method.${o.method}`)}
                            {o.method === "dns" ? ` · ${t("coversSubdomains")}` : ` · ${t("coversHostOnly")}`}
                          </p>
                        </TableCell>
                        <TableCell className="w-[240px] max-w-[240px] align-top whitespace-normal">
                          <StatusBadge status={status} label={t(`status.${status.key}`, { until: untilLabel })} />
                          {o.last_error && status.key !== "verified" ? (
                            <p className="text-destructive mt-1 text-xs [overflow-wrap:anywhere]">{o.last_error}</p>
                          ) : null}
                        </TableCell>
                        <TableCell className="max-w-[420px] align-top whitespace-normal">
                          <Challenge o={o} />
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy === o.id}
                              onClick={() => void handleVerify(o)}
                            >
                              <RefreshCwIcon className={`h-3.5 w-3.5 ${busy === o.id ? "animate-spin" : ""}`} />
                              {t("verify")}
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-destructive hover:text-destructive h-7 w-7"
                              aria-label={t("deleteAria", { value: o.value })}
                              onClick={() => setDeleteTarget(o)}
                            >
                              <Trash2Icon className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle>{t("editor.title")}</SheetTitle>
            <SheetDescription className="text-xs">{t("editor.desc")}</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
            <div className="space-y-1.5">
              <Label htmlFor="ownership-kind">{t("editor.kind")}</Label>
              <Select value={form.kind} onValueChange={(v) => setKind(v as Form["kind"])}>
                <SelectTrigger id="ownership-kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="domain">{t("kind.domain")}</SelectItem>
                  <SelectItem value="ip">{t("kind.ip")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ownership-value">{t("editor.value")}</Label>
              <Input
                id="ownership-value"
                className="font-mono"
                placeholder={form.kind === "ip" ? "203.0.113.10" : "example.com"}
                value={form.value}
                onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
              />
              <p className="text-muted-foreground text-xs">{t("editor.valueHint")}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ownership-method">{t("editor.method")}</Label>
              <Select
                value={form.method}
                disabled={form.kind === "ip"}
                onValueChange={(v) => setForm((f) => ({ ...f, method: v as Form["method"] }))}
              >
                <SelectTrigger id="ownership-method">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="dns">{t("method.dns")}</SelectItem>
                  <SelectItem value="http">{t("method.http")}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-muted-foreground text-xs">
                {form.method === "dns" ? t("editor.hintDns") : t("editor.hintHttp")}
              </p>
            </div>
          </div>
          <SheetFooter className="flex-row justify-end gap-2 border-t px-5 py-4">
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("editor.cancel")}
            </Button>
            <Button onClick={() => void handleCreate()} disabled={busy === "create"}>
              {busy === "create" ? t("editor.creating") : t("editor.create")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && !deleting && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget ? t("deleteConfirm", { value: deleteTarget.value }) : ""}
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
