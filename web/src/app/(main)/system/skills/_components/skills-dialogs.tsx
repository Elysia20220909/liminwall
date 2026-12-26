"use client";

import * as React from "react";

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
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { Agent, MCPServer } from "@/lib/types";

import type { PendingDelete } from "./skills-overview";

export type PendingOverwrite = { file: File; msg: string } | null;

export function SkillsDialogs({
  pendingDelete,
  setPendingDelete,
  deleting,
  runPendingDelete,
  pendingOverwrite,
  setPendingOverwrite,
  uploading,
  confirmOverwrite,
  newOpen,
  setNewOpen,
  mcpOptions,
  agents,
  onCreated,
}: {
  pendingDelete: PendingDelete | null;
  setPendingDelete: React.Dispatch<React.SetStateAction<PendingDelete | null>>;
  deleting: boolean;
  runPendingDelete: () => Promise<void>;
  pendingOverwrite: PendingOverwrite;
  setPendingOverwrite: React.Dispatch<React.SetStateAction<PendingOverwrite>>;
  uploading: boolean;
  confirmOverwrite: () => Promise<void>;
  newOpen: boolean;
  setNewOpen: React.Dispatch<React.SetStateAction<boolean>>;
  mcpOptions: MCPServer[];
  agents: Agent[];
  onCreated: () => void;
}) {
  const t = useTranslations("skillsPage");
  const [newName, setNewName] = React.useState("");
  const [newDesc, setNewDesc] = React.useState("");
  const [newLicense, setNewLicense] = React.useState("");
  const [newCompat, setNewCompat] = React.useState("");
  const [newInst, setNewInst] = React.useState("");
  const [newMcps, setNewMcps] = React.useState<string[]>([]);
  const [newVisibility, setNewVisibility] = React.useState<string[]>([]);
  const [creatingSkill, setCreatingSkill] = React.useState(false);

  async function createNewSkill() {
    if (!newName.trim()) {
      toast.error(t("needName"));
      return;
    }
    if (!newDesc.trim()) {
      toast.error(t("needDesc"));
      return;
    }
    setCreatingSkill(true);
    try {
      const name = newName.trim();
      await api.createSkill({
        name,
        description: newDesc.trim(),
        license: newLicense.trim() || undefined,
        compatibility: newCompat.trim() || undefined,
        mcps: newMcps.length ? newMcps : undefined,
        instructions: newInst.trim() || undefined,
      });
      await Promise.all(newVisibility.map((id) => api.toggleSkillVisibility(id, name, true)));
      toast.success(t("skillCreated"));
      setNewOpen(false);
      setNewName("");
      setNewDesc("");
      setNewLicense("");
      setNewCompat("");
      setNewInst("");
      setNewMcps([]);
      setNewVisibility([]);
      onCreated();
    } catch (e) {
      toast.error(t("createFailed", { msg: (e as Error).message }));
    } finally {
      setCreatingSkill(false);
    }
  }

  let deleteDescription = t("irreversible");
  if (pendingDelete?.kind === "skill") deleteDescription = t("deleteSkillDesc");
  else if (pendingDelete?.kind === "dir") deleteDescription = t("deleteFolderDesc");

  return (
    <>
      <AlertDialog
        open={!!pendingDelete}
        onOpenChange={(o) => {
          if (!o && !deleting) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="[overflow-wrap:anywhere]">
              {pendingDelete?.kind === "skill" && t("deleteSkillQ", { name: pendingDelete.skill })}
              {pendingDelete?.kind === "dir" && t("deleteFolderQ", { path: pendingDelete.path })}
              {pendingDelete?.kind === "file" && t("deleteFileQ", { path: pendingDelete.path })}
            </AlertDialogTitle>
            <AlertDialogDescription>{deleteDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void runPendingDelete();
              }}
            >
              {deleting ? t("deleting") : t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!pendingOverwrite}
        onOpenChange={(o) => {
          if (!o && !uploading) setPendingOverwrite(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("overwriteTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="whitespace-pre-line [overflow-wrap:anywhere]">
              {pendingOverwrite ? t("overwriteConfirm", { msg: pendingOverwrite.msg }) : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={uploading}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={uploading}
              onClick={(e) => {
                e.preventDefault();
                void confirmOverwrite();
              }}
            >
              {uploading ? t("uploading") : t("overwriteAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── 新建 Skill 对话框 ── */}
      <Sheet open={newOpen} onOpenChange={setNewOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 data-[side=right]:sm:max-w-xl">
          <SheetHeader className="shrink-0 border-b px-4 py-4">
            <SheetTitle>{t("newSkill")}</SheetTitle>
            <SheetDescription>{t("newSkillDesc")}</SheetDescription>
          </SheetHeader>
          <Tabs defaultValue="basic" className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-4 mt-3 shrink-0 justify-start self-start">
              <TabsTrigger value="basic">{t("tabBasic")}</TabsTrigger>
              <TabsTrigger value="mcp">
                {t("linkedMcp")}
                {newMcps.length > 0 && (
                  <span className="ml-1.5 rounded-[4px] bg-primary px-1.5 py-0.5 text-[10px] leading-none tabular-nums text-primary-foreground">
                    {newMcps.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="visibility">
                {t("tabVisibility")}
                {newVisibility.length > 0 && (
                  <span className="ml-1.5 rounded-[4px] bg-primary px-1.5 py-0.5 text-[10px] leading-none tabular-nums text-primary-foreground">
                    {newVisibility.length}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>

            {/* 基本信息 */}
            <TabsContent
              value="basic"
              className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4 pt-4 data-[state=inactive]:hidden"
            >
              <div className="grid gap-1.5">
                <Label htmlFor="sk-name">
                  {t("nameLabel")} <span className="text-[var(--tone-red)]">*</span>
                </Label>
                <Input
                  id="sk-name"
                  placeholder="sqli-deepdive"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <p className="text-muted-foreground text-xs">{t("nameHint")}</p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="sk-desc">
                  {t("descLabel")} <span className="text-[var(--tone-red)]">*</span>
                </Label>
                <Textarea
                  id="sk-desc"
                  rows={2}
                  className="resize-none"
                  placeholder={t("descPlaceholder")}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="sk-license" className="text-muted-foreground text-xs">
                    license
                  </Label>
                  <Input
                    id="sk-license"
                    placeholder="MIT / Proprietary"
                    value={newLicense}
                    onChange={(e) => setNewLicense(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="sk-compat" className="text-muted-foreground text-xs">
                    compatibility
                  </Label>
                  <Input
                    id="sk-compat"
                    placeholder={t("compatPlaceholder")}
                    value={newCompat}
                    onChange={(e) => setNewCompat(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex min-h-0 flex-1 flex-col gap-1.5">
                <Label htmlFor="sk-inst">
                  {t("bodyLabel")} <span className="text-muted-foreground text-xs font-normal">{t("bodyHint")}</span>
                </Label>
                <Textarea
                  id="sk-inst"
                  className="min-h-40 flex-1 resize-none font-mono text-sm leading-relaxed"
                  placeholder={t("bodyPlaceholder")}
                  value={newInst}
                  onChange={(e) => setNewInst(e.target.value)}
                />
              </div>
            </TabsContent>

            {/* 关联 MCP */}
            <TabsContent
              value="mcp"
              className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4 data-[state=inactive]:hidden"
            >
              <p className="mb-3 text-xs text-muted-foreground">{t("mcpSheetHint")}</p>
              {mcpOptions.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("noMcp")}</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {mcpOptions.map((m) => (
                    <label key={m.id} className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={newMcps.includes(m.name)}
                        onCheckedChange={(on) =>
                          setNewMcps((cur) => (on ? [...cur, m.name] : cur.filter((n) => n !== m.name)))
                        }
                      />
                      {m.name}
                    </label>
                  ))}
                </div>
              )}
            </TabsContent>

            {/* 可见性 */}
            <TabsContent
              value="visibility"
              className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-4 data-[state=inactive]:hidden"
            >
              <p className="mb-3 text-xs text-muted-foreground">{t("visSheetHint")}</p>
              {agents.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("noAgents")}</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {agents.map((a) => (
                    <label key={a.key} className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={newVisibility.includes(a.id)}
                        onCheckedChange={(on) =>
                          setNewVisibility((cur) => (on ? [...cur, a.id] : cur.filter((id) => id !== a.id)))
                        }
                      />
                      {a.name}
                    </label>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>

          <SheetFooter className="shrink-0 flex-row justify-end gap-2 border-t bg-card px-4 py-3">
            <Button type="button" variant="outline" onClick={() => setNewOpen(false)}>
              {t("cancel")}
            </Button>
            <Button type="button" onClick={() => void createNewSkill()} disabled={creatingSkill}>
              {creatingSkill ? t("creating") : t("create")}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
