"use client";

import * as React from "react";

import { SaveIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { AgentDetail, MCPServer, SkillItem, Tool } from "@/lib/types";
import { cn } from "@/lib/utils";

const TRAFFIC_TOOL_KEYS = new Set(["traffic_search", "traffic_get"]);

type WrapupSectionProps = {
  bodyId: string;
  turnsId: string;
  description: React.ReactNode;
  bodyLabel: string;
  placeholder: string;
  turnsLabel: string;
  defaultLabel: string;
  customBadge: string;
  defaultBadge: string;
  value: string;
  turns: string;
  defaultText: string;
  dirty: boolean;
  saving: boolean;
  resetting: boolean;
  saveLabel: string;
  savingLabel: string;
  resetLabel: string;
  unsavedLabel: string;
  primary: boolean;
  onChangeValue: (v: string) => void;
  onChangeTurns: (v: string) => void;
  onSave: () => void;
  onReset: () => void;
};

function WrapupSection(p: WrapupSectionProps) {
  return (
    <div className="grid gap-3">
      <p className="text-muted-foreground text-xs leading-relaxed">{p.description}</p>
      <div className="flex items-center gap-2">
        <Label htmlFor={p.bodyId} className="text-xs">
          {p.bodyLabel}
        </Label>
        <Badge variant={p.value.trim() ? "secondary" : "outline"} className="px-1.5 py-0">
          {p.value.trim() ? p.customBadge : p.defaultBadge}
        </Badge>
      </div>
      <Textarea
        id={p.bodyId}
        className="font-mono text-xs"
        rows={10}
        value={p.value}
        placeholder={p.defaultText || p.placeholder}
        onChange={(e) => p.onChangeValue(e.target.value)}
      />
      <div className="grid gap-1.5">
        <Label htmlFor={p.turnsId} className="text-xs">
          {p.turnsLabel}
        </Label>
        <Input
          id={p.turnsId}
          type="number"
          min={0}
          className="h-8 w-32 tabular-nums"
          value={p.turns}
          onChange={(e) => p.onChangeTurns(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={p.primary ? "default" : "outline"}
          disabled={!p.dirty || p.saving || p.resetting}
          onClick={p.onSave}
        >
          <SaveIcon /> {p.saving ? p.savingLabel : p.saveLabel}
        </Button>
        <Button
          size="sm"
          variant={p.primary ? "outline" : "ghost"}
          disabled={p.saving || p.resetting}
          onClick={p.onReset}
        >
          {p.resetLabel}
        </Button>
        {p.dirty && <span className="text-muted-foreground text-xs">{p.unsavedLabel}</span>}
      </div>
      {p.defaultText && (
        <div className="grid gap-1.5">
          <h4 className="text-muted-foreground text-xs font-medium">{p.defaultLabel}</h4>
          <pre className="border-border bg-secondary text-muted-foreground max-h-40 overflow-y-auto rounded-md border p-2 font-mono text-xs whitespace-pre-wrap">
            {p.defaultText}
          </pre>
        </div>
      )}
    </div>
  );
}

export function AgentWrapupTab({
  agentKey,
  detail,
  onReload,
}: {
  agentKey: string;
  detail: AgentDetail | null;
  onReload: () => Promise<void>;
}) {
  const tr = useTranslations("agentEditor");
  const baseId = React.useId();

  const [wrapup, setWrapup] = React.useState({
    text: detail?.wrapup_prompt ?? "",
    turns: String(detail?.wrapup_max_turns ?? 0),
  });
  const [ttWrapup, setTtWrapup] = React.useState({
    text: detail?.task_timeout_wrapup_prompt ?? "",
    turns: String(detail?.task_timeout_wrapup_max_turns ?? 0),
  });
  const [busy, setBusy] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    setWrapup({ text: detail?.wrapup_prompt ?? "", turns: String(detail?.wrapup_max_turns ?? 0) });
    setTtWrapup({
      text: detail?.task_timeout_wrapup_prompt ?? "",
      turns: String(detail?.task_timeout_wrapup_max_turns ?? 0),
    });
  }, [
    detail?.wrapup_prompt,
    detail?.wrapup_max_turns,
    detail?.task_timeout_wrapup_prompt,
    detail?.task_timeout_wrapup_max_turns,
  ]);

  async function runBusy(key: string, fn: () => Promise<void>) {
    if (busy[key]) return;
    setBusy((prev) => ({ ...prev, [key]: true }));
    try {
      await fn();
    } finally {
      setBusy((prev) => ({ ...prev, [key]: false }));
    }
  }

  const wrapupDirty =
    !!detail && (wrapup.text !== (detail.wrapup_prompt ?? "") || wrapup.turns !== String(detail.wrapup_max_turns ?? 0));
  const ttWrapupDirty =
    !!detail &&
    (ttWrapup.text !== (detail.task_timeout_wrapup_prompt ?? "") ||
      ttWrapup.turns !== String(detail.task_timeout_wrapup_max_turns ?? 0));

  return (
    <TabsContent value="wrapup" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      <div className="grid gap-4">
        <WrapupSection
          bodyId={`${baseId}-wrapup-body`}
          turnsId={`${baseId}-wrapup-turns`}
          description={tr.rich("wrapup.desc", { b: (c) => <b>{c}</b> })}
          bodyLabel={tr("wrapup.bodyLabel")}
          placeholder={tr("wrapup.placeholder")}
          turnsLabel={tr("wrapup.turnsLabel", { default: detail?.wrapup_max_turns_default ?? 5 })}
          defaultLabel={tr("wrapup.defaultLabel")}
          customBadge={tr("wrapup.custom")}
          defaultBadge={tr("wrapup.useDefault")}
          value={wrapup.text}
          turns={wrapup.turns}
          defaultText={detail?.wrapup_default ?? ""}
          dirty={wrapupDirty}
          saving={!!busy.wrapup}
          resetting={!!busy.resetWrapup}
          saveLabel={tr("wrapup.saveAction")}
          savingLabel={tr("saving")}
          resetLabel={tr("wrapup.resetDefault")}
          unsavedLabel={tr("unsaved")}
          primary
          onChangeValue={(text) => setWrapup((w) => ({ ...w, text }))}
          onChangeTurns={(turns) => setWrapup((w) => ({ ...w, turns }))}
          onSave={() => {
            void runBusy("wrapup", async () => {
              try {
                const turns = Math.max(0, Math.floor(Number(wrapup.turns) || 0));
                await api.saveAgentWrapup(agentKey, wrapup.text, turns);
                toast.success(wrapup.text.trim() || turns > 0 ? tr("toast.wrapupSaved") : tr("toast.wrapupCleared"));
                await onReload();
              } catch (e) {
                toast.error(tr("toast.saveFailed", { error: (e as Error).message }));
              }
            });
          }}
          onReset={() => {
            void runBusy("resetWrapup", async () => {
              try {
                await api.resetAgentWrapup(agentKey);
                toast.success(tr("toast.resetToDefault"));
                await onReload();
              } catch (e) {
                toast.error(tr("toast.resetFailed", { error: (e as Error).message }));
              }
            });
          }}
        />

        {detail?.task_timeout_wrapup_supported && (
          <>
            <Separator />
            <WrapupSection
              bodyId={`${baseId}-tt-body`}
              turnsId={`${baseId}-tt-turns`}
              description={tr.rich("taskTimeout.desc", { b: (c) => <b>{c}</b> })}
              bodyLabel={tr("taskTimeout.bodyLabel")}
              placeholder={tr("taskTimeout.placeholder")}
              turnsLabel={tr("taskTimeout.turnsLabel", {
                default: detail.task_timeout_wrapup_max_turns_default ?? 5,
              })}
              defaultLabel={tr("wrapup.defaultLabel")}
              customBadge={tr("wrapup.custom")}
              defaultBadge={tr("wrapup.useDefault")}
              value={ttWrapup.text}
              turns={ttWrapup.turns}
              defaultText={detail.task_timeout_wrapup_default ?? ""}
              dirty={ttWrapupDirty}
              saving={!!busy.ttWrapup}
              resetting={!!busy.resetTtWrapup}
              saveLabel={tr("taskTimeout.saveAction")}
              savingLabel={tr("saving")}
              resetLabel={tr("wrapup.resetDefault")}
              unsavedLabel={tr("unsaved")}
              primary={false}
              onChangeValue={(text) => setTtWrapup((w) => ({ ...w, text }))}
              onChangeTurns={(turns) => setTtWrapup((w) => ({ ...w, turns }))}
              onSave={() => {
                void runBusy("ttWrapup", async () => {
                  try {
                    const turns = Math.max(0, Math.floor(Number(ttWrapup.turns) || 0));
                    await api.saveAgentTaskTimeoutWrapup(agentKey, ttWrapup.text, turns);
                    toast.success(tr("toast.taskTimeoutWrapupSaved"));
                    await onReload();
                  } catch (e) {
                    toast.error(tr("toast.saveFailed", { error: (e as Error).message }));
                  }
                });
              }}
              onReset={() => {
                void runBusy("resetTtWrapup", async () => {
                  try {
                    await api.resetAgentTaskTimeoutWrapup(agentKey);
                    toast.success(tr("toast.resetToDefault"));
                    await onReload();
                  } catch (e) {
                    toast.error(tr("toast.resetFailed", { error: (e as Error).message }));
                  }
                });
              }}
            />
          </>
        )}
      </div>
    </TabsContent>
  );
}

export function AgentResourceVisibilityTabs({
  agentKey,
  mcp,
  mcpVisible,
  toggleMcp,
  skills,
  skillVisible,
  toggleSkill,
  tools,
  captureOn,
  toggleTool,
}: {
  agentKey: string;
  mcp: MCPServer[];
  mcpVisible: number[];
  toggleMcp: (id: number) => void;
  skills: SkillItem[];
  skillVisible: string[];
  toggleSkill: (name: string) => void;
  tools: Tool[];
  captureOn: boolean;
  toggleTool: (tool: Tool) => void;
}) {
  const tr = useTranslations("agentEditor");
  const baseId = React.useId();

  return (
    <>
      <TabsContent value="mcp" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <p className="text-muted-foreground mb-3 text-xs">{tr("mcp.desc")}</p>
        <div className="grid gap-2">
          {mcp.map((m) => {
            const id = `${baseId}-mcp-${m.id}`;
            return (
              <label
                key={m.id}
                htmlFor={id}
                className="border-border bg-card hover:bg-secondary flex cursor-pointer items-center gap-3 rounded-md border p-2.5 text-sm transition-colors duration-[120ms]"
              >
                <Switch id={id} checked={mcpVisible.includes(m.id)} onCheckedChange={() => toggleMcp(m.id)} />
                <span className="min-w-0 truncate font-medium">{m.name}</span>
                <span className="text-muted-foreground ml-auto shrink-0 font-mono text-xs">{m.transport}</span>
              </label>
            );
          })}
          {mcp.length === 0 && <span className="text-muted-foreground text-xs">{tr("mcp.none")}</span>}
        </div>
      </TabsContent>

      <TabsContent value="skill" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <p className="text-muted-foreground mb-3 text-xs">{tr("skill.desc")}</p>
        <div className="grid gap-2">
          {skills.map((s) => {
            const id = `${baseId}-skill-${s.name}`;
            return (
              <label
                key={s.name}
                htmlFor={id}
                className="border-border bg-card hover:bg-secondary flex cursor-pointer items-center gap-3 rounded-md border p-2.5 text-sm transition-colors duration-[120ms]"
              >
                <Switch id={id} checked={skillVisible.includes(s.name)} onCheckedChange={() => toggleSkill(s.name)} />
                <span className="shrink-0 font-mono text-xs">{s.name}</span>
                {s.description && (
                  <span className="text-muted-foreground ml-auto min-w-0 truncate text-xs">{s.description}</span>
                )}
              </label>
            );
          })}
          {skills.length === 0 && <span className="text-muted-foreground text-xs">{tr("skill.none")}</span>}
        </div>
      </TabsContent>

      <TabsContent value="tools" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <p className="text-muted-foreground mb-3 text-xs">{tr("tools.desc")}</p>
        <div className="grid gap-2">
          {tools.map((t) => {
            const isTraffic = TRAFFIC_TOOL_KEYS.has(t.key);
            const gated = isTraffic && !captureOn;
            const id = `${baseId}-tool-${t.key}`;
            return (
              <label
                key={t.key}
                htmlFor={id}
                className={cn(
                  "border-border flex items-center gap-3 rounded-md border p-2.5 text-sm transition-colors duration-[120ms]",
                  gated
                    ? "bg-secondary text-muted-foreground cursor-not-allowed"
                    : "bg-card hover:bg-secondary cursor-pointer",
                )}
              >
                <Switch
                  id={id}
                  checked={t.agents.includes(agentKey)}
                  disabled={gated}
                  onCheckedChange={() => toggleTool(t)}
                />
                <span className="shrink-0 font-mono text-xs">{t.key}</span>
                {isTraffic && (
                  <Badge variant="secondary" className="px-1.5 py-0 text-[11px]">
                    {tr("tools.trafficBadge")}
                  </Badge>
                )}
                {!t.enabled && (
                  <Badge variant="destructive" className="px-1.5 py-0 text-[11px]">
                    {tr("tools.disabledBadge")}
                  </Badge>
                )}
                {gated ? (
                  <span className="text-muted-foreground ml-auto text-right text-xs">{tr("tools.needCapture")}</span>
                ) : (
                  t.description && (
                    <span className="text-muted-foreground ml-auto line-clamp-1 max-w-[55%] text-xs">
                      {t.description}
                    </span>
                  )
                )}
              </label>
            );
          })}
          {tools.length === 0 && <span className="text-muted-foreground text-xs">{tr("tools.none")}</span>}
        </div>
      </TabsContent>
    </>
  );
}
