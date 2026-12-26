"use client";

import * as React from "react";

import { CircleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { ExplorationGraph } from "@/components/exploration-graph";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { Edge, TaskNode } from "@/lib/types";

export function GraphTab({ taskId }: { taskId: string }) {
  const t = useTranslations("taskDetail");
  const [nodes, setNodes] = React.useState<TaskNode[]>([]);
  const [edges, setEdges] = React.useState<Edge[]>([]);
  const [loadError, setLoadError] = React.useState("");
  const [refreshTick, setRefreshTick] = React.useState(0);
  // 上一次图数据的签名:轮询拿到相同数据时跳过 setState,避免整图无谓重建。
  const sigRef = React.useRef("");

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshTick is an explicit manual-retry trigger.
  React.useEffect(() => {
    let cancelled = false;
    sigRef.current = "";
    const load = () => {
      api
        .explorationGraph(taskId)
        .then((g) => {
          if (cancelled) return;
          setLoadError("");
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
        })
        .catch((error: unknown) => {
          if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error));
        });
    };
    load();
    const timer = setInterval(load, 20000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [taskId, refreshTick]);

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
            <Button size="sm" variant="outline" onClick={() => setRefreshTick((n) => n + 1)}>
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
