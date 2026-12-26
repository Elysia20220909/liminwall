"use client";

import * as React from "react";

import Link from "next/link";

import {
  ArchiveIcon,
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  EyeIcon,
  PauseIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  PlayIcon,
  SlidersHorizontalIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { StatusBadge } from "@/components/status-badge";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { TableCell, TableHead, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import type { SortDirection } from "@/lib/sort-preference";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";

import {
  ARCHIVABLE_STATUSES,
  fmtDateTime,
  fmtDuration,
  fmtTokens,
  type TaskSortField,
  type Translator,
  taskControlAction,
  taskDuration,
  taskIsPinned,
} from "./task-helpers";

export function taskSortIcon(active: boolean, direction: SortDirection) {
  if (!active) {
    return <ArrowUpDownIcon className="size-3.5 opacity-40 transition-opacity group-hover/sort:opacity-100" />;
  }
  if (direction === "asc") return <ArrowUpIcon className="size-3.5" />;
  return <ArrowDownIcon className="size-3.5" />;
}

export function SortableTaskHead({
  field,
  label,
  activeField,
  direction,
  align = "left",
  className,
  onSort,
}: {
  field: TaskSortField;
  label: string;
  activeField: TaskSortField;
  direction: SortDirection;
  align?: "left" | "right";
  className?: string;
  onSort: (field: TaskSortField) => void;
}) {
  const t = useTranslations("tasksPage");
  const active = activeField === field;
  let ariaSort: React.AriaAttributes["aria-sort"] = "none";
  if (active) ariaSort = direction === "asc" ? "ascending" : "descending";

  let actionLabel = t("sort.default", { label });
  if (active) actionLabel = t("sort.active", { label, direction });

  return (
    <TableHead className={className} aria-sort={ariaSort}>
      <button
        type="button"
        className={cn(
          "group/sort inline-flex h-full w-full items-center gap-1 outline-none focus-visible:underline",
          align === "right" && "justify-end",
        )}
        aria-label={actionLabel}
        onClick={() => onSort(field)}
      >
        <span>{label}</span>
        {taskSortIcon(active, direction)}
      </button>
    </TableHead>
  );
}

export function ConcurrencySettingsDialog() {
  const t = useTranslations("tasksPage");
  const [open, setOpen] = React.useState(false);
  const [enabled, setEnabled] = React.useState(false);
  const [limit, setLimit] = React.useState("5");
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setLoading(true);
    api
      .settings()
      .then((settings) => {
        setEnabled(Boolean(settings.task_concurrency_enabled));
        setLimit(String(settings.task_concurrency_limit ?? 5));
      })
      .catch(() => {
        // Keep the dialog usable with defaults; reopening retries the request.
      })
      .finally(() => setLoading(false));
  }, [open]);

  async function save() {
    const nextLimit = Math.max(1, Math.floor(Number(limit) || 5));
    setSaving(true);
    try {
      await api.setSettings({ task_concurrency_enabled: enabled, task_concurrency_limit: nextLimit });
      toast.success(enabled ? t("concurrency.enabledToast", { count: nextLimit }) : t("concurrency.disabledToast"));
      setOpen(false);
    } catch (error) {
      toast.error(t("concurrency.saveFailed", { msg: (error as Error).message }));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="ml-auto" aria-label={t("concurrency.aria")}>
          <SlidersHorizontalIcon /> {t("concurrency.trigger")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("concurrency.title")}</DialogTitle>
          <DialogDescription>{t("concurrency.description")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 py-2">
          <div className="flex items-center justify-between gap-4">
            <div className="grid gap-1">
              <Label htmlFor="task-concurrency-enabled">{t("concurrency.enableLabel")}</Label>
              <span className="text-muted-foreground text-xs">{t("concurrency.defaultOff")}</span>
            </div>
            <Switch id="task-concurrency-enabled" checked={enabled} onCheckedChange={setEnabled} disabled={loading} />
          </div>
          {enabled && (
            <div className="grid gap-2">
              <Label htmlFor="task-concurrency-limit">{t("concurrency.limitLabel")}</Label>
              <Input
                id="task-concurrency-limit"
                type="number"
                min={1}
                className="w-32 tabular-nums"
                value={limit}
                onChange={(event) => setLimit(event.target.value)}
                disabled={loading}
              />
            </div>
          )}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t("concurrency.cancel")}</Button>
          </DialogClose>
          <Button onClick={() => void save()} disabled={loading || saving}>
            {saving && <Spinner data-icon="inline-start" />} {t("concurrency.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// TaskRow renders one row of the task table. Memoized so the per-second 运行时长 tick and
// the POLL_MS list refresh only re-render the rows whose data actually moved; delete/archive
// dialogs are lifted to TasksPage so rows stay lightweight.
export const TaskRow = React.memo(function TaskRow({
  task,
  nowSec,
  onRequestDelete,
  onRequestArchive,
  onControl,
  onRename,
  onTogglePinned,
  selected,
  onSelectedChange,
}: {
  task: Task;
  nowSec: number;
  onRequestDelete: (task: Task) => void;
  onRequestArchive: (task: Task) => void;
  onControl: (id: string, action: "pause" | "resume") => Promise<void>;
  onRename: (task: Task, name: string) => Promise<void>;
  onTogglePinned: (task: Task) => Promise<void>;
  selected: boolean;
  onSelectedChange: (id: string, checked: boolean) => void;
}) {
  const t = useTranslations("tasksPage");
  const activeBadgeLabel = t.has("row.activeBadge") ? t("row.activeBadge") : "アクティブなタスク";
  return (
    <TableRow className="group border-border/60" data-state={selected ? "selected" : undefined}>
      <TableCell>
        <Checkbox
          checked={selected}
          onCheckedChange={(checked) => onSelectedChange(task.id, checked === true)}
          aria-label={t("row.selectAria", { id: task.id })}
        />
      </TableCell>
      <TableCell>
        <code className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs tabular-nums">{task.id}</code>
      </TableCell>
      <TableCell className="font-medium">
        <div className="flex max-w-xs items-center gap-2">
          <TaskNameEditor task={task} onRename={onRename} />
          {task.active && (
            <StarIcon
              role="img"
              aria-label={activeBadgeLabel}
              className="size-4 shrink-0 fill-[var(--tone-amber)] text-[var(--tone-amber)]"
            />
          )}
          {taskIsPinned(task) && (
            <PinIcon role="img" className="text-primary size-4 shrink-0" aria-label={t("row.pinnedBadge")} />
          )}
        </div>
      </TableCell>
      <TableCell className="text-muted-foreground max-w-40">
        <Link
          href={`/function/tasks/detail?id=${encodeURIComponent(task.id)}`}
          className="hover:text-foreground focus-visible:ring-ring block truncate rounded-sm hover:underline focus-visible:ring-2 focus-visible:outline-none"
          title={task.description}
        >
          {task.description}
        </Link>
      </TableCell>
      <TableCell className="text-muted-foreground max-w-40 truncate" title={task.goal}>
        {task.goal}
      </TableCell>
      <TableCell>
        <StatusBadge domain="task" value={task.status} dot />
        {task.quarantined && (
          <Badge variant="destructive" className="ml-1" title={task.quarantine_reason}>
            {t("row.quarantined")}
          </Badge>
        )}
      </TableCell>
      <TableCell className="text-muted-foreground text-center text-xs tabular-nums">
        {typeof task.goals_total === "number" && task.goals_total > 0 ? (
          `${task.goals_met}/${task.goals_total}`
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="text-center text-xs tabular-nums">
        {(() => {
          const f = task.findings;
          const total = f ? f.critical + f.high + f.medium + f.low : 0;
          if (!f || total === 0) return <span className="text-muted-foreground">0</span>;
          const seg = (n: number, cls: string) => <span className={n > 0 ? cls : "text-muted-foreground"}>{n}</span>;
          return (
            <span className="font-mono font-medium whitespace-nowrap" title={t("table.findingsTitle")}>
              {seg(f.critical, "text-[var(--tone-rose)]")}
              <span className="text-muted-foreground">/</span>
              {seg(f.high, "text-[var(--tone-red)]")}
              <span className="text-muted-foreground">/</span>
              {seg(f.medium, "text-[var(--tone-amber)]")}
              <span className="text-muted-foreground">/</span>
              {seg(f.low, "text-[var(--tone-slate)]")}
            </span>
          );
        })()}
      </TableCell>
      <TableCell className="text-center text-xs tabular-nums">
        {task.in_flight && task.in_flight > 0 ? (
          <span className="text-foreground font-medium">{task.in_flight}</span>
        ) : (
          <span className="text-muted-foreground">0</span>
        )}
      </TableCell>
      <TableCell className="text-muted-foreground text-right text-xs whitespace-nowrap tabular-nums">
        {fmtDateTime(task.created_unix)}
      </TableCell>
      <TableCell className="text-right text-xs whitespace-nowrap tabular-nums">
        {(() => {
          const secs = taskDuration(task, nowSec);
          if (secs <= 0) return <span className="text-muted-foreground">—</span>;
          return (
            <span className={task.status === "running" ? "text-foreground" : "text-muted-foreground"}>
              {fmtDuration(secs)}
            </span>
          );
        })()}
      </TableCell>
      <TableCell
        className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
        title={
          task.tokens
            ? t("row.tokenTitle", {
                input: task.tokens.input_tokens,
                cache: task.tokens.cache_read_tokens,
                output: task.tokens.output_tokens,
              })
            : undefined
        }
      >
        {task.tokens ? (
          <span className="text-muted-foreground">
            {t("row.tokenIn")} <span className="text-foreground">{fmtTokens(task.tokens.input_tokens)}</span>
            {` · ${t("row.tokenCache")} `}
            <span className="text-foreground">{fmtTokens(task.tokens.cache_read_tokens)}</span>
            {` · ${t("row.tokenOut")} `}
            <span className="text-foreground">{fmtTokens(task.tokens.output_tokens)}</span>
          </span>
        ) : (
          "—"
        )}
      </TableCell>
      <TableCell className="bg-card group-hover:bg-muted/50 sticky right-0 z-10 text-right shadow-[-1px_0_0_0_var(--border)]">
        <div className="flex items-center justify-end gap-0.5">
          <Button size="icon" variant="ghost" asChild aria-label={t("row.viewDetail")} title={t("row.viewDetail")}>
            <Link href={`/function/tasks/detail?id=${encodeURIComponent(task.id)}`}>
              <EyeIcon />
            </Link>
          </Button>
          <TaskControlButton task={task} onControl={onControl} />
          <TaskPinAction task={task} onTogglePinned={onTogglePinned} />
          <TaskArchiveAction task={task} onRequestArchive={onRequestArchive} />
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("deleteDialog.aria")}
            title={t("deleteDialog.aria")}
            onClick={() => onRequestDelete(task)}
          >
            <Trash2Icon className="text-destructive" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
});

export function TaskNameEditor({
  task,
  onRename,
}: {
  task: Task;
  onRename: (task: Task, name: string) => Promise<void>;
}) {
  const t = useTranslations("tasksPage");
  const [editing, setEditing] = React.useState(false);
  const [name, setName] = React.useState(task.name ?? "");
  const [saving, setSaving] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const cancelOnBlurRef = React.useRef(false);

  React.useEffect(() => {
    if (!editing) setName(task.name ?? "");
  }, [editing, task.name]);

  async function finishEditing() {
    if (cancelOnBlurRef.current) {
      cancelOnBlurRef.current = false;
      setName(task.name ?? "");
      setEditing(false);
      return;
    }

    const next = name.trim();
    if (!next || next === task.name?.trim()) {
      setName(task.name ?? "");
      setEditing(false);
      return;
    }

    setSaving(true);
    try {
      await onRename(task, next);
      setEditing(false);
    } catch {
      requestAnimationFrame(() => inputRef.current?.focus());
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div className="flex min-w-0 items-center gap-1">
        <Input
          ref={inputRef}
          value={name}
          maxLength={200}
          autoFocus
          disabled={saving}
          aria-label={t("row.nameAria", { id: task.id })}
          className="h-7 max-w-48 min-w-28 px-2 font-medium"
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => void finishEditing()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              event.preventDefault();
              cancelOnBlurRef.current = true;
              event.currentTarget.blur();
            }
          }}
        />
        {saving && <Spinner className="shrink-0" />}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 items-center gap-1">
      <Link
        href={`/function/tasks/detail?id=${encodeURIComponent(task.id)}`}
        className="focus-visible:ring-ring min-w-0 truncate rounded-sm hover:underline focus-visible:ring-2 focus-visible:outline-none"
        title={task.name?.trim() ? task.name : task.description}
      >
        {task.name?.trim() ? task.name : <span className="text-muted-foreground">{t("row.unnamed")}</span>}
      </Link>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="shrink-0 opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
        aria-label={t("row.renameAria", { id: task.id })}
        title={t("row.renameTitle")}
        onClick={() => {
          setName(task.name ?? "");
          setEditing(true);
        }}
      >
        <PencilIcon />
      </Button>
    </div>
  );
}

export function taskPinIcon(pinning: boolean, pinned: boolean) {
  if (pinning) return <Spinner />;
  if (pinned) return <PinOffIcon />;
  return <PinIcon />;
}

export function TaskPinAction({ task, onTogglePinned }: { task: Task; onTogglePinned: (task: Task) => Promise<void> }) {
  const t = useTranslations("tasksPage");
  const [pinning, setPinning] = React.useState(false);
  const pinned = taskIsPinned(task);

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={pinning}
      aria-label={pinned ? t("row.unpinAria", { id: task.id }) : t("row.pinAria", { id: task.id })}
      title={pinned ? t("row.unpinTitle") : t("row.pinTitle")}
      onClick={() => {
        setPinning(true);
        void onTogglePinned(task).finally(() => setPinning(false));
      }}
    >
      {taskPinIcon(pinning, pinned)}
    </Button>
  );
}

// 三态图标分开写而非嵌套三元:仓库 Biome 基线禁 noNestedTernary。
export function taskControlIcon(pending: boolean, action: "pause" | "resume" | null) {
  if (pending) return <Spinner />;
  if (action === "resume") return <PlayIcon />;
  return <PauseIcon />;
}

// TaskControlButton 是行内的暂停/继续开关。终态任务渲染为 disabled 而不是隐藏,
// 这样各行操作列宽度一致,按钮位置不会随状态跳动。
export function TaskControlButton({
  task,
  onControl,
}: {
  task: Task;
  onControl: (id: string, action: "pause" | "resume") => Promise<void>;
}) {
  const t = useTranslations("tasksPage");
  const [pending, setPending] = React.useState(false);
  // A quarantined task is released on its detail page, where the reason is shown.
  const action = task.quarantined ? null : taskControlAction(task.status);
  const label = action === "resume" ? t("row.resumeTask") : t("row.pauseTask");
  const disabledTitle = task.quarantined ? t("row.quarantinedHint") : t("row.controlDisabled");
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={label}
      title={action ? label : disabledTitle}
      disabled={!action || pending}
      onClick={() => {
        if (!action) return;
        setPending(true);
        void onControl(task.id, action).finally(() => setPending(false));
      }}
    >
      {taskControlIcon(pending, action)}
    </Button>
  );
}

export function archiveBlockReason(t: Translator, task: Task): string {
  if (task.queued) return t("archiveBlock.queued");
  if (!ARCHIVABLE_STATUSES.has(task.status)) return t("archiveBlock.running");
  if (task.archive_blocked_by_task_id) {
    return t("archiveBlock.inherited", { id: task.archive_blocked_by_task_id });
  }
  return "";
}

export function ArchiveConfirmDialog({
  count,
  trigger,
  onConfirm,
}: {
  count: number;
  trigger: React.ReactNode;
  onConfirm: () => Promise<void>;
}) {
  const t = useTranslations("tasksPage");
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("archiveDialog.title", { count })}</AlertDialogTitle>
          <AlertDialogDescription className="[overflow-wrap:anywhere]">
            {t("archiveDialog.description")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{t("archiveDialog.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            onClick={(event) => {
              event.preventDefault();
              setPending(true);
              void onConfirm()
                .then(() => setOpen(false))
                .finally(() => setPending(false));
            }}
          >
            {pending && <Spinner data-icon="inline-start" />}
            {t("archiveDialog.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function TaskArchiveAction({ task, onRequestArchive }: { task: Task; onRequestArchive: (task: Task) => void }) {
  const t = useTranslations("tasksPage");
  const reason = archiveBlockReason(t, task);
  const button = (
    <Button
      size="icon"
      variant="ghost"
      disabled={Boolean(reason)}
      aria-label={t("row.archiveAria", { id: task.id })}
      title={reason || t("row.archiveAria", { id: task.id })}
      onClick={() => {
        if (!reason) onRequestArchive(task);
      }}
    >
      <ArchiveIcon />
    </Button>
  );
  if (reason) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">{button}</span>
        </TooltipTrigger>
        <TooltipContent>{reason}</TooltipContent>
      </Tooltip>
    );
  }
  return button;
}
