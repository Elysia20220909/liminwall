"use client";

import { useTranslations } from "next-intl";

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

import type { TrafficDeleteMode } from "./traffic-helpers";

interface TrafficDeleteDialogProps {
  mode: TrafficDeleteMode | null;
  deleting: boolean;
  totalCount: number;
  selectedHosts: string[];
  hostFilter: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function TrafficDeleteDialog({
  mode,
  deleting,
  totalCount,
  selectedHosts,
  hostFilter,
  onClose,
  onConfirm,
}: TrafficDeleteDialogProps) {
  const t = useTranslations("traffic");

  const title = mode
    ? {
        all: t("dialog.titlePurge"),
        selected: t("dialog.titleSelected", { count: selectedHosts.length }),
        filter: t("dialog.titleFilter"),
      }[mode]
    : "";

  return (
    <AlertDialog
      open={mode !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>
            {mode === "all" &&
              t.rich("dialog.descPurge", {
                n: () => <span className="font-semibold tabular-nums">{totalCount}</span>,
                br: () => <br />,
                muted: (chunks) => <span className="text-muted-foreground">{chunks}</span>,
              })}
            {mode === "selected" &&
              t.rich("dialog.descSelected", {
                n: () => <span className="font-semibold tabular-nums">{selectedHosts.length}</span>,
                hosts: () => (
                  <span className="font-mono [overflow-wrap:anywhere]">
                    {selectedHosts.slice(0, 3).join(", ")}
                    {selectedHosts.length > 3 ? "…" : ""}
                  </span>
                ),
              })}
            {mode === "filter" &&
              t.rich("dialog.descFilter", {
                host: () => <span className="font-mono font-semibold [overflow-wrap:anywhere]">{hostFilter}</span>,
              })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>{t("dialog.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
            disabled={deleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {deleting
              ? t(mode === "all" ? "dialog.purging" : "dialog.deleting")
              : t(mode === "all" ? "dialog.confirmPurge" : "dialog.confirmDelete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
