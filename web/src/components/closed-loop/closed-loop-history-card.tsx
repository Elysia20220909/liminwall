"use client";

import {
  HistoryErrorBox,
  HistorySkeletonGrid,
  type LoadState,
  ToneTag,
  toneForClosedLoopStatus,
} from "@/components/closed-loop/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface ClosedLoopHistoryItem {
  id: string;
  displayId: string;
  title: string;
  status: string;
  statusLabel: string;
  revisionLabel: string;
  createdAt: string;
}

export function ClosedLoopHistoryCard({
  title,
  description,
  state,
  items,
  selectedId,
  disabled,
  emptyText,
  errorText,
  retryLabel,
  onRetry,
  onSelect,
}: {
  title: string;
  description: string;
  state: LoadState;
  items: ClosedLoopHistoryItem[];
  selectedId: string | null;
  disabled: boolean;
  emptyText: string;
  errorText: string;
  retryLabel: string;
  onRetry: () => void;
  onSelect: (id: string) => void;
}) {
  let content: React.ReactNode;
  if (state === "loading" && !items.length) {
    content = <HistorySkeletonGrid />;
  } else if (state === "error" && !items.length) {
    content = <HistoryErrorBox message={errorText} retryLabel={retryLabel} onRetry={onRetry} disabled={disabled} />;
  } else if (!items.length) {
    content = <p className="text-muted-foreground text-sm">{emptyText}</p>;
  } else {
    content = (
      <div className="grid gap-3 lg:grid-cols-2">
        {items.map((item) => {
          const isSelected = selectedId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isSelected ? "true" : undefined}
              disabled={disabled}
              onClick={() => onSelect(item.id)}
              className={cn(
                "border-border bg-card hover:bg-secondary space-y-2 rounded-[8px] border p-3.5 text-left transition-colors duration-[120ms] focus-visible:ring-2 focus-visible:ring-[var(--accent-brand)] focus-visible:outline-none disabled:opacity-50",
                isSelected && "border-input bg-secondary border-l-2 border-l-[var(--accent-brand)]",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-foreground text-sm font-medium [overflow-wrap:anywhere]">{item.title}</span>
                <ToneTag tone={toneForClosedLoopStatus(item.status)} dot label={item.statusLabel} />
              </div>
              <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
                <span className="[overflow-wrap:anywhere]">{item.displayId}</span>
                <span>{item.revisionLabel}</span>
                <span>{fmtDateTime(item.createdAt)}</span>
              </div>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
