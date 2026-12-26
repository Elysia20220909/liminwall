"use client";

import * as React from "react";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { passwordTooShort } from "@/lib/password-policy";

type FieldError = {
  field: "old" | "new" | "confirm" | "form";
  message: string;
};

export function ChangePasswordDialog({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("changePasswordDialog");
  const [oldPassword, setOldPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [fieldError, setFieldError] = React.useState<FieldError | null>(null);
  const [saving, setSaving] = React.useState(false);

  const oldInputRef = React.useRef<HTMLInputElement>(null);
  const newInputRef = React.useRef<HTMLInputElement>(null);
  const confirmInputRef = React.useRef<HTMLInputElement>(null);

  // reset fields whenever the dialog closes
  React.useEffect(() => {
    if (!open) {
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFieldError(null);
    }
  }, [open]);

  function clearErrorFor(field: "old" | "new" | "confirm") {
    setFieldError((prev) => (prev && (prev.field === field || prev.field === "form") ? null : prev));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();

    if (!oldPassword) {
      setFieldError({ field: "old", message: t("errorCurrentRequired") });
      oldInputRef.current?.focus();
      return;
    }
    if (!newPassword) {
      setFieldError({ field: "new", message: t("errorNewRequired") });
      newInputRef.current?.focus();
      return;
    }
    if (passwordTooShort(newPassword)) {
      setFieldError({ field: "new", message: t("errorTooShort") });
      newInputRef.current?.focus();
      return;
    }
    if (newPassword !== confirmPassword) {
      setFieldError({ field: "confirm", message: t("errorMismatch") });
      confirmInputRef.current?.focus();
      return;
    }

    setFieldError(null);
    setSaving(true);
    api
      .changePassword(oldPassword, newPassword)
      .then(() => {
        toast.success(t("success"));
        onOpenChange(false);
      })
      .catch((err) => {
        setFieldError({ field: "form", message: t("failed", { msg: (err as Error).message }) });
      })
      .finally(() => setSaving(false));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t.rich("description", { b: (chunks) => <b>{chunks}</b> })}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cp-old">{t("currentPassword")}</Label>
              <Input
                ref={oldInputRef}
                id="cp-old"
                type="password"
                autoComplete="current-password"
                value={oldPassword}
                disabled={saving}
                aria-invalid={fieldError?.field === "old" || undefined}
                aria-describedby={fieldError?.field === "old" ? "cp-old-error" : undefined}
                onChange={(e) => {
                  setOldPassword(e.target.value);
                  clearErrorFor("old");
                }}
              />
              {fieldError?.field === "old" && (
                <p id="cp-old-error" role="alert" className="text-destructive text-xs">
                  {fieldError.message}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cp-new">{t("newPassword")}</Label>
              <Input
                ref={newInputRef}
                id="cp-new"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                disabled={saving}
                aria-invalid={fieldError?.field === "new" || undefined}
                aria-describedby={fieldError?.field === "new" ? "cp-new-error" : undefined}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  clearErrorFor("new");
                }}
              />
              {fieldError?.field === "new" && (
                <p id="cp-new-error" role="alert" className="text-destructive text-xs">
                  {fieldError.message}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cp-confirm">{t("confirmPassword")}</Label>
              <Input
                ref={confirmInputRef}
                id="cp-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                disabled={saving}
                aria-invalid={fieldError?.field === "confirm" || undefined}
                aria-describedby={fieldError?.field === "confirm" ? "cp-confirm-error" : undefined}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  clearErrorFor("confirm");
                }}
              />
              {fieldError?.field === "confirm" && (
                <p id="cp-confirm-error" role="alert" className="text-destructive text-xs">
                  {fieldError.message}
                </p>
              )}
            </div>
            {fieldError?.field === "form" && (
              <p role="alert" className="text-destructive text-xs">
                {fieldError.message}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? t("submitting") : t("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
