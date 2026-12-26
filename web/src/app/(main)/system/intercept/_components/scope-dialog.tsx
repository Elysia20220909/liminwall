"use client";

import * as React from "react";

import { AlertCircleIcon, ListFilterIcon, RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import type { Tool } from "@/lib/types";

// SDK tools are intentionally not seeded into the DB (they apply to every agent
// and have no per-agent binding). We list their keys here so they appear in the
// scope dialog; descriptions are resolved from i18n at render time.
const SDK_EXEC_KEYS = [
  "Bash",
  "WebFetch",
  "web_search",
  "shell_open",
  "shell_send",
  "shell_read",
  "shell_close",
  "shell_list",
] as const;
const SDK_WRITE_KEYS = ["Write", "Edit", "MultiEdit"] as const;
const SDK_KEYS = new Set<string>([...SDK_EXEC_KEYS, ...SDK_WRITE_KEYS]);

export function ScopeDialog({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (enabledTools: string[]) => void;
}) {
  const t = useTranslations("interceptPage");
  const [allTools, setAllTools] = React.useState<Tool[]>([]);
  const [enabledTools, setEnabledTools] = React.useState<Set<string>>(new Set());
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const loadScopeData = React.useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [tools, cfg] = await Promise.all([api.tools(), api.interceptGetToolConfig()]);
      setAllTools(tools);
      setEnabledTools(new Set(cfg.enabled_tools));
    } catch (e) {
      const msg = (e as Error).message;
      setLoadError(msg);
      toast.error(t("toast.loadFailed", { error: msg }));
    } finally {
      setLoading(false);
    }
  }, [t]);

  React.useEffect(() => {
    if (open) {
      void loadScopeData();
    }
  }, [open, loadScopeData]);

  function toggleTool(key: string, val: boolean) {
    setEnabledTools((prev) => {
      const next = new Set(prev);
      if (val) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  async function saveScope() {
    setSaving(true);
    try {
      const nextList = [...enabledTools];
      await api.interceptSetToolConfig(nextList);
      toast.success(t("toast.scopeSaved"));
      onSaved(nextList);
      onOpenChange(false);
    } catch (e) {
      toast.error(t("toast.saveFailed", { error: (e as Error).message }));
    } finally {
      setSaving(false);
    }
  }

  const toolGroups = React.useMemo(() => {
    const mk = (key: string): Tool => ({
      key,
      system: true,
      description: t(`toolDesc.${key}`),
      schema: {},
      agents: [],
      enabled: true,
      kind: "builtin",
    });
    const sdkExec = SDK_EXEC_KEYS.map(mk);
    const sdkWrite = SDK_WRITE_KEYS.map(mk);
    const sys: Tool[] = [];
    const custom: Tool[] = [];
    for (const tool of allTools) {
      if (SDK_KEYS.has(tool.key)) continue;
      if (tool.system) sys.push(tool);
      else custom.push(tool);
    }
    return [
      { label: t("toolGroup.exec"), tools: sdkExec },
      { label: t("toolGroup.write"), tools: sdkWrite },
      { label: t("toolGroup.system"), tools: sys },
      { label: t("toolGroup.custom"), tools: custom },
    ].filter((g) => g.tools.length > 0);
  }, [allTools, t]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
        style={{ maxHeight: "min(80vh, 560px)" }}
      >
        <DialogHeader className="shrink-0 border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2">
            <ListFilterIcon className="h-4 w-4" />
            {t("scope.dialogTitle")}
          </DialogTitle>
          <DialogDescription className="text-xs">{t("scope.dialogDesc")}</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {loading && (
            <div className="space-y-3 py-1">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          )}
          {!loading && loadError && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertTitle>{t("scope.loadErrorTitle")}</AlertTitle>
              <AlertDescription className="mt-1 flex flex-col gap-2">
                <span>{loadError}</span>
                <Button size="sm" variant="outline" className="w-fit" onClick={() => void loadScopeData()}>
                  <RefreshCwIcon className="h-3.5 w-3.5" />
                  {t("rules.retry")}
                </Button>
              </AlertDescription>
            </Alert>
          )}
          {!loading &&
            !loadError &&
            toolGroups.map((group, gi) => (
              <div key={group.label}>
                {gi > 0 && <Separator className="mb-4" />}
                <h3 className="text-foreground mb-2 text-xs font-semibold">{group.label}</h3>
                <div className="space-y-0.5">
                  {group.tools.map((tool) => (
                    <div key={tool.key} className="hover:bg-muted/50 flex items-start gap-3 rounded-md px-2 py-1.5">
                      <Checkbox
                        id={`scope-${tool.key}`}
                        className="mt-0.5"
                        checked={enabledTools.has(tool.key)}
                        onCheckedChange={(v) => toggleTool(tool.key, v === true)}
                      />
                      <Label
                        htmlFor={`scope-${tool.key}`}
                        className="min-w-0 flex-1 cursor-pointer flex-col items-start gap-0.5 font-normal"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-sm font-medium">{tool.key}</span>
                          {tool.kind && tool.kind !== "builtin" && (
                            <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                              {tool.kind}
                            </Badge>
                          )}
                        </div>
                        {tool.description && (
                          <p className="text-muted-foreground line-clamp-1 text-xs">{tool.description}</p>
                        )}
                      </Label>
                    </div>
                  ))}
                </div>
              </div>
            ))}
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            {t("editor.cancel")}
          </Button>
          <Button size="sm" onClick={() => void saveScope()} disabled={saving || loading || Boolean(loadError)}>
            {saving ? t("editor.saving") : t("editor.save")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
