"use client";

import * as React from "react";

import { AlertCircleIcon, EyeIcon, PencilIcon, RotateCcwIcon, RotateCwIcon, SaveIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api, HttpError } from "@/lib/api";
import type { Agent, AgentDetail, MCPServer, PromptVar, PromptVersion, Settings, SkillItem, Tool } from "@/lib/types";

import { AgentResourceVisibilityTabs, AgentWrapupTab } from "./agent-editor-resources";
import { AgentTriggersTab } from "./agent-editor-triggers";
import {
  AgentPromptPreviewPanel,
  AgentVersionsSection,
  PromptResetDialog,
  PromptVariablesBar,
} from "./agent-editor-versions";

type LoadState = "loading" | "ready" | "not_found" | "error";

type ConfigDraft = {
  llmProfileId: string;
  maxTurns: string;
  runSecs: string;
  webSearch: boolean;
  interactiveShell: boolean;
};

const EMPTY_CONFIG: ConfigDraft = {
  llmProfileId: "",
  maxTurns: "0",
  runSecs: "600",
  webSearch: false,
  interactiveShell: false,
};

function toConfigDraft(agent: Agent): ConfigDraft {
  return {
    llmProfileId: agent.llm_profile_id != null ? String(agent.llm_profile_id) : "",
    maxTurns: String(agent.max_turns ?? 0),
    runSecs: String(agent.run_seconds ?? 600),
    webSearch: !!agent.web_search,
    interactiveShell: !!agent.interactive_shell,
  };
}

function AgentEditorSkeleton() {
  return (
    <div className="grid gap-4 p-4">
      <div className="flex gap-2">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-8 w-16" />
        <Skeleton className="h-8 w-16" />
      </div>
      <Skeleton className="h-36 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

// AgentEditor is the tabbed editor for one agent, used inside the agents-page
// drawer (and reused full-page for deep links). Config + prompt save explicitly;
// visibility + tool bindings toggle live.
export function AgentEditor({ agentKey, onSaved }: { agentKey: string; onSaved?: () => void }) {
  const tr = useTranslations("agentEditor");
  const baseId = React.useId();

  const [detail, setDetail] = React.useState<AgentDetail | null>(null);
  const [versions, setVersions] = React.useState<PromptVersion[]>([]);
  const [variables, setVariables] = React.useState<PromptVar[]>([]);
  const [mcp, setMcp] = React.useState<MCPServer[]>([]);
  const [skills, setSkills] = React.useState<SkillItem[]>([]);
  const [tools, setTools] = React.useState<Tool[]>([]);
  const [settings, setSettings] = React.useState<Settings | null>(null);
  const [loadState, setLoadState] = React.useState<LoadState>("loading");
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [config, setConfig] = React.useState<ConfigDraft>(EMPTY_CONFIG);
  const [llmProfiles, setLlmProfiles] = React.useState<NonNullable<AgentDetail["llm_profiles"]>>([]);
  const [prompt, setPrompt] = React.useState("");
  const [promptMode, setPromptMode] = React.useState<"edit" | "preview">("edit");
  const [preview, setPreview] = React.useState("");
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [previewError, setPreviewError] = React.useState<string | null>(null);
  const [resetPromptOpen, setResetPromptOpen] = React.useState(false);

  const [mcpVisible, setMcpVisible] = React.useState<number[]>([]);
  const [skillVisible, setSkillVisible] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState<Record<string, boolean>>({});

  const requestSeqRef = React.useRef(0);
  const previewSeqRef = React.useRef(0);
  const promptTextareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    let active = true;
    void Promise.allSettled([api.mcpServers(), api.skills(), api.tools(), api.settings()]).then(
      ([mcpRes, skillRes, toolRes, setRes]) => {
        if (!active) return;
        if (mcpRes.status === "fulfilled") setMcp(mcpRes.value);
        if (skillRes.status === "fulfilled") setSkills(skillRes.value);
        if (toolRes.status === "fulfilled") setTools(toolRes.value);
        if (setRes.status === "fulfilled") setSettings(setRes.value);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const reload = React.useCallback(
    async (opts?: { showLoading?: boolean }) => {
      const seq = ++requestSeqRef.current;
      if (opts?.showLoading) {
        setLoadState("loading");
        setLoadError(null);
      }
      try {
        const d = await api.getAgent(agentKey);
        if (seq !== requestSeqRef.current) return;
        setDetail(d);
        setPrompt(d.prompt);
        setVariables(d.variables);
        setVersions(d.versions);
        setMcpVisible(d.visibility.mcp);
        setSkillVisible(d.visibility.skill);
        setLlmProfiles(d.llm_profiles ?? []);
        setConfig(toConfigDraft(d.agent));
        setLoadError(null);
        setLoadState("ready");
      } catch (e) {
        if (seq !== requestSeqRef.current) return;
        if (e instanceof HttpError && e.status === 404) {
          setDetail(null);
          setLoadError(null);
          setLoadState("not_found");
        } else {
          setLoadError(e instanceof Error ? e.message : String(e));
          setLoadState("error");
        }
      }
    },
    [agentKey],
  );

  React.useEffect(() => {
    setDetail(null);
    setPromptMode("edit");
    setPreview("");
    setPreviewError(null);
    setResetPromptOpen(false);
    void reload({ showLoading: true });
  }, [reload]);

  async function runBusy(key: string, fn: () => Promise<void>) {
    if (busy[key]) return;
    setBusy((prev) => ({ ...prev, [key]: true }));
    try {
      await fn();
    } finally {
      setBusy((prev) => ({ ...prev, [key]: false }));
    }
  }

  const showConfig = agentKey !== "mainagent" && agentKey !== "goals";
  const showWebSearch = agentKey !== "goals";
  const showInteractiveShell = agentKey !== "goals";
  const isCustom = !!detail && !detail.agent.builtin;
  const captureOn = !!settings?.traffic_capture;
  const webSearchGlobalOn = !!settings?.web_search_enabled;

  const baseConfig = detail ? toConfigDraft(detail.agent) : null;
  const configDirty =
    !!baseConfig &&
    (config.llmProfileId !== baseConfig.llmProfileId ||
      (showConfig && (config.maxTurns !== baseConfig.maxTurns || config.runSecs !== baseConfig.runSecs)) ||
      (showWebSearch && config.webSearch !== baseConfig.webSearch) ||
      (showInteractiveShell && config.interactiveShell !== baseConfig.interactiveShell));
  const promptDirty = !!detail && prompt !== detail.prompt;

  async function doPreview() {
    const seq = ++previewSeqRef.current;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const r = await api.previewAgentPrompt(agentKey, prompt);
      if (seq !== previewSeqRef.current) return;
      if (r.error) {
        setPreview("");
        setPreviewError(tr("preview.renderError", { error: r.error }));
      } else {
        setPreview(r.rendered);
      }
    } catch (e) {
      if (seq !== previewSeqRef.current) return;
      setPreview("");
      setPreviewError(tr("preview.failed", { error: (e as Error).message }));
    } finally {
      if (seq === previewSeqRef.current) setPreviewLoading(false);
    }
  }

  function insertVariable(name: string) {
    const token = `{{.${name}}}`;
    const el = promptTextareaRef.current;
    if (promptMode !== "edit" || !el) {
      setPromptMode("edit");
      setPrompt((p) => `${p}${token}`);
      return;
    }
    const start = el.selectionStart ?? prompt.length;
    const end = el.selectionEnd ?? start;
    const nextCaret = start + token.length;
    setPrompt(`${prompt.slice(0, start)}${token}${prompt.slice(end)}`);
    requestAnimationFrame(() => {
      const target = promptTextareaRef.current;
      if (target) {
        target.focus();
        target.setSelectionRange(nextCaret, nextCaret);
      }
    });
  }

  async function saveConfig() {
    await runBusy("config", async () => {
      try {
        const patch: Parameters<typeof api.saveAgentConfig>[1] = {
          llm_profile_id: config.llmProfileId === "" ? null : Number(config.llmProfileId),
        };
        if (showConfig) {
          patch.max_turns = Math.max(0, Math.floor(Number(config.maxTurns) || 0));
          patch.run_seconds = Math.max(0, Math.floor(Number(config.runSecs) || 0));
        }
        if (showWebSearch) patch.web_search = config.webSearch;
        if (showInteractiveShell) patch.interactive_shell = config.interactiveShell;
        await api.saveAgentConfig(agentKey, patch);
        toast.success(tr("toast.configSaved"));
        await reload();
        onSaved?.();
      } catch (e) {
        toast.error(tr("toast.saveFailed", { error: (e as Error).message }));
      }
    });
  }

  async function savePrompt() {
    await runBusy("prompt", async () => {
      try {
        const r = await api.saveAgentPrompt(agentKey, prompt);
        toast.success(tr("toast.savedVersion", { version: r.version }));
        await reload();
        onSaved?.();
      } catch (e) {
        toast.error(tr("toast.saveFailed", { error: (e as Error).message }));
      }
    });
  }

  async function resetPrompt() {
    await runBusy("resetPrompt", async () => {
      try {
        const r = await api.resetAgentPrompt(agentKey);
        toast.success(tr("toast.resetToDefaultVersion", { version: r.version }));
        setResetPromptOpen(false);
        setPromptMode("edit");
        await reload();
        onSaved?.();
      } catch (e) {
        toast.error(tr("toast.resetFailed", { error: (e as Error).message }));
      }
    });
  }

  async function applyVis(nextMcp: number[], nextSkill: string[], okMsg: string) {
    const prevMcp = mcpVisible;
    const prevSkill = skillVisible;
    setMcpVisible(nextMcp);
    setSkillVisible(nextSkill);
    try {
      await api.setAgentVisibility(agentKey, nextMcp, nextSkill);
      toast.success(okMsg);
      onSaved?.();
    } catch (e) {
      setMcpVisible(prevMcp);
      setSkillVisible(prevSkill);
      toast.error(tr("toast.saveFailed", { error: (e as Error).message }));
    }
  }

  async function toggleTool(t: Tool) {
    const on = t.agents.includes(agentKey);
    const nextAgents = on ? t.agents.filter((k) => k !== agentKey) : [...t.agents, agentKey];
    setTools((ts) => ts.map((x) => (x.key === t.key ? { ...x, agents: nextAgents } : x)));
    try {
      await api.saveTool(t.key, {
        description: t.description,
        schema: t.schema,
        agents: nextAgents,
        enabled: t.enabled,
      });
      toast.success(on ? tr("toast.toolUnbound", { key: t.key }) : tr("toast.toolBound", { key: t.key }));
      onSaved?.();
    } catch (e) {
      toast.error(tr("toast.toolBindFailed", { error: (e as Error).message }));
      void reload();
      api
        .tools()
        .then(setTools)
        .catch(() => {
          /* ignore refresh failure */
        });
    }
  }

  function toggleMcp(id: number) {
    const on = mcpVisible.includes(id);
    const name = mcp.find((m) => m.id === id)?.name ?? String(id);
    void applyVis(
      on ? mcpVisible.filter((x) => x !== id) : [...mcpVisible, id],
      skillVisible,
      on ? tr("toast.mcpVisOff", { name }) : tr("toast.mcpVisOn", { name }),
    );
  }

  function toggleSkill(name: string) {
    const on = skillVisible.includes(name);
    void applyVis(
      mcpVisible,
      on ? skillVisible.filter((x) => x !== name) : [...skillVisible, name],
      on ? tr("toast.skillVisOff", { name }) : tr("toast.skillVisOn", { name }),
    );
  }

  const handleTriggerPolicySaved = React.useCallback(() => {
    void reload();
    onSaved?.();
  }, [reload, onSaved]);

  if (loadState === "loading") return <AgentEditorSkeleton />;
  if (loadState === "not_found") {
    return <div className="text-muted-foreground p-6 text-center text-sm">{tr("notFound", { key: agentKey })}</div>;
  }
  if (loadState === "error") {
    return (
      <div className="p-4">
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>{tr("loadFailedTitle")}</AlertTitle>
          <AlertDescription className="grid gap-3">
            <span>{loadError}</span>
            <div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void reload({ showLoading: true });
                }}
              >
                <RotateCwIcon /> {tr("retry")}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const ids = {
    llm: `${baseId}-llm`,
    maxTurns: `${baseId}-max-turns`,
    runSecs: `${baseId}-run-secs`,
    webSearch: `${baseId}-web-search`,
    shell: `${baseId}-shell`,
    prompt: `${baseId}-prompt`,
  };

  return (
    <Tabs defaultValue="prompt" className="flex min-h-0 flex-1 flex-col">
      <TabsList className="mx-4 mt-2 max-w-[calc(100%-2rem)] justify-start overflow-x-auto">
        <TabsTrigger value="prompt" className="flex-none">
          {tr("tab.prompt")}
        </TabsTrigger>
        <TabsTrigger value="wrapup" className="flex-none">
          {tr("tab.wrapup")}
        </TabsTrigger>
        <TabsTrigger value="mcp" className="flex-none">
          MCP
        </TabsTrigger>
        <TabsTrigger value="skill" className="flex-none">
          Skill
        </TabsTrigger>
        <TabsTrigger value="tools" className="flex-none">
          Tools
        </TabsTrigger>
        {isCustom && (
          <TabsTrigger value="triggers" className="flex-none">
            {tr("tab.triggers")}
          </TabsTrigger>
        )}
      </TabsList>

      {/* Config + Prompt */}
      <TabsContent value="prompt" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <div className="grid gap-4">
          <div className="border-border bg-card grid gap-3 rounded-md border p-3">
            <div className="grid gap-1.5">
              <Label htmlFor={ids.llm} className="text-xs">
                {tr("llm.label")}
              </Label>
              <div className="flex flex-wrap items-center gap-3">
                <Select
                  value={config.llmProfileId || "__follow__"}
                  onValueChange={(v) => setConfig((c) => ({ ...c, llmProfileId: v === "__follow__" ? "" : v }))}
                >
                  <SelectTrigger id={ids.llm} className="h-8 w-full max-w-72">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__follow__">{tr("llm.follow")}</SelectItem>
                    {llmProfiles.map((p) => (
                      <SelectItem key={p.id} value={String(p.id)}>
                        {p.name}({p.model}){p.is_default ? tr("llm.defaultSuffix") : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-muted-foreground max-w-md text-xs">{tr("llm.hint")}</span>
              </div>
            </div>

            {showConfig && (
              <div className="flex flex-wrap items-end gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor={ids.maxTurns} className="text-xs">
                    {tr("config.maxTurns")}
                  </Label>
                  <Input
                    id={ids.maxTurns}
                    type="number"
                    min={0}
                    className="h-8 w-32 tabular-nums"
                    value={config.maxTurns}
                    onChange={(e) => setConfig((c) => ({ ...c, maxTurns: e.target.value }))}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={ids.runSecs} className="text-xs">
                    {tr("config.runSeconds")}
                  </Label>
                  <Input
                    id={ids.runSecs}
                    type="number"
                    min={0}
                    className="h-8 w-32 tabular-nums"
                    value={config.runSecs}
                    onChange={(e) => setConfig((c) => ({ ...c, runSecs: e.target.value }))}
                  />
                </div>
              </div>
            )}

            {showWebSearch && (
              <div className="border-border flex items-center gap-3 border-t pt-3">
                <Switch
                  id={ids.webSearch}
                  checked={config.webSearch}
                  disabled={!webSearchGlobalOn}
                  onCheckedChange={(v) => setConfig((c) => ({ ...c, webSearch: v }))}
                />
                <div className="grid gap-0.5">
                  <Label htmlFor={ids.webSearch} className="text-sm">
                    {tr("webSearch.label")}
                  </Label>
                  <span className="text-muted-foreground text-xs">
                    {webSearchGlobalOn ? tr("webSearch.onHint") : tr("webSearch.offHint")}
                  </span>
                </div>
              </div>
            )}

            {showInteractiveShell && (
              <div className="border-border flex items-center gap-3 border-t pt-3">
                <Switch
                  id={ids.shell}
                  checked={config.interactiveShell}
                  onCheckedChange={(v) => setConfig((c) => ({ ...c, interactiveShell: v }))}
                />
                <div className="grid gap-0.5">
                  <Label htmlFor={ids.shell} className="text-sm">
                    {tr("shell.label")}
                  </Label>
                  <span className="text-muted-foreground text-xs">{tr("shell.hint")}</span>
                </div>
              </div>
            )}

            <div className="border-border flex flex-wrap items-center gap-3 border-t pt-3">
              <Button
                size="sm"
                variant="outline"
                disabled={!configDirty || !!busy.config}
                onClick={() => {
                  void saveConfig();
                }}
              >
                <SaveIcon /> {busy.config ? tr("config.saving") : tr("config.save")}
              </Button>
              {configDirty && <span className="text-muted-foreground text-xs">{tr("unsaved")}</span>}
            </div>
          </div>

          <PromptVariablesBar variables={variables} onInsert={insertVariable} />

          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor={ids.prompt} className="text-xs">
                {tr("prompt.bodyLabel")}
              </Label>
              <div className="border-border bg-secondary inline-flex items-center rounded-md border p-0.5">
                <Button
                  type="button"
                  size="xs"
                  variant={promptMode === "edit" ? "outline" : "ghost"}
                  aria-pressed={promptMode === "edit"}
                  onClick={() => setPromptMode("edit")}
                >
                  <PencilIcon /> {tr("prompt.modeEdit")}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={promptMode === "preview" ? "outline" : "ghost"}
                  aria-pressed={promptMode === "preview"}
                  onClick={() => {
                    setPromptMode("preview");
                    void doPreview();
                  }}
                >
                  <EyeIcon /> {tr("prompt.modePreview")}
                </Button>
              </div>
            </div>

            {promptMode === "edit" ? (
              <Textarea
                id={ids.prompt}
                ref={promptTextareaRef}
                className="font-mono text-xs"
                rows={16}
                value={prompt}
                placeholder={tr("prompt.placeholder")}
                onChange={(e) => setPrompt(e.target.value)}
              />
            ) : (
              <AgentPromptPreviewPanel
                preview={preview}
                loading={previewLoading}
                error={previewError}
                onRefresh={() => {
                  void doPreview();
                }}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={!promptDirty || !!busy.prompt || !!busy.resetPrompt}
              onClick={() => {
                void savePrompt();
              }}
            >
              <SaveIcon /> {busy.prompt ? tr("saving") : tr("prompt.saveVersion")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!!busy.prompt || !!busy.resetPrompt}
              onClick={() => setResetPromptOpen(true)}
            >
              <RotateCcwIcon /> {tr("prompt.resetDefault")}
            </Button>
            {promptDirty && <span className="text-muted-foreground text-xs">{tr("unsaved")}</span>}
          </div>

          <PromptResetDialog
            open={resetPromptOpen}
            busy={!!busy.resetPrompt}
            onOpenChange={setResetPromptOpen}
            onConfirm={() => {
              void resetPrompt();
            }}
          />

          <Separator />

          <AgentVersionsSection
            key={agentKey}
            versions={versions}
            onLoadToEditor={(ver) => {
              setPrompt(ver.template_text);
              setPromptMode("edit");
              toast.success(tr("toast.loadedToEditor", { version: ver.version }));
            }}
          />
        </div>
      </TabsContent>

      <AgentWrapupTab agentKey={agentKey} detail={detail} onReload={reload} />

      <AgentResourceVisibilityTabs
        agentKey={agentKey}
        mcp={mcp}
        mcpVisible={mcpVisible}
        toggleMcp={toggleMcp}
        skills={skills}
        skillVisible={skillVisible}
        toggleSkill={toggleSkill}
        tools={tools}
        captureOn={captureOn}
        toggleTool={(t) => {
          void toggleTool(t);
        }}
      />

      {isCustom && detail && (
        <TabsContent value="triggers" className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <AgentTriggersTab agentKey={agentKey} agent={detail.agent} tools={tools} onSaved={handleTriggerPolicySaved} />
        </TabsContent>
      )}
    </Tabs>
  );
}
