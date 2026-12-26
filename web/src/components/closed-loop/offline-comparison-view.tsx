"use client";

import { useTranslations } from "next-intl";

import { formatJson, ToneTag, toneForVerdict, tx } from "@/components/closed-loop/shared";
import { EvidenceBoundaryPanel } from "@/components/instruments";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { LoopResult, LoopRule } from "@/lib/closedloop-api";

export const BASELINE_EXAMPLE: LoopRule = {
  name: "Private legacy route",
  any: [{ all: [{ field: "path", op: "equals", value: "/private/legacy.csv", case_sensitive: true }] }],
};

export const CANDIDATE_EXAMPLE: LoopRule = {
  name: "Anonymous private route",
  any: [
    {
      all: [
        { field: "path", op: "contains", value: "/private/", case_sensitive: true },
        { field: "auth_state", op: "equals", value: "anonymous", case_sensitive: true },
      ],
    },
  ],
};

export const TUNING_EXAMPLE = [
  {
    event_id: "synthetic-t1",
    label: "attack",
    fields: { path: "/private/legacy.csv", auth_state: "anonymous", method: "GET" },
  },
  {
    event_id: "synthetic-t2",
    label: "attack",
    fields: { path: "/private/export.csv", auth_state: "anonymous", method: "GET" },
  },
  {
    event_id: "synthetic-t3",
    label: "benign",
    fields: { path: "/private/legacy.csv", auth_state: "authenticated", method: "GET" },
  },
  { event_id: "synthetic-t4", label: "benign", fields: { path: "/docs/help", auth_state: "anonymous", method: "GET" } },
]
  .map((event) => JSON.stringify(event))
  .join("\n");

export const EVALUATION_EXAMPLE = [
  {
    event_id: "synthetic-e1",
    label: "attack",
    fields: { path: "/private/legacy.csv", auth_state: "anonymous", method: "HEAD" },
  },
  {
    event_id: "synthetic-e2",
    label: "attack",
    fields: { path: "/private/report.csv", auth_state: "anonymous", method: "GET" },
  },
  {
    event_id: "synthetic-e3",
    label: "benign",
    fields: { path: "/private/legacy.csv", auth_state: "authenticated", method: "HEAD" },
  },
  {
    event_id: "synthetic-e4",
    label: "benign",
    fields: { path: "/docs/start", auth_state: "anonymous", method: "GET" },
  },
]
  .map((event) => JSON.stringify(event))
  .join("\n");

const METRIC_KEYS = [
  "tp",
  "fp",
  "tn",
  "fn",
  "unknown_attack",
  "unknown_benign",
  "precision",
  "recall",
  "false_positive_rate",
  "accuracy",
  "mttd_seconds",
] as const;

const RATE_KEYS = new Set(["precision", "recall", "false_positive_rate", "accuracy"]);

export function formatOfflineMetric(value: number | null, name: string, t: ReturnType<typeof useTranslations>): string {
  if (value === null) return t("unknown");
  if (RATE_KEYS.has(name)) return `${(value * 100).toFixed(1)}%`;
  if (name === "mttd_seconds") return t("seconds", { value: value.toFixed(2) });
  return value.toLocaleString();
}

export function downloadJson(value: unknown, name: string): void {
  const url = URL.createObjectURL(new Blob([formatJson(value)], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function OfflineComparisonView({ result, synthetic }: { result: LoopResult; synthetic: boolean }) {
  const t = useTranslations("ClosedLoop");
  const data = result.evaluation_comparison;

  return (
    <EvidenceBoundaryPanel
      layout="stacked"
      headingLevel={3}
      boundaryCaption={synthetic ? t("syntheticNotice") : t("resultScope")}
      evidence={{
        integrity: "unverified",
        title: tx(t, "evidenceZoneTitle", "評価データとイベント判定の根拠"),
        badge: tx(t, "evidenceZoneBadge", "オフライン評価"),
        children: (
          <div className="mt-3 space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              {(["tuning", "evaluation"] as const).map((kind) => (
                <div key={kind} className="border-border bg-secondary space-y-1.5 rounded-[6px] border p-3 text-xs">
                  <p className="text-foreground font-medium">{t(kind)}</p>
                  <p className="text-muted-foreground tabular-nums">
                    {t("datasetCounts", {
                      total: result[kind].events,
                      attack: result[kind].attacks,
                      benign: result[kind].benign,
                    })}
                  </p>
                  <code className="text-muted-foreground block font-mono text-[11px] [overflow-wrap:anywhere] tabular-nums">
                    SHA-256: {result[kind].sha256}
                  </code>
                </div>
              ))}
            </div>
            <div className="[scrollbar-gutter:stable] overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("metric")}</TableHead>
                    <TableHead className="text-right">{t("baseline")}</TableHead>
                    <TableHead className="text-right">{t("candidate")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {METRIC_KEYS.map((name) => (
                    <TableRow key={name}>
                      <TableCell>{t(`metrics.${name}`)}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatOfflineMetric(data.baseline[name], name, t)}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatOfflineMetric(data.candidate[name], name, t)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <details className="border-border border-t pt-3">
              <summary className="cursor-pointer text-sm font-medium">{t("evidence")}</summary>
              <div className="mt-3 max-h-80 [scrollbar-gutter:stable] overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("eventId")}</TableHead>
                      <TableHead>{t("label")}</TableHead>
                      <TableHead>{t("baseline")}</TableHead>
                      <TableHead>{t("candidate")}</TableHead>
                      <TableHead>{t("missingFields")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.evidence.map((event) => (
                      <TableRow key={event.event_id}>
                        <TableCell className="font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
                          {event.event_id}
                        </TableCell>
                        <TableCell>{t(`labels.${event.label}`)}</TableCell>
                        <TableCell>
                          <ToneTag tone={toneForVerdict(event.baseline)} label={t(`outcome.${event.baseline}`)} />
                        </TableCell>
                        <TableCell>
                          <ToneTag tone={toneForVerdict(event.candidate)} label={t(`outcome.${event.candidate}`)} />
                        </TableCell>
                        <TableCell className="font-mono text-xs [overflow-wrap:anywhere]">
                          {event.missing_fields.join(", ") || "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          </div>
        ),
      }}
      inference={{
        tone: synthetic || result.warnings.length > 0 ? "amber" : "slate",
        title: tx(t, "simulationZoneTitle", "試算・次の検証優先順位"),
        badge: synthetic
          ? tx(t, "syntheticZoneBadge", "合成サンプル試算")
          : tx(t, "simulationZoneBadge", "オフライン試算"),
        disclaimer: t("metricLimits"),
        children: (
          <div className="mt-3 space-y-4">
            <div className="space-y-2">
              <h4 className="text-foreground text-xs font-semibold">{t("priorities")}</h4>
              <p className="text-muted-foreground text-xs leading-relaxed">{t("priorityDescription")}</p>
              {result.next_validation_priorities.length ? (
                <div className="divide-border border-border bg-card divide-y rounded-[6px] border">
                  {result.next_validation_priorities.map((item) => (
                    <div key={item.kind} className="space-y-1 p-3 text-xs">
                      <p className="text-foreground font-medium">{t(`priority.${item.kind}`)}</p>
                      <p className="text-muted-foreground font-mono [overflow-wrap:anywhere] tabular-nums">
                        {item.event_ids.join(", ")}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-xs">{t("noPriorities")}</p>
              )}
            </div>
            {result.warnings.length ? (
              <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-xs">
                {result.warnings.map((warning) => (
                  <li key={warning}>{t(`warnings.${warning}`)}</li>
                ))}
              </ul>
            ) : null}
            <details className="border-border border-t pt-3">
              <summary className="cursor-pointer text-xs font-medium">{t("tuningResults")}</summary>
              <pre className="border-border bg-card mt-2 max-h-64 [scrollbar-gutter:stable] overflow-auto rounded-[6px] border p-2.5 font-mono text-xs [overflow-wrap:anywhere] tabular-nums">
                {formatJson(result.tuning_comparison)}
              </pre>
            </details>
          </div>
        ),
      }}
    />
  );
}
