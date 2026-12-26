"use client";

import * as React from "react";

import { useSearchParams } from "next/navigation";

import { AlertTriangleIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import type { Agent, MCPServer, MissingSkill, SkillCall, SkillItem } from "@/lib/types";
import { cn } from "@/lib/utils";

import { SkillDetailPane } from "./_components/skill-detail-pane";
import { SkillTreeSidebar } from "./_components/skill-tree-sidebar";
import { type PendingOverwrite, SkillsDialogs } from "./_components/skills-dialogs";
import { type Creating, fmtTime, type PendingDelete, type Selected } from "./_components/skills-overview";

function syncSkillUrl(skillName: string | null) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (skillName) url.searchParams.set("skill", skillName);
  else url.searchParams.delete("skill");
  window.history.replaceState(window.history.state, "", url);
}

function SkillsPageInner() {
  const t = useTranslations("skillsPage");
  const searchParams = useSearchParams();
  const initialSkillParam = searchParams.get("skill")?.trim() || null;

  const [skills, setSkills] = React.useState<SkillItem[]>([]);
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [selected, setSelectedState] = React.useState<Selected | null>(() =>
    initialSkillParam ? { skill: initialSkillParam, path: null } : null,
  );
  const [mobileView, setMobileView] = React.useState<"tree" | "detail">(() => (initialSkillParam ? "detail" : "tree"));
  const [visibility, setVisibility] = React.useState<Record<string, string[]>>({});
  const [expanded, setExpanded] = React.useState<Set<string>>(
    () => new Set(initialSkillParam ? [initialSkillParam] : []),
  );
  const [loadError, setLoadError] = React.useState<string | null>(null);

  // file editor
  const [fileContent, setFileContent] = React.useState("");
  const [fileLoading, setFileLoading] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  // inline create — using refs to avoid stale closure in onBlur
  const [creating, setCreating] = React.useState<Creating>(null);
  const [newEntryName, setNewEntryName] = React.useState("");
  const inlineRef = React.useRef<HTMLInputElement>(null);
  const cancelRef = React.useRef<boolean>(false);

  // dialogs & upload
  const [newOpen, setNewOpen] = React.useState(false);
  const [mcpOptions, setMcpOptions] = React.useState<MCPServer[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const uploadRef = React.useRef<HTMLInputElement>(null);
  const [pendingOverwrite, setPendingOverwrite] = React.useState<PendingOverwrite>(null);

  // skill detail — MCP edit state (optimistic, rolls back on error)
  const [detailMcps, setDetailMcps] = React.useState<string[]>([]);

  // delete confirmation
  const [pendingDelete, setPendingDelete] = React.useState<PendingDelete>(null);
  const [deleting, setDeleting] = React.useState(false);

  // 调用统计
  const [usageCalls, setUsageCalls] = React.useState<SkillCall[]>([]);
  const [usageLoading, setUsageLoading] = React.useState(false);
  const [usageError, setUsageError] = React.useState<string | null>(null);
  const [missing, setMissing] = React.useState<MissingSkill[]>([]);

  const lastUrlSkillRef = React.useRef<string | null>(initialSkillParam);

  const setSelected = React.useCallback((next: React.SetStateAction<Selected | null>) => {
    setSelectedState((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      const nextSkill = resolved?.skill ?? null;
      if (nextSkill !== lastUrlSkillRef.current) {
        lastUrlSkillRef.current = nextSkill;
        syncSkillUrl(nextSkill);
      }
      return resolved;
    });
  }, []);

  React.useEffect(() => {
    const param = searchParams.get("skill")?.trim() || null;
    if (param === lastUrlSkillRef.current) return;
    lastUrlSkillRef.current = param;
    if (param) {
      setSelectedState({ skill: param, path: null });
      setExpanded((prev) => new Set(prev).add(param));
      setMobileView("detail");
    } else {
      setSelectedState(null);
    }
  }, [searchParams]);

  // ── Data ──────────────────────────────────────────────────────────────────
  const load = React.useCallback(() => {
    setLoadError(null);
    api
      .agents()
      .then(setAgents)
      .catch((e) => setLoadError((prev) => prev ?? (e as Error).message));
    api
      .mcpServers()
      .then(setMcpOptions)
      .catch((e) => setLoadError((prev) => prev ?? (e as Error).message));
    api
      .missingSkills()
      .then(setMissing)
      .catch((e) => setLoadError((prev) => prev ?? (e as Error).message));
    api
      .skills()
      .then((ss) => {
        setSkills(ss);
        ss.forEach((s) => {
          void api
            .skillVisibility(s.name)
            .then((ids) => setVisibility((v) => ({ ...v, [s.name]: ids })))
            .catch(() => {
              /* 個別スキルの可視性取得失敗は一覧全体を止めない */
            });
        });
      })
      .catch((e) => setLoadError((e as Error).message));
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  // ── Upload a .zip skill ───────────────────────────────────────────────────
  async function uploadZip(file: File, overwrite = false) {
    setUploading(true);
    try {
      const r = await api.uploadSkill(file, overwrite);
      toast.success(t("installed", { name: r.name, files: r.files }));
      setPendingOverwrite(null);
      load();
    } catch (e) {
      const msg = (e as Error).message;
      // server_mgmt.go の errMgmtSkillExistsPre と対になるクロススタックのマーカー。日本語版は「すでに存在」
      if (!overwrite && msg.includes("すでに存在")) {
        setPendingOverwrite({ file, msg });
      } else {
        toast.error(t("uploadFailed", { msg }));
      }
    } finally {
      setUploading(false);
    }
  }

  function onUploadPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void uploadZip(f);
  }

  async function confirmOverwrite() {
    if (!pendingOverwrite) return;
    await uploadZip(pendingOverwrite.file, true);
  }

  React.useEffect(() => {
    if (creating) {
      setTimeout(() => inlineRef.current?.focus(), 20);
    }
  }, [creating]);

  // Sync detail-panel MCP state when the selected skill changes.
  React.useEffect(() => {
    if (!selected || selected.path !== null) return;
    const sk = skills.find((s) => s.name === selected.skill);
    setDetailMcps(sk?.mcps ?? []);
  }, [selected, skills]);

  // Recent calls for the selected skill (detail panel only).
  React.useEffect(() => {
    if (!selected || selected.path !== null) {
      setUsageCalls([]);
      setUsageError(null);
      return;
    }
    const name = selected.skill;
    setUsageLoading(true);
    setUsageError(null);
    api
      .skillUsage(name, 20)
      .then((calls) => setUsageCalls(calls))
      .catch((e) => {
        setUsageCalls([]);
        setUsageError((e as Error).message);
      })
      .finally(() => setUsageLoading(false));
  }, [selected]);

  React.useEffect(() => {
    if (!selected || selected.path === null) {
      setFileContent("");
      setDirty(false);
      return;
    }
    setFileLoading(true);
    api
      .readSkillFile(selected.skill, selected.path)
      .then((c) => {
        setFileContent(c);
        setDirty(false);
      })
      .catch(() => toast.error(t("readFileFailed")))
      .finally(() => setFileLoading(false));
  }, [selected, t]);

  // ── Expand helpers ────────────────────────────────────────────────────────
  function toggleExpanded(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function ensureExpanded(skill: string, dirPath: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.add(skill);
      if (dirPath) {
        let cur = "";
        for (const part of dirPath.split("/")) {
          cur = cur ? `${cur}/${part}` : part;
          next.add(`${skill}:${cur}`);
        }
      }
      return next;
    });
  }

  // ── Inline create ─────────────────────────────────────────────────────────
  function startCreate(skill: string, inDir: string, kind: "file" | "dir") {
    cancelRef.current = false;
    ensureExpanded(skill, inDir);
    setCreating({ skill, inDir, kind });
    setNewEntryName("");
  }

  const creatingRef = React.useRef<Creating>(null);
  React.useEffect(() => {
    creatingRef.current = creating;
  }, [creating]);
  const newEntryRef = React.useRef("");
  React.useEffect(() => {
    newEntryRef.current = newEntryName;
  }, [newEntryName]);

  async function commitCreate(fromEnter: boolean) {
    if (fromEnter) {
      cancelRef.current = false;
    } else if (cancelRef.current) {
      cancelRef.current = false;
      return;
    }
    const c = creatingRef.current;
    const name = newEntryRef.current.trim();
    setCreating(null);
    setNewEntryName("");
    if (!c || !name) return;

    const fullPath = c.inDir ? `${c.inDir}/${name}` : name;
    try {
      if (c.kind === "dir") {
        await api.createSkillDir(c.skill, fullPath);
        toast.success(t("folderCreated", { path: fullPath }));
        ensureExpanded(c.skill, fullPath);
      } else {
        await api.writeSkillFile(c.skill, fullPath, "");
        toast.success(t("fileCreated", { path: fullPath }));
        setSelected({ skill: c.skill, path: fullPath });
        setMobileView("detail");
        ensureExpanded(c.skill, c.inDir);
      }
      load();
    } catch (e) {
      toast.error(t("createFailed", { msg: (e as Error).message }));
    }
  }

  function cancelCreate() {
    cancelRef.current = true;
    setCreating(null);
    setNewEntryName("");
  }

  async function runPendingDelete() {
    const p = pendingDelete;
    if (!p) return;
    setDeleting(true);
    try {
      if (p.kind === "skill") {
        await api.deleteSkill(p.skill);
        toast.success(t("skillDeleted", { name: p.skill }));
        if (selected?.skill === p.skill) setSelected(null);
      } else {
        await api.deleteSkillPath(p.skill, p.path);
        toast.success(t("deleted", { path: p.path }));
        if (selected?.skill === p.skill && selected.path === p.path) setSelected(null);
      }
      load();
    } catch (e) {
      toast.error(t("deleteFailed", { msg: (e as Error).message }));
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  }

  async function saveFile() {
    if (!selected || selected.path === null) return;
    setSaving(true);
    try {
      await api.writeSkillFile(selected.skill, selected.path, fileContent);
      toast.success(t("saved"));
      setDirty(false);
    } catch (e) {
      toast.error(t("saveFailed", { msg: (e as Error).message }));
    } finally {
      setSaving(false);
    }
  }

  async function toggleSkillMcp(skillName: string, mcpName: string, mcpOn: boolean) {
    const next = mcpOn ? [...detailMcps, mcpName] : detailMcps.filter((n) => n !== mcpName);
    setDetailMcps(next);
    try {
      await api.updateSkillMeta(skillName, { mcps: next });
      toast.success(mcpOn ? t("mcpLinked", { name: mcpName }) : t("mcpUnlinked", { name: mcpName }));
      load();
    } catch (e) {
      setDetailMcps(detailMcps);
      toast.error(t("opFailed", { msg: (e as Error).message }));
    }
  }

  async function toggleVisibility(skillName: string, agentId: string, agentName: string) {
    const on = (visibility[skillName] ?? []).includes(agentId);
    try {
      await api.toggleSkillVisibility(agentId, skillName, !on);
      toast.success(on ? t("visRevoked", { name: agentName }) : t("visGranted", { name: agentName }));
      const ids = await api.skillVisibility(skillName);
      setVisibility((v) => ({ ...v, [skillName]: ids }));
    } catch (e) {
      toast.error(t("opFailed", { msg: (e as Error).message }));
    }
  }

  const selectedSkill = selected ? (skills.find((s) => s.name === selected.skill) ?? null) : null;

  return (
    <div data-content-padding="false" className="flex flex-1 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3 lg:px-6">
        <div className="min-w-0 flex-1 flex-col gap-0.5">
          <h1 className="text-lg font-semibold leading-tight tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-xs">{t("subtitle")}</p>
        </div>

        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={mobileView}
          onValueChange={(v) => {
            if (v) setMobileView(v as "tree" | "detail");
          }}
          className="md:hidden"
        >
          <ToggleGroupItem value="tree" className="data-[state=on]:bg-secondary data-[state=on]:font-semibold">
            {t("mobileTreeTab")}
          </ToggleGroupItem>
          <ToggleGroupItem value="detail" className="data-[state=on]:bg-secondary data-[state=on]:font-semibold">
            {t("mobileDetailTab")}
          </ToggleGroupItem>
        </ToggleGroup>

        {missing.length > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" size="sm" variant="outline" className="tabular-nums">
                <AlertTriangleIcon className="size-3.5 text-[var(--tone-amber)]" />
                {t("missingCount", { count: missing.length })}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80">
              <p className="mb-2 text-xs text-muted-foreground">{t("missingHint")}</p>
              <div className="space-y-1">
                {missing.map((m) => (
                  <div key={m.skill} className="flex items-center gap-2 text-sm">
                    <code
                      className="min-w-0 flex-1 truncate font-mono text-xs [overflow-wrap:anywhere]"
                      title={m.skill}
                    >
                      {m.skill}
                    </code>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {t("callsCount", { count: m.calls })}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {fmtTime(m.last_used, t("neverCalled"))}
                    </span>
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        )}
      </div>

      {loadError && (
        <div className="border-b px-4 py-3 lg:px-6">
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
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <SkillTreeSidebar
          className={cn(mobileView === "tree" ? "flex" : "hidden md:flex")}
          skills={skills}
          selected={selected}
          expanded={expanded}
          creating={creating}
          newEntryName={newEntryName}
          setNewEntryName={setNewEntryName}
          inlineRef={inlineRef}
          uploadRef={uploadRef}
          uploading={uploading}
          onOpenNewSkill={() => setNewOpen(true)}
          onUploadPick={onUploadPick}
          onToggleExpanded={toggleExpanded}
          onSelect={(next) => {
            setSelected(next);
            if (next.path !== null) setMobileView("detail");
          }}
          onStartCreate={startCreate}
          onCommitCreate={(fromEnter) => {
            void commitCreate(fromEnter);
          }}
          onCancelCreate={cancelCreate}
          onRequestDelete={setPendingDelete}
        />

        <SkillDetailPane
          className={cn(mobileView === "detail" ? "flex" : "hidden md:flex")}
          skills={skills}
          missing={missing}
          selected={selected}
          setSelected={(next) => {
            setSelected(next);
            setMobileView("detail");
          }}
          selectedSkill={selectedSkill}
          usageLoading={usageLoading}
          usageCalls={usageCalls}
          usageError={usageError}
          mcpOptions={mcpOptions}
          detailMcps={detailMcps}
          toggleSkillMcp={toggleSkillMcp}
          agents={agents}
          visibility={visibility}
          toggleVisibility={toggleVisibility}
          fileLoading={fileLoading}
          fileContent={fileContent}
          setFileContent={setFileContent}
          dirty={dirty}
          setDirty={setDirty}
          saving={saving}
          saveFile={saveFile}
          onBackToTree={() => setMobileView("tree")}
        />
      </div>

      <SkillsDialogs
        pendingDelete={pendingDelete}
        setPendingDelete={setPendingDelete}
        deleting={deleting}
        runPendingDelete={runPendingDelete}
        pendingOverwrite={pendingOverwrite}
        setPendingOverwrite={setPendingOverwrite}
        uploading={uploading}
        confirmOverwrite={confirmOverwrite}
        newOpen={newOpen}
        setNewOpen={setNewOpen}
        mcpOptions={mcpOptions}
        agents={agents}
        onCreated={load}
      />
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function SkillsPage() {
  return (
    <React.Suspense fallback={null}>
      <SkillsPageInner />
    </React.Suspense>
  );
}
