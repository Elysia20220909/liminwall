"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import {
  AlertCircleIcon,
  DownloadIcon,
  FileIcon,
  FolderIcon,
  FolderPlusIcon,
  HardDriveIcon,
  RefreshCwIcon,
  SaveIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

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
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { DATE_LOCALE } from "@/i18n/config";
import { api } from "@/lib/api";
import { fmtBytes } from "@/lib/format";
import type { WorkspaceEntry, WorkspaceFile } from "@/lib/types";
import { cn } from "@/lib/utils";

const SKELETON_ROWS = ["w0", "w1", "w2", "w3", "w4"] as const;

function fmtTime(ms: number): string {
  return new Date(ms).toLocaleString(DATE_LOCALE, {
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function normalizePathParam(raw: string | null): string {
  if (!raw) return "";
  return raw.replace(/^\/+|\/+$/g, "");
}

function buildWorkspaceSearch(path: string): string {
  const params = new URLSearchParams();
  if (path) params.set("path", path);
  return params.toString();
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

type EditState = {
  file: WorkspaceFile;
  content: string;
  dirty: boolean;
  saving: boolean;
};

function WorkspacePageInner() {
  const t = useTranslations("workspace");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const initialPath = normalizePathParam(searchParams.get("path"));

  const [path, setPath] = React.useState(initialPath);
  const [entries, setEntries] = React.useState<WorkspaceEntry[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [edit, setEdit] = React.useState<EditState | null>(null);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<WorkspaceEntry | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [mkdirOpen, setMkdirOpen] = React.useState(false);
  const [mkdirName, setMkdirName] = React.useState("");
  const [mkdirBusy, setMkdirBusy] = React.useState(false);
  const uploadRef = React.useRef<HTMLInputElement>(null);
  const loadSeqRef = React.useRef(0);
  const lastUrlQsRef = React.useRef<string | null>(null);

  const replacePathUrl = React.useCallback(
    (nextPath: string) => {
      const nextQs = buildWorkspaceSearch(nextPath);
      if (nextQs === lastUrlQsRef.current) return;
      lastUrlQsRef.current = nextQs;
      router.replace(nextQs ? `${pathname}?${nextQs}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  const load = React.useCallback(
    (targetPath: string, syncUrl = true) => {
      const seq = ++loadSeqRef.current;
      setLoading(true);
      setLoadError("");
      void api
        .workspaceList(targetPath)
        .then((r) => {
          if (loadSeqRef.current !== seq) return;
          setEntries(r.entries);
          setPath(r.path);
          setLoadError("");
          if (syncUrl) replacePathUrl(r.path);
        })
        .catch((e) => {
          if (loadSeqRef.current !== seq) return;
          const msg = errorMessage(e);
          setLoadError(msg);
          toast.error(t("readDirFailed", { msg }));
        })
        .finally(() => {
          if (loadSeqRef.current === seq) {
            setLoading(false);
            setLoaded(true);
          }
        });
    },
    [replacePathUrl, t],
  );

  // Initial load and Back/Forward URL `?path=` sync.
  React.useEffect(() => {
    const currentQs = searchParams.toString();
    if (lastUrlQsRef.current === currentQs) return;
    lastUrlQsRef.current = currentQs;
    load(normalizePathParam(searchParams.get("path")), false);
  }, [searchParams, load]);

  const crumbs = React.useMemo(() => {
    const parts = path ? path.split("/") : [];
    const acc: { name: string; path: string }[] = [{ name: t("crumbRoot"), path: "" }];
    let cur = "";
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      acc.push({ name: part, path: cur });
    }
    return acc;
  }, [path, t]);

  const downloadFile = (filePath: string) => {
    void api.workspaceDownload(filePath).catch((err) => toast.error(t("downloadFailed", { msg: errorMessage(err) })));
  };

  const openFile = (e: WorkspaceEntry) => {
    void api
      .workspaceRead(e.path)
      .then((f) => setEdit({ file: f, content: f.content ?? "", dirty: false, saving: false }))
      .catch((err) => toast.error(t("openFileFailed", { msg: errorMessage(err) })));
  };

  const saveFile = () => {
    if (!edit || edit.saving) return;
    setEdit({ ...edit, saving: true });
    void api
      .workspaceWrite(edit.file.path, edit.content)
      .then(() => {
        toast.success(t("saved"));
        setEdit((cur) => (cur ? { ...cur, dirty: false, saving: false } : cur));
        load(path, false);
      })
      .catch((err) => {
        toast.error(t("saveFailed", { msg: errorMessage(err) }));
        setEdit((cur) => (cur ? { ...cur, saving: false } : cur));
      });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleting(true);
    try {
      await api.workspaceDelete(target.path);
      toast.success(t("deleted"));
      setEdit((cur) => {
        if (!cur) return cur;
        const matchesDeleted =
          cur.file.path === target.path || (target.dir && cur.file.path.startsWith(`${target.path}/`));
        return matchesDeleted ? null : cur;
      });
      setDeleteTarget(null);
      load(path, false);
    } catch (err) {
      toast.error(t("deleteFailed", { msg: errorMessage(err) }));
    } finally {
      setDeleting(false);
    }
  };

  const doUpload = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    void api
      .workspaceUpload(path, Array.from(files))
      .then((r) => {
        toast.success(t("uploaded", { n: r.uploaded }));
        load(path, false);
      })
      .catch((err) => toast.error(t("uploadFailed", { msg: errorMessage(err) })))
      .finally(() => {
        if (uploadRef.current) uploadRef.current.value = "";
      });
  };

  const doMkdir = async () => {
    const name = mkdirName.trim();
    if (!name || mkdirBusy) return;
    const target = path ? `${path}/${name}` : name;
    setMkdirBusy(true);
    try {
      await api.workspaceMkdir(target);
      toast.success(t("folderCreated"));
      setMkdirOpen(false);
      setMkdirName("");
      load(path, false);
    } catch (err) {
      toast.error(t("createFailed", { msg: errorMessage(err) }));
    } finally {
      setMkdirBusy(false);
    }
  };

  const handleSheetOpenChange = (open: boolean) => {
    if (open) return;
    if (edit?.saving) return;
    if (edit?.dirty) {
      setDiscardOpen(true);
      return;
    }
    setEdit(null);
  };

  let tableBody: React.ReactNode;
  if ((!loaded || loading) && entries.length === 0 && !loadError) {
    tableBody = SKELETON_ROWS.map((rowKey) => (
      <TableRow key={rowKey} aria-hidden="true">
        <TableCell>
          <Skeleton className="h-4 w-48" />
        </TableCell>
        <TableCell className="text-right">
          <Skeleton className="ml-auto h-4 w-14" />
        </TableCell>
        <TableCell>
          <Skeleton className="h-4 w-28" />
        </TableCell>
        <TableCell className="text-right">
          <Skeleton className="ml-auto h-6 w-14" />
        </TableCell>
      </TableRow>
    ));
  } else if (loadError && entries.length === 0) {
    tableBody = (
      <TableRow>
        <TableCell colSpan={4} className="p-4">
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{loadError}</span>
              <Button variant="outline" size="sm" onClick={() => load(path, false)}>
                {t("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        </TableCell>
      </TableRow>
    );
  } else if (entries.length === 0) {
    tableBody = (
      <TableRow>
        <TableCell colSpan={4} className="py-10 text-center text-sm text-muted-foreground">
          {t("empty")}
        </TableCell>
      </TableRow>
    );
  } else {
    tableBody = entries.map((e) => (
      <TableRow key={e.path}>
        <TableCell className="min-w-0">
          <button
            type="button"
            onClick={() => (e.dir ? load(e.path) : openFile(e))}
            className="flex min-w-0 items-center gap-2 text-left hover:underline"
          >
            {e.dir ? (
              <FolderIcon className="size-4 shrink-0 text-[var(--tone-blue)]" />
            ) : (
              <FileIcon className="size-4 shrink-0 text-muted-foreground" />
            )}
            <span className="font-mono text-sm [overflow-wrap:anywhere]">{e.name}</span>
          </button>
        </TableCell>
        <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
          {e.dir ? "—" : fmtBytes(e.size)}
        </TableCell>
        <TableCell className="text-xs tabular-nums text-muted-foreground">{fmtTime(e.mtime)}</TableCell>
        <TableCell>
          <div className="flex items-center justify-end gap-1">
            {!e.dir && (
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                title={t("download")}
                aria-label={t("downloadAria", { name: e.name })}
                onClick={() => downloadFile(e.path)}
              >
                <DownloadIcon className="size-3.5" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="size-7 text-destructive"
              title={t("delete")}
              aria-label={t("deleteAria", { name: e.name })}
              onClick={() => setDeleteTarget(e)}
            >
              <Trash2Icon className="size-3.5" />
            </Button>
          </div>
        </TableCell>
      </TableRow>
    ));
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight">{t("crumbRoot")}</h1>
          <nav
            aria-label={t("breadcrumbAria")}
            className="flex min-w-0 items-center gap-1 overflow-x-auto text-sm whitespace-nowrap"
          >
            <HardDriveIcon className="mr-1 size-4 shrink-0 text-muted-foreground" />
            {crumbs.map((c, i) => {
              const isCurrent = i === crumbs.length - 1;
              return (
                <React.Fragment key={c.path || "__root__"}>
                  {i > 0 && (
                    <span className="shrink-0 text-muted-foreground" aria-hidden="true">
                      /
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => load(c.path)}
                    aria-current={isCurrent ? "page" : undefined}
                    className={cn(
                      "max-w-[160px] shrink-0 truncate rounded-[4px] px-1.5 py-0.5 font-medium transition-colors duration-[120ms] hover:bg-accent",
                      isCurrent ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {c.name}
                  </button>
                </React.Fragment>
              );
            })}
          </nav>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setMkdirOpen(true)}>
            <FolderPlusIcon /> {t("newFolder")}
          </Button>
          <Button variant="outline" size="sm" onClick={() => uploadRef.current?.click()}>
            <UploadIcon /> {t("upload")}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            onClick={() => load(path, false)}
            title={t("refresh")}
            aria-label={t("refresh")}
            disabled={loading}
          >
            <RefreshCwIcon className={cn("size-4", loading && "animate-spin")} />
          </Button>
          <input ref={uploadRef} type="file" multiple className="hidden" onChange={(e) => doUpload(e.target.files)} />
        </div>
      </div>

      {loadError && entries.length > 0 && (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{loadError}</span>
            <Button variant="outline" size="sm" onClick={() => load(path, false)}>
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Card className="overflow-hidden rounded-[8px] py-0">
        <CardContent className="overflow-x-auto p-0 [scrollbar-gutter:stable]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("colName")}</TableHead>
                <TableHead className="w-28 text-right">{t("colSize")}</TableHead>
                <TableHead className="w-40">{t("colMtime")}</TableHead>
                <TableHead className="w-24 text-right">{t("colActions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>{tableBody}</TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* ファイルの表示 / 編集 */}
      <Sheet open={edit !== null} onOpenChange={handleSheetOpenChange}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
          {edit && (
            <>
              <SheetHeader className="border-b p-4">
                <SheetTitle className="flex min-w-0 items-center gap-2 pr-8 font-mono text-sm">
                  <FileIcon className="size-4 shrink-0" />
                  <span className="truncate [overflow-wrap:anywhere]" title={edit.file.path}>
                    {edit.file.path}
                  </span>
                </SheetTitle>
                <SheetDescription className="font-mono text-xs tabular-nums">
                  {fmtBytes(edit.file.size)}
                </SheetDescription>
              </SheetHeader>

              {edit.file.binary || edit.file.too_large ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                  <p className="text-sm text-muted-foreground">{edit.file.too_large ? t("tooLarge") : t("binary")}</p>
                  <Button variant="outline" onClick={() => downloadFile(edit.file.path)}>
                    <DownloadIcon /> {t("downloadFile")}
                  </Button>
                </div>
              ) : (
                <>
                  <div className="min-h-0 flex-1 p-3">
                    <Textarea
                      value={edit.content}
                      onChange={(ev) => setEdit({ ...edit, content: ev.target.value, dirty: true })}
                      spellCheck={false}
                      className="h-full min-h-[50vh] resize-none font-mono text-xs leading-relaxed"
                    />
                  </div>
                  <SheetFooter className="flex-row items-center justify-between border-t p-3">
                    <span className="text-xs text-muted-foreground">{edit.dirty ? t("dirty") : t("synced")}</span>
                    <div className="flex gap-2">
                      <Button variant="outline" onClick={() => downloadFile(edit.file.path)}>
                        <DownloadIcon /> {t("download")}
                      </Button>
                      <Button onClick={saveFile} disabled={!edit.dirty || edit.saving}>
                        <SaveIcon /> {edit.saving ? t("saving") : t("save")}
                      </Button>
                    </div>
                  </SheetFooter>
                </>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* 削除の確認 */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription className="[overflow-wrap:anywhere]">
              {deleteTarget
                ? t("confirmDelete", { kind: deleteTarget.dir ? "dir" : "file", name: deleteTarget.name })
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {deleting ? t("deleting") : t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 未保存変更の破棄確認 */}
      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("discardDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("discardDialog.body")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setDiscardOpen(false);
                setEdit(null);
              }}
            >
              {t("discardDialog.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 新しいフォルダ */}
      <Dialog
        open={mkdirOpen}
        onOpenChange={(open) => {
          if (!open && mkdirBusy) return;
          setMkdirOpen(open);
          if (!open) setMkdirName("");
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("newFolder")}</DialogTitle>
            <DialogDescription>{t("newFolderDescription")}</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            disabled={mkdirBusy}
            value={mkdirName}
            onChange={(e) => setMkdirName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing && !mkdirBusy) {
                e.preventDefault();
                void doMkdir();
              }
            }}
            placeholder={t("folderNamePlaceholder")}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setMkdirOpen(false)} disabled={mkdirBusy}>
              {t("cancel")}
            </Button>
            <Button
              onClick={() => {
                void doMkdir();
              }}
              disabled={mkdirBusy || !mkdirName.trim()}
            >
              {mkdirBusy ? t("creating") : t("create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function WorkspacePage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex flex-col gap-4">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <WorkspacePageInner />
    </React.Suspense>
  );
}
