"use client";

import * as React from "react";

import { PlayIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { Agent, Tool } from "@/lib/types";

type CustomToolKind = "shell" | "command" | "script" | "http";

type ExecState = {
  command: string;
  code: string;
  method: string;
  url: string;
  headers: string;
  body: string;
  timeout_ms: string;
  proxy: string;
  use_recording_proxy: boolean;
};

const EMPTY_EXEC: ExecState = {
  command: "",
  code: "",
  method: "GET",
  url: "",
  headers: "",
  body: "",
  timeout_ms: "",
  proxy: "",
  use_recording_proxy: false,
};

export function CustomToolSheet({
  edit,
  agents,
  onClose,
  onSaved,
}: {
  edit: Tool | "new" | null;
  agents: Agent[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("toolsPage");
  const isNew = edit === "new";
  const tool = edit && edit !== "new" ? edit : null;
  const [key, setKey] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [kind, setKind] = React.useState<CustomToolKind>("shell");
  const [ex, setEx] = React.useState<ExecState>(EMPTY_EXEC);
  const [schemaText, setSchemaText] = React.useState("");
  const [bound, setBound] = React.useState<string[]>([]);
  const [deferred, setDeferred] = React.useState(false);
  const [enabled, setEnabled] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [paramsText, setParamsText] = React.useState("");
  const [testing, setTesting] = React.useState(false);
  const [testResult, setTestResult] = React.useState<{ output: string; is_error: boolean } | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => {
    if (!edit) return;
    setParamsText("");
    setTestResult(null);
    setDeleteOpen(false);
    if (edit === "new") {
      setKey("");
      setDescription("");
      setKind("shell");
      setEx(EMPTY_EXEC);
      setSchemaText("");
      setBound([]);
      setDeferred(false);
      setEnabled(true);
      return;
    }
    const execObj = (edit.exec ?? {}) as Record<string, unknown>;
    setKey(edit.key);
    setDescription(edit.description);
    setKind(edit.kind === "command" || edit.kind === "script" || edit.kind === "http" ? edit.kind : "shell");
    setEx({
      command: String(execObj.command ?? ""),
      code: String(execObj.code ?? ""),
      method: String(execObj.method ?? "GET"),
      url: String(execObj.url ?? ""),
      headers: execObj.headers ? JSON.stringify(execObj.headers, null, 2) : "",
      body: String(execObj.body ?? ""),
      timeout_ms: execObj.timeout_ms ? String(execObj.timeout_ms) : "",
      proxy: String(execObj.proxy ?? ""),
      use_recording_proxy: Boolean(execObj.use_recording_proxy),
    });
    setSchemaText(edit.schema && Object.keys(edit.schema).length ? JSON.stringify(edit.schema, null, 2) : "");
    setBound(edit.agents);
    setDeferred(Boolean(edit.deferred));
    setEnabled(edit.enabled);
  }, [edit]);

  const toggleAgent = (k: string) => setBound((b) => (b.includes(k) ? b.filter((x) => x !== k) : [...b, k]));

  function buildExec(): Record<string, unknown> {
    if (kind === "shell") return {};
    const timeout = ex.timeout_ms ? Number(ex.timeout_ms) : undefined;
    if (kind === "command") return { command: ex.command, timeout_ms: timeout };
    if (kind === "script") return { code: ex.code, timeout_ms: timeout };
    let headers: Record<string, string> = {};
    if (ex.headers.trim()) {
      try {
        headers = JSON.parse(ex.headers) as Record<string, string>;
      } catch {
        // 保存時・テスト時に明示バリデーションする
      }
    }
    return {
      method: ex.method,
      url: ex.url,
      headers,
      body: ex.body,
      timeout_ms: timeout,
      proxy: ex.proxy,
      use_recording_proxy: ex.use_recording_proxy,
    };
  }

  async function save() {
    if (isNew && !/^[a-z][a-z0-9_]*$/.test(key.trim())) {
      toast.error(t("keyError"));
      return;
    }
    let schema: Record<string, unknown> = {};
    if (schemaText.trim()) {
      try {
        schema = JSON.parse(schemaText) as Record<string, unknown>;
      } catch {
        toast.error(t("schemaError"));
        return;
      }
    }
    if (kind === "http" && ex.headers.trim()) {
      try {
        JSON.parse(ex.headers);
      } catch {
        toast.error(t("headersError"));
        return;
      }
    }
    if (kind === "http") {
      const props = (schema as { properties?: Record<string, unknown> }).properties;
      if (!props || Object.keys(props).length === 0) {
        toast.error(t("httpSchemaRequired"));
        return;
      }
    }
    setSaving(true);
    const payload = {
      description,
      schema: kind === "shell" ? {} : schema,
      agents: bound,
      enabled,
      kind,
      exec: buildExec(),
      deferred: kind === "shell" ? false : deferred,
    };
    try {
      if (isNew) {
        await api.createCustomTool({ key: key.trim(), ...payload });
      } else if (tool) {
        await api.updateCustomTool(tool.key, payload);
      }
      toast.success(isNew ? t("createdCustom") : t("saved"));
      onSaved();
    } catch (e) {
      toast.error(t("saveFailed", { msg: (e as Error).message }));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!tool || deleting) return;
    setDeleting(true);
    try {
      await api.deleteCustomTool(tool.key);
      toast.success(t("deleted"));
      setDeleteOpen(false);
      onSaved();
    } catch (e) {
      toast.error(t("deleteFailed", { msg: (e as Error).message }));
    } finally {
      setDeleting(false);
    }
  }

  async function runTest() {
    let params: Record<string, unknown> = {};
    if (paramsText.trim()) {
      try {
        params = JSON.parse(paramsText) as Record<string, unknown>;
      } catch {
        toast.error(t("testParamsError"));
        return;
      }
    }
    if (kind === "http" && ex.headers.trim()) {
      try {
        JSON.parse(ex.headers);
      } catch {
        toast.error(t("headersError"));
        return;
      }
    }
    setTesting(true);
    setTestResult(null);
    try {
      const r = await api.testCustomTool({ key: tool?.key, kind, exec: buildExec(), params });
      setTestResult(r);
    } catch (e) {
      setTestResult({ output: (e as Error).message, is_error: true });
    } finally {
      setTesting(false);
    }
  }

  const sheetTitle = !isNew && tool ? t("editCustom", { key: tool.key }) : t("newCustom");

  return (
    <>
      <Sheet open={Boolean(edit)} onOpenChange={(o) => !o && onClose()}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle>{sheetTitle}</SheetTitle>
            <SheetDescription className="text-xs">{t("customSheetDesc")}</SheetDescription>
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
            <div className="grid gap-1.5">
              <Label htmlFor="ct-key" className="text-xs">
                Key
              </Label>
              <Input
                id="ct-key"
                className="font-mono"
                placeholder={t("keyPlaceholder")}
                value={key}
                disabled={!isNew}
                onChange={(e) => setKey(e.target.value)}
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="ct-desc" className="text-xs">
                {t("descLabelShort")}
              </Label>
              <Textarea id="ct-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="ct-kind" className="text-xs">
                {t("kindLabel")}
              </Label>
              <Select value={kind} onValueChange={(v) => setKind(v as CustomToolKind)}>
                <SelectTrigger id="ct-kind" className="w-full sm:w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="shell">{t("kindShell")}</SelectItem>
                  <SelectItem value="command">{t("kindCommand")}</SelectItem>
                  <SelectItem value="script">{t("kindScript")}</SelectItem>
                  <SelectItem value="http">{t("kindHttp")}</SelectItem>
                </SelectContent>
              </Select>
              {kind === "shell" && <p className="text-muted-foreground text-xs">{t("shellHint")}</p>}
            </div>

            {kind === "command" && (
              <div className="grid gap-1.5">
                <Label htmlFor="ct-command" className="text-xs">
                  {t("cmdTemplateLabel")}
                </Label>
                <Textarea
                  id="ct-command"
                  className="font-mono text-xs"
                  rows={2}
                  value={ex.command}
                  onChange={(e) => setEx({ ...ex, command: e.target.value })}
                />
              </div>
            )}

            {kind === "script" && (
              <div className="grid gap-1.5">
                <Label htmlFor="ct-script" className="text-xs">
                  {t("scriptLabel")}
                </Label>
                <Textarea
                  id="ct-script"
                  className="font-mono text-xs"
                  rows={10}
                  value={ex.code}
                  placeholder={"import json,sys\nargs=json.load(sys.stdin)\nprint(...)"}
                  onChange={(e) => setEx({ ...ex, code: e.target.value })}
                />
              </div>
            )}

            {kind === "http" && (
              <div className="grid gap-3">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="grid gap-1.5">
                    <Label htmlFor="ct-method" className="text-xs">
                      Method
                    </Label>
                    <Input
                      id="ct-method"
                      className="w-full font-mono sm:w-24"
                      value={ex.method}
                      onChange={(e) => setEx({ ...ex, method: e.target.value })}
                    />
                  </div>
                  <div className="grid flex-1 gap-1.5">
                    <Label htmlFor="ct-url" className="text-xs">
                      {t("httpUrlLabel")}
                    </Label>
                    <Input
                      id="ct-url"
                      className="font-mono text-xs"
                      value={ex.url}
                      onChange={(e) => setEx({ ...ex, url: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="ct-headers" className="text-xs">
                    {t("httpHeadersLabel")}
                  </Label>
                  {tool?.headers_unreadable && <p className="text-destructive text-xs">{t("httpHeadersUnreadable")}</p>}
                  <Textarea
                    id="ct-headers"
                    className="font-mono text-xs"
                    rows={2}
                    value={ex.headers}
                    placeholder={'{"Authorization": "Bearer {token}"}'}
                    onChange={(e) => setEx({ ...ex, headers: e.target.value })}
                  />
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="ct-body" className="text-xs">
                    {t("httpBodyLabel")}
                  </Label>
                  <Textarea
                    id="ct-body"
                    className="font-mono text-xs"
                    rows={2}
                    value={ex.body}
                    onChange={(e) => setEx({ ...ex, body: e.target.value })}
                  />
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="grid flex-1 gap-1.5">
                    <Label htmlFor="ct-proxy" className="text-xs">
                      {t("proxyLabel")}
                    </Label>
                    {tool?.proxy_unreadable && <p className="text-destructive text-xs">{t("proxyUnreadable")}</p>}
                    <Input
                      id="ct-proxy"
                      className="font-mono text-xs"
                      value={ex.proxy}
                      onChange={(e) => setEx({ ...ex, proxy: e.target.value })}
                    />
                  </div>
                  <div className="flex shrink-0 items-center gap-2 pb-1">
                    <Switch
                      id="ct-recording-proxy"
                      checked={ex.use_recording_proxy}
                      onCheckedChange={(v) => setEx({ ...ex, use_recording_proxy: v })}
                    />
                    <Label htmlFor="ct-recording-proxy" className="cursor-pointer text-sm font-normal">
                      {t("useRecordingProxy")}
                    </Label>
                  </div>
                </div>
              </div>
            )}

            {kind !== "shell" && (
              <div className="grid gap-1.5">
                <Label htmlFor="ct-timeout" className="text-xs">
                  {t("timeoutLabel")}
                </Label>
                <Input
                  id="ct-timeout"
                  type="number"
                  className="w-36 tabular-nums"
                  value={ex.timeout_ms}
                  onChange={(e) => setEx({ ...ex, timeout_ms: e.target.value })}
                />
              </div>
            )}

            {kind !== "shell" && (
              <div className="grid gap-1.5">
                <Label htmlFor="ct-schema" className="text-xs">
                  {t("schemaLabel")}
                  {kind === "http" ? t("schemaHttpSuffix") : t("schemaDefaultSuffix")}
                </Label>
                <Textarea
                  id="ct-schema"
                  className="font-mono text-xs"
                  rows={4}
                  value={schemaText}
                  placeholder={'{"type":"object","properties":{"target":{"type":"string"}},"required":["target"]}'}
                  onChange={(e) => setSchemaText(e.target.value)}
                />
              </div>
            )}

            <Separator />

            <div className="grid gap-2">
              <p className="text-muted-foreground text-xs font-medium">{t("bindAgentShort")}</p>
              <div className="flex flex-wrap gap-3">
                {agents.map((a) => {
                  const checkboxId = `ct-agent-${a.key}`;
                  return (
                    <div key={a.key} className="flex items-center gap-2">
                      <Checkbox
                        id={checkboxId}
                        checked={bound.includes(a.key)}
                        onCheckedChange={() => toggleAgent(a.key)}
                      />
                      <Label htmlFor={checkboxId} className="cursor-pointer text-sm font-normal">
                        {a.name}
                        <span className="text-muted-foreground font-mono text-xs">{a.key}</span>
                      </Label>
                    </div>
                  );
                })}
                {agents.length === 0 && <span className="text-muted-foreground text-xs">{t("noAgents")}</span>}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <div className="flex items-center gap-2">
                <Switch id="ct-enabled" checked={enabled} onCheckedChange={setEnabled} />
                <Label htmlFor="ct-enabled" className="cursor-pointer text-sm font-normal">
                  {t("enabled")}
                </Label>
              </div>
              {kind !== "shell" && (
                <div className="flex items-center gap-2">
                  <Switch id="ct-deferred" checked={deferred} onCheckedChange={setDeferred} />
                  <Label htmlFor="ct-deferred" className="cursor-pointer text-sm font-normal">
                    {t("deferredLabel")}
                  </Label>
                </div>
              )}
            </div>

            {kind !== "shell" && (
              <>
                <Separator />
                <div className="grid gap-2">
                  <Label htmlFor="ct-test-params" className="text-xs font-medium">
                    {t("testSectionLabel")}
                  </Label>
                  <Textarea
                    id="ct-test-params"
                    className="font-mono text-xs"
                    rows={2}
                    value={paramsText}
                    placeholder={t("testParamsPlaceholder")}
                    onChange={(e) => setParamsText(e.target.value)}
                  />
                  <div>
                    <Button size="sm" variant="outline" onClick={() => void runTest()} disabled={testing}>
                      <PlayIcon /> {testing ? t("testRunning") : t("testRun")}
                    </Button>
                  </div>
                  {testResult && (
                    <pre
                      className={`bg-muted max-h-64 overflow-auto rounded p-2.5 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap ${
                        testResult.is_error ? "text-destructive" : ""
                      }`}
                    >
                      {testResult.output || t("noOutput")}
                    </pre>
                  )}
                </div>
              </>
            )}
          </div>

          <Separator />
          <div className="flex flex-wrap items-center gap-2 px-5 py-4">
            <Button size="sm" onClick={() => void save()} disabled={saving}>
              <SaveIcon /> {isNew ? t("create") : t("save")}
            </Button>
            {!isNew && tool && (
              <Button
                size="sm"
                variant="outline"
                className="text-destructive hover:text-destructive"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2Icon /> {t("delete")}
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog open={deleteOpen} onOpenChange={(o) => !deleting && setDeleteOpen(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{tool ? t("deleteDesc", { key: tool.key }) : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={deleting} onClick={() => void confirmDelete()}>
              {t("deleteConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
