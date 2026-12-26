"use client";

import * as React from "react";

import { AlertCircleIcon, EyeIcon, GitCompareIcon, RotateCwIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Markdown } from "@/components/markdown";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DATE_LOCALE } from "@/i18n/config";
import type { PromptVar, PromptVersion } from "@/lib/types";
import { cn } from "@/lib/utils";

export type DiffLine = {
  type: "same" | "add" | "del";
  text: string;
  oldLine?: number;
  newLine?: number;
};

const DIFF_SIGN: Record<DiffLine["type"], string> = {
  del: "-",
  add: "+",
  same: " ",
};

// Guard LCS DP memory/CPU on huge prompts (e.g. >500x500 differing lines).
const MAX_LCS_CELLS = 250_000;

function computeDiffInternal(oldText: string, newText: string): { lines: DiffLine[]; fallback: boolean } {
  const a = oldText.split("\n");
  const b = newText.split("\n");

  let prefix = 0;
  const minLen = Math.min(a.length, b.length);
  while (prefix < minLen && a[prefix] === b[prefix]) {
    prefix++;
  }

  let suffix = 0;
  while (suffix < minLen - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) {
    suffix++;
  }

  const aMid = a.slice(prefix, a.length - suffix);
  const bMid = b.slice(prefix, b.length - suffix);
  const m = aMid.length;
  const n = bMid.length;

  const lines: DiffLine[] = [];
  for (let k = 0; k < prefix; k++) {
    lines.push({ type: "same", text: a[k], oldLine: k + 1, newLine: k + 1 });
  }

  let fallback = false;
  if (m * n > MAX_LCS_CELLS) {
    fallback = true;
    for (let i = 0; i < m; i++) {
      lines.push({ type: "del", text: aMid[i], oldLine: prefix + i + 1 });
    }
    for (let j = 0; j < n; j++) {
      lines.push({ type: "add", text: bMid[j], newLine: prefix + j + 1 });
    }
  } else if (m > 0 || n > 0) {
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        dp[i][j] = aMid[i - 1] === bMid[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
    const midRev: DiffLine[] = [];
    let i = m;
    let j = n;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && aMid[i - 1] === bMid[j - 1]) {
        midRev.push({ type: "same", text: aMid[i - 1], oldLine: prefix + i, newLine: prefix + j });
        i--;
        j--;
      } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
        midRev.push({ type: "add", text: bMid[j - 1], newLine: prefix + j });
        j--;
      } else {
        midRev.push({ type: "del", text: aMid[i - 1], oldLine: prefix + i });
        i--;
      }
    }
    midRev.reverse();
    for (const line of midRev) {
      lines.push(line);
    }
  }

  for (let k = 0; k < suffix; k++) {
    const aIdx = a.length - suffix + k;
    const bIdx = b.length - suffix + k;
    lines.push({ type: "same", text: a[aIdx], oldLine: aIdx + 1, newLine: bIdx + 1 });
  }

  return { lines, fallback };
}

export function computeDiff(oldText: string, newText: string): DiffLine[] {
  return computeDiffInternal(oldText, newText).lines;
}

export function DiffView({ oldText, newText }: { oldText: string; newText: string }) {
  const tr = useTranslations("agentEditor");
  const { lines, fallback } = React.useMemo(() => computeDiffInternal(oldText, newText), [oldText, newText]);
  const hasDiff = lines.some((l) => l.type !== "same");

  if (!hasDiff) {
    return (
      <div className="border-border bg-secondary text-muted-foreground rounded-md border px-3 py-4 text-center text-xs">
        {tr("diff.noChanges")}
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      {fallback && <p className="text-muted-foreground text-xs">{tr("diff.tooLargeFallback")}</p>}
      <pre className="border-border bg-card max-h-[50vh] overflow-auto rounded-md border py-1.5 font-mono text-xs leading-5">
        {lines.map((l) => {
          const lineKey = `${l.type}-${l.oldLine ?? "n"}-${l.newLine ?? "n"}`;
          return (
            <div
              key={lineKey}
              className={cn(
                "flex items-start gap-2 border-l-2 px-2 py-px break-words whitespace-pre-wrap",
                l.type === "del" && "bg-secondary border-l-[var(--tone-red)] text-[var(--tone-red)]",
                l.type === "add" && "bg-secondary border-l-[var(--tone-green)] text-[var(--tone-green)]",
                l.type === "same" && "bg-card text-muted-foreground border-l-transparent",
              )}
            >
              <span className="w-3 shrink-0 text-center font-semibold select-none">{DIFF_SIGN[l.type]}</span>
              <span className="min-w-0 flex-1">{l.text}</span>
            </div>
          );
        })}
      </pre>
    </div>
  );
}

export function PromptVariablesBar({
  variables,
  onInsert,
}: {
  variables: PromptVar[];
  onInsert: (name: string) => void;
}) {
  const tr = useTranslations("agentEditor");
  return (
    <div className="grid gap-2">
      <h3 className="text-muted-foreground text-xs font-medium">{tr("prompt.varsLabel")}</h3>
      <div className="flex flex-wrap gap-2">
        {variables.map((v) => (
          <Tooltip key={v.name}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onInsert(v.name)}
                className="border-border bg-secondary hover:bg-accent inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs transition-colors duration-[120ms]"
              >
                {`{{.${v.name}}}`}
                <Badge variant="outline" className="px-1 py-0 text-[11px]">
                  {v.source}
                </Badge>
              </button>
            </TooltipTrigger>
            <TooltipContent className="block max-w-xs">
              <p className="text-background font-medium">{v.description}</p>
              <p className="text-background mt-1 font-mono text-[11px]">
                {tr("prompt.example", { example: v.example })}
              </p>
            </TooltipContent>
          </Tooltip>
        ))}
        {variables.length === 0 && <span className="text-muted-foreground text-xs">{tr("prompt.noVars")}</span>}
      </div>
    </div>
  );
}

export function AgentPromptPreviewPanel({
  preview,
  loading,
  error,
  onRefresh,
}: {
  preview: string;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  const tr = useTranslations("agentEditor");
  return (
    <div className="border-border bg-secondary grid gap-2 rounded-md border p-3">
      <div className="border-border flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <p className="text-muted-foreground text-xs">
          {tr("preview.descPrefix")} <code className="font-mono">{`{{.Var}}`}</code> {tr("preview.descSuffix")}
        </p>
        <Button type="button" size="xs" variant="outline" disabled={loading} onClick={onRefresh}>
          <RotateCwIcon /> {tr("prompt.refreshPreview")}
        </Button>
      </div>
      {loading && (
        <div className="grid gap-2 py-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      )}
      {!loading && error && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {!loading && !error && (
        <div className="border-border bg-card max-h-96 overflow-auto rounded-md border p-3">
          <Markdown text={preview} />
        </div>
      )}
    </div>
  );
}

export function ConfirmActionDialog({
  open,
  busy,
  title,
  description,
  cancelLabel,
  confirmLabel,
  busyLabel,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  title: string;
  description: string;
  cancelLabel: string;
  confirmLabel: string;
  busyLabel: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={busy}
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
          >
            {busy ? busyLabel : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function PromptResetDialog({
  open,
  busy,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const tr = useTranslations("agentEditor");
  return (
    <ConfirmActionDialog
      open={open}
      busy={busy}
      title={tr("prompt.resetConfirmTitle")}
      description={tr("prompt.resetConfirmDesc")}
      cancelLabel={tr("prompt.cancel")}
      confirmLabel={tr("prompt.resetConfirmAction")}
      busyLabel={tr("prompt.resetting")}
      onOpenChange={onOpenChange}
      onConfirm={onConfirm}
    />
  );
}

type ActivePanel = {
  mode: "view" | "diff";
  version: number;
};

// AgentVersionsSection renders prompt version history with inline view and diff panels,
// keeping the entire flow inside the editor drawer without nested dialogs.
export function AgentVersionsSection({
  versions,
  onLoadToEditor,
}: {
  versions: PromptVersion[];
  onLoadToEditor: (ver: PromptVersion) => void;
}) {
  const tr = useTranslations("agentEditor");
  const [panel, setPanel] = React.useState<ActivePanel | null>(null);

  const currentVer = versions[0] ?? null;
  const activeVer = panel ? (versions.find((v) => v.version === panel.version) ?? null) : null;

  function togglePanel(mode: "view" | "diff", version: number) {
    setPanel((prev) => (prev && prev.mode === mode && prev.version === version ? null : { mode, version }));
  }

  return (
    <div className="grid gap-3">
      <h3 className="text-muted-foreground text-xs font-medium">{tr("version.historyLabel")}</h3>

      <ul className="grid gap-1">
        {versions.map((ver, i) => {
          const isViewing = panel?.mode === "view" && panel.version === ver.version;
          const isDiffing = panel?.mode === "diff" && panel.version === ver.version;
          return (
            <li
              key={ver.version}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1 text-xs transition-colors duration-[120ms]",
                isViewing || isDiffing ? "bg-secondary" : "hover:bg-secondary",
              )}
            >
              <span className="shrink-0 font-mono tabular-nums">v{ver.version}</span>
              {i === 0 && (
                <Badge variant="secondary" className="shrink-0 px-1.5 py-0">
                  {tr("version.current")}
                </Badge>
              )}
              <span className="text-muted-foreground min-w-0 flex-1 truncate">{ver.note}</span>
              {ver.ts && (
                <span className="text-muted-foreground shrink-0 tabular-nums">
                  {new Date(ver.ts).toLocaleDateString(DATE_LOCALE, {
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              )}
              <Button
                variant={isViewing ? "secondary" : "ghost"}
                size="icon-xs"
                aria-label={tr("version.viewAria", { version: ver.version })}
                aria-pressed={isViewing}
                onClick={() => togglePanel("view", ver.version)}
              >
                <EyeIcon className="size-3" />
              </Button>
              {i > 0 && currentVer && (
                <Button
                  variant={isDiffing ? "secondary" : "ghost"}
                  size="icon-xs"
                  aria-label={tr("version.diffAria", { version: ver.version })}
                  aria-pressed={isDiffing}
                  onClick={() => togglePanel("diff", ver.version)}
                >
                  <GitCompareIcon className="size-3" />
                </Button>
              )}
            </li>
          );
        })}
        {versions.length === 0 && <li className="text-muted-foreground text-xs">{tr("version.none")}</li>}
      </ul>

      {/* Inline version viewer */}
      {panel?.mode === "view" && activeVer && (
        <div className="border-border bg-card grid gap-3 rounded-md border p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-mono text-sm font-semibold tabular-nums">v{activeVer.version}</h4>
                {activeVer.version === currentVer?.version && (
                  <Badge variant="secondary" className="px-1.5 py-0">
                    {tr("version.current")}
                  </Badge>
                )}
              </div>
              <p className="text-muted-foreground mt-0.5 text-xs">
                {activeVer.note || tr("version.noNote")}
                {activeVer.ts && (
                  <span className="text-muted-foreground ml-2 tabular-nums">
                    {new Date(activeVer.ts).toLocaleString(DATE_LOCALE)}
                  </span>
                )}
              </p>
            </div>
            <Button variant="ghost" size="icon-xs" aria-label={tr("version.closePanel")} onClick={() => setPanel(null)}>
              <XIcon className="size-3.5" />
            </Button>
          </div>

          <pre className="border-border bg-secondary max-h-72 overflow-auto rounded-md border p-3 font-mono text-xs whitespace-pre-wrap">
            {activeVer.template_text || tr("version.empty")}
          </pre>

          <div className="flex flex-wrap justify-end gap-2">
            {currentVer && activeVer.version !== currentVer.version && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPanel({ mode: "diff", version: activeVer.version })}
              >
                <GitCompareIcon /> {tr("version.compareCurrent")}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onLoadToEditor(activeVer);
                setPanel(null);
              }}
            >
              {tr("version.loadToEditor")}
            </Button>
          </div>
        </div>
      )}

      {/* Inline version diff */}
      {panel?.mode === "diff" && activeVer && currentVer && (
        <div className="border-border bg-card grid gap-3 rounded-md border p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="text-sm font-medium tabular-nums">
                {tr("diff.title", { from: activeVer.version, to: currentVer.version })}
              </h4>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                <span className="border-border bg-card inline-flex items-center rounded-[4px] border border-l-2 border-l-[var(--tone-red)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--tone-red)]">
                  {tr("diff.removed")}
                </span>
                <span className="border-border bg-card inline-flex items-center rounded-[4px] border border-l-2 border-l-[var(--tone-green)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--tone-green)]">
                  {tr("diff.added")}
                </span>
              </div>
            </div>
            <Button variant="ghost" size="icon-xs" aria-label={tr("version.closePanel")} onClick={() => setPanel(null)}>
              <XIcon className="size-3.5" />
            </Button>
          </div>

          <DiffView oldText={activeVer.template_text} newText={currentVer.template_text} />
        </div>
      )}
    </div>
  );
}
