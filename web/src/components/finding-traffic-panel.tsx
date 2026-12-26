"use client";

import * as React from "react";

import { ArrowDownIcon, ArrowUpIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { StatusBadge } from "@/components/status-badge";
import { TrafficEvidenceViewer } from "@/components/traffic-evidence-viewer";
import { TrafficPickerDialog } from "@/components/traffic-picker-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { fmtBytes, fmtDateTime } from "@/lib/format";
import type { FindingTraffic, FindingTrafficBinding, TrafficEvidenceRole } from "@/lib/types";
import { cn } from "@/lib/utils";

// Role values in display order; labels resolve via t(`traffic.role.${value}`) at render time.
const ROLE_VALUES: TrafficEvidenceRole[] = ["baseline", "proof", "verification", "supporting"];

function httpStatusTone(status: number) {
  if (status >= 500) return "text-[var(--tone-red)]";
  if (status >= 400) return "text-[var(--tone-amber)]";
  if (status >= 300) return "text-[var(--tone-blue)]";
  if (status >= 200) return "text-[var(--tone-green)]";
  return "text-muted-foreground";
}

export function FindingTrafficPanel({
  findingId,
  contextTask,
  readOnly,
  onChanged,
}: {
  findingId: string;
  contextTask?: string;
  readOnly?: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations("findings");
  const fieldId = React.useId();
  const [data, setData] = React.useState<FindingTraffic | null>(null);
  const [error, setError] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<FindingTrafficBinding | null>(null);
  const [role, setRole] = React.useState<TrafficEvidenceRole>("supporting");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [reload, setReload] = React.useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retry token intentionally refreshes this request.
  React.useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    api
      .findingTraffic(findingId, contextTask)
      .then((value) => {
        if (active) setData(value);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [findingId, contextTask, reload]);

  async function mutate(action: () => Promise<FindingTraffic>) {
    setBusy(true);
    try {
      setData(await action());
      setEditing(null);
      onChanged();
      toast.success(t("traffic.updated"));
    } catch (e) {
      toast.error((e as Error).message);
      setReload((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  function move(index: number, delta: number) {
    if (!data) return;
    const ids = data.bindings.map((b) => b.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    void mutate(() => api.orderFindingTraffic(findingId, ids, data.version, contextTask));
  }

  return (
    <>
      <Card className="border-l-2 border-l-[var(--tone-green)]">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm tabular-nums">
              {t("traffic.title")} {data ? `(${data.bindings.length})` : ""}
            </CardTitle>
            {!readOnly ? (
              <Button variant="outline" size="sm" disabled={!data || busy} onClick={() => setAdding(true)}>
                <PlusIcon data-icon="inline-start" aria-hidden="true" />
                {t("traffic.bind")}
              </Button>
            ) : (
              <Badge variant="outline">{t("traffic.inherited")}</Badge>
            )}
          </div>
          <CardDescription>{t("traffic.description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>{error}</span>
                <Button variant="outline" size="sm" onClick={() => setReload((n) => n + 1)}>
                  {t("traffic.retry")}
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          {!error && !data ? (
            <Skeleton className="h-28 w-full" />
          ) : data && data.bindings.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{t("traffic.empty")}</EmptyTitle>
                <EmptyDescription>{t("traffic.emptyHint")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : data ? (
            <div className="flex flex-col gap-3">
              {data.bindings.map((b, index) => (
                <div key={b.id} className="border-border bg-card min-w-0 overflow-hidden rounded-[8px] border">
                  {/* Immutable snapshot header strip */}
                  <div className="lw-spec-bar">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-foreground font-semibold tabular-nums">
                        {index + 1}. {t(`traffic.role.${b.role}`)}
                      </span>
                      <StatusBadge domain="httpMethod" value={b.snapshot.method} />
                      <span className={cn("font-mono font-semibold tabular-nums", httpStatusTone(b.snapshot.status))}>
                        {b.snapshot.status}
                      </span>
                      <span className="tabular-nums">{t("traffic.evidenceNo", { id: b.id })}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                      <span>{fmtDateTime(b.snapshot.captured_at)}</span>
                      <span>
                        {fmtBytes(b.snapshot.req_len)} / {fmtBytes(b.snapshot.resp_len)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5 p-3">
                    <Button
                      variant="link"
                      className="h-auto justify-start p-0 text-left whitespace-normal"
                      onClick={() => setPreview(b.id)}
                    >
                      <span className="font-mono text-xs [overflow-wrap:anywhere]">{b.snapshot.url}</span>
                    </Button>

                    {/* Analyst note — separated from immutable snapshot metadata */}
                    {b.note ? (
                      <div className="border-border bg-secondary rounded-[6px] border border-l-2 border-l-[var(--tone-slate)] px-3 py-2">
                        <p className="text-muted-foreground font-mono text-[11px]">{t("traffic.noteLabel")}</p>
                        <p className="text-foreground mt-0.5 text-xs leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                          {b.note}
                        </p>
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-end gap-1">
                      <Button variant="outline" size="sm" onClick={() => setPreview(b.id)}>
                        {t("traffic.viewRaw")}
                      </Button>
                      {!readOnly ? (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              setEditing(b);
                              setRole(b.role);
                              setNote(b.note);
                            }}
                          >
                            {t("traffic.editNote")}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("traffic.moveUp", { id: b.id })}
                            disabled={busy || index === 0}
                            onClick={() => move(index, -1)}
                          >
                            <ArrowUpIcon aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("traffic.moveDown", { id: b.id })}
                            disabled={busy || index === data.bindings.length - 1}
                            onClick={() => move(index, 1)}
                          >
                            <ArrowDownIcon aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              void mutate(() => api.removeFindingTraffic(findingId, b.id, data.version, contextTask))
                            }
                          >
                            {t("traffic.unbind")}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>
      {adding && data ? (
        <TrafficPickerDialog
          findingId={findingId}
          contextTask={contextTask}
          bound={data.bindings}
          onClose={() => setAdding(false)}
          onBound={() => {
            setReload((n) => n + 1);
            onChanged();
          }}
        />
      ) : null}
      <TrafficEvidenceViewer
        findingId={findingId}
        bindingId={preview}
        contextTask={contextTask}
        onClose={() => setPreview(null)}
      />
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setEditing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("traffic.editTitle")}</DialogTitle>
            <DialogDescription>{t("traffic.editDescription")}</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${fieldId}-role`}>{t("traffic.roleLabel")}</FieldLabel>
              <Select value={role} onValueChange={(v) => setRole(v as TrafficEvidenceRole)}>
                <SelectTrigger id={`${fieldId}-role`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {ROLE_VALUES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {t(`traffic.role.${value}`)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${fieldId}-note`}>{t("traffic.noteLabel")}</FieldLabel>
              <Textarea id={`${fieldId}-note`} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setEditing(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={busy || !editing || !data}
              onClick={() => {
                if (editing && data)
                  void mutate(() =>
                    api.editFindingTraffic(findingId, editing.id, data.version, { role, note }, contextTask),
                  );
              }}
            >
              {t("traffic.saveNote")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
