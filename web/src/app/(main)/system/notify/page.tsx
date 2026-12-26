"use client";

import * as React from "react";

import { useSearchParams } from "next/navigation";

import { BellIcon, PlusIcon, SendIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { NotificationChannel, NotificationMeta } from "@/lib/types";

import {
  buildChannelConfig,
  buildChannelFilter,
  CHANNEL_FIELDS,
  type ChannelForm,
  channelConfigForUpdate,
  emptyForm,
  formFromChannel,
  SEVERITY_OPTIONS,
} from "./_components/channel-fields";
import { ConfigField, FilterSummary } from "./_components/channel-form";
import { DeliveryList } from "./_components/delivery-list";
import { formatBacklog, StatTile } from "./_components/stat-tile";

type NotifyTab = "channels" | "deliveries";

function parseNotifyTab(raw: string | null): NotifyTab {
  return raw === "deliveries" ? "deliveries" : "channels";
}

function syncTabUrl(next: NotifyTab) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (next === "channels") url.searchParams.delete("tab");
  else url.searchParams.set("tab", next);
  window.history.replaceState(window.history.state, "", url);
}

// 本页只负责编排：加载数据、维护表单状态、调用接口。
function NotifyPageInner() {
  const t = useTranslations("notifyPage");
  const searchParams = useSearchParams();
  const initialTab = parseNotifyTab(searchParams.get("tab"));

  // 渠道类型展示名：已知的 6 种走 i18n（notifyPage.kind.<kind>），
  // 后端若回传未知类型则原样显示该 key（保留原来的 `?? ch.kind` 语义）。
  const kindLabel = (k: string) => (k in CHANNEL_FIELDS ? t(`kind.${k}`) : k);
  const [meta, setMeta] = React.useState<NotificationMeta | null>(null);
  const [channels, setChannels] = React.useState<NotificationChannel[]>([]);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [tab, setTabState] = React.useState<NotifyTab>(initialTab);
  const lastUrlTabRef = React.useRef<NotifyTab>(initialTab);

  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<NotificationChannel | null>(null);
  const [form, setForm] = React.useState<ChannelForm>(emptyForm("dingtalk"));
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);

  const [pendingDelete, setPendingDelete] = React.useState<NotificationChannel | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const [globalSaving, setGlobalSaving] = React.useState(false);
  const [baseURL, setBaseURL] = React.useState("");
  const [digestMin, setDigestMin] = React.useState("");
  const [savedGlobal, setSavedGlobal] = React.useState({ baseURL: "", digestMin: "" });

  const setTab = React.useCallback((next: NotifyTab) => {
    setTabState(next);
    if (next !== lastUrlTabRef.current) {
      lastUrlTabRef.current = next;
      syncTabUrl(next);
    }
  }, []);

  React.useEffect(() => {
    const paramTab = parseNotifyTab(searchParams.get("tab"));
    if (paramTab === lastUrlTabRef.current) return;
    lastUrlTabRef.current = paramTab;
    setTabState(paramTab);
  }, [searchParams]);

  const load = React.useCallback(() => {
    setLoadError(null);
    api
      .notifyMeta()
      .then((m) => {
        setMeta(m);
        setBaseURL(m.public_base_url);
        setDigestMin(m.digest_interval_min);
        setSavedGlobal({ baseURL: m.public_base_url, digestMin: m.digest_interval_min });
      })
      .catch((e) => {
        const msg = (e as Error).message;
        setLoadError((prev) => prev ?? msg);
        toast.error(t("toast.loadConfigFailed", { msg }));
      });
    // 渠道列表加载失败要报出来：静默失败会显示成「一个渠道都没有」，
    // 用户会以为配置丢了，比直接报错更让人慌。
    api
      .notifyChannels()
      .then(setChannels)
      .catch((e) => {
        const msg = (e as Error).message;
        setLoadError((prev) => prev ?? msg);
        toast.error(t("toast.loadChannelsFailed", { msg }));
      });
  }, [t]);

  React.useEffect(() => {
    load();
  }, [load]);

  function setF(patch: Partial<ChannelForm>) {
    setForm((f) => ({ ...f, ...patch }));
  }

  function setCfg(key: string, value: unknown) {
    setForm((f) => ({ ...f, config: { ...f.config, [key]: value } }));
  }

  function openAdd() {
    setEditing(null);
    setForm(emptyForm(meta?.kinds[0]?.kind ?? "dingtalk"));
    setOpen(true);
  }

  function openEdit(ch: NotificationChannel) {
    setEditing(ch);
    setForm(formFromChannel(ch));
    setOpen(true);
  }

  async function saveForm() {
    if (!form.name.trim()) {
      toast.error(t("toast.nameRequired"));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        kind: form.kind,
        mode: form.mode,
        enabled: form.enabled,
        filter: buildChannelFilter(form),
        rate_per_min: form.ratePerMin.trim() === "" ? undefined : Number(form.ratePerMin),
      };
      if (editing) {
        await api.notifyUpdateChannel(editing.id, { ...payload, config: channelConfigForUpdate(form, editing) });
        toast.success(t("toast.saved"));
        setOpen(false);
      } else {
        await api.notifyCreateChannel({ ...payload, config: buildChannelConfig(form) });
        toast.success(t("toast.channelAdded"));
        setOpen(false);
      }
      load();
    } catch (e) {
      toast.error(t("toast.saveFailed", { msg: (e as Error).message }));
    } finally {
      setSaving(false);
    }
  }

  async function testChannel() {
    if (!editing) return;
    setTesting(true);
    try {
      const r = await api.notifyTestChannel(editing.id);
      toast.success(t("toast.testSent", { ms: r.latency_ms }));
    } catch (e) {
      // 后端把渠道返回的原始错误如实回传，这是排查配置的唯一线索，原样展示。
      toast.error(t("toast.testFailed", { msg: (e as Error).message }), { duration: 12000 });
    } finally {
      setTesting(false);
    }
  }

  async function confirmDelete() {
    const ch = pendingDelete;
    if (!ch) return;
    setDeleting(true);
    try {
      await api.notifyDeleteChannel(ch.id);
      toast.success(t("toast.deleted", { name: ch.name }));
      if (editing?.id === ch.id) setOpen(false);
      setPendingDelete(null);
      load();
    } catch (e) {
      toast.error(t("toast.deleteFailed", { msg: (e as Error).message }));
    } finally {
      setDeleting(false);
    }
  }

  async function toggleEnabled(ch: NotificationChannel) {
    try {
      await api.notifyUpdateChannel(ch.id, { enabled: !ch.enabled });
      load();
    } catch (e) {
      toast.error(t("toast.actionFailed", { msg: (e as Error).message }));
    }
  }

  async function toggleGlobal(on: boolean) {
    setGlobalSaving(true);
    try {
      await api.setSettings({ notify_enabled: on });
      setMeta((m) => (m ? { ...m, enabled: on } : m));
      toast.success(on ? t("toast.globalOn") : t("toast.globalOff"));
    } catch (e) {
      toast.error(t("toast.actionFailed", { msg: (e as Error).message }));
    } finally {
      setGlobalSaving(false);
    }
  }

  async function saveGlobal() {
    setGlobalSaving(true);
    try {
      const patch: Record<string, unknown> = { notify_public_base_url: baseURL.trim() };
      const n = Number(digestMin);
      if (Number.isFinite(n) && n > 0) patch.notify_digest_interval_min = n;
      await api.setSettings(patch);
      toast.success(t("toast.saved"));
      load();
    } catch (e) {
      toast.error(t("toast.saveFailed", { msg: (e as Error).message }));
    } finally {
      setGlobalSaving(false);
    }
  }

  const fields = CHANNEL_FIELDS[form.kind] ?? [];
  const secretKeys = new Set(meta?.kinds.find((k) => k.kind === form.kind)?.secret_keys ?? []);
  const defaultRate = meta?.kinds.find((k) => k.kind === form.kind)?.default_rate_per_min ?? 0;
  const globalDirty = baseURL !== savedGlobal.baseURL || digestMin !== savedGlobal.digestMin;

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>
        {meta && (
          <div className="flex shrink-0 items-center gap-2 text-sm">
            <Label htmlFor="n-global-switch" className="text-muted-foreground font-normal">
              {t("globalSwitch")}
            </Label>
            <Switch
              id="n-global-switch"
              checked={meta.enabled}
              disabled={globalSaving}
              onCheckedChange={toggleGlobal}
            />
          </div>
        )}
      </div>

      {loadError && (
        <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
          <TriangleAlertIcon />
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
          <AlertAction>
            <Button type="button" size="sm" variant="outline" onClick={load}>
              {t("retry")}
            </Button>
          </AlertAction>
        </Alert>
      )}

      {meta && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <StatTile
            label={t("stats.channels")}
            value={`${meta.stats.channels_on} / ${meta.stats.channels}`}
            hint={t("stats.channelsHint")}
          />
          <StatTile label={t("stats.sentToday")} value={String(meta.stats.sent_today)} />
          <StatTile label={t("stats.pending")} value={String(meta.stats.pending)} />
          <StatTile
            label={t("stats.failed")}
            value={String(meta.stats.failed)}
            tone={meta.stats.failed > 0 ? "red" : undefined}
          />
          <StatTile
            label={t("stats.backlog")}
            value={formatBacklog(meta.stats.backlog_age_ms, t)}
            hint={meta.stats.backlog_age_ms > 5 * 60_000 ? t("stats.backlogStuck") : undefined}
            tone={meta.stats.backlog_age_ms > 5 * 60_000 ? "red" : undefined}
          />
        </div>
      )}

      <Card className="gap-3">
        <CardHeader>
          <CardTitle className="text-base">{t("global.title")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="n-base">{t("global.baseUrl")}</Label>
            <Input
              id="n-base"
              placeholder="https://liminwall.example.com"
              value={baseURL}
              onChange={(e) => setBaseURL(e.target.value)}
            />
            <p className="text-muted-foreground text-xs">{t("global.baseUrlHint")}</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="n-digest">{t("global.digest")}</Label>
            <Input
              id="n-digest"
              type="number"
              min={1}
              max={1440}
              className="tabular-nums"
              placeholder="30"
              value={digestMin}
              onChange={(e) => setDigestMin(e.target.value)}
            />
            <p className="text-muted-foreground text-xs">{t("global.digestHint")}</p>
          </div>
          <div className="sm:col-span-2">
            <Button
              type="button"
              variant={globalDirty ? "default" : "outline"}
              onClick={saveGlobal}
              disabled={globalSaving}
            >
              {t("global.save")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={(v) => setTab(parseNotifyTab(v))} className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="channels">{t("tab.channels")}</TabsTrigger>
          <TabsTrigger value="deliveries">{t("tab.deliveries")}</TabsTrigger>
        </TabsList>

        <TabsContent value="channels">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <button
              type="button"
              onClick={openAdd}
              className="flex min-h-[130px] flex-col items-center justify-center gap-2 rounded-[8px] border border-dashed border-input bg-card text-muted-foreground outline-none transition-colors duration-[120ms] hover:bg-secondary hover:text-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <PlusIcon className="size-6" />
              <span className="text-sm font-medium">{t("addChannel")}</span>
            </button>

            {channels.map((ch) => (
              <Card
                key={ch.id}
                className="gap-3 transition-colors duration-[120ms] hover:border-input focus-within:border-ring/60"
              >
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(ch)}
                      aria-label={t("aria.edit", { name: ch.name })}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-[6px] text-left outline-none transition-colors duration-[120ms] hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <BellIcon className="text-muted-foreground size-4 shrink-0" />
                      <span className="truncate font-heading text-base font-medium">{ch.name}</span>
                    </button>
                    <div className="ml-auto flex shrink-0 items-center gap-2">
                      <Switch
                        checked={ch.enabled}
                        onCheckedChange={() => toggleEnabled(ch)}
                        aria-label={t("aria.enable")}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        aria-label={t("aria.delete")}
                        onClick={() => setPendingDelete(ch)}
                      >
                        <Trash2Icon className="text-[var(--tone-red)]" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="grid gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground text-xs">
                      {kindLabel(ch.kind)} · {ch.mode === "digest" ? t("mode.digest") : t("mode.realtime")}
                    </span>
                    {!ch.enabled && <Badge variant="secondary">{t("disabled")}</Badge>}
                    {ch.config_unreadable && (
                      <Badge variant="destructive" title={t("configUnreadable.hint")}>
                        {t("configUnreadable.label")}
                      </Badge>
                    )}
                  </div>
                  <FilterSummary filter={ch.filter} />
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="deliveries">
          <DeliveryList channels={channels} />
        </TabsContent>
      </Tabs>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 data-[side=right]:sm:max-w-lg">
          <SheetHeader className="shrink-0 border-b px-4 py-4">
            <SheetTitle>{editing ? editing.name : t("sheet.addTitle")}</SheetTitle>
            <SheetDescription className="tabular-nums">
              {kindLabel(form.kind)}
              {defaultRate > 0 ? t("sheet.rateLimited", { rate: defaultRate }) : t("sheet.rateUnlimited")}
            </SheetDescription>
          </SheetHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-4">
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="n-kind">{t("sheet.kindLabel")}</Label>
                <Select
                  value={form.kind}
                  onValueChange={(v) => {
                    // 换类型等于换一套凭据字段，不能把旧配置合并进来。
                    setF({ kind: v, config: {} });
                  }}
                  disabled={!!editing}
                >
                  <SelectTrigger id="n-kind">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(meta?.kinds ?? []).map((k) => (
                      <SelectItem key={k.kind} value={k.kind}>
                        {kindLabel(k.kind)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {editing && <p className="text-muted-foreground text-xs">{t("sheet.kindLocked")}</p>}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="n-name">{t("sheet.nameLabel")}</Label>
                <Input
                  id="n-name"
                  placeholder={t("sheet.namePlaceholder")}
                  value={form.name}
                  onChange={(e) => setF({ name: e.target.value })}
                />
              </div>

              {fields.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t("sheet.noFields")}</p>
              ) : (
                fields.map((d) => (
                  <ConfigField
                    key={d.key}
                    def={d}
                    value={form.config[d.key]}
                    isSecret={secretKeys.has(d.key)}
                    onChange={(v) => setCfg(d.key, v)}
                  />
                ))
              )}

              <div className="grid gap-2">
                <Label htmlFor="n-mode">{t("sheet.modeLabel")}</Label>
                <Select value={form.mode} onValueChange={(v) => setF({ mode: v as "realtime" | "digest" })}>
                  <SelectTrigger id="n-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="realtime">{t("sheet.modeRealtime")}</SelectItem>
                    <SelectItem value="digest">{t("sheet.modeDigest")}</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-muted-foreground text-xs">{t("sheet.modeHint")}</p>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="n-rate">{t("sheet.rateLabel")}</Label>
                <Input
                  id="n-rate"
                  type="number"
                  min={0}
                  className="tabular-nums"
                  placeholder={defaultRate > 0 ? String(defaultRate) : t("sheet.ratePlaceholder")}
                  value={form.ratePerMin}
                  onChange={(e) => setF({ ratePerMin: e.target.value })}
                />
                <p className="text-muted-foreground text-xs">{t("sheet.rateHint")}</p>
              </div>

              <div className="border-t pt-4">
                <p className="mb-3 text-sm font-medium">{t("filter.title")}</p>
                <div className="grid gap-4">
                  <div className="grid gap-2">
                    <Label htmlFor="n-min-severity">{t("filter.minSeverity")}</Label>
                    <Select
                      value={form.minSeverity || "all"}
                      onValueChange={(v) => setF({ minSeverity: v === "all" ? "" : v })}
                    >
                      <SelectTrigger id="n-min-severity">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SEVERITY_OPTIONS.map((o) => (
                          <SelectItem key={o.value || "all"} value={o.value || "all"}>
                            {t(o.label)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="n-inc">{t("filter.includeLabel")}</Label>
                    <Textarea
                      id="n-inc"
                      placeholder={t("filter.includePlaceholder")}
                      value={form.includeText}
                      onChange={(e) => setF({ includeText: e.target.value })}
                    />
                    <p className="text-muted-foreground text-xs">{t("filter.includeHint")}</p>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="n-exc">{t("filter.excludeLabel")}</Label>
                    <Textarea
                      id="n-exc"
                      placeholder={t("filter.excludePlaceholder")}
                      value={form.excludeText}
                      onChange={(e) => setF({ excludeText: e.target.value })}
                    />
                    <p className="text-muted-foreground text-xs">{t("filter.excludeHint")}</p>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="n-tasks">{t("filter.taskIds")}</Label>
                    <Input
                      id="n-tasks"
                      placeholder="1, 2, 3"
                      value={form.taskIDsText}
                      onChange={(e) => setF({ taskIDsText: e.target.value })}
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="n-assets">{t("filter.assetIds")}</Label>
                    <Input
                      id="n-assets"
                      placeholder="10, 11"
                      value={form.assetIDsText}
                      onChange={(e) => setF({ assetIDsText: e.target.value })}
                    />
                    <p className="text-muted-foreground text-xs">{t("filter.idsHint")}</p>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Switch
                      id="n-status-change"
                      checked={form.onStatusChange}
                      onCheckedChange={(v) => setF({ onStatusChange: v })}
                    />
                    <Label htmlFor="n-status-change" className="text-sm font-normal">
                      {t("filter.onStatusChange")}
                    </Label>
                  </div>
                  <div className="grid gap-1">
                    <div className="flex items-center gap-2 text-sm">
                      <Switch
                        id="n-containment-notice"
                        checked={!form.muteContainment}
                        onCheckedChange={(v) => setF({ muteContainment: !v })}
                      />
                      <Label htmlFor="n-containment-notice" className="text-sm font-normal">
                        {t("filter.containmentNotice")}
                      </Label>
                    </div>
                    <p className="text-muted-foreground text-xs">{t("filter.containmentNoticeHint")}</p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 border-t pt-4 text-sm">
                <Switch id="n-channel-enabled" checked={form.enabled} onCheckedChange={(v) => setF({ enabled: v })} />
                <Label htmlFor="n-channel-enabled" className="text-sm font-normal">
                  {t("sheet.enable")}
                </Label>
              </div>
            </div>
          </div>

          <SheetFooter className="shrink-0 flex-row flex-wrap justify-end gap-2 border-t bg-card px-4 py-3">
            {editing && (
              <Button type="button" variant="outline" onClick={testChannel} disabled={testing} className="mr-auto">
                <SendIcon /> {t("sheet.sendTest")}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="button" onClick={saveForm} disabled={saving}>
              {editing ? t("sheet.save") : t("sheet.add")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(o) => {
          if (!o && !deleting) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDelete ? t("deleteConfirmTitle", { name: pendingDelete.name }) : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("deleteConfirmDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting ? t("deleting") : t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function NotifyPage() {
  return (
    <React.Suspense fallback={null}>
      <NotifyPageInner />
    </React.Suspense>
  );
}
