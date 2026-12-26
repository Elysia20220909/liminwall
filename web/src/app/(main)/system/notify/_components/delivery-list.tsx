"use client";

import * as React from "react";

import { RefreshCwIcon, RotateCcwIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DATE_LOCALE } from "@/i18n/config";
import { api } from "@/lib/api";
import type { NotificationChannel, NotificationDelivery } from "@/lib/types";

import { DELIVERY_EVENT_KINDS, deliveryRowMeta } from "./delivery-meta";

// DeliveryList 是投递记录表：可按渠道、状态与事件类型筛选，失败项可手动重发。
export function DeliveryList({ channels }: { channels: NotificationChannel[] }) {
  const t = useTranslations("notifyPage");
  // 送信状態・深刻度のラベルは、全体で共有する `status` 名前空間から来る（StatusBadge と同じ出典）。
  const ts = useTranslations("status");
  const tp = useTranslations("pagination");
  const [rows, setRows] = React.useState<NotificationDelivery[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [channelID, setChannelID] = React.useState<number | undefined>(undefined);
  const [state, setState] = React.useState<string | undefined>(undefined);
  const [eventKind, setEventKind] = React.useState<string | undefined>(undefined);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const pageSize = 50;

  const load = React.useCallback(() => {
    setLoading(true);
    setLoadError(null);
    api
      .notifyDeliveries({ channelId: channelID, state, eventKind, page, pageSize })
      .then((r) => {
        setRows(r.deliveries);
        setTotal(r.total);
      })
      .catch((e) => {
        const msg = (e as Error).message;
        setLoadError(msg);
        toast.error(t("delivery.loadFailed", { msg }));
      })
      .finally(() => setLoading(false));
  }, [channelID, state, eventKind, page, t]);

  React.useEffect(() => {
    load();
  }, [load]);

  async function retry(id: number) {
    try {
      await api.notifyRetryDelivery(id);
      toast.success(t("delivery.requeued"));
      load();
    } catch (e) {
      toast.error(t("delivery.resendFailed", { msg: (e as Error).message }));
    }
  }

  const maxPage = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={channelID ? String(channelID) : "all"}
          onValueChange={(v) => {
            setPage(1);
            setChannelID(v === "all" ? undefined : Number(v));
          }}
        >
          <SelectTrigger size="sm" className="w-44">
            <SelectValue placeholder={t("delivery.allChannels")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("delivery.allChannels")}</SelectItem>
            {channels.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={state ?? "all"}
          onValueChange={(v) => {
            setPage(1);
            setState(v === "all" ? undefined : v);
          }}
        >
          <SelectTrigger size="sm" className="w-32">
            <SelectValue placeholder={t("delivery.allStates")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("delivery.allStates")}</SelectItem>
            {["pending", "sending", "sent", "failed", "skipped"].map((s) => (
              <SelectItem key={s} value={s}>
                {ts(`delivery.${s}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={eventKind ?? "all"}
          onValueChange={(v) => {
            setPage(1);
            setEventKind(v === "all" ? undefined : v);
          }}
        >
          <SelectTrigger size="sm" className="w-40">
            <SelectValue placeholder={t("delivery.allKinds")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("delivery.allKinds")}</SelectItem>
            {DELIVERY_EVENT_KINDS.map((k) => (
              <SelectItem key={k} value={k}>
                {t(`delivery.eventKind.${k}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" size="sm" variant="outline" onClick={load} disabled={loading}>
          <RefreshCwIcon className={loading ? "animate-spin" : ""} /> {t("delivery.refresh")}
        </Button>
        <span className="text-muted-foreground ml-auto text-xs tabular-nums">
          {t("delivery.totalCount", { total })}
        </span>
      </div>

      {loadError && (
        <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
          <TriangleAlertIcon />
          <AlertTitle>{t("delivery.loadErrorTitle")}</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
          <AlertAction>
            <Button type="button" size="sm" variant="outline" onClick={load}>
              {t("retry")}
            </Button>
          </AlertAction>
        </Alert>
      )}

      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-40">{t("delivery.colTime")}</TableHead>
              <TableHead>{t("delivery.colFinding")}</TableHead>
              <TableHead className="w-40">{t("delivery.colChannel")}</TableHead>
              <TableHead className="w-24">{t("delivery.colState")}</TableHead>
              <TableHead className="w-16">{t("delivery.colAttempts")}</TableHead>
              <TableHead>{t("delivery.colError")}</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-muted-foreground py-8 text-center">
                  {loading ? t("delivery.loading") : t("delivery.empty")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((d) => {
                const rowMeta = deliveryRowMeta(d);
                return (
                  <TableRow key={d.id}>
                    <TableCell className="text-muted-foreground font-mono text-xs whitespace-nowrap tabular-nums">
                      {formatTime(d.created_at)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {rowMeta.badge && (
                          <StatusBadge
                            domain={rowMeta.badge.domain}
                            value={rowMeta.badge.value}
                            dot={rowMeta.badge.dot}
                          />
                        )}
                        <span className="truncate text-sm">{d.title || t("delivery.noTitle")}</span>
                        {rowMeta.isStatusChange && (
                          <Badge variant="outline" className="shrink-0">
                            {t("delivery.statusChanged")}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{d.channel_name}</TableCell>
                    <TableCell>
                      <StatusBadge domain="delivery" value={d.state} />
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-sm tabular-nums">{d.attempts}</TableCell>
                    <TableCell className="text-muted-foreground max-w-md text-xs [overflow-wrap:anywhere]">
                      {d.last_error}
                    </TableCell>
                    <TableCell>
                      {/* 只有失败/跳过的才给重发入口：已送达的重发会造成重复推送。 */}
                      {(d.state === "failed" || d.state === "skipped") && (
                        <Button type="button" size="sm" variant="outline" onClick={() => retry(d.id)}>
                          <RotateCcwIcon /> {t("delivery.resend")}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {maxPage > 1 && (
        <div className="flex items-center justify-end gap-2">
          <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {tp("prev")}
          </Button>
          <span className="text-muted-foreground text-sm tabular-nums">
            {page} / {maxPage}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page >= maxPage}
            onClick={() => setPage((p) => p + 1)}
          >
            {tp("next")}
          </Button>
        </div>
      )}
    </div>
  );
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(DATE_LOCALE, { hour12: false });
}
