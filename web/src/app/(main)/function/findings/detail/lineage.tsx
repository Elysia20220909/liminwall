"use client";

import * as React from "react";

import { useTranslations } from "next-intl";

import { ExplorationGraph } from "@/components/exploration-graph";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { Edge, TaskNode } from "@/lib/types";

// FindingLineageView renders the exploration sub-graph from the task's initial
// node down to this finding's node — the same 攻击链路图 canvas as the task graph,
// scoped to just this finding's lineage.
export function FindingLineageView({ findingId }: { findingId: string }) {
  const t = useTranslations("explorationGraph");
  const [nodes, setNodes] = React.useState<TaskNode[]>([]);
  const [edges, setEdges] = React.useState<Edge[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const [loadError, setLoadError] = React.useState("");
  const [reloadToken, setReloadToken] = React.useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadToken triggers explicit user retry.
  React.useEffect(() => {
    let alive = true;
    setLoaded(false);
    setLoadError("");
    api
      .findingLineage(findingId)
      .then((g) => {
        if (!alive) return;
        setNodes(g.nodes ?? []);
        setEdges(g.edges ?? []);
      })
      .catch((error: Error) => {
        if (alive) setLoadError(error.message);
      })
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [findingId, reloadToken]);

  if (loadError) {
    const errorMessage = t.has("lineage.loadError")
      ? t("lineage.loadError", { error: loadError })
      : `経路図を読み込めませんでした：${loadError}`;
    const retryLabel = t.has("lineage.retry") ? t("lineage.retry") : "再試行";
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
          <span>{errorMessage}</span>
          <Button variant="outline" size="sm" onClick={() => setReloadToken((n) => n + 1)}>
            {retryLabel}
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (loaded && nodes.length === 0) {
    return <p className="text-muted-foreground p-6 text-sm">{t("lineage.empty")}</p>;
  }

  return (
    <ExplorationGraph
      nodes={nodes}
      edges={edges}
      className="h-[68vh]"
      emptyHint={loaded ? t("lineage.emptyHint") : t("lineage.loading")}
    />
  );
}
