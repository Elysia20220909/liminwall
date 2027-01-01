"use client";

import * as React from "react";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { ArchiveIcon, ArrowLeftIcon, BrainIcon, CheckIcon, CircleAlertIcon, PauseIcon, PlayIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { StatusBadge } from "@/components/status-badge";
import { TaskLLMProfileChain } from "@/components/task-llm-profile-chain";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useVisibilityPoll, type VisibilityPollCallbackContext } from "@/hooks/use-visibility-poll";
import { api, HttpError } from "@/lib/api";
import { updatePendingIntercepts } from "@/lib/pending-intercepts";
import { toneClasses } from "@/lib/status";
import type { InterceptApprovalRow, LLMProfile, Task } from "@/lib/types";
import { cn } from "@/lib/utils";

import { SessionsTab } from "./_tabs/sessions-tab";
import { TaskContainment } from "./containment";

function TabLoadingSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <Skeleton className="h-10 w-full rounded-[6px]" />
      <Skeleton className="h-64 w-full rounded-[8px]" />
    </div>
  );
}

const OverviewTab = dynamic(() => import("./_tabs/overview-tab").then((m) => m.OverviewTab), {
  ssr: false,
  loading: () => <TabLoadingSkeleton />,
});
const GraphTab = dynamic(() => import("./_tabs/graph-tab").then((m) => m.GraphTab), {
  ssr: false,
  loading: () => <TabLoadingSkeleton />,
});
const BroadcastTab = dynamic(() => import("./_tabs/broadcast-tab").then((m) => m.BroadcastTab), {
  ssr: false,
  loading: () => <TabLoadingSkeleton />,
});
const FindingsTab = dynamic(() => import("./_tabs/findings-tab").then((m) => m.FindingsTab), {
  ssr: false,
  loading: () => <TabLoadingSkeleton />,
});
const RetestsTab = dynamic(() => import("./_tabs/retests-tab").then((m) => m.RetestsTab), {
  ssr: false,
  loading: () => <TabLoadingSkeleton />,
});
const AssetsTab = dynamic(() => import("./_tabs/assets-tab").then((m) => m.AssetsTab), {
  ssr: false,
  loading: () => <TabLoadingSkeleton />,
});
const CoverageGraphTab = dynamic(() => import("./_tabs/coverage-graph-tab").then((m) => m.CoverageGraphTab), {
  ssr: false,
  loading: () => <TabLoadingSkeleton />,
});
const InterceptTab = dynamic(() => import("./_tabs/intercept-tab").then((m) => m.InterceptTab), {
  ssr: false,
  loading: () => <TabLoadingSkeleton />,
});
const ReportTab = dynamic(() => import("./_tabs/report-tab").then((m) => m.ReportTab), {
  ssr: false,
  loading: () => <TabLoadingSkeleton />,
});

const TAB_VALUES = [
  "sessions",
  "overview",
  "graph",
  "broadcast",
  "findings",
  "retests",
  "assets",
  "coverage",
  "intercept",
  "report",
] as const;

type DetailTab = (typeof TAB_VALUES)[number];

const VALID_TABS = new Set<string>(TAB_VALUES);

function parseTabParam(raw: string | null): DetailTab {
  return raw && VALID_TABS.has(raw) ? (raw as DetailTab) : "sessions";
}

function taskProfileIDs(task: Task): string[] {
  if (task.llm_profile_ids && task.llm_profile_ids.length > 0) {
    return task.llm_profile_ids.map(String);
  }
  return task.llm_profile_id ? [String(task.llm_profile_id)] : [];
}

function TaskLLMControl({ task, profiles, onUpdated }: { task: Task; profiles: LLMProfile[]; onUpdated: () => void }) {
  const t = useTranslations("taskDetail.llm");
  const [open, setOpen] = React.useState(false);
  const [profileIDs, setProfileIDs] = React.useState<string[]>(() => taskProfileIDs(task));
  const [activeProfileID, setActiveProfileID] = React.useState(
    task.active_llm_profile_id ? String(task.active_llm_profile_id) : (taskProfileIDs(task)[0] ?? ""),
  );
  const [saving, setSaving] = React.useState(false);
  const popoverContentRef = React.useRef<HTMLDivElement>(null);

  const chain = taskProfileIDs(task);
  const exhausted = task.llm_failover_state === "chain_exhausted";
  const terminal = ["done", "failed", "timeout"].includes(task.status);
  let activeID = chain[0] ?? "";
  if (exhausted) activeID = "";
  if (task.active_llm_profile_id) activeID = String(task.active_llm_profile_id);
  const activeProfile = profiles.find((profile) => profile.id === activeID);
  let currentLabel = activeProfile?.name ?? t("followDefault");
  if (exhausted) {
    currentLabel = t("exhausted");
  } else if (!activeProfile && activeID) {
    currentLabel = t("profileRef", { id: activeID });
  }
  const activeIndex = chain.indexOf(activeID);
  const backupCount = activeIndex >= 0 ? Math.max(0, chain.length - activeIndex - 1) : 0;
  const currentTitle = [
    currentLabel,
    activeProfile?.model,
    backupCount > 0 ? t("backupCount", { count: backupCount }) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  let editorDescription = t("editorDescription");
  if (terminal) editorDescription = t("editorDescriptionTerminal");
  let saveLabel = t("save");
  if (exhausted) saveLabel = t("saveReset");
  if (saving) saveLabel = t("saving");

  const syncDraft = React.useCallback(() => {
    const next = taskProfileIDs(task);
    setProfileIDs(next);
    setActiveProfileID(task.active_llm_profile_id ? String(task.active_llm_profile_id) : (next[0] ?? ""));
  }, [task]);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) syncDraft();
  };

  const handleProfileIDsChange = (next: string[]) => {
    setProfileIDs(next);
    setActiveProfileID((current) => (next.includes(current) ? current : (next[0] ?? "")));
  };

  const save = async () => {
    setSaving(true);
    try {
      const result = await api.updateTaskLLMProfiles(
        task.id,
        profileIDs.map(Number),
        activeProfileID ? Number(activeProfileID) : undefined,
      );
      if (result.switch_event) {
        toast.info(result.switch_event.summary, { id: `task-${task.id}-llm-${result.switch_event.seq}` });
      } else {
        toast.success(
          result.reopened_intents > 0 ? t("updatedWithReopened", { count: result.reopened_intents }) : t("updated"),
        );
      }
      setOpen(false);
      onUpdated();
    } catch (error) {
      toast.error(t("updateFailed", { message: (error as Error).message }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant={exhausted ? "destructive" : "outline"}
          aria-label={t("controlAria")}
          title={currentTitle}
        >
          <BrainIcon data-icon="inline-start" />
          <span className="hidden max-w-36 truncate lg:inline">{currentLabel}</span>
          {backupCount > 0 && (
            <span className="text-muted-foreground hidden tabular-nums xl:inline">+{backupCount}</span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent ref={popoverContentRef} align="start" className="w-[min(28rem,calc(100vw-2rem))] gap-4 p-4">
        <PopoverHeader>
          <PopoverTitle>{t("chainTitle")}</PopoverTitle>
          <PopoverDescription>{editorDescription}</PopoverDescription>
        </PopoverHeader>

        {exhausted && (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>{t("exhaustedTitle")}</AlertTitle>
            <AlertDescription>{task.llm_failover_reason ?? t("exhaustedDesc")}</AlertDescription>
          </Alert>
        )}

        <TaskLLMProfileChain
          profiles={profiles}
          value={profileIDs}
          onValueChange={handleProfileIDsChange}
          activeProfileId={activeProfileID}
          onActiveProfileChange={setActiveProfileID}
          inputId="task-llm-profiles"
          disabled={saving}
          portalContainer={popoverContentRef}
        />

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
            {t("close")}
          </Button>
          <Button type="button" size="sm" onClick={() => void save()} disabled={saving}>
            {saving && <Spinner data-icon="inline-start" />}
            {saveLabel}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function TaskDetailInner() {
  const t = useTranslations("taskDetail");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const id = searchParams.get("id") ?? "";
  const urlTab = parseTabParam(searchParams.get("tab"));
  const [task, setTask] = React.useState<Task | null>(null);
  const [paused, setPaused] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [notFound, setNotFound] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");
  const [tab, setTab] = React.useState<DetailTab>(urlTab);
  const [interceptsTaskId, setInterceptsTaskId] = React.useState(id);
  const [pendingIntercepts, setPendingIntercepts] = React.useState<InterceptApprovalRow[]>([]);
  if (interceptsTaskId !== id) {
    setInterceptsTaskId(id);
    setPendingIntercepts([]);
  }
  const interceptPendingCount = pendingIntercepts.length;
  const [profiles, setProfiles] = React.useState<LLMProfile[]>([]);
  const [archiving, setArchiving] = React.useState(false);

  // Sync external URL navigation (Back/Forward or ?approval= deep link) into tab state.
  React.useEffect(() => {
    setTab(urlTab);
  }, [urlTab]);

  // Preserve ?id=, ?approval=, and tab-specific params when switching tabs.
  const handleTabChange = React.useCallback(
    (next: string) => {
      const valid = parseTabParam(next);
      setTab(valid);
      const params = new URLSearchParams(searchParams.toString());
      if (valid === "sessions") params.delete("tab");
      else params.set("tab", valid);
      const nextQs = params.toString();
      router.replace(nextQs ? `${pathname}?${nextQs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  React.useEffect(() => {
    api
      .llmProfiles()
      .then(setProfiles)
      .catch(() => setProfiles([]));
  }, []);

  // Shared task intercept poll: feeds both the tab badge and SessionsTab so
  // api.interceptTask(id) is never double-polled every 5s.
  const loadIntercepts = React.useCallback(
    async ({ isActive, signal }: VisibilityPollCallbackContext) => {
      try {
        const rows = await api.interceptTask(id, signal);
        if (isActive()) setPendingIntercepts((previous) => updatePendingIntercepts(previous, rows));
      } catch {
        // Polling is best-effort; the next interval retries automatically.
      }
    },
    [id],
  );
  useVisibilityPoll(loadIntercepts, { intervalMs: 5000 });

  const loadTask = React.useCallback(
    async ({ isActive, signal }: VisibilityPollCallbackContext) => {
      try {
        const [taskResp, s] = await Promise.all([api.task(id, signal), api.stats(id, signal).catch(() => null)]);
        if (!isActive()) return;
        const base = { ...taskResp };
        const at = s?.active_task;
        if (at) {
          base.in_flight = at.in_flight;
          base.goals_total = at.goals_total;
          base.goals_met = at.goals_met;
          base.engine_mode = s?.engine_mode ?? at.engine_mode;
          base.paused = at.paused;
        }
        setTask(base);
        setPaused(at?.paused ?? base.paused ?? false);
        setNotFound(false);
        setLoadError("");
      } catch (error: unknown) {
        if (!isActive()) return;
        if (error instanceof HttpError && error.status === 404) {
          setNotFound(true);
          setLoadError("");
        } else {
          setLoadError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        if (isActive()) setLoaded(true);
      }
    },
    [id],
  );
  const load = useVisibilityPoll(loadTask, { intervalMs: 5000 });

  async function togglePause() {
    if (task && ["done", "failed", "timeout"].includes(task.status)) return;
    const next = !paused;
    try {
      await api.controlTask(id, next ? "pause" : "resume");
      setPaused(next);
      toast.success(next ? t("control.paused") : t("control.resumed"));
    } catch (e) {
      toast.error(t("control.failed", { message: (e as Error).message }));
    }
  }

  async function releaseQuarantine() {
    try {
      await api.releaseTask(id);
      toast.success(t("control.released"));
      load();
    } catch (e) {
      toast.error(t("control.failed", { message: (e as Error).message }));
    }
  }

  async function archiveTask() {
    if (!task || archiving) return;
    setArchiving(true);
    try {
      await api.archiveTask(task.id);
      toast.success(t("archive.queued"));
      router.push("/function/tasks");
    } catch (error) {
      toast.error(t("archive.failed", { message: (error as Error).message }));
      setArchiving(false);
    }
  }

  if (!task) {
    const retryLabel = t.has("header.retry") ? t("header.retry") : "再試行";
    const errorMsg = t.has("header.loadError")
      ? t("header.loadError", { message: loadError })
      : `タスクを読み込めませんでした：${loadError}`;
    if (!loaded) {
      return (
        <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      );
    }
    if (loadError && !notFound) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-10">
          <Alert variant="destructive" className="max-w-lg">
            <CircleAlertIcon />
            <AlertDescription className="[overflow-wrap:anywhere]">{errorMsg}</AlertDescription>
          </Alert>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={load}>
              {retryLabel}
            </Button>
            <Button asChild variant="ghost">
              <Link href="/function/tasks">
                <ArrowLeftIcon /> {t("header.backToList")}
              </Link>
            </Button>
          </div>
        </div>
      );
    }
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center">
        <p className="text-muted-foreground">{t("header.notFound", { id })}</p>
        <Button asChild variant="outline">
          <Link href="/function/tasks">
            <ArrowLeftIcon /> {t("header.backToList")}
          </Link>
        </Button>
      </div>
    );
  }

  const completed = task.status === "done";
  const terminal = ["done", "failed", "timeout"].includes(task.status);
  const archiveLifecycleEligible = terminal || paused || task.status === "paused";
  const canArchive = archiveLifecycleEligible && !task.archive_blocked_by_task_id;
  let archiveDisabledReason = task.queued ? t("archive.disabledQueued") : t("archive.disabledRunning");
  if (archiveLifecycleEligible && task.archive_blocked_by_task_id) {
    archiveDisabledReason = t("archive.disabledInherited", { id: task.archive_blocked_by_task_id });
  }
  const engineMode = paused ? "paused" : (task.engine_mode ?? "idle");
  let controlVariant: "default" | "secondary" | "outline" = "outline";
  let controlIcon = <PauseIcon data-icon="inline-start" />;
  let controlLabel = t("control.pause");
  if (terminal) {
    controlVariant = "secondary";
    controlIcon = <CheckIcon data-icon="inline-start" />;
    controlLabel = completed ? t("control.completed") : t("control.ended");
  } else if (paused) {
    controlVariant = "default";
    controlIcon = <PlayIcon data-icon="inline-start" />;
    controlLabel = t("control.resume");
  }
  const archiveTrigger = (
    <Button
      size="icon-sm"
      variant="ghost"
      disabled={!canArchive || archiving}
      aria-label={canArchive ? t("archive.triggerAria") : archiveDisabledReason}
    >
      {archiving ? <Spinner /> : <ArchiveIcon />}
    </Button>
  );

  return (
    <Tabs value={tab} onValueChange={handleTabChange} className="flex flex-1 flex-col gap-0">
      {/* Top fixed area — opaque surface */}
      <header className="border-border bg-background sticky top-0 z-10 flex flex-col gap-2 border-b px-4 py-2.5 lg:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <SidebarTrigger className="-ml-1" />
          <Button asChild variant="ghost" size="icon" className="size-7">
            <Link href="/function/tasks" aria-label={t("header.backToList")} title={t("header.backToList")}>
              <ArrowLeftIcon />
            </Link>
          </Button>
          <h1
            className="min-w-0 flex-1 basis-40 truncate text-sm font-semibold"
            title={(task.name ?? "") || task.description}
          >
            {(task.name ?? "") || task.description}
          </h1>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <code className="bg-muted text-muted-foreground hidden rounded px-1.5 py-0.5 font-mono text-xs tabular-nums sm:inline">
              {task.id}
            </code>
            <Separator orientation="vertical" className="mx-1 hidden h-4 sm:block" />
            <TaskLLMControl task={task} profiles={profiles} onUpdated={load} />
            <StatusBadge domain={terminal ? "task" : "engine"} value={terminal ? task.status : engineMode} dot />
            {canArchive ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>{archiveTrigger}</AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("archive.dialogTitle", { id: task.id })}</AlertDialogTitle>
                    <AlertDialogDescription>{t("archive.dialogDesc")}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("archive.cancel")}</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void archiveTask()}>{t("archive.confirm")}</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">{archiveTrigger}</span>
                </TooltipTrigger>
                <TooltipContent>{archiveDisabledReason}</TooltipContent>
              </Tooltip>
            )}
            {task.quarantined ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button size="sm" variant="destructive">
                    <CircleAlertIcon data-icon="inline-start" />
                    {t("control.release")}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("control.releaseTitle", { id: task.id })}</AlertDialogTitle>
                    <AlertDialogDescription className="[overflow-wrap:anywhere]">
                      {t("control.releaseDesc", { reason: task.quarantine_reason ?? "" })}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("archive.cancel")}</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void releaseQuarantine()}>
                      {t("control.releaseConfirm")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : (
              <Button size="sm" variant={controlVariant} onClick={() => void togglePause()} disabled={terminal}>
                {controlIcon}
                {controlLabel}
              </Button>
            )}
          </div>
        </div>
        <p className="text-muted-foreground truncate text-xs">{task.goal}</p>
        {task.quarantined && (
          <p className="text-xs [overflow-wrap:anywhere] text-[var(--tone-red)]">
            {t("control.quarantined", { reason: task.quarantine_reason ?? "" })}
          </p>
        )}
        {task.quarantined && task.quarantine_unsaved && (
          <p role="alert" className="text-xs font-medium [overflow-wrap:anywhere] text-[var(--tone-red)]">
            {t("control.quarantineUnsaved")}
          </p>
        )}
        <TaskContainment id={task.id} />
        {/* Tabs */}
        <div className="no-scrollbar min-w-0 overflow-x-auto">
          <TabsList variant="default" className="min-w-max">
            {TAB_VALUES.map((value) => (
              <TabsTrigger key={value} value={value}>
                {t(`tabs.${value}`)}
                {value === "intercept" && interceptPendingCount > 0 && (
                  <span
                    className={cn(
                      "ml-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-[4px] border px-1 font-mono text-[10px] leading-none font-semibold tabular-nums",
                      toneClasses.amber,
                    )}
                  >
                    {interceptPendingCount > 99 ? "99+" : interceptPendingCount}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
      </header>

      {/* Tab content */}
      <div className="flex-1 p-4 lg:p-6">
        <TabsContent value="sessions" className="mt-0">
          <SessionsTab
            taskId={id}
            quarantined={Boolean(task.quarantined)}
            pendingIntercepts={pendingIntercepts}
          />
        </TabsContent>
        <TabsContent value="overview" className="mt-0">
          <OverviewTab taskId={id} />
        </TabsContent>
        <TabsContent value="graph" className="mt-0">
          <GraphTab taskId={id} />
        </TabsContent>
        <TabsContent value="broadcast" className="mt-0">
          <BroadcastTab taskId={id} />
        </TabsContent>
        <TabsContent value="findings" className="mt-0">
          <FindingsTab taskId={id} />
        </TabsContent>
        <TabsContent value="retests" className="mt-0">
          <RetestsTab key={id} taskId={id} />
        </TabsContent>
        <TabsContent value="assets" className="mt-0">
          <AssetsTab taskId={id} />
        </TabsContent>
        <TabsContent value="coverage" className="mt-0">
          <CoverageGraphTab taskId={id} coverageEnabled={task.coverage_enabled !== false} />
        </TabsContent>
        <TabsContent value="intercept" className="mt-0">
          <InterceptTab taskId={id} />
        </TabsContent>
        <TabsContent value="report" className="mt-0">
          <ReportTab taskId={id} />
        </TabsContent>
      </div>
    </Tabs>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function TaskDetailPage() {
  return (
    <React.Suspense fallback={null}>
      <TaskDetailInner />
    </React.Suspense>
  );
}
