"use client";

import type * as React from "react";

import { Trash2Icon } from "lucide-react";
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
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { Session } from "@/lib/types";
import { cn } from "@/lib/utils";

export function SessionDialogs({
  cancelIntent,
  setCancelIntent,
  cancelReason,
  setCancelReason,
  deleteMode,
  setDeleteMode,
  controllingIntent,
  controlWorker,
  confirmNewMain,
  setConfirmNewMain,
  creatingMain,
  createMainSession,
}: {
  cancelIntent: Session | null;
  setCancelIntent: React.Dispatch<React.SetStateAction<Session | null>>;
  cancelReason: string;
  setCancelReason: React.Dispatch<React.SetStateAction<string>>;
  deleteMode: "soft" | "hard";
  setDeleteMode: React.Dispatch<React.SetStateAction<"soft" | "hard">>;
  controllingIntent: string | null;
  controlWorker: (
    session: Session,
    action: "pause" | "resume" | "cancel",
    reason?: string,
    mode?: "soft" | "hard",
  ) => Promise<void>;
  confirmNewMain: boolean;
  setConfirmNewMain: React.Dispatch<React.SetStateAction<boolean>>;
  creatingMain: boolean;
  createMainSession: () => Promise<void>;
}) {
  const t = useTranslations("sessions");
  return (
    <>
      <AlertDialog
        open={cancelIntent !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCancelIntent(null);
            setCancelReason("");
            setDeleteMode("soft");
          }
        }}
      >
        <AlertDialogContent className="max-w-[min(32rem,calc(100vw-2rem))]">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteDialog.title", { id: cancelIntent?.intent_id ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:anywhere] whitespace-normal">
              {deleteMode === "hard"
                ? t.rich("deleteDialog.hardDesc", { s: (c) => <strong>{c}</strong> })
                : t.rich("deleteDialog.softDesc", { s: (c) => <strong>{c}</strong> })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-3 py-1">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDeleteMode("soft")}
                className={cn(
                  "rounded-md border px-3 py-2 text-left text-sm transition-colors",
                  deleteMode === "soft" ? "bg-secondary border-l-2 border-[var(--tone-blue)]" : "hover:bg-accent",
                )}
              >
                <div className="font-medium">{t("deleteDialog.softLabel")}</div>
                <div className="text-muted-foreground text-xs">{t("deleteDialog.softHint")}</div>
              </button>
              <button
                type="button"
                onClick={() => setDeleteMode("hard")}
                className={cn(
                  "rounded-md border px-3 py-2 text-left text-sm transition-colors",
                  deleteMode === "hard" ? "bg-secondary border-l-2 border-[var(--tone-red)]" : "hover:bg-accent",
                )}
              >
                <div className="font-medium">{t("deleteDialog.hardLabel")}</div>
                <div className="text-muted-foreground text-xs">{t("deleteDialog.hardHint")}</div>
              </button>
            </div>
            <div className="grid gap-2">
              <label htmlFor="cancel-reason" className="text-sm font-medium">
                {t("deleteDialog.reasonLabel")}
              </label>
              <Textarea
                id="cancel-reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder={t("deleteDialog.reasonPlaceholder")}
                rows={3}
                autoFocus
              />
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("deleteDialog.back")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={!cancelIntent || controllingIntent !== null || !cancelReason.trim()}
              onClick={() => {
                if (cancelIntent) void controlWorker(cancelIntent, "cancel", cancelReason, deleteMode);
              }}
            >
              {controllingIntent ? <Spinner data-icon="inline-start" /> : <Trash2Icon data-icon="inline-start" />}
              {deleteMode === "hard" ? t("deleteDialog.confirmHard") : t("deleteDialog.confirmSoft")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmNewMain} onOpenChange={(open) => !open && setConfirmNewMain(false)}>
        <AlertDialogContent className="max-w-[min(32rem,calc(100vw-2rem))]">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("newSession.title")}</AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:anywhere] whitespace-normal">
              {t("newSession.desc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={creatingMain}>{t("newSession.cancel")}</AlertDialogCancel>
            <AlertDialogAction disabled={creatingMain} onClick={() => void createMainSession()}>
              {creatingMain && <Spinner data-icon="inline-start" />}
              {creatingMain ? t("newSession.starting") : t("newSession.start")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
