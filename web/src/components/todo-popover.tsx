"use client";

import * as React from "react";

import { CheckSquareIcon, ListTodo, PlayIcon, SquareIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface TodoItem {
  content: string;
  status: string;
}

function TodoStatusIcon({ status, label }: { status: string; label: string }) {
  if (status === "completed") {
    return (
      <>
        <CheckSquareIcon className="mt-0.5 size-3.5 shrink-0 text-[var(--tone-green)]" aria-hidden="true" />
        <span className="sr-only">{label}</span>
      </>
    );
  }
  if (status === "in_progress") {
    return (
      <>
        <PlayIcon className="mt-0.5 size-3.5 shrink-0 text-[var(--tone-blue)]" aria-hidden="true" />
        <span className="sr-only">{label}</span>
      </>
    );
  }
  return (
    <>
      <SquareIcon className="text-muted-foreground mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </>
  );
}

// TodoPopover shows the latest TodoWrite state of a session (chat conversation or
// task worker/planner replay). Detail is lazy-loaded on open.
export function TodoPopover({
  seq,
  fetchDetail,
}: {
  seq: number | null;
  fetchDetail: (seq: number) => Promise<string>;
}) {
  const tr = useTranslations("todoPopover");
  const [open, setOpen] = React.useState(false);
  const [todos, setTodos] = React.useState<TodoItem[] | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState("");

  const load = React.useCallback(async () => {
    if (seq == null) return;
    setLoading(true);
    setErr("");
    try {
      const detail = await fetchDetail(seq);
      const start = detail.indexOf("{");
      const parsed = JSON.parse(start >= 0 ? detail.slice(start) : detail);
      setTodos(Array.isArray(parsed?.todos) ? parsed.todos : []);
    } catch {
      setErr(tr("parseError"));
      setTodos(null);
    } finally {
      setLoading(false);
    }
  }, [seq, fetchDetail, tr]);

  React.useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const disabled = seq == null;
  const statusLabel = (status: string) => {
    if (status === "completed") return tr.has("status.completed") ? tr("status.completed") : "完了";
    if (status === "in_progress") return tr.has("status.in_progress") ? tr("status.in_progress") : "進行中";
    return tr.has("status.pending") ? tr("status.pending") : "未着手";
  };

  return (
    <Popover open={open} onOpenChange={disabled ? undefined : setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          title={disabled ? tr("none") : tr("view")}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex items-center gap-1 rounded-[4px] px-1 py-0.5 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40"
        >
          <ListTodo className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Todo</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-80 w-[min(20rem,calc(100vw-2rem))] overflow-auto p-2.5">
        <p className="text-muted-foreground px-1 pb-1.5 text-[11px] font-medium tabular-nums">
          {tr("recent")}
          {loading ? tr("loadingSuffix") : ""}
        </p>
        {err ? <p className="text-destructive px-1 text-xs [overflow-wrap:anywhere]">{err}</p> : null}
        {todos && todos.length === 0 && !loading ? (
          <p className="text-muted-foreground px-1 text-xs">{tr("empty")}</p>
        ) : null}
        <ul className="space-y-1">
          {(() => {
            const counts = new Map<string, number>();
            return (todos ?? []).map((item) => {
              const base = `${item.status}:${item.content}`;
              const seen = counts.get(base) ?? 0;
              counts.set(base, seen + 1);
              return (
                <li
                  key={`${base}#${seen}`}
                  className={cn(
                    "flex items-start gap-2 px-1 text-xs",
                    item.status === "completed" && "text-muted-foreground line-through",
                  )}
                >
                  <TodoStatusIcon status={item.status} label={statusLabel(item.status)} />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{item.content}</span>
                </li>
              );
            });
          })()}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
