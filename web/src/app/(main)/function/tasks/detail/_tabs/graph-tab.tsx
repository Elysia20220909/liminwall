"use client";

import * as React from "react";

import { CircleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { ExplorationGraph } from "@/components/exploration-graph";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useVisibilityPoll, type VisibilityPollCallbackContext } from "@/hooks/use-visibility-poll";
import { api } from "@/lib/api";
import type { Edge, TaskNode } from "@/lib/types";

export function GraphTab({ taskId }: { taskId: string }) {
  const t = useTranslations("taskDetail");
  const [nodes, setNodes] = React.useState<TaskNode[]>([]);
  const [edges, setEdges] = React.useState<Edge[]>([]);
  const [loadError, setLoadError] = React.useState("");
  // 304 Not Modified returns the cached poll response reference (O(1) skip);
  // sigRef guards against full graph rebuilds when a 200 payload is semantically identical.
  const lastTaskIdRef = React.useRef<string | null>(null);
  const lastResponseRef = React.useRef<{ nodes?: TaskNode[]; edges?: Edge[] } | null>(null);
  const sigRef = React.useRef("");

  const loadGraph = React.useCallback(
    async ({ isActive, signal }: VisibilityPollCallbackContext) => {
      if (lastTaskIdRef.current !== taskId) {
        lastTaskIdRef.current = taskId;
        lastResponseRef.current = null;
        sigRef.current = "";
      }
      const g = await api.explorationGraph(taskId, signal);
      if (!isActive()) return;
      setLoadError("");
      if (g === lastResponseRef.current) return;
      lastResponseRef.current = g;
      const ns = g.nodes ?? [];
      const es = g.edges ?? [];
      const sig = JSON.stringify([
        ns.map((n) => [n.id, n.type, n.state, n.priority, n.payload]),
        es.map((e) => [e.src, e.dst, e.rel]),
      ]);
      if (sig === sigRef.current) return;
      sigRef.current = sig;
      setNodes(ns);
      setEdges(es);
    },
    [taskId],
  );

  const retryLoad = useVisibilityPoll(loadGraph, {
    intervalMs: 20_000,
    onError: (error) => {
      setLoadError(error instanceof Error ? error.message : String(error));
    },
  });

  const retryLabel = t.has("graphTab.retry") ? t("graphTab.retry") : "再試行";
  const loadErrorText = t.has("graphTab.loadError")
    ? t("graphTab.loadError", { message: loadError })
    : `探索経路を読み込めませんでした：${loadError}`;

  return (
    <div className="flex flex-col gap-3">
      {loadError && (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]">
            <span>{loadErrorText}</span>
            <Button size="sm" variant="outline" onClick={retryLoad}>
              {retryLabel}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <Card>
        <CardContent className="p-0">
          <ExplorationGraph nodes={nodes} edges={edges} className="h-[72vh]" />
        </CardContent>
      </Card>
    </div>
  );
}
