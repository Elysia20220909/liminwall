"use client";

import * as React from "react";

import { PlusIcon, RefreshCwIcon, ServerIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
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
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import type { Agent, MCPServer, MCPTool } from "@/lib/types";

import { type FormState, formFromServer, serverPayload, type Transport, togglePayload } from "./mcp-form";

const emptyForm: FormState = {
  name: "",
  transport: "stdio",
  command: "",
  args: "",
  url: "",
  env: "",
  insecure: false,
};

export default function MCPPage() {
  const t = useTranslations("mcpPage");
  const [servers, setServers] = React.useState<MCPServer[]>([]);
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [visibility, setVisibility] = React.useState<Record<number, string[]>>({});
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<MCPServer | null>(null); // null = add mode
  const [tab, setTab] = React.useState<"config" | "tools">("config");
  const [form, setForm] = React.useState<FormState>(emptyForm);
  const [saving, setSaving] = React.useState(false);
  const [tools, setTools] = React.useState<MCPTool[]>([]);
  const [toolsLoading, setToolsLoading] = React.useState(false);
  const [toolsError, setToolsError] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);

  const [pendingDelete, setPendingDelete] = React.useState<MCPServer | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const load = React.useCallback(() => {
    setLoadError(null);
    api
      .agents()
      .then(setAgents)
      .catch((e) => setLoadError((prev) => prev ?? (e as Error).message));
    api
      .mcpServers()
      .then((ss) => {
        setServers(ss);
        ss.forEach((s) => {
          void api
            .resourceVisibility("mcp", s.id)
            .then((ids) => setVisibility((v) => ({ ...v, [s.id]: ids })))
            .catch(() => {
              /* 可視性の個別取得失敗はカード全体の表示を止めない */
            });
        });
      })
      .catch((e) => setLoadError((e as Error).message));
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  function setF(patch: Partial<FormState>) {
    setForm((f) => ({ ...f, ...patch }));
  }

  function openAdd() {
    setEditing(null);
    setForm(emptyForm);
    setTools([]);
    setToolsError(null);
    setTab("config");
    setOpen(true);
  }

  function openEdit(s: MCPServer) {
    setEditing(s);
    setForm(formFromServer(s));
    setTab("config");
    setOpen(true);
    void loadTools(s.id);
  }

  async function loadTools(id: number) {
    setToolsLoading(true);
    setToolsError(null);
    try {
      setTools(await api.mcpTools(id));
    } catch (e) {
      setTools([]);
      setToolsError((e as Error).message);
    } finally {
      setToolsLoading(false);
    }
  }

  async function saveForm() {
    if (!form.name.trim()) {
      toast.error(t("errNoName"));
      return;
    }
    if (form.transport === "stdio" && !form.command.trim()) {
      toast.error(t("errNoCmd"));
      return;
    }
    if (form.transport !== "stdio" && !form.url.trim()) {
      toast.error(t("errNoUrl"));
      return;
    }
    setSaving(true);
    try {
      await api.saveMcpServer(serverPayload(form, editing));
      toast.success(editing ? t("saved") : t("added"));
      if (!editing) setOpen(false);
      load();
    } catch (e) {
      toast.error(t("saveFailed", { msg: (e as Error).message }));
    } finally {
      setSaving(false);
    }
  }

  async function refreshTools() {
    if (!editing) return;
    setRefreshing(true);
    setToolsError(null);
    try {
      const found = await api.refreshMcpServer(editing.id);
      setTools(found);
      toast.success(t("foundTools", { count: found.length }));
      load();
    } catch (e) {
      const msg = (e as Error).message;
      setToolsError(msg);
      toast.error(t("refreshFailed", { msg }));
    } finally {
      setRefreshing(false);
    }
  }

  async function confirmDelete() {
    const target = pendingDelete;
    if (!target) return;
    setDeleting(true);
    try {
      await api.deleteMcpServer(target.id);
      toast.success(t("removed", { name: target.name }));
      if (editing?.id === target.id) setOpen(false);
      setPendingDelete(null);
      load();
    } catch (e) {
      toast.error(t("deleteFailed", { msg: (e as Error).message }));
    } finally {
      setDeleting(false);
    }
  }

  async function toggleEnabled(s: MCPServer) {
    try {
      await api.saveMcpServer(togglePayload(s));
      load();
    } catch (e) {
      toast.error(t("actionFailed", { msg: (e as Error).message }));
    }
  }

  async function toggleVisibility(serverId: number, agentId: string, agentName: string) {
    const on = (visibility[serverId] ?? []).includes(agentId);
    try {
      await api.toggleVisibility(agentId, "mcp", serverId, !on);
      toast.success(on ? t("visibilityRevoked", { name: agentName }) : t("visibilityGranted", { name: agentName }));
      load();
    } catch (e) {
      toast.error(t("actionFailed", { msg: (e as Error).message }));
    }
  }

  function renderForm() {
    return (
      <div className="grid gap-4 py-4">
        <div className="grid gap-2">
          <span className="text-sm font-medium">{t("transport")}</span>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            aria-label={t("transport")}
            value={form.transport}
            onValueChange={(v) => {
              if (v) setF({ transport: v as Transport });
            }}
            className="w-full"
          >
            <ToggleGroupItem
              value="stdio"
              className="flex-1 data-[state=on]:bg-secondary data-[state=on]:font-semibold data-[state=on]:text-foreground"
            >
              {t("transportStdio")}
            </ToggleGroupItem>
            <ToggleGroupItem
              value="http"
              className="flex-1 data-[state=on]:bg-secondary data-[state=on]:font-semibold data-[state=on]:text-foreground"
            >
              {t("transportHttp")}
            </ToggleGroupItem>
            <ToggleGroupItem
              value="sse"
              className="flex-1 data-[state=on]:bg-secondary data-[state=on]:font-semibold data-[state=on]:text-foreground"
            >
              {t("transportSse")}
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="m-name">{t("nameLabel")}</Label>
          <Input
            id="m-name"
            placeholder="filesystem"
            value={form.name}
            onChange={(e) => setF({ name: e.target.value })}
          />
        </div>
        {form.transport === "stdio" ? (
          <>
            <div className="grid gap-2">
              <Label htmlFor="m-cmd">{t("cmdLabel")}</Label>
              <Input
                id="m-cmd"
                className="font-mono"
                placeholder="npx"
                value={form.command}
                onChange={(e) => setF({ command: e.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="m-args">{t("argsLabel")}</Label>
              <Textarea
                id="m-args"
                className="font-mono"
                rows={3}
                placeholder={"-y\n@modelcontextprotocol/server-filesystem\n/data"}
                value={form.args}
                onChange={(e) => setF({ args: e.target.value })}
              />
            </div>
          </>
        ) : (
          <div className="grid gap-3">
            <div className="grid gap-2">
              <Label htmlFor="m-url">{t("urlLabel")}</Label>
              <Input
                id="m-url"
                className="font-mono"
                placeholder="https://mcp.example.com/mcp"
                value={form.url}
                onChange={(e) => setF({ url: e.target.value })}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="m-insecure" className="text-sm font-normal">
                {t("insecureLabel")}
              </Label>
              <Switch id="m-insecure" checked={form.insecure} onCheckedChange={(v) => setF({ insecure: v })} />
            </div>
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="m-env">{form.transport !== "stdio" ? t("headersLabel") : t("envLabel")}</Label>
          <Textarea
            id="m-env"
            className="font-mono"
            placeholder={form.transport !== "stdio" ? "Authorization=Bearer xxxx" : "API_KEY=xxxx\nFOO=bar"}
            value={form.env}
            onChange={(e) => setF({ env: e.target.value })}
          />
          {editing?.env_unreadable ? (
            <p className="text-xs text-[var(--tone-red)]">{t("envUnreadable")}</p>
          ) : (
            <p className="text-muted-foreground text-xs">{t("envMaskedHint")}</p>
          )}
        </div>
      </div>
    );
  }

  function renderTools() {
    return (
      <div className="flex flex-col gap-3 py-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground text-sm tabular-nums">{t("toolCount", { count: tools.length })}</span>
          <Button type="button" size="sm" variant="outline" disabled={refreshing} onClick={refreshTools}>
            <RefreshCwIcon className={refreshing ? "animate-spin" : ""} /> {t("refresh")}
          </Button>
        </div>
        {toolsError && (
          <Alert variant="destructive" className="border-input border-l-2 border-l-[var(--tone-red)]">
            <TriangleAlertIcon />
            <AlertDescription>{t("toolsLoadFailed", { msg: toolsError })}</AlertDescription>
          </Alert>
        )}
        {toolsLoading && <p className="text-muted-foreground text-sm">{t("loading")}</p>}
        {!toolsLoading && tools.length === 0 && <p className="text-muted-foreground text-sm">{t("toolsEmpty")}</p>}
        {!toolsLoading && tools.length > 0 && (
          <div className="flex flex-col divide-y">
            {tools.map((tool) => (
              <div key={tool.name} className="py-2.5">
                <code className="font-mono text-sm [overflow-wrap:anywhere]">{tool.name}</code>
                {tool.description && (
                  <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed [overflow-wrap:anywhere]">
                    {tool.description}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">MCP</h1>
        <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={openAdd}
          className="flex min-h-[116px] flex-col items-center justify-center gap-2 rounded-[8px] border border-dashed border-input bg-card text-muted-foreground outline-none transition-colors duration-[120ms] hover:bg-secondary hover:text-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <PlusIcon className="size-6" />
          <span className="text-sm font-medium">{t("addCard")}</span>
        </button>

        {servers.map((s) => (
          <Card
            key={s.id}
            className="gap-3 transition-colors duration-[120ms] hover:border-input focus-within:border-ring/60"
          >
            <CardHeader>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEdit(s)}
                  aria-label={t("editAria", { name: s.name })}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-[6px] text-left outline-none transition-colors duration-[120ms] hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <ServerIcon className="text-muted-foreground size-4 shrink-0" />
                  <span className="truncate font-heading text-base font-medium">{s.name}</span>
                </button>
                <Badge variant="outline" className="font-mono">
                  {s.transport}
                </Badge>
                {s.env_unreadable && <Badge variant="destructive">{t("envUnreadableBadge")}</Badge>}
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  <Switch checked={s.enabled} onCheckedChange={() => toggleEnabled(s)} aria-label={t("enableAria")} />
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    aria-label={t("deleteAria")}
                    onClick={() => setPendingDelete(s)}
                  >
                    <Trash2Icon className="text-[var(--tone-red)]" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3">
              <p className="text-muted-foreground text-sm tabular-nums">
                {s.tools && s.tools.length > 0 ? t("toolCount", { count: s.tools.length }) : t("noTools")}
              </p>
              <div className="grid gap-2">
                <span className="text-muted-foreground text-xs">{t("visibilityLabel")}</span>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {agents.map((a) => (
                    <label key={a.key} className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={(visibility[s.id] ?? []).includes(a.id)}
                        onCheckedChange={() => toggleVisibility(s.id, a.id, a.name)}
                      />
                      {a.name}
                    </label>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 data-[side=right]:sm:max-w-lg">
          <SheetHeader className="shrink-0 border-b px-4 py-4">
            <SheetTitle>{editing ? editing.name : t("addServer")}</SheetTitle>
            <SheetDescription>{t("sheetDesc")}</SheetDescription>
          </SheetHeader>

          {editing ? (
            <Tabs
              value={tab}
              onValueChange={(v) => setTab(v as "config" | "tools")}
              className="flex min-h-0 flex-1 flex-col"
            >
              <TabsList className="mx-4 mt-3 shrink-0 self-start">
                <TabsTrigger value="config">{t("tabConfig")}</TabsTrigger>
                <TabsTrigger value="tools" className="tabular-nums">
                  {t("tabTools")}
                  {tools.length ? ` (${tools.length})` : ""}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="config" className="min-h-0 flex-1 overflow-y-auto px-4 data-[state=inactive]:hidden">
                {renderForm()}
              </TabsContent>
              <TabsContent value="tools" className="min-h-0 flex-1 overflow-y-auto px-4 data-[state=inactive]:hidden">
                {renderTools()}
              </TabsContent>
            </Tabs>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto px-4">{renderForm()}</div>
          )}

          <SheetFooter className="shrink-0 flex-row justify-end gap-2 border-t bg-card px-4 py-3">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            {(!editing || tab === "config") && (
              <Button type="button" onClick={saveForm} disabled={saving}>
                {!editing && <PlusIcon />}
                {editing ? t("save") : t("add")}
              </Button>
            )}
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
              {deleting ? t("deleting") : t("deleteAria")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
