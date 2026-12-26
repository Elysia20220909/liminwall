"use client";

import * as React from "react";

import { AlertCircleIcon, PencilIcon, RotateCwIcon, SaveIcon, Trash2Icon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { Agent, AgentTrigger, Tool } from "@/lib/types";
import { cn } from "@/lib/utils";

import { ConfirmActionDialog } from "./agent-editor-versions";

export { computeDiff, type DiffLine, DiffView } from "./agent-editor-versions";

type TriggerPayload = Omit<AgentTrigger, "id" | "agent_key" | "last_fire" | "enabled">;
type TriggerForm = Omit<TriggerPayload, "interval_sec"> & { on_interval: boolean; interval_sec_text: string };

const EMPTY_FORM: TriggerForm = {
  on_interval: false,
  interval_sec_text: "60",
  interval_message: "",
  on_finding: false,
  finding_message: "",
  on_goal_met: false,
  goal_message: "",
  on_task_timeout: false,
  task_timeout_message: "",
  on_tool_call: false,
  tool_call_message: "",
  tool_names: [],
  on_task_create: false,
  task_create_message: "",
};

const SIMPLE_CONDITIONS = [
  ["on_finding", "finding_message", "triggers.onFinding", "triggers.msgLabel.finding", "triggers.findingPlaceholder"],
  ["on_goal_met", "goal_message", "triggers.onGoalMet", "triggers.msgLabel.goal", "triggers.goalPlaceholder"],
  [
    "on_task_timeout",
    "task_timeout_message",
    "triggers.onTaskTimeout",
    "triggers.msgLabel.taskTimeout",
    "triggers.taskTimeoutPlaceholder",
  ],
  [
    "on_task_create",
    "task_create_message",
    "triggers.onTaskCreate",
    "triggers.msgLabel.taskCreate",
    "triggers.taskCreatePlaceholder",
  ],
] as const;

const MERGE_POLICY_DESC = {
  by_task: "triggers.policyByTask",
  all: "triggers.policyAll",
  none: "triggers.policyNone",
} as const;

function formFromTrigger(t: AgentTrigger): TriggerForm {
  const { id: _id, agent_key: _ak, last_fire: _lf, enabled: _en, interval_sec, ...rest } = t;
  return { ...rest, on_interval: interval_sec > 0, interval_sec_text: interval_sec > 0 ? String(interval_sec) : "60" };
}

function buildTriggerBody(form: TriggerForm, intervalSec: number): TriggerPayload {
  const { on_interval: _oi, interval_sec_text: _ist, ...rest } = form;
  return {
    ...rest,
    interval_sec: intervalSec,
    interval_message: form.interval_message.trim(),
    finding_message: form.finding_message.trim(),
    goal_message: form.goal_message.trim(),
    task_timeout_message: form.task_timeout_message.trim(),
    tool_call_message: form.tool_call_message.trim(),
    task_create_message: form.task_create_message.trim(),
    tool_names: form.on_tool_call ? form.tool_names : [],
  };
}

function collectTriggerDetails(
  t: AgentTrigger,
  tr: ReturnType<typeof useTranslations<"agentEditor">>,
): { key: string; text: string; mono?: boolean }[] {
  const details: { key: string; text: string; mono?: boolean }[] = [];
  if (t.interval_sec > 0 && t.interval_message)
    details.push({ key: "iv", text: tr("triggers.detail.interval", { msg: t.interval_message }) });
  if (t.on_finding && t.finding_message)
    details.push({ key: "fn", text: tr("triggers.detail.finding", { msg: t.finding_message }) });
  if (t.on_goal_met && t.goal_message)
    details.push({ key: "gl", text: tr("triggers.detail.goal", { msg: t.goal_message }) });
  if (t.on_task_timeout && t.task_timeout_message)
    details.push({ key: "to", text: tr("triggers.detail.timeout", { msg: t.task_timeout_message }) });
  if (t.on_task_create && t.task_create_message)
    details.push({ key: "tc", text: tr("triggers.detail.taskCreate", { msg: t.task_create_message }) });
  if (t.on_tool_call) {
    details.push({
      key: "tl",
      mono: true,
      text: tr("triggers.detail.tools", { tools: t.tool_names.join(", ") || tr("triggers.detail.toolsNone") }),
    });
    if (t.tool_call_message)
      details.push({ key: "tm", text: tr("triggers.detail.message", { msg: t.tool_call_message }) });
  }
  return details;
}

// AgentTriggersTab manages a custom agent's P3 triggers: policy + create/edit + list.
export function AgentTriggersTab({
  agentKey,
  agent,
  tools: providedTools,
  onSaved,
}: {
  agentKey: string;
  agent?: Agent;
  tools?: Tool[];
  onSaved?: () => void;
}) {
  const tr = useTranslations("agentEditor");
  const baseId = React.useId();

  const [triggers, setTriggers] = React.useState<AgentTrigger[]>([]);
  const [loadingTriggers, setLoadingTriggers] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [fallbackTools, setFallbackTools] = React.useState<Tool[]>([]);
  const tools = providedTools ?? fallbackTools;

  const [runMode, setRunMode] = React.useState<"serial" | "parallel">(agent?.trigger_run_mode ?? "serial");
  const [mergeMode, setMergeMode] = React.useState<"by_task" | "all" | "none">(agent?.trigger_merge_mode ?? "all");
  const [maxParallel, setMaxParallel] = React.useState(String(agent?.trigger_max_parallel ?? 5));
  const [savingPolicy, setSavingPolicy] = React.useState(false);

  const [form, setForm] = React.useState<TriggerForm>(EMPTY_FORM);
  const [saving, setSaving] = React.useState(false);
  const [editingId, setEditingId] = React.useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = React.useState<AgentTrigger | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const seqRef = React.useRef(0);

  React.useEffect(() => {
    setRunMode(agent?.trigger_run_mode ?? "serial");
    setMergeMode(agent?.trigger_merge_mode ?? "all");
    setMaxParallel(String(agent?.trigger_max_parallel ?? 5));
  }, [agent?.trigger_run_mode, agent?.trigger_merge_mode, agent?.trigger_max_parallel]);

  const reload = React.useCallback(async () => {
    const seq = ++seqRef.current;
    setLoadingTriggers(true);
    setLoadError(null);
    try {
      const list = await api.agentTriggers(agentKey);
      if (seq !== seqRef.current) return;
      setTriggers(list);
    } catch (e) {
      if (seq !== seqRef.current) return;
      setLoadError(e instanceof Error ? e.message : String(e));
    } finally {
      if (seq === seqRef.current) setLoadingTriggers(false);
    }
  }, [agentKey]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  React.useEffect(() => {
    if (providedTools !== undefined) return;
    let cancelled = false;
    api
      .tools()
      .then((list) => {
        if (!cancelled) setFallbackTools(list);
      })
      .catch(() => {
        /* Fallback tool load failure keeps empty list */
      });
    return () => {
      cancelled = true;
    };
  }, [providedTools]);

  async function saveBehavior(
    patch: {
      trigger_run_mode?: "serial" | "parallel";
      trigger_merge_mode?: "by_task" | "all" | "none";
      trigger_max_parallel?: number;
    },
    rollback: () => void,
  ) {
    setSavingPolicy(true);
    try {
      await api.saveAgentConfig(agentKey, patch);
      toast.success(tr("triggers.policySaved"));
      onSaved?.();
    } catch (e) {
      rollback();
      toast.error(tr("triggers.savePolicyFailed", { error: (e as Error).message }));
    } finally {
      setSavingPolicy(false);
    }
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  function startEdit(t: AgentTrigger) {
    setEditingId(t.id);
    setForm(formFromTrigger(t));
  }

  function toggleTool(key: string) {
    setForm((prev) => ({
      ...prev,
      tool_names: prev.tool_names.includes(key) ? prev.tool_names.filter((k) => k !== key) : [...prev.tool_names, key],
    }));
  }

  async function submit() {
    const n = form.on_interval ? Math.max(1, Math.floor(Number(form.interval_sec_text) || 0)) : 0;
    const hasCond =
      n > 0 || form.on_finding || form.on_goal_met || form.on_task_timeout || form.on_tool_call || form.on_task_create;
    if (!hasCond) {
      toast.error(tr("triggers.errNoCondition"));
      return;
    }
    if (form.on_tool_call && form.tool_names.length === 0) {
      toast.error(tr("triggers.errNoTool"));
      return;
    }
    const body = buildTriggerBody(form, n);
    setSaving(true);
    try {
      if (editingId != null) {
        const cur = triggers.find((x) => x.id === editingId);
        await api.updateTrigger(editingId, { ...body, enabled: cur?.enabled ?? true });
        toast.success(tr("triggers.savedEdit"));
      } else {
        await api.createTrigger(agentKey, { ...body, enabled: true });
        toast.success(tr("triggers.added"));
      }
      resetForm();
      await reload();
    } catch (e) {
      const msg = (e as Error).message;
      toast.error(
        editingId != null ? tr("triggers.saveEditFailed", { error: msg }) : tr("triggers.addFailed", { error: msg }),
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleEnabled(t: AgentTrigger) {
    const { id, agent_key: _ak, last_fire: _lf, ...rest } = t;
    try {
      await api.updateTrigger(id, { ...rest, enabled: !t.enabled });
      await reload();
    } catch (e) {
      toast.error(tr("toast.saveFailed", { error: (e as Error).message }));
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    const targetId = pendingDelete.id;
    setDeleting(true);
    try {
      await api.deleteTrigger(targetId);
      if (editingId === targetId) resetForm();
      setPendingDelete(null);
      toast.success(tr("triggers.deleted"));
      await reload();
    } catch (e) {
      toast.error(tr("triggers.deleteFailed", { error: (e as Error).message }));
    } finally {
      setDeleting(false);
    }
  }

  function condLabel(t: AgentTrigger): string {
    const parts: string[] = [];
    if (t.interval_sec > 0) parts.push(tr("triggers.cond.everyN", { sec: t.interval_sec }));
    if (t.on_finding) parts.push(tr("triggers.cond.finding"));
    if (t.on_goal_met) parts.push(tr("triggers.cond.goalMet"));
    if (t.on_task_timeout) parts.push(tr("triggers.cond.taskTimeout"));
    if (t.on_tool_call) parts.push(tr("triggers.cond.toolCall", { count: t.tool_names.length }));
    if (t.on_task_create) parts.push(tr("triggers.cond.taskCreate"));
    return parts.join(" · ") || tr("triggers.cond.none");
  }

  const runModeId = `${baseId}-run-mode`;
  const mergeModeId = `${baseId}-merge-mode`;
  const maxParallelId = `${baseId}-max-parallel`;
  const intervalId = `${baseId}-interval`;
  const policyDescKey = runMode === "parallel" ? "triggers.policyParallel" : MERGE_POLICY_DESC[mergeMode];

  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground text-xs">{tr.rich("triggers.desc", { b: (c) => <b>{c}</b> })}</p>

      {/* Post-trigger execution policy */}
      <div className="border-border bg-card grid gap-3 rounded-md border p-3">
        <h3 className="text-muted-foreground text-xs font-medium">{tr("triggers.policyLabel")}</h3>
        <div className="flex flex-wrap items-end gap-4">
          <div className="grid gap-1">
            <Label htmlFor={runModeId} className="text-xs">
              {tr("triggers.runMode")}
            </Label>
            <Select
              value={runMode}
              disabled={savingPolicy}
              onValueChange={(v) => {
                const prev = runMode;
                const rm = v as "serial" | "parallel";
                setRunMode(rm);
                void saveBehavior({ trigger_run_mode: rm }, () => setRunMode(prev));
              }}
            >
              <SelectTrigger id={runModeId} size="sm" className="h-8 w-full max-w-44 min-w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="serial">{tr("triggers.serial")}</SelectItem>
                <SelectItem value="parallel">{tr("triggers.parallel")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-1">
            <Label htmlFor={mergeModeId} className="text-xs">
              {tr("triggers.mergeMode")}
            </Label>
            <Select
              value={mergeMode}
              disabled={runMode === "parallel" || savingPolicy}
              onValueChange={(v) => {
                const prev = mergeMode;
                const mm = v as "by_task" | "all" | "none";
                setMergeMode(mm);
                void saveBehavior({ trigger_merge_mode: mm }, () => setMergeMode(prev));
              }}
            >
              <SelectTrigger id={mergeModeId} size="sm" className="h-8 w-full max-w-48 min-w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="by_task">{tr("triggers.mergeByTask")}</SelectItem>
                <SelectItem value="all">{tr("triggers.mergeAll")}</SelectItem>
                <SelectItem value="none">{tr("triggers.mergeNone")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {runMode === "parallel" && (
            <div className="grid gap-1">
              <Label htmlFor={maxParallelId} className="text-xs">
                {tr("triggers.maxParallel")}
              </Label>
              <Input
                id={maxParallelId}
                type="number"
                min={0}
                disabled={savingPolicy}
                className="h-8 w-28 tabular-nums"
                value={maxParallel}
                onChange={(e) => setMaxParallel(e.target.value)}
                onBlur={() => {
                  const n = Math.max(0, Math.floor(Number(maxParallel) || 0));
                  const prevSaved = agent?.trigger_max_parallel ?? 5;
                  setMaxParallel(String(n));
                  if (n === prevSaved) return;
                  void saveBehavior({ trigger_max_parallel: n }, () => setMaxParallel(String(prevSaved)));
                }}
              />
            </div>
          )}
        </div>
        <p className="text-muted-foreground text-xs">{tr(policyDescKey)}</p>
      </div>

      {/* Add / Edit trigger form */}
      <div className="border-border bg-card grid gap-3 rounded-md border p-3">
        <h3 className="text-muted-foreground text-xs font-medium tabular-nums">
          {editingId != null ? tr("triggers.editTitle", { id: editingId }) : tr("triggers.addTitle")}
        </h3>

        <div className="grid gap-1.5">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox
              checked={form.on_interval}
              onCheckedChange={(v) => setForm((prev) => ({ ...prev, on_interval: !!v }))}
            />
            {tr("triggers.onInterval")}
          </label>
          {form.on_interval && (
            <div className="grid gap-1.5">
              <div className="flex items-center gap-2">
                <Label htmlFor={intervalId} className="text-xs">
                  {tr("triggers.every")}
                </Label>
                <Input
                  id={intervalId}
                  type="number"
                  min={1}
                  className="h-8 w-24 tabular-nums"
                  value={form.interval_sec_text}
                  onChange={(e) => setForm((prev) => ({ ...prev, interval_sec_text: e.target.value }))}
                />
                <span className="text-muted-foreground text-xs">{tr("triggers.seconds")}</span>
              </div>
              <Textarea
                id={`${baseId}-interval-msg`}
                aria-label={tr("triggers.msgLabel.interval")}
                className="text-xs"
                rows={2}
                value={form.interval_message}
                placeholder={tr("triggers.intervalPlaceholder")}
                onChange={(e) => setForm((prev) => ({ ...prev, interval_message: e.target.value }))}
              />
            </div>
          )}
        </div>

        {SIMPLE_CONDITIONS.map(([flag, msg, label, aria, ph]) => (
          <div key={flag} className="grid gap-1.5">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={form[flag]} onCheckedChange={(v) => setForm((prev) => ({ ...prev, [flag]: !!v }))} />
              {tr(label)}
            </label>
            {form[flag] && (
              <Textarea
                id={`${baseId}-${msg}`}
                aria-label={tr(aria)}
                className="text-xs"
                rows={2}
                value={form[msg]}
                placeholder={tr(ph)}
                onChange={(e) => setForm((prev) => ({ ...prev, [msg]: e.target.value }))}
              />
            )}
          </div>
        ))}

        <div className="grid gap-1.5">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <Checkbox
              checked={form.on_tool_call}
              onCheckedChange={(v) => setForm((prev) => ({ ...prev, on_tool_call: !!v }))}
            />
            {tr("triggers.onToolCall")}
          </label>
          {form.on_tool_call && (
            <div className="grid gap-1.5">
              <div className="text-muted-foreground text-xs tabular-nums">
                {tr.rich("triggers.toolSelectHint", { b: (c) => <b>{c}</b>, count: form.tool_names.length })}
              </div>
              <div className="border-border max-h-40 overflow-y-auto rounded-md border p-2">
                {tools.length === 0 && (
                  <span className="text-muted-foreground text-xs">{tr("triggers.toolListEmpty")}</span>
                )}
                <div className="grid gap-1">
                  {tools.map((tool) => (
                    <label
                      key={tool.key}
                      className="hover:bg-secondary flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 text-xs transition-colors duration-[120ms]"
                    >
                      <Checkbox
                        className="mt-0.5"
                        checked={form.tool_names.includes(tool.key)}
                        onCheckedChange={() => toggleTool(tool.key)}
                      />
                      <span className="min-w-0">
                        <span className="font-mono font-medium">{tool.key}</span>
                        {tool.description && (
                          <span className="text-muted-foreground line-clamp-1"> {tool.description}</span>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <Textarea
                id={`${baseId}-tool-call-msg`}
                aria-label={tr("triggers.msgLabel.toolCall")}
                className="text-xs"
                rows={2}
                value={form.tool_call_message}
                placeholder={tr("triggers.toolCallPlaceholder")}
                onChange={(e) => setForm((prev) => ({ ...prev, tool_call_message: e.target.value }))}
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => {
              void submit();
            }}
            disabled={saving}
          >
            <SaveIcon /> {editingId != null ? tr("triggers.saveEdit") : tr("triggers.add")}
          </Button>
          {editingId != null && (
            <Button size="sm" variant="ghost" onClick={resetForm} disabled={saving}>
              <XIcon /> {tr("triggers.cancelEdit")}
            </Button>
          )}
        </div>
      </div>

      {/* Existing triggers */}
      <div className="grid gap-2">
        <h3 className="text-muted-foreground text-xs font-medium">{tr("triggers.existing")}</h3>
        {loadError && (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>{tr("triggers.loadFailedTitle")}</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{loadError}</span>
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  void reload();
                }}
              >
                <RotateCwIcon /> {tr("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {loadingTriggers && triggers.length === 0 && !loadError && (
          <div className="grid gap-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        )}
        {!loadingTriggers && !loadError && triggers.length === 0 && (
          <span className="text-muted-foreground text-xs">{tr("triggers.existingNone")}</span>
        )}
        {triggers.map((t) => {
          const label = condLabel(t);
          const details = collectTriggerDetails(t, tr);

          return (
            <div
              key={t.id}
              className={cn(
                "border-border bg-card flex items-start gap-2 rounded-md border p-2.5 text-sm transition-colors duration-[120ms]",
                editingId === t.id && "border-primary bg-secondary",
              )}
            >
              <Switch
                checked={t.enabled}
                aria-label={tr("triggers.toggleAria", { label })}
                onCheckedChange={() => {
                  void toggleEnabled(t);
                }}
                className="mt-0.5"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium tabular-nums">{label}</span>
                  {!t.enabled && (
                    <Badge variant="destructive" className="px-1.5 py-0 text-[11px]">
                      {tr("tools.disabledBadge")}
                    </Badge>
                  )}
                </div>
                {details.length > 0 && (
                  <div className="text-muted-foreground grid gap-0.5 text-xs">
                    {details.map((d) => (
                      <div key={d.key} className={cn("line-clamp-1", d.mono && "font-mono")}>
                        {d.text}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:text-foreground"
                onClick={() => startEdit(t)}
                aria-label={tr("triggers.editAria", { label })}
                title={tr("triggers.edit")}
              >
                <PencilIcon className="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:text-destructive"
                onClick={() => setPendingDelete(t)}
                aria-label={tr("triggers.deleteAria", { label })}
                title={tr("triggers.delete")}
              >
                <Trash2Icon className="size-3.5" />
              </Button>
            </div>
          );
        })}
      </div>

      <ConfirmActionDialog
        open={pendingDelete !== null}
        busy={deleting}
        title={tr("triggers.deleteConfirmTitle")}
        description={pendingDelete ? tr("triggers.deleteConfirmDesc", { label: condLabel(pendingDelete) }) : ""}
        cancelLabel={tr("prompt.cancel")}
        confirmLabel={tr("triggers.delete")}
        busyLabel={tr("triggers.deleting")}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        onConfirm={() => {
          void confirmDelete();
        }}
      />
    </div>
  );
}
