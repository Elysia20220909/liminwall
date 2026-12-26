"use client";

import type * as React from "react";

import { ArrowLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import type { Agent, MCPServer, MissingSkill, SkillCall, SkillItem } from "@/lib/types";
import { cn } from "@/lib/utils";

import { fmtTime, type Selected, SkillsOverview } from "./skills-overview";

export function SkillDetailPane({
  className,
  skills,
  missing,
  selected,
  setSelected,
  selectedSkill,
  usageLoading,
  usageCalls,
  usageError,
  mcpOptions,
  detailMcps,
  toggleSkillMcp,
  agents,
  visibility,
  toggleVisibility,
  fileLoading,
  fileContent,
  setFileContent,
  dirty,
  setDirty,
  saving,
  saveFile,
  onBackToTree,
}: {
  className?: string;
  skills: SkillItem[];
  missing: MissingSkill[];
  selected: Selected | null;
  setSelected: React.Dispatch<React.SetStateAction<Selected | null>>;
  selectedSkill: SkillItem | null | undefined;
  usageLoading: boolean;
  usageCalls: SkillCall[];
  usageError?: string | null;
  mcpOptions: MCPServer[];
  detailMcps: string[];
  toggleSkillMcp: (skill: string, mcpName: string, on: boolean) => void;
  agents: Agent[];
  visibility: Record<string, string[]>;
  toggleVisibility: (skill: string, agentId: string, agentName: string) => void;
  fileLoading: boolean;
  fileContent: string;
  setFileContent: React.Dispatch<React.SetStateAction<string>>;
  dirty: boolean;
  setDirty: React.Dispatch<React.SetStateAction<boolean>>;
  saving: boolean;
  saveFile: () => void;
  onBackToTree?: () => void;
}) {
  const t = useTranslations("skillsPage");
  const formatCallSource = (c: SkillCall) => {
    if (c.task_id > 0) return t("taskRef", { id: c.task_id });
    if (c.session_id) return t("sessionRef");
    return "—";
  };

  let usageContent: React.ReactNode = null;
  if (usageLoading) {
    usageContent = <p className="text-xs text-muted-foreground">{t("loadingCalls")}</p>;
  } else if (usageCalls.length > 0) {
    usageContent = (
      <div className="rounded-[6px] border">
        <div className="border-b px-2 py-1 text-xs tabular-nums text-muted-foreground">
          {t("recentCallsCount", { count: usageCalls.length })}
        </div>
        <div className="max-h-56 overflow-y-auto">
          {usageCalls.map((c) => (
            <div
              key={`${c.ts}-${c.agent_key}-${c.task_id}-${c.session_id}`}
              className="flex items-center gap-2 border-b px-2 py-1 text-xs last:border-b-0"
            >
              <span className="shrink-0 tabular-nums text-muted-foreground">{fmtTime(c.ts, t("neverCalled"))}</span>
              <Badge variant="outline" className="max-w-32 truncate font-normal">
                {c.agent_key || "—"}
              </Badge>
              <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">{formatCallSource(c)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  } else if (!usageError) {
    usageContent = <p className="text-xs text-muted-foreground">{t("noCallsYet")}</p>;
  }

  return (
    <div className={cn("min-w-0 flex-1 flex-col overflow-auto p-4", className ?? "flex")}>
      {onBackToTree && selected && (
        <div className="mb-3 md:hidden">
          <Button type="button" size="sm" variant="outline" onClick={onBackToTree}>
            <ArrowLeftIcon className="size-3.5" />
            {t("backToTree")}
          </Button>
        </div>
      )}

      {!selected && (
        <SkillsOverview
          skills={skills}
          missing={missing}
          onSelect={(name) => setSelected({ skill: name, path: null })}
        />
      )}

      {selected && selected.path === null && selectedSkill && (
        <div className="max-w-5xl space-y-5">
          <div>
            <h2 className="font-mono text-base font-semibold [overflow-wrap:anywhere]">{selectedSkill.name}</h2>
            {selectedSkill.description && (
              <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{selectedSkill.description}</p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {selectedSkill.license && (
                <Badge variant="outline" className="text-xs font-normal">
                  License: {selectedSkill.license}
                </Badge>
              )}
              {selectedSkill.compatibility && (
                <Badge variant="secondary" className="text-xs font-normal [overflow-wrap:anywhere]">
                  {selectedSkill.compatibility}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-6 lg:flex-row-reverse lg:items-start">
            {/* ── 右侧：调用统计 ── */}
            <div className="space-y-2 lg:w-80 lg:shrink-0">
              <h3 className="text-xs font-medium text-muted-foreground">{t("callStats")}</h3>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-[6px] border p-2">
                  <p className="text-lg font-semibold tabular-nums">{selectedSkill.calls}</p>
                  <p className="text-xs text-muted-foreground">{t("totalCalls")}</p>
                </div>
                <div className="rounded-[6px] border p-2">
                  <p className="text-lg font-semibold tabular-nums">{selectedSkill.tasks}</p>
                  <p className="text-xs text-muted-foreground">{t("coveredTasks")}</p>
                </div>
                <div className="rounded-[6px] border p-2">
                  <p
                    className="truncate text-sm font-medium tabular-nums"
                    title={fmtTime(selectedSkill.last_used, t("neverCalled"))}
                  >
                    {fmtTime(selectedSkill.last_used, t("neverCalled"))}
                  </p>
                  <p className="text-xs text-muted-foreground">{t("recent")}</p>
                </div>
              </div>
              {selectedSkill.usage_agents.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-xs text-muted-foreground">{t("callers")}</span>
                  {selectedSkill.usage_agents.map((k) => (
                    <Badge key={k} variant="secondary" className="text-xs font-normal">
                      {k}
                    </Badge>
                  ))}
                </div>
              )}
              {usageError && (
                <p className="rounded-[6px] border border-input border-l-2 border-l-[var(--tone-red)] bg-secondary px-2.5 py-1.5 text-xs text-[var(--tone-red)] [overflow-wrap:anywhere]">
                  {t("usageLoadFailed", { msg: usageError })}
                </p>
              )}
              {usageContent}
            </div>

            {/* ── 左侧：关联 MCP + 可见性 ── */}
            <div className="space-y-5 lg:min-w-0 lg:flex-1">
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-muted-foreground">
                  {t("linkedMcp")}
                  <span className="ml-1 font-normal">{t("linkedMcpHint")}</span>
                </h3>
                {mcpOptions.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{t("noMcp")}</p>
                ) : (
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {mcpOptions.map((m) => (
                      <label key={m.id} className="flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox
                          checked={detailMcps.includes(m.name)}
                          onCheckedChange={(on) => toggleSkillMcp(selectedSkill.name, m.name, !!on)}
                        />
                        <span className="[overflow-wrap:anywhere]">{m.name}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-medium text-muted-foreground">{t("visibility")}</h3>
                <div className="space-y-2">
                  {agents.map((a) => (
                    <label key={a.key} className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={(visibility[selectedSkill.name] ?? []).includes(a.id)}
                        onCheckedChange={() => toggleVisibility(selectedSkill.name, a.id, a.name)}
                      />
                      <span className="[overflow-wrap:anywhere]">{a.name}</span>
                    </label>
                  ))}
                  {agents.length === 0 && <span className="text-xs text-muted-foreground">{t("noAgents")}</span>}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {selected && selected.path !== null && (
        <div className="flex h-full flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground [overflow-wrap:anywhere]">{selected.skill}</span>
            <span>/</span>
            <span className="font-mono [overflow-wrap:anywhere]">{selected.path}</span>
            <Button
              type="button"
              size="sm"
              variant={dirty ? "default" : "outline"}
              className="ml-auto"
              onClick={saveFile}
              disabled={!dirty || saving}
            >
              {saving ? t("saving") : t("save")}
            </Button>
          </div>
          {fileLoading ? (
            <p className="text-xs text-muted-foreground">{t("loading")}</p>
          ) : (
            <Textarea
              aria-label={`${selected.skill}/${selected.path}`}
              className="flex-1 resize-none font-mono text-xs"
              value={fileContent}
              onChange={(e) => {
                setFileContent(e.target.value);
                setDirty(true);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
