"use client";

import * as React from "react";

import { XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { HttpCodeBlock } from "@/components/http-code-block";
import { TablePagination } from "@/components/table-pagination";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DATE_LOCALE } from "@/i18n/config";
import { api } from "@/lib/api";
import type { FindingTrafficBinding, TrafficDetail, TrafficResp } from "@/lib/types";

const METHODS = ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"];
const PAGE_SIZE = 25;

export function TrafficPickerDialog({
  findingId,
  contextTask,
  bound,
  onClose,
  onBound,
}: {
  findingId: string;
  contextTask?: string;
  bound: FindingTrafficBinding[];
  onClose: () => void;
  onBound: () => void;
}) {
  const t = useTranslations("trafficEvidence");
  const [host, setHost] = React.useState("");
  const [method, setMethod] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [data, setData] = React.useState<TrafficResp | null>(null);
  const [selected, setSelected] = React.useState<Set<string>>(() => new Set());
  const [preview, setPreview] = React.useState<string | null>(null);
  const [previewDetail, setPreviewDetail] = React.useState<TrafficDetail | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [previewError, setPreviewError] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const alreadyBound = new Set(bound.map((b) => b.snapshot.source_traffic_id));
  const closePreviewLabel = t.has("picker.closePreview") ? t("picker.closePreview") : "閉じる";

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const timer = setTimeout(() => {
      api
        .traffic(page, PAGE_SIZE, host, method === "all" ? "" : method, query)
        .then((d) => {
          if (active) setData(d);
        })
        .catch((e: Error) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [page, host, method, query]);

  React.useEffect(() => {
    if (!preview) {
      setPreviewDetail(null);
      setPreviewError("");
      setPreviewLoading(false);
      return;
    }
    let active = true;
    setPreviewDetail(null);
    setPreviewError("");
    setPreviewLoading(true);
    api
      .trafficExchange(preview)
      .then((d) => {
        if (active) setPreviewDetail(d);
      })
      .catch((e: Error) => {
        if (active) setPreviewError(e.message);
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [preview]);

  const rows = data?.exchanges ?? [];
  const selectable = rows.filter((e) => !alreadyBound.has(e.id));

  function toggle(id: string, checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      await api.bindFindingTraffic(
        findingId,
        [...selected].map((traffic_id) => ({ traffic_id })),
        contextTask,
      );
      toast.success(t("picker.boundToast", { count: selected.size }));
      onBound();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{t("picker.title")}</DialogTitle>
          <DialogDescription>{t("picker.description")}</DialogDescription>
        </DialogHeader>
        <FieldGroup className="flex flex-col gap-3 sm:flex-row">
          <Field>
            <FieldLabel htmlFor="evidence-host">{t("picker.host")}</FieldLabel>
            <Input
              id="evidence-host"
              value={host}
              placeholder={t("picker.hostPlaceholder")}
              onChange={(e) => {
                setHost(e.target.value);
                setPage(0);
              }}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="evidence-method">{t("picker.method")}</FieldLabel>
            <Select
              value={method}
              onValueChange={(v) => {
                setMethod(v);
                setPage(0);
              }}
            >
              <SelectTrigger id="evidence-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">{t("picker.allMethods")}</SelectItem>
                  {METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="evidence-query">{t("picker.keyword")}</FieldLabel>
            <Input
              id="evidence-query"
              value={query}
              placeholder={t("picker.keywordPlaceholder")}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </Field>
        </FieldGroup>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <div className="max-h-[45vh] [scrollbar-gutter:stable] overflow-auto rounded-[8px] border" aria-busy={loading}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <Checkbox
                    aria-label={t("picker.selectPage")}
                    disabled={loading || busy || selectable.length === 0}
                    checked={selectable.length > 0 && selectable.every((e) => selected.has(e.id))}
                    onCheckedChange={(checked) =>
                      setSelected((previous) => {
                        const next = new Set(previous);
                        for (const e of selectable) {
                          if (checked === true) next.add(e.id);
                          else next.delete(e.id);
                        }
                        return next;
                      })
                    }
                  />
                </TableHead>
                <TableHead>{t("picker.colMethodUrl")}</TableHead>
                <TableHead>{t("picker.colTime")}</TableHead>
                <TableHead>{t("picker.colStatus")}</TableHead>
                <TableHead>{t("picker.colAction")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((e) => {
                const isPreviewing = preview === e.id;
                return (
                  <TableRow key={e.id}>
                    <TableCell>
                      <Checkbox
                        aria-label={t("picker.selectOne", { id: e.id })}
                        checked={selected.has(e.id) || alreadyBound.has(e.id)}
                        disabled={busy || loading || alreadyBound.has(e.id)}
                        onCheckedChange={(checked) => toggle(e.id, checked === true)}
                      />
                    </TableCell>
                    <TableCell className="min-w-0">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="min-w-0 font-mono text-xs [overflow-wrap:anywhere]">
                          {e.method} {e.url}
                        </span>
                        {alreadyBound.has(e.id) ? <Badge variant="secondary">{t("picker.bound")}</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap tabular-nums">
                      {new Date(e.ts).toLocaleString(DATE_LOCALE)}
                    </TableCell>
                    <TableCell className="font-mono tabular-nums">{e.status}</TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        variant={isPreviewing ? "secondary" : "ghost"}
                        size="sm"
                        aria-expanded={isPreviewing}
                        onClick={() => setPreview((current) => (current === e.id ? null : e.id))}
                      >
                        {isPreviewing ? closePreviewLabel : t("picker.preview")}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {!error && !rows.length ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-muted-foreground py-8 text-center">
                    {loading ? t("picker.loading") : t("picker.noMatch")}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>

        {/* Inline Expanded Preview */}
        {preview ? (
          <div className="border-border bg-card min-w-0 space-y-2 rounded-[8px] border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium">{t("captured.title")}</p>
                <p className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
                  {t("captured.description", { id: preview })}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={closePreviewLabel}
                onClick={() => setPreview(null)}
              >
                <XIcon className="size-4" />
              </Button>
            </div>
            {previewError ? (
              <Alert variant="destructive">
                <AlertDescription>{previewError}</AlertDescription>
              </Alert>
            ) : null}
            {!previewError && (previewLoading || !previewDetail) ? <Skeleton className="h-44 w-full" /> : null}
            {!previewError && !previewLoading && previewDetail ? (
              <Tabs defaultValue="request">
                <TabsList>
                  <TabsTrigger value="request">{t("viewer.request")}</TabsTrigger>
                  <TabsTrigger value="response">{t("viewer.response")}</TabsTrigger>
                </TabsList>
                <TabsContent value="request">
                  <HttpCodeBlock raw={previewDetail.req} />
                </TabsContent>
                <TabsContent value="response">
                  <HttpCodeBlock raw={previewDetail.resp} />
                </TabsContent>
              </Tabs>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm tabular-nums">
            {t("picker.selectedSummary", { selected: selected.size, total: data?.total ?? 0 })}
          </span>
          <TablePagination
            page={page + 1}
            pageSize={PAGE_SIZE}
            total={data?.total ?? 0}
            onPageChange={(nextPage) => setPage(Math.max(0, nextPage - 1))}
            compact
            hidePageSize
            disabled={loading}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            {t("picker.cancel")}
          </Button>
          <Button type="button" disabled={busy || selected.size === 0} onClick={() => void save()}>
            {busy ? t("picker.saving") : t("picker.bindCount", { count: selected.size })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
