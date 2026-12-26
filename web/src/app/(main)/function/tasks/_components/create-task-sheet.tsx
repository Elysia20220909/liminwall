"use client";

import * as React from "react";

import { ChevronRightIcon, PaperclipIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { AssetInterceptRulesEditor } from "@/components/asset-intercept-rules-editor";
import { TaskLLMProfileChain } from "@/components/task-llm-profile-chain";
import { TaskTemplateControls } from "@/components/task-template-controls";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { AssetInterceptRuleInput, Company, LLMProfile, Task, TaskCategory } from "@/lib/types";

import { appendUploads, MAX_SOURCE_TASKS } from "./task-helpers";
import { CategoryPicker, CompanyPicker, SourceTaskPicker } from "./task-pickers";

export function CreateTaskSheet({
  tasks,
  categories,
  onCreated,
  onCategoriesChanged,
}: {
  tasks: Task[];
  categories: TaskCategory[];
  onCreated: () => void;
  onCategoriesChanged: () => void;
}) {
  const t = useTranslations("tasksPage");
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [categoryID, setCategoryID] = React.useState<number | undefined>(undefined);
  const [description, setDescription] = React.useState("");
  const [goal, setGoal] = React.useState("");
  const [selectedTemplateID, setSelectedTemplateID] = React.useState<number | null>(null);
  const [profiles, setProfiles] = React.useState<LLMProfile[]>([]);
  const [companies, setCompanies] = React.useState<Company[]>([]);
  const [sourceTaskIDs, setSourceTaskIDs] = React.useState<string[]>([]);
  const [companyIDs, setCompanyIDs] = React.useState<number[]>([]);
  const [llmProfileIDs, setLLMProfileIDs] = React.useState<string[]>([]);
  const [creating, setCreating] = React.useState(false);
  const [timeoutMin, setTimeoutMin] = React.useState(""); // 任务级超时(分钟);空/0 = 不限时
  const [heartbeatMin, setHeartbeatMin] = React.useState("10"); // planner 心跳(分钟);默认10,下限10(与后端一致)
  const [seedFirstIntent, setSeedFirstIntent] = React.useState(false);
  const [coverageEnabled, setCoverageEnabled] = React.useState(true);
  const [interceptRules, setInterceptRules] = React.useState<AssetInterceptRuleInput[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const [uploadCount, setUploadCount] = React.useState(0);
  const draftIdRef = React.useRef<string>("");
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const sheetContentRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    api
      .llmProfiles()
      .then(setProfiles)
      .catch(() => setProfiles([]));
    api
      .companies()
      .then(setCompanies)
      .catch(() => setCompanies([]));
  }, []);

  async function pickFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    if (!draftIdRef.current) {
      draftIdRef.current =
        globalThis.crypto?.randomUUID?.() ?? `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    }
    setUploading(true);
    try {
      const r = await api.chatUpload("staging", draftIdRef.current, Array.from(files));
      setDescription((prev) => appendUploads(prev, r.attachments, t));
      setUploadCount((n) => n + r.attachments.length);
    } catch (e) {
      toast.error(t("upload.failed", { msg: (e as Error).message }));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function createTask() {
    if (!description.trim() || !goal.trim()) {
      toast.error(t("create.validateRequired"));
      return;
    }
    if (sourceTaskIDs.length > MAX_SOURCE_TASKS) {
      toast.error(t("create.validateSourceLimit", { max: MAX_SOURCE_TASKS }));
      return;
    }
    // The server refuses a task with no enabled allow rule; say so before sending.
    if (!interceptRules.some((r) => r.enabled && r.action === "allow" && r.pattern.trim() !== "")) {
      toast.error(t("create.validateAllowRule"));
      return;
    }
    setCreating(true);
    try {
      const timeoutSec = Math.max(0, Math.floor(Number(timeoutMin) || 0)) * 60;
      const heartbeatSec = Math.max(10, Math.floor(Number(heartbeatMin) || 10)) * 60;
      await api.createTask({
        name: name.trim(),
        categoryId: categoryID,
        description: description.trim(),
        goal: goal.trim(),
        llmProfileIds: llmProfileIDs.map(Number),
        sourceTaskIds: sourceTaskIDs,
        companyIds: companyIDs,
        timeoutSeconds: timeoutSec,
        seedFirstIntent,
        planHeartbeatSeconds: heartbeatSec,
        coverageEnabled,
        interceptRules: interceptRules
          .map((r) => ({ ...r, pattern: r.pattern.trim() }))
          .filter((r) => r.pattern !== ""),
      });
      toast.success(t("create.createdToast"));
      setName("");
      setCategoryID(undefined);
      setDescription("");
      setGoal("");
      setSelectedTemplateID(null);
      setSourceTaskIDs([]);
      setCompanyIDs([]);
      setLLMProfileIDs([]);
      setTimeoutMin("");
      setHeartbeatMin("10");
      setSeedFirstIntent(false);
      setCoverageEnabled(true);
      setInterceptRules([]);
      setUploadCount(0);
      draftIdRef.current = "";
      setOpen(false);
      onCreated();
    } catch (e) {
      toast.error(t("create.createFailed", { msg: (e as Error).message }));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button size="sm">
          <PlusIcon /> {t("create.newTask")}
        </Button>
      </SheetTrigger>
      <SheetContent
        ref={sheetContentRef}
        side="right"
        className="w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[48rem]"
      >
        <SheetHeader className="border-b p-6">
          <SheetTitle>{t("create.newTask")}</SheetTitle>
          <SheetDescription>{t("create.description")}</SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-6">
          <FieldGroup className="gap-5">
            <TaskTemplateControls
              description={description}
              goal={goal}
              categoryID={categoryID}
              interceptRules={interceptRules}
              selectedTemplateID={selectedTemplateID}
              onSelectedTemplateIDChange={setSelectedTemplateID}
              onApply={(template) => {
                setDescription(template.description);
                setGoal(template.goal);
                setCategoryID(template.category_id ?? undefined);
                setInterceptRules(template.intercept_rules ?? []);
                setUploadCount(0);
              }}
              portalContainer={sheetContentRef}
            />
            <Field>
              <FieldLabel htmlFor="name">{t("create.nameLabel")}</FieldLabel>
              <Input
                id="name"
                placeholder={t("create.namePlaceholder")}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="task-category">{t("create.categoryLabel")}</FieldLabel>
              <CategoryPicker
                categories={categories}
                value={categoryID}
                onValueChange={setCategoryID}
                onCategoryCreated={onCategoriesChanged}
                portalContainer={sheetContentRef}
              />
              <FieldDescription>{t("create.categoryHint")}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="description">{t("create.descLabel")}</FieldLabel>
              <Textarea
                id="description"
                className="min-h-32"
                placeholder={t("create.descPlaceholder")}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => void pickFiles(e.target.files)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading ? <Spinner data-icon="inline-start" /> : <PaperclipIcon data-icon="inline-start" />}
                  {t("create.uploadButton")}
                </Button>
                <span className="text-muted-foreground text-xs">
                  {uploadCount > 0 ? t("create.uploadDone", { count: uploadCount }) : t("create.uploadIdle")}
                </span>
              </div>
            </Field>
            <Field>
              <FieldLabel htmlFor="goal">{t("create.goalLabel")}</FieldLabel>
              <Textarea
                id="goal"
                className="min-h-32"
                placeholder={t("create.goalPlaceholder")}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="source-tasks">{t("create.sourceLabel")}</FieldLabel>
              <SourceTaskPicker
                tasks={tasks}
                value={sourceTaskIDs}
                onValueChange={setSourceTaskIDs}
                portalContainer={sheetContentRef}
              />
              <FieldDescription>{t("create.sourceHint", { max: MAX_SOURCE_TASKS })}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="task-companies">{t("create.companyLabel")}</FieldLabel>
              <CompanyPicker
                companies={companies}
                value={companyIDs}
                onValueChange={setCompanyIDs}
                portalContainer={sheetContentRef}
              />
              <FieldDescription>{t("create.companyHint")}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="task-intercept-rules">{t("create.interceptLabel")}</FieldLabel>
              <AssetInterceptRulesEditor value={interceptRules} onChange={setInterceptRules} />
              <FieldDescription>{t("create.interceptHint")}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="llm-profiles">{t("create.llmLabel")}</FieldLabel>
              <TaskLLMProfileChain
                profiles={profiles}
                value={llmProfileIDs}
                onValueChange={setLLMProfileIDs}
                inputId="llm-profiles"
                portalContainer={sheetContentRef}
              />
              <FieldDescription>{t("create.llmHint")}</FieldDescription>
            </Field>

            <Collapsible>
              <CollapsibleTrigger className="group flex w-full items-center gap-2 border-t pt-4 text-sm font-medium">
                <ChevronRightIcon className="text-muted-foreground size-4 transition-transform group-data-[state=open]:rotate-90" />
                {t("create.advanced")}
                <span className="text-muted-foreground ml-auto text-xs font-normal">{t("create.advancedSub")}</span>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-5">
                <FieldGroup className="gap-5">
                  <Field>
                    <FieldLabel htmlFor="timeout-min">{t("create.timeoutLabel")}</FieldLabel>
                    <Input
                      id="timeout-min"
                      type="number"
                      min={0}
                      className="w-40 tabular-nums"
                      placeholder={t("create.timeoutPlaceholder")}
                      value={timeoutMin}
                      onChange={(e) => setTimeoutMin(e.target.value)}
                    />
                    <FieldDescription>{t("create.timeoutHint")}</FieldDescription>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="heartbeat-min">{t("create.heartbeatLabel")}</FieldLabel>
                    <Input
                      id="heartbeat-min"
                      type="number"
                      min={10}
                      className="w-40 tabular-nums"
                      placeholder={t("create.heartbeatPlaceholder")}
                      value={heartbeatMin}
                      onChange={(e) => setHeartbeatMin(e.target.value)}
                    />
                    <FieldDescription>{t("create.heartbeatHint")}</FieldDescription>
                  </Field>
                  <Field orientation="horizontal">
                    <Checkbox
                      id="seed-first-intent"
                      checked={seedFirstIntent}
                      onCheckedChange={(v) => setSeedFirstIntent(Boolean(v))}
                    />
                    <FieldContent>
                      <FieldLabel htmlFor="seed-first-intent">{t("create.seedLabel")}</FieldLabel>
                      <FieldDescription>{t("create.seedHint")}</FieldDescription>
                    </FieldContent>
                  </Field>
                  <Field orientation="horizontal">
                    <Checkbox
                      id="coverage-enabled"
                      checked={coverageEnabled}
                      onCheckedChange={(v) => setCoverageEnabled(Boolean(v))}
                    />
                    <FieldContent>
                      <FieldLabel htmlFor="coverage-enabled">{t("create.coverageLabel")}</FieldLabel>
                      <FieldDescription>{t("create.coverageHint")}</FieldDescription>
                    </FieldContent>
                  </Field>
                </FieldGroup>
              </CollapsibleContent>
            </Collapsible>
          </FieldGroup>
        </div>

        <SheetFooter className="flex-row justify-end gap-2 border-t p-4">
          <SheetClose asChild>
            <Button variant="outline">{t("create.cancel")}</Button>
          </SheetClose>
          <Button onClick={() => void createTask()} disabled={creating || uploading}>
            {creating && <Spinner data-icon="inline-start" />}
            {creating ? t("create.creating") : t("create.create")}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
