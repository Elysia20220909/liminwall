"use client";

import * as React from "react";

import { CheckIcon, CircleAlertIcon, CopyIcon, FileTextIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Markdown } from "@/components/markdown";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { copyText } from "@/lib/utils";

export function ReportTab({ taskId }: { taskId: string }) {
  const t = useTranslations("taskDetail.report");
  const [report, setReport] = React.useState<string>("");
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [copied, setCopied] = React.useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshTick is an explicit manual-retry trigger.
  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    api
      .report(taskId)
      .then((text) => {
        if (active) {
          setReport(text);
          setLoadError("");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setReport("");
          setLoadError(error instanceof Error ? error.message : String(error));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [taskId, refreshTick]);

  async function copy() {
    if (!report) return;
    const ok = await copyText(report);
    if (ok) {
      setCopied(true);
      toast.success(t("copySuccess"));
      setTimeout(() => setCopied(false), 1500);
    } else {
      toast.error(t("copyError"));
    }
  }

  const retryLabel = t.has("retry") ? t("retry") : "再試行";
  const loadErrorText = t.has("loadError")
    ? t("loadError", { message: loadError })
    : `報告書を読み込めませんでした：${loadError}`;

  let content: React.ReactNode;
  if (loading) {
    content = (
      <div className="flex flex-col gap-3 py-4">
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  } else if (loadError) {
    content = (
      <Alert variant="destructive">
        <CircleAlertIcon />
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
          <span>{loadErrorText}</span>
          <Button size="sm" variant="outline" onClick={() => setRefreshTick((n) => n + 1)}>
            {retryLabel}
          </Button>
        </AlertDescription>
      </Alert>
    );
  } else if (report) {
    content = (
      <div className="bg-secondary max-h-[60vh] overflow-auto rounded-[6px] border p-4">
        <Markdown text={report} />
      </div>
    );
  } else {
    content = (
      <div className="text-muted-foreground flex flex-col items-center justify-center gap-2 rounded-[6px] border border-dashed py-16 text-sm">
        <FileTextIcon className="size-8 opacity-40" />
        {t("empty")}
      </div>
    );
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2 text-sm">
          <FileTextIcon className="text-muted-foreground size-4" /> {t("title")}
        </CardTitle>
        <div className="flex gap-2">
          {report && (
            <Button size="sm" variant="outline" onClick={() => void copy()}>
              {copied ? <CheckIcon /> : <CopyIcon />} {t("copy")}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
