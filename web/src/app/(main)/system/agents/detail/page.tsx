"use client";

import * as React from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { AlertCircleIcon, ArrowLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { AgentEditor } from "@/components/agent-editor";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

function AgentDetailSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center gap-2">
        <Skeleton className="size-7 rounded-md" />
        <div className="grid gap-1.5">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-3.5 w-24" />
        </div>
      </div>
      <div className="border-border bg-card grid gap-4 rounded-lg border p-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    </div>
  );
}

// Deep-link editor page for one agent. The primary flow is the drawer on
// /system/agents; this page reuses the same AgentEditor component full-width so a
// direct URL (or an external link) still opens the editor.
function AgentDetailInner() {
  const t = useTranslations("agentsPage");
  const searchParams = useSearchParams();
  const key = (searchParams.get("key") ?? "").trim();

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon-sm">
          <Link href="/system/agents" aria-label={t("backToList")}>
            <ArrowLeftIcon className="size-4" />
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{t("detailTitle")}</h1>
          {key && <p className="text-muted-foreground truncate font-mono text-xs">{key}</p>}
        </div>
      </div>

      {!key ? (
        <Alert>
          <AlertCircleIcon />
          <AlertTitle>{t("missingKeyTitle")}</AlertTitle>
          <AlertDescription className="grid gap-3">
            <span>{t("missingKeyDesc")}</span>
            <div>
              <Button asChild variant="outline" size="sm">
                <Link href="/system/agents">{t("backToList")}</Link>
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : (
        <div className="border-border bg-card flex min-h-0 flex-1 flex-col rounded-lg border">
          <AgentEditor agentKey={key} />
        </div>
      )}
    </div>
  );
}

// useSearchParams must sit under a Suspense boundary for static export.
export default function AgentDetailPage() {
  return (
    <React.Suspense fallback={<AgentDetailSkeleton />}>
      <AgentDetailInner />
    </React.Suspense>
  );
}
