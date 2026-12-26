"use client";

import type * as React from "react";

import {
  ChevronRightIcon,
  FilePlusIcon,
  FileTextIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  PlusIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { SkillItem } from "@/lib/types";
import { cn } from "@/lib/utils";

import { buildTree, type Creating, fmtTime, type PendingDelete, type Selected, type TreeNode } from "./skills-overview";

interface SkillTreeSidebarProps {
  className?: string;
  skills: SkillItem[];
  selected: Selected | null;
  expanded: Set<string>;
  creating: Creating;
  newEntryName: string;
  setNewEntryName: React.Dispatch<React.SetStateAction<string>>;
  inlineRef: React.RefObject<HTMLInputElement | null>;
  uploadRef: React.RefObject<HTMLInputElement | null>;
  uploading: boolean;
  onOpenNewSkill: () => void;
  onUploadPick: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleExpanded: (key: string) => void;
  onSelect: (next: Selected) => void;
  onStartCreate: (skill: string, inDir: string, kind: "file" | "dir") => void;
  onCommitCreate: (fromEnter: boolean) => void;
  onCancelCreate: () => void;
  onRequestDelete: (target: PendingDelete) => void;
}

export function SkillTreeSidebar({
  className,
  skills,
  selected,
  expanded,
  creating,
  newEntryName,
  setNewEntryName,
  inlineRef,
  uploadRef,
  uploading,
  onOpenNewSkill,
  onUploadPick,
  onToggleExpanded,
  onSelect,
  onStartCreate,
  onCommitCreate,
  onCancelCreate,
  onRequestDelete,
}: SkillTreeSidebarProps) {
  const t = useTranslations("skillsPage");

  // Plain function returning JSX (NOT a React component) so the inline input never remounts on re-render.
  function inlineInputJSX(indent: number) {
    return (
      <div key="__inline_create__" className="flex items-center gap-1 py-0.5 pr-2" style={{ paddingLeft: indent }}>
        {creating?.kind === "dir" ? (
          <FolderIcon className="size-3.5 shrink-0 text-[var(--tone-amber)]" />
        ) : (
          <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <Input
          ref={inlineRef}
          className="h-6 flex-1 px-1 py-0 font-mono text-xs"
          placeholder={creating?.kind === "dir" ? "folder-name" : "filename.py"}
          aria-label={creating?.kind === "dir" ? t("newFolder") : t("newFile")}
          value={newEntryName}
          onChange={(e) => setNewEntryName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onCommitCreate(true);
            if (e.key === "Escape") onCancelCreate();
          }}
          onBlur={() => onCommitCreate(false)}
        />
      </div>
    );
  }

  function renderTree(nodes: TreeNode[], skill: string, depth: number): React.ReactNode {
    const baseIndent = 8 + (depth + 1) * 14;
    return nodes.map((node) => {
      if (node.type === "dir") {
        const key = `${skill}:${node.path}`;
        const open = expanded.has(key);
        return (
          <div key={node.path}>
            <div
              role="treeitem"
              tabIndex={0}
              aria-expanded={open}
              aria-selected={false}
              className="group relative flex cursor-pointer select-none items-center gap-1 rounded-[4px] py-0.5 pr-1 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
              style={{ paddingLeft: baseIndent }}
              onClick={() => onToggleExpanded(key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onToggleExpanded(key);
                }
              }}
            >
              <ChevronRightIcon
                className={cn("size-3.5 shrink-0 transition-transform duration-[120ms]", open && "rotate-90")}
              />
              {open ? (
                <FolderOpenIcon className="size-3.5 shrink-0 text-[var(--tone-amber)]" />
              ) : (
                <FolderIcon className="size-3.5 shrink-0 text-[var(--tone-amber)]" />
              )}
              <span className="min-w-0 flex-1 truncate" title={node.path}>
                {node.name}
              </span>
              <span className="pointer-events-none absolute inset-y-0 right-1 flex items-center gap-0.5 rounded-[4px] bg-muted pl-1 opacity-0 transition-opacity duration-[120ms] group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-5"
                  title={t("newFile")}
                  aria-label={`${t("newFile")}: ${node.path}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onStartCreate(skill, node.path, "file");
                  }}
                >
                  <FilePlusIcon className="size-3 text-muted-foreground" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-5"
                  title={t("newFolder")}
                  aria-label={`${t("newFolder")}: ${node.path}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onStartCreate(skill, node.path, "dir");
                  }}
                >
                  <FolderPlusIcon className="size-3 text-muted-foreground" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-5"
                  title={t("deleteFolder")}
                  aria-label={`${t("deleteFolder")}: ${node.path}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestDelete({ kind: "dir", skill, path: node.path });
                  }}
                >
                  <Trash2Icon className="size-3 text-[var(--tone-red)]" />
                </Button>
              </span>
            </div>
            {open && (
              <>
                {renderTree(node.children, skill, depth + 1)}
                {creating?.skill === skill && creating.inDir === node.path && inlineInputJSX(baseIndent + 14)}
              </>
            )}
          </div>
        );
      }

      const isSelected = selected?.skill === skill && selected.path === node.path;
      return (
        <div
          key={node.path}
          role="treeitem"
          tabIndex={0}
          aria-selected={isSelected}
          className={cn(
            "group relative flex cursor-pointer select-none items-center gap-1 rounded-[4px] py-0.5 pr-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
            isSelected ? "bg-accent text-accent-foreground" : "hover:bg-muted",
          )}
          style={{ paddingLeft: baseIndent + 16 }}
          onClick={() => onSelect({ skill, path: node.path })}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelect({ skill, path: node.path });
            }
          }}
        >
          <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate font-mono text-xs" title={node.path}>
            {node.name}
          </span>
          <span
            className={cn(
              "pointer-events-none absolute inset-y-0 right-1 flex items-center rounded-[4px] pl-1 opacity-0 transition-opacity duration-[120ms] group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100",
              isSelected ? "bg-accent" : "bg-muted",
            )}
          >
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-5"
              title={t("deleteFile")}
              aria-label={`${t("deleteFile")}: ${node.path}`}
              onClick={(e) => {
                e.stopPropagation();
                onRequestDelete({ kind: "file", skill, path: node.path });
              }}
            >
              <Trash2Icon className="size-3 text-[var(--tone-red)]" />
            </Button>
          </span>
        </div>
      );
    });
  }

  return (
    <div className={cn("flex w-full shrink-0 flex-col md:w-64 md:border-r", className)}>
      <div className="flex flex-col gap-2 border-b p-2">
        <Button type="button" size="sm" variant="outline" className="w-full" onClick={onOpenNewSkill}>
          <PlusIcon className="size-3.5" />
          {t("newSkill")}
        </Button>
        <input ref={uploadRef} type="file" accept=".zip,application/zip" className="hidden" onChange={onUploadPick} />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-full"
          disabled={uploading}
          onClick={() => uploadRef.current?.click()}
          title={t("uploadTitle")}
        >
          <UploadIcon className="size-3.5" />
          {uploading ? t("uploading") : t("uploadZip")}
        </Button>
      </div>
      {/* Radix viewport wraps children in display:table; force block so long names truncate inside the sidebar. */}
      <ScrollArea className="flex-1 [&>[data-slot=scroll-area-viewport]>div]:!block">
        <div role="tree" aria-label={t("title")} className="p-1">
          {skills.map((s) => {
            const isOpen = expanded.has(s.name);
            const tree = buildTree(s.files);
            const isSkillSelected = selected?.skill === s.name && selected.path === null;
            return (
              <div key={s.name}>
                <div
                  role="treeitem"
                  tabIndex={0}
                  aria-expanded={isOpen}
                  aria-selected={isSkillSelected}
                  className={cn(
                    "group relative flex cursor-pointer select-none items-center gap-1 rounded-[4px] px-2 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    isSkillSelected ? "bg-accent text-accent-foreground" : "hover:bg-muted",
                  )}
                  onClick={() => {
                    onToggleExpanded(s.name);
                    onSelect({ skill: s.name, path: null });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onToggleExpanded(s.name);
                      onSelect({ skill: s.name, path: null });
                    }
                  }}
                >
                  <ChevronRightIcon
                    className={cn("size-3.5 shrink-0 transition-transform duration-[120ms]", isOpen && "rotate-90")}
                  />
                  {isOpen ? (
                    <FolderOpenIcon className="size-3.5 shrink-0 text-[var(--tone-blue)]" />
                  ) : (
                    <FolderIcon className="size-3.5 shrink-0 text-[var(--tone-blue)]" />
                  )}
                  <span className="min-w-0 flex-1 truncate font-semibold" title={s.name}>
                    {s.name}
                  </span>
                  {s.calls > 0 && (
                    <span
                      className="shrink-0 rounded-[4px] bg-secondary px-1 font-mono text-[10px] tabular-nums text-muted-foreground"
                      title={t("callCountTitle", { count: s.calls, last: fmtTime(s.last_used, t("neverCalled")) })}
                    >
                      {s.calls}
                    </span>
                  )}
                  <span
                    className={cn(
                      "pointer-events-none absolute inset-y-0 right-1 flex items-center gap-0.5 rounded-[4px] pl-1 opacity-0 transition-opacity duration-[120ms] group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100",
                      isSkillSelected ? "bg-accent" : "bg-muted",
                    )}
                  >
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-5"
                      title={t("newFile")}
                      aria-label={`${t("newFile")}: ${s.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onStartCreate(s.name, "", "file");
                      }}
                    >
                      <FilePlusIcon className="size-3 text-muted-foreground" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-5"
                      title={t("newFolder")}
                      aria-label={`${t("newFolder")}: ${s.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onStartCreate(s.name, "", "dir");
                      }}
                    >
                      <FolderPlusIcon className="size-3 text-muted-foreground" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-5"
                      title={t("deleteSkillAction")}
                      aria-label={`${t("deleteSkillAction")}: ${s.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestDelete({ kind: "skill", skill: s.name });
                      }}
                    >
                      <Trash2Icon className="size-3 text-[var(--tone-red)]" />
                    </Button>
                  </span>
                </div>

                {isOpen && (
                  <>
                    {renderTree(tree, s.name, 0)}
                    {creating?.skill === s.name && creating.inDir === "" && inlineInputJSX(22)}
                  </>
                )}
              </div>
            );
          })}

          {skills.length === 0 && <p className="p-3 text-xs text-muted-foreground">{t("emptySidebar")}</p>}
        </div>
      </ScrollArea>
    </div>
  );
}
