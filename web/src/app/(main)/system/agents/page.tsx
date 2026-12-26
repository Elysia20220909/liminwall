"use client";

import * as React from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { AlertCircleIcon, Bot, PlusIcon, RotateCwIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { AgentEditor } from "@/components/agent-editor";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { Agent } from "@/lib/types";

const SKELETON_KEYS = ["s1", "s2", "s3", "s4", "s5", "s6"] as const;

function AgentsGridSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {SKELETON_KEYS.map((skelKey) => (
        <div key={skelKey} className="border-border bg-card flex flex-col gap-2.5 rounded-lg border p-4">
          <div className="flex items-center gap-2">
            <Skeleton className="size-4 rounded" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3.5 w-16" />
          </div>
          <Skeleton className="h-8 w-full" />
          <div className="flex gap-3">
            <Skeleton className="h-3.5 w-12" />
            <Skeleton className="h-3.5 w-12" />
            <Skeleton className="h-3.5 w-14" />
          </div>
        </div>
      ))}
    </div>
  );
}

// AgentGridCard is one clickable tile opening the agent's editor drawer. Custom
// (non-builtin) agents get a delete button.
function AgentGridCard({
  agent,
  onOpen,
  onDeleted,
}: {
  agent: Agent;
  onOpen: () => void;
  onDeleted: (deletedKey: string) => void;
}) {
  const t = useTranslations("agentsPage");
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  async function del() {
    setDeleting(true);
    try {
      await api.deleteAgent(agent.key);
      toast.success(t("deleted", { name: agent.name }));
      setConfirmOpen(false);
      onDeleted(agent.key);
    } catch (e) {
      toast.error(t("deleteFailed", { msg: (e as Error).message }));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="group border-border bg-card hover:border-primary/60 focus-within:border-primary/60 relative flex flex-col rounded-lg border transition-colors duration-[120ms]">
      <button
        type="button"
        onClick={onOpen}
        className="focus-visible:ring-ring/50 flex flex-1 cursor-pointer flex-col gap-2 rounded-lg p-4 pr-7 text-left outline-none focus-visible:ring-2"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Bot className="text-muted-foreground size-4 shrink-0" />
          <span className="text-sm font-medium">{agent.name}</span>
          <span className="text-muted-foreground font-mono text-xs">{agent.key}</span>
          {!agent.builtin && (
            <Badge variant="outline" className="px-1.5 py-0 text-[11px]">
              {t("badgeCustom")}
            </Badge>
          )}
          {!agent.enabled && (
            <Badge variant="destructive" className="px-1.5 py-0 text-[11px]">
              {t("badgeDisabled")}
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground line-clamp-2 min-h-8 text-xs">{agent.description || t("noDescription")}</p>
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
          <span>MCP {agent.mcp_count ?? 0}</span>
          <span>Skill {agent.skill_count ?? 0}</span>
          <span>
            {t("toolLabel")} {agent.tool_count ?? 0}
          </span>
        </div>
      </button>

      {!agent.builtin && (
        <AlertDialog
          open={confirmOpen}
          onOpenChange={(open) => {
            if (!deleting) setConfirmOpen(open);
          }}
        >
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("deleteAria", { name: agent.name })}
              className="text-muted-foreground hover:text-destructive absolute top-2 right-2 opacity-0 transition-opacity duration-[120ms] group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-100"
            >
              <Trash2Icon className="size-3.5" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("deleteTitle", { name: agent.name })}</AlertDialogTitle>
              <AlertDialogDescription>{t("deleteDesc")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={deleting}
                onClick={(e) => {
                  e.preventDefault();
                  void del();
                }}
              >
                {deleting ? t("deleting") : t("delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

function CreateAgentDialog({ onCreated }: { onCreated: (key: string) => void }) {
  const t = useTranslations("agentsPage");
  const baseId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [key, setKey] = React.useState("");
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  async function create() {
    setBusy(true);
    try {
      const a = await api.createAgent(key.trim(), name.trim(), description.trim());
      toast.success(t("created", { name: a.name }));
      setOpen(false);
      setKey("");
      setName("");
      setDescription("");
      onCreated(a.key);
    } catch (e) {
      toast.error(t("createFailed", { msg: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  }

  const keyOk = /^[a-z][a-z0-9_]*$/.test(key.trim());
  const canCreate = keyOk && name.trim().length > 0 && !busy;
  const keyId = `${baseId}-key`;
  const nameId = `${baseId}-name`;
  const descId = `${baseId}-desc`;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy) setOpen(nextOpen);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm">
          <PlusIcon /> {t("new")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canCreate) void create();
          }}
          className="grid gap-4"
        >
          <DialogHeader>
            <DialogTitle>{t("createTitle")}</DialogTitle>
            <DialogDescription>{t("createDesc")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-1">
            <div className="grid gap-1.5">
              <Label htmlFor={keyId}>{t("keyLabel")}</Label>
              <Input
                id={keyId}
                placeholder={t("keyPlaceholder")}
                value={key}
                disabled={busy}
                onChange={(e) => setKey(e.target.value)}
                className="font-mono"
              />
              {key.length > 0 && !keyOk && <span className="text-destructive text-xs">{t("keyError")}</span>}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={nameId}>{t("nameLabel")}</Label>
              <Input
                id={nameId}
                placeholder={t("namePlaceholder")}
                value={name}
                disabled={busy}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={descId}>{t("descLabel")}</Label>
              <Textarea
                id={descId}
                placeholder={t("descPlaceholder")}
                rows={2}
                value={description}
                disabled={busy}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={!canCreate}>
              {busy ? t("creating") : t("create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AgentsPageInner() {
  const t = useTranslations("agentsPage");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const seqRef = React.useRef(0);

  const editKey = searchParams.get("agent")?.trim() || null;

  const setEditKey = React.useCallback(
    (nextKey: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextKey) {
        params.set("agent", nextKey);
      } else {
        params.delete("agent");
      }
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const reload = React.useCallback(async () => {
    const seq = ++seqRef.current;
    setLoading(true);
    setError(null);
    try {
      const list = await api.agents();
      if (seq !== seqRef.current) return;
      setAgents(list);
    } catch (e) {
      if (seq !== seqRef.current) return;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (seq === seqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  const editing = editKey ? (agents.find((a) => a.key === editKey) ?? null) : null;

  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>
        <CreateAgentDialog
          onCreated={(key) => {
            void reload();
            setEditKey(key);
          }}
        />
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium">{t("listTitle")}</h2>
          {!error && (
            <span className="text-muted-foreground font-mono text-xs tabular-nums">
              {t("countTotal", { count: agents.length })}
            </span>
          )}
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>{t("loadFailedTitle")}</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={loading}
                onClick={() => {
                  void reload();
                }}
              >
                <RotateCwIcon /> {t("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {loading && agents.length === 0 && !error && <AgentsGridSkeleton />}
        {!loading && !error && agents.length === 0 && (
          <p className="border-border bg-card text-muted-foreground rounded-lg border py-10 text-center text-sm">
            {t("empty")}
          </p>
        )}
        {agents.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {agents.map((a) => (
              <AgentGridCard
                key={a.key}
                agent={a}
                onOpen={() => setEditKey(a.key)}
                onDeleted={(deletedKey) => {
                  if (editKey === deletedKey) setEditKey(null);
                  void reload();
                }}
              />
            ))}
          </div>
        )}
      </section>

      <Sheet
        open={!!editKey}
        onOpenChange={(open) => {
          if (!open) setEditKey(null);
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 p-0 data-[side=right]:w-full sm:max-w-2xl data-[side=right]:sm:max-w-2xl lg:max-w-[45vw] data-[side=right]:lg:max-w-[45vw]"
        >
          {editKey && (
            <>
              <SheetHeader className="border-border border-b px-4 pr-12">
                <SheetTitle className="flex flex-wrap items-center gap-2">
                  <span>{editing?.name ?? editKey}</span>
                  <span className="text-muted-foreground font-mono text-xs">{editKey}</span>
                  {editing && !editing.builtin && (
                    <Badge variant="outline" className="px-1.5 py-0 text-[11px]">
                      {t("badgeCustom")}
                    </Badge>
                  )}
                  {editing && !editing.enabled && (
                    <Badge variant="destructive" className="px-1.5 py-0 text-[11px]">
                      {t("badgeDisabled")}
                    </Badge>
                  )}
                </SheetTitle>
                <SheetDescription>{editing?.description || t("editorDescFallback")}</SheetDescription>
              </SheetHeader>
              <AgentEditor
                agentKey={editKey}
                onSaved={() => {
                  void reload();
                }}
              />
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function AgentsPageFallback() {
  return (
    <div className="flex flex-1 flex-col gap-4 md:gap-6">
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-1.5">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-72" />
        </div>
        <Skeleton className="h-8 w-32" />
      </div>
      <AgentsGridSkeleton />
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function AgentsPage() {
  return (
    <React.Suspense fallback={<AgentsPageFallback />}>
      <AgentsPageInner />
    </React.Suspense>
  );
}
