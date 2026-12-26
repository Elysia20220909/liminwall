"use client";

import * as React from "react";

import { AlertTriangleIcon, RotateCcwIcon, SaveIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { Agent, Tool } from "@/lib/types";

import { applyRows, type ParamRow, TRAFFIC_TOOL_KEYS, toRows } from "./tool-schema";

export function ToolEditor({
  tool,
  agents,
  captureOn,
  onSaved,
  onClose,
}: {
  tool: Tool;
  agents: Agent[];
  captureOn: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("toolsPage");
  const trafficGated = TRAFFIC_TOOL_KEYS.has(tool.key) && !captureOn;
  const [description, setDescription] = React.useState(tool.description);
  const [bound, setBound] = React.useState<string[]>(tool.agents);
  const [enabled, setEnabled] = React.useState(tool.enabled);
  const [rows, setRows] = React.useState<ParamRow[]>(() => toRows(tool.schema));
  const [saving, setSaving] = React.useState(false);

  const setRow = (i: number, patch: Partial<ParamRow>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toggleAgent = (k: string) => setBound((b) => (b.includes(k) ? b.filter((x) => x !== k) : [...b, k]));

  async function save() {
    setSaving(true);
    try {
      await api.saveTool(tool.key, {
        description,
        schema: applyRows(tool.schema, rows),
        agents: bound,
        enabled,
      });
      toast.success(t("savedTool", { key: tool.key }));
      onSaved();
      onClose();
    } catch (e) {
      toast.error(t("saveFailed", { msg: (e as Error).message }));
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    try {
      await api.resetTool(tool.key);
      toast.success(t("resetDone", { key: tool.key }));
      onSaved();
      onClose();
    } catch (e) {
      toast.error(t("resetFailed", { msg: (e as Error).message }));
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
        {trafficGated && (
          <div className="border-input bg-card flex items-start gap-2.5 rounded-md border border-l-2 border-l-[var(--tone-amber)] px-3 py-2.5 text-xs">
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-[var(--tone-amber)]" />
            <p className="text-foreground leading-relaxed">{t.rich("trafficGatedNote", { b: (c) => <b>{c}</b> })}</p>
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="grid gap-2">
            <p className="text-muted-foreground text-xs font-medium">{t("bindAgentLabel")}</p>
            <div className="flex flex-wrap gap-3">
              {agents.map((ag) => {
                const checkboxId = `tool-agent-${tool.key}-${ag.key}`;
                return (
                  <div key={ag.key} className="flex items-center gap-2">
                    <Checkbox
                      id={checkboxId}
                      checked={bound.includes(ag.key)}
                      disabled={trafficGated}
                      onCheckedChange={() => toggleAgent(ag.key)}
                    />
                    <Label htmlFor={checkboxId} className="cursor-pointer text-sm font-normal">
                      {ag.name}
                      <span className="text-muted-foreground font-mono text-xs">{ag.key}</span>
                    </Label>
                  </div>
                );
              })}
              {agents.length === 0 && <span className="text-muted-foreground text-xs">{t("noAgents")}</span>}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Switch checked={enabled} onCheckedChange={setEnabled} id={`en-${tool.key}`} />
            <Label htmlFor={`en-${tool.key}`} className="cursor-pointer text-sm">
              {t("enabled")}
            </Label>
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`desc-${tool.key}`} className="text-muted-foreground text-xs font-medium">
            {t("descLabel")}
          </Label>
          <Textarea
            id={`desc-${tool.key}`}
            className="font-mono text-xs"
            rows={6}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <Separator />

        <div className="grid gap-3">
          <p className="text-muted-foreground text-xs font-medium">{t("paramsLabel")}</p>
          {rows.length === 0 && <span className="text-muted-foreground text-xs">{t("noParams")}</span>}
          {rows.map((r, i) => {
            const rowKey = `${r.parentKey ?? ""}.${r.name}`;
            const descId = `param-desc-${tool.key}-${rowKey}`;
            const defId = `param-default-${tool.key}-${rowKey}`;
            return (
              <div
                key={rowKey}
                className={
                  r.parentKey
                    ? "border-muted ml-3 grid gap-2 border-l-2 py-2 pl-3"
                    : "grid gap-2 border-b pb-3 last:border-b-0 last:pb-0"
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  {r.parentKey && <span className="text-muted-foreground font-mono text-xs">↳</span>}
                  <span className="font-mono text-sm font-medium">{r.name}</span>
                  <span className="text-muted-foreground font-mono text-xs">{r.type || "?"}</span>
                  {r.required && (
                    <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                      {t("required")}
                    </Badge>
                  )}
                  {r.parentKey && <span className="text-muted-foreground text-xs">{t("itemsSubfield")}</span>}
                </div>
                <div className="grid gap-2">
                  <div className="grid gap-1">
                    <Label htmlFor={descId} className="text-muted-foreground text-xs">
                      {t("rowDesc")}
                    </Label>
                    <Input
                      id={descId}
                      className="text-xs"
                      value={r.description}
                      onChange={(e) => setRow(i, { description: e.target.value })}
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor={defId} className="text-muted-foreground text-xs">
                      {t("rowDefault")}
                    </Label>
                    <Input
                      id={defId}
                      className="font-mono text-xs"
                      placeholder={r.scalar ? t("defaultEmptyHint") : t("scalarOnly")}
                      disabled={!r.scalar}
                      value={r.defaultStr}
                      onChange={(e) => setRow(i, { defaultStr: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Separator />
      <div className="flex flex-wrap gap-2 px-5 py-4">
        <Button size="sm" onClick={() => void save()} disabled={saving}>
          <SaveIcon /> {t("save")}
        </Button>
        <Button size="sm" variant="outline" onClick={() => void reset()}>
          <RotateCcwIcon /> {t("resetDefault")}
        </Button>
      </div>
    </div>
  );
}
