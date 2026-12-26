"use client";

import * as React from "react";

import {
  AlertCircleIcon,
  BuildingIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GlobeIcon,
  LayoutTemplateIcon,
  LinkIcon,
  type LucideIcon,
  NetworkIcon,
  SmartphoneIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { ScopeTextEditor } from "@/components/scope-text-editor";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { parseCompanyScopeText } from "@/lib/company-scope";
import { toneClasses } from "@/lib/status";
import type { Asset, Company, CompanyScopeRule } from "@/lib/types";
import { cn } from "@/lib/utils";

export const METHOD_COLOR: Record<string, string> = {
  GET: toneClasses.green,
  POST: toneClasses.blue,
  PUT: toneClasses.amber,
  PATCH: toneClasses.amber,
  DELETE: toneClasses.red,
  HEAD: toneClasses.violet,
  OPTIONS: toneClasses.slate,
};

export function MethodBadge({ method }: { method: string }) {
  const m = method.toUpperCase();
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none whitespace-nowrap",
        METHOD_COLOR[m] ?? toneClasses.neutral,
      )}
    >
      {m || "—"}
    </span>
  );
}

export function statusTone(code: number) {
  if (code >= 500) return "text-[var(--tone-red)]";
  if (code >= 400) return "text-[var(--tone-amber)]";
  if (code >= 300) return "text-[var(--tone-blue)]";
  if (code >= 200) return "text-[var(--tone-green)]";
  return "text-muted-foreground";
}

export const PAGE_SIZES = [25, 50, 100, 200];

export const TABS: { key: string; labelKey: string; icon: LucideIcon }[] = [
  { key: "company", labelKey: "company", icon: BuildingIcon },
  { key: "root_domain", labelKey: "rootDomain", icon: GlobeIcon },
  { key: "ip", labelKey: "ip", icon: NetworkIcon },
  { key: "subdomain", labelKey: "subdomain", icon: GlobeIcon },
  { key: "app", labelKey: "app", icon: SmartphoneIcon },
  { key: "service", labelKey: "service", icon: LayoutTemplateIcon },
  { key: "endpoint", labelKey: "endpoint", icon: LinkIcon },
];

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

const SKELETON_ROWS = ["s0", "s1", "s2", "s3", "s4", "s5"] as const;
const COMPANY_SKELETON_ROWS = ["c0", "c1", "c2", "c3", "c4"] as const;

function selectionCheckState(allSelected: boolean, someSelected: boolean): boolean | "indeterminate" {
  if (allSelected) return true;
  if (someSelected) return "indeterminate";
  return false;
}

export function AssetCard({
  cols,
  loaded,
  loading = false,
  error,
  onRetry,
  total,
  page,
  size,
  onSize,
  onPage,
  rows: dataRows,
  selected,
  onToggleAll,
  children,
}: {
  cols: string[];
  loaded: boolean;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  total: number;
  page: number;
  size: number;
  onSize: React.Dispatch<React.SetStateAction<number>>;
  onPage: React.Dispatch<React.SetStateAction<number>>;
  rows?: Asset[];
  selected?: Set<number>;
  onToggleAll?: (ids: number[]) => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("assets");
  const tp = useTranslations("pagination");
  const childRows = React.Children.toArray(children);
  const pageCount = Math.max(1, Math.ceil(total / size));
  const start = total === 0 ? 0 : page * size + 1;
  const end = page * size + childRows.length;

  const pageIds = dataRows?.map((r) => r.id) ?? [];
  const allSelected = pageIds.length > 0 && selected != null && pageIds.every((id) => selected.has(id));
  const someSelected = selected != null && pageIds.some((id) => selected.has(id));
  const selectAllState = selectionCheckState(allSelected, someSelected);
  const showSkeleton = (!loaded || loading) && childRows.length === 0 && !error;

  let bodyContent: React.ReactNode;
  if (childRows.length > 0) {
    bodyContent = childRows;
  } else if (showSkeleton) {
    bodyContent = SKELETON_ROWS.map((rowKey) => (
      <TableRow key={rowKey} aria-hidden="true">
        {cols.map((col, colIdx) => {
          const isNarrow = col === "" && (colIdx === 0 || colIdx === cols.length - 1);
          return (
            <TableCell key={`${rowKey}-${col || colIdx}`} className={isNarrow ? "w-8" : undefined}>
              <Skeleton className={isNarrow ? "size-4" : "h-4 w-full max-w-[12rem]"} />
            </TableCell>
          );
        })}
      </TableRow>
    ));
  } else if (error) {
    bodyContent = (
      <TableRow>
        <TableCell colSpan={cols.length} className="p-4">
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>{t("loadFailed")}</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{error}</span>
              {onRetry && (
                <Button variant="outline" size="sm" onClick={onRetry}>
                  {t("retry")}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        </TableCell>
      </TableRow>
    );
  } else {
    bodyContent = (
      <TableRow>
        <TableCell colSpan={cols.length} className="py-12 text-center text-sm text-muted-foreground">
          {t("emptyData")}
        </TableCell>
      </TableRow>
    );
  }

  return (
    <Card className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[8px] py-0">
      <div className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable]">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-card">
            <TableRow>
              {cols.map((c, i) =>
                c === "" && i === 0 && onToggleAll ? (
                  <TableHead key="col-select" className="w-8 pr-0">
                    <Checkbox
                      checked={selectAllState}
                      onCheckedChange={() => onToggleAll(pageIds)}
                      aria-label={t("selectAllAria")}
                      disabled={pageIds.length === 0}
                    />
                  </TableHead>
                ) : (
                  <TableHead key={c || `col-${i}`}>{c}</TableHead>
                ),
              )}
            </TableRow>
          </TableHeader>
          <TableBody>{bodyContent}</TableBody>
        </Table>
      </div>
      {total > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t px-3 py-1.5 text-xs text-muted-foreground">
          <Select value={String(size)} onValueChange={(v) => onSize(Number(v))}>
            <SelectTrigger size="sm" className="h-7 w-24" aria-label={tp("perPage")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {PAGE_SIZES.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                    {tp("perPage")}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <span className="tabular-nums">
            {start}–{end} / {total}
          </span>
          {pageCount > 1 && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                className="size-7"
                disabled={page <= 0}
                onClick={() => onPage((p) => Math.max(0, p - 1))}
                aria-label={tp("prev")}
              >
                <ChevronLeftIcon />
              </Button>
              <span className="tabular-nums">
                {page + 1} / {pageCount}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="size-7"
                disabled={page + 1 >= pageCount}
                onClick={() => onPage((p) => Math.min(pageCount - 1, p + 1))}
                aria-label={tp("next")}
              >
                <ChevronRightIcon />
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export function Chips({ items, mono }: { items: string[]; mono?: boolean }) {
  const clean = items.filter(Boolean);
  if (clean.length === 0) return <span className="text-xs text-muted-foreground">—</span>;
  const seen = new Map<string, number>();
  return (
    <div className="flex flex-wrap gap-1">
      {clean.map((s) => {
        const count = (seen.get(s) ?? 0) + 1;
        seen.set(s, count);
        return (
          <Badge
            key={`${s}#${count}`}
            variant="outline"
            className={cn("max-w-full text-[10px] whitespace-normal [overflow-wrap:anywhere]", mono && "font-mono")}
          >
            {s}
          </Badge>
        );
      })}
    </div>
  );
}

export function CompanyTabPanel({
  companies,
  loaded,
  loading,
  error,
  onRetry,
  onSaved,
  onDelete,
}: {
  companies: Company[];
  loaded: boolean;
  loading: boolean;
  error: string;
  onRetry: () => void;
  onSaved: () => void;
  onDelete: (company: Company) => void;
}) {
  const t = useTranslations("assets");

  let body: React.ReactNode;
  if (!loaded && loading) {
    body = COMPANY_SKELETON_ROWS.map((rowKey) => (
      <TableRow key={rowKey} aria-hidden="true">
        <TableCell>
          <Skeleton className="h-4 w-36" />
        </TableCell>
        <TableCell className="text-right">
          <Skeleton className="ml-auto h-4 w-10" />
        </TableCell>
        <TableCell>
          <Skeleton className="h-4 w-48" />
        </TableCell>
        <TableCell className="text-right">
          <Skeleton className="ml-auto h-6 w-24" />
        </TableCell>
      </TableRow>
    ));
  } else if (error && companies.length === 0) {
    body = (
      <TableRow>
        <TableCell colSpan={4} className="p-4">
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>{t("companiesLoadFailed")}</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{error}</span>
              <Button variant="outline" size="sm" onClick={onRetry}>
                {t("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        </TableCell>
      </TableRow>
    );
  } else if (companies.length === 0) {
    body = (
      <TableRow>
        <TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
          {t("companyEmpty")}
        </TableCell>
      </TableRow>
    );
  } else {
    body = companies.map((c) => (
      <TableRow key={c.id}>
        <TableCell>
          <div className="flex min-w-0 items-center gap-2">
            <CompanyAvatar name={c.name} logo={c.logo} />
            <span className="font-medium [overflow-wrap:anywhere]">{c.name}</span>
          </div>
        </TableCell>
        <TableCell className="text-right text-sm tabular-nums">{c.asset_count}</TableCell>
        <TableCell>
          {c.scope?.length ? (
            <div className="flex flex-wrap gap-1">
              {c.scope.map((s) => (
                <Badge
                  key={`${s.kind}-${s.raw}`}
                  variant="secondary"
                  className="max-w-full font-mono text-[11px] whitespace-normal [overflow-wrap:anywhere]"
                >
                  {s.raw}
                </Badge>
              ))}
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">{t("noScope")}</span>
          )}
        </TableCell>
        <TableCell className="text-right">
          <div className="flex items-center justify-end gap-1.5">
            <EditScopeDialog company={c} onSaved={onSaved} />
            <AppendScopeDialog company={c} onSaved={onSaved} />
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground hover:text-destructive"
              onClick={() => onDelete(c)}
              aria-label={t("deleteCompanyAria", { name: c.name })}
            >
              <Trash2Icon className="size-3.5" />
            </Button>
          </div>
        </TableCell>
      </TableRow>
    ));
  }

  return (
    <>
      {error && companies.length > 0 && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>{t("companiesLoadFailed")}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{error}</span>
            <Button variant="outline" size="sm" onClick={onRetry}>
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[8px] py-0">
        <div className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable]">
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead>{t("companyTable.name")}</TableHead>
                <TableHead className="w-24 text-right">{t("companyTable.count")}</TableHead>
                <TableHead>{t("companyTable.scope")}</TableHead>
                <TableHead className="w-36 text-right">{t("companyTable.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>{body}</TableBody>
          </Table>
        </div>
      </Card>
    </>
  );
}

export function CompanyAvatar({ name, logo }: { name: string; logo?: string }) {
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  return (
    <Avatar className="size-7 shrink-0">
      {logo ? <AvatarImage src={logo} alt={name} /> : null}
      <AvatarFallback className="text-xs">{initial}</AvatarFallback>
    </Avatar>
  );
}

// バックエンドが返す warnings は既存データの問題を指し（今回送った行が間違っているわけではない）、保存自体はすでに
// 成功している。ユーザーが具体的な資産を自分で扱う必要があるので、タイトルを眺めるだけでは足りず、表示時間を長くする。
export function showScopeWarnings(warnings?: string[]) {
  for (const warning of warnings ?? []) {
    toast.warning(warning, { duration: 15000 });
  }
}

export function savedScopeRules(company: Company): CompanyScopeRule[] {
  return (company.scope ?? [])
    .map((scope) => ({ kind: scope.kind, value: scope.raw.trim() }))
    .filter((scope) => scope.value);
}

export function savedScopeText(company: Company): string {
  return savedScopeRules(company)
    .map((scope) => scope.value)
    .join("\n");
}

// 企業の追加は、タスクや LLM の編集と同じ右ドロワー（drawer）を使う。
export function CompanyDialog({ onSaved }: { onSaved: () => void }) {
  const t = useTranslations("assets");
  const nameId = React.useId();
  const scopeId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [scopeText, setScopeText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const parsedScope = React.useMemo(() => parseCompanyScopeText(scopeText), [scopeText]);

  React.useEffect(() => {
    if (!open) return;
    setName("");
    setScopeText("");
  }, [open]);

  const submit = async () => {
    if (!name.trim()) {
      toast.error(t("companyDialog.nameRequired"));
      return;
    }
    if (parsedScope.errors.length > 0) {
      toast.error(t("fixInvalidScope"));
      return;
    }
    setBusy(true);
    try {
      const res = await api.createCompany(name.trim(), parsedScope.rules);
      const added = res.scope_added ?? 0;
      const invalid = res.scope_invalid ?? 0;
      if (invalid > 0) toast.warning(t("companyDialog.createdWithInvalid", { added, invalid }));
      else toast.success(t("companyDialog.created", { added }));
      setOpen(false);
      onSaved();
    } catch (e) {
      const msg = errorMessage(e);
      if (/:\s*409$/.test(msg)) toast.error(t("companyDialog.exists"));
      else toast.error(t("saveFailed", { msg }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button size="sm">
          <BuildingIcon data-icon="inline-start" /> {t("companyDialog.addButton")}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full! max-w-none! gap-0 p-0 sm:w-[520px]! sm:max-w-[520px]!">
        <SheetHeader className="border-b p-6">
          <SheetTitle>{t("companyDialog.title")}</SheetTitle>
          <SheetDescription>{t("companyDialog.description")}</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-6">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={nameId}>{t("companyDialog.nameLabel")}</FieldLabel>
              <Input
                id={nameId}
                placeholder={t("companyDialog.namePlaceholder")}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <ScopeTextEditor id={scopeId} value={scopeText} onValueChange={setScopeText} parsed={parsedScope} />
          </FieldGroup>
        </div>
        <SheetFooter className="flex-row justify-end gap-2 border-t p-4">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button
            onClick={() => {
              void submit();
            }}
            disabled={busy || !name.trim() || parsedScope.errors.length > 0}
          >
            {busy ? t("saving") : t("save")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

// 資産範囲の編集（上書き）ポップアップ
export function EditScopeDialog({ company, onSaved }: { company: Company; onSaved: () => void }) {
  const t = useTranslations("assets");
  const scopeId = React.useId();
  const reasonId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [scopeText, setScopeText] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const preservedScopeRules = React.useMemo(() => savedScopeRules(company), [company]);
  const parsedScope = React.useMemo(
    () => parseCompanyScopeText(scopeText, { preservedRules: preservedScopeRules }),
    [preservedScopeRules, scopeText],
  );

  React.useEffect(() => {
    if (!open) return;
    setScopeText(savedScopeText(company));
    setReason("");
  }, [open, company]);

  const submit = async () => {
    if (parsedScope.errors.length > 0) {
      toast.error(t("fixInvalidScope"));
      return;
    }
    setBusy(true);
    try {
      const res = await api.updateCompanyScope(company.id, parsedScope.rules, reason);
      const errCount = res.invalid ?? 0;
      if (errCount > 0) toast.warning(t("editScope.savedWithInvalid", { invalid: errCount }));
      else toast.success(t("editScope.updated", { added: res.added }));
      showScopeWarnings(res.warnings);
      setOpen(false);
      onSaved();
    } catch (e) {
      toast.error(t("saveFailed", { msg: errorMessage(e) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-7">
          {t("editScope.button")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("editScope.title", { name: company.name })}</DialogTitle>
          <DialogDescription>{t("editScope.description")}</DialogDescription>
        </DialogHeader>
        <FieldGroup className="py-2">
          <ScopeTextEditor id={scopeId} value={scopeText} onValueChange={setScopeText} parsed={parsedScope} />
          <Field>
            <FieldLabel htmlFor={reasonId}>{t("reasonLabel")}</FieldLabel>
            <Input
              id={reasonId}
              placeholder={t("reasonPlaceholder")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button
            onClick={() => {
              void submit();
            }}
            disabled={busy || parsedScope.errors.length > 0}
          >
            {busy ? t("saving") : t("editScope.overwrite")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// 資産範囲の追加ポップアップ
export function AppendScopeDialog({ company, onSaved }: { company: Company; onSaved: () => void }) {
  const t = useTranslations("assets");
  const scopeId = React.useId();
  const reasonId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [scopeText, setScopeText] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const parsedScope = React.useMemo(() => parseCompanyScopeText(scopeText), [scopeText]);

  React.useEffect(() => {
    if (!open) return;
    setScopeText("");
    setReason("");
  }, [open]);

  const submit = async () => {
    if (parsedScope.rules.length === 0) {
      toast.error(t("appendScope.scopeRequired"));
      return;
    }
    if (parsedScope.errors.length > 0) {
      toast.error(t("fixInvalidScope"));
      return;
    }
    setBusy(true);
    try {
      const res = await api.addCompanyScope(company.id, parsedScope.rules, reason);
      const errCount = res.invalid ?? 0;
      if (errCount > 0) toast.warning(t("editScope.savedWithInvalid", { invalid: errCount }));
      else toast.success(t("appendScope.appended", { added: res.added }));
      showScopeWarnings(res.warnings);
      setOpen(false);
      onSaved();
    } catch (e) {
      toast.error(t("saveFailed", { msg: errorMessage(e) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-7">
          {t("appendScope.button")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("appendScope.title", { name: company.name })}</DialogTitle>
          <DialogDescription>{t("appendScope.description")}</DialogDescription>
        </DialogHeader>
        <FieldGroup className="py-2">
          <ScopeTextEditor id={scopeId} value={scopeText} onValueChange={setScopeText} parsed={parsedScope} />
          <Field>
            <FieldLabel htmlFor={reasonId}>{t("reasonLabel")}</FieldLabel>
            <Input
              id={reasonId}
              placeholder={t("reasonPlaceholder")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </FieldGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button
            onClick={() => {
              void submit();
            }}
            disabled={busy || parsedScope.rules.length === 0 || parsedScope.errors.length > 0}
          >
            {busy ? t("saving") : t("appendScope.button")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
