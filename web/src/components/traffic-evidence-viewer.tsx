"use client";

import * as React from "react";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { HttpCodeBlock } from "@/components/http-code-block";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { fmtBytes, fmtDateTime } from "@/lib/format";
import type { FindingTrafficDetail, TrafficDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

function httpStatusTone(status: number) {
  if (status >= 500) return "text-[var(--tone-red)]";
  if (status >= 400) return "text-[var(--tone-amber)]";
  if (status >= 300) return "text-[var(--tone-blue)]";
  if (status >= 200) return "text-[var(--tone-green)]";
  return "text-muted-foreground";
}

export function TrafficEvidenceViewer({
  findingId,
  bindingId,
  contextTask,
  onClose,
}: {
  findingId: string;
  bindingId: string | null;
  contextTask?: string;
  onClose: () => void;
}) {
  const t = useTranslations("trafficEvidence");
  const tFindings = useTranslations("findings");
  const [detail, setDetail] = React.useState<FindingTrafficDetail | null>(null);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!bindingId) return;
    let active = true;
    setDetail(null);
    setError("");
    api
      .findingTrafficDetail(findingId, bindingId, contextTask)
      .then((d) => {
        if (active) setDetail(d);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [findingId, bindingId, contextTask]);

  async function more(side: "request" | "response") {
    if (!detail || !bindingId) return;
    setBusy(true);
    try {
      const next = await api.findingTrafficBody(findingId, bindingId, side, detail[side].next_offset, contextTask);
      setDetail((current) =>
        current?.binding.id === bindingId
          ? { ...current, [side]: { ...next, content: current[side].content + next.content } }
          : current,
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const snapshotMetaLabel = t.has("viewer.snapshotMeta") ? t("viewer.snapshotMeta") : "不変スナップショット";
  const analystNoteLabel = t.has("viewer.analystNote") ? t("viewer.analystNote") : tFindings("traffic.noteLabel");

  return (
    <Dialog
      open={bindingId !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="tabular-nums">{t("viewer.title", { id: bindingId ?? "" })}</DialogTitle>
          <DialogDescription className="font-mono text-xs [overflow-wrap:anywhere]">
            {detail?.binding.snapshot.url ?? t("viewer.fallbackDesc")}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : detail ? (
          <div className="flex min-w-0 flex-col gap-3">
            {/* Immutable snapshot header strip */}
            <div className="lw-spec-bar border-border rounded-[8px] border border-l-2 border-l-[var(--tone-green)]">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge domain="httpMethod" value={detail.binding.snapshot.method} />
                <span
                  className={cn("font-mono font-semibold tabular-nums", httpStatusTone(detail.binding.snapshot.status))}
                >
                  {detail.binding.snapshot.status}
                </span>
                <span className="text-foreground font-medium">{tFindings(`traffic.role.${detail.binding.role}`)}</span>
                <span>{snapshotMetaLabel}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                <span>{fmtDateTime(detail.binding.snapshot.captured_at)}</span>
                <span>
                  REQ {fmtBytes(detail.binding.snapshot.req_len)} / RESP {fmtBytes(detail.binding.snapshot.resp_len)}
                </span>
              </div>
            </div>

            {/* Analyst note — visually separated from immutable snapshot */}
            {detail.binding.note ? (
              <div className="border-border bg-secondary rounded-[6px] border border-l-2 border-l-[var(--tone-slate)] px-3 py-2">
                <p className="text-muted-foreground font-mono text-[11px]">{analystNoteLabel}</p>
                <p className="text-foreground mt-1 text-xs leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {detail.binding.note}
                </p>
              </div>
            ) : null}

            <Tabs defaultValue="request">
              <TabsList>
                <TabsTrigger value="request">{t("viewer.request")}</TabsTrigger>
                <TabsTrigger value="response">{t("viewer.response")}</TabsTrigger>
              </TabsList>
              {(["request", "response"] as const).map((side) => (
                <TabsContent key={side} value={side} className="mt-3 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-muted-foreground font-mono text-xs tabular-nums">
                      {t("viewer.bodyBytes", { bytes: detail[side].total.toLocaleString() })} (
                      {fmtBytes(detail[side].total)}){detail[side].truncated ? t("viewer.previewSuffix") : ""}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void api
                          .downloadFindingTrafficBody(findingId, detail.binding.id, side, contextTask)
                          .catch((e: Error) => toast.error(e.message))
                      }
                    >
                      {side === "request" ? t("viewer.downloadRequest") : t("viewer.downloadResponse")}
                    </Button>
                  </div>
                  <HttpCodeBlock
                    raw={`${(side === "request" ? detail.binding.snapshot.req_head : detail.binding.snapshot.resp_head)?.trimEnd() ?? ""}\n\n${detail[side].content}`}
                  />
                  {detail[side].truncated && !detail[side].binary ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="self-start"
                      disabled={busy}
                      onClick={() => void more(side)}
                    >
                      {t("viewer.loadMore")}
                    </Button>
                  ) : null}
                </TabsContent>
              ))}
            </Tabs>
          </div>
        ) : (
          <Skeleton className="h-56 w-full" />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function CapturedTrafficViewer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const t = useTranslations("trafficEvidence");
  const [detail, setDetail] = React.useState<TrafficDetail | null>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (!id) return;
    let active = true;
    setDetail(null);
    setError("");
    api
      .trafficExchange(id)
      .then((d) => {
        if (active) setDetail(d);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <Dialog
      open={id !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t("captured.title")}</DialogTitle>
          <DialogDescription className="font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
            {t("captured.description", { id: id ?? "" })}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : detail ? (
          <div className="flex min-w-0 flex-col gap-3">
            <div className="lw-spec-bar border-border rounded-[8px] border">
              <span>ID #{id}</span>
              <span className="tabular-nums">
                REQ {fmtBytes(new TextEncoder().encode(detail.req).byteLength)} / RESP{" "}
                {fmtBytes(new TextEncoder().encode(detail.resp).byteLength)}
              </span>
            </div>
            <Tabs defaultValue="request">
              <TabsList>
                <TabsTrigger value="request">{t("viewer.request")}</TabsTrigger>
                <TabsTrigger value="response">{t("viewer.response")}</TabsTrigger>
              </TabsList>
              <TabsContent value="request" className="mt-3">
                <HttpCodeBlock raw={detail.req} />
              </TabsContent>
              <TabsContent value="response" className="mt-3">
                <HttpCodeBlock raw={detail.resp} />
              </TabsContent>
            </Tabs>
          </div>
        ) : (
          <Skeleton className="h-56 w-full" />
        )}
      </DialogContent>
    </Dialog>
  );
}
