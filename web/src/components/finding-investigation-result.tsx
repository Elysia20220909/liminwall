"use client";

import * as React from "react";

import { ArrowUpRightIcon, CpuIcon, DownloadIcon, FileSearchIcon, ShieldCheckIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { toDetectionPresetSelectValue } from "@/lib/defensive-preset";
import { fmtBytes, fmtDateTime } from "@/lib/format";
import { type InvestigationAgentObservation, isKnownLiminwallObservation } from "@/lib/investigation-agent-api";
import type {
  FindingInvestigations,
  InvestigationEvent,
  InvestigationEvidenceRecord,
  InvestigationMapping,
  InvestigationPlan,
} from "@/lib/investigation-api";
import { safeHttpsUrl } from "@/lib/safe-url";
import { toneClasses, toneDot } from "@/lib/status";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;

export type AgentCitedEvent = { event: InvestigationEvent; query?: string };

export function preferredScrollBehavior(): ScrollBehavior {
  if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return "auto";
  }
  return "smooth";
}

export function InvestigationEvidenceNotice({ record }: { record: InvestigationEvidenceRecord }) {
  const t = useTranslations("investigation");
  if (record.collection.events?.length) return null;
  return (
    <Alert className="border-border bg-card border-l-2 border-l-[var(--tone-amber)]">
      <AlertDescription className="space-y-2">
        <p className="font-medium text-[var(--tone-amber)]">{t("emptyEvidenceTitle")}</p>
        <p className="text-foreground">
          {t(record.source_kind === "splunk" ? "emptySplunkEvidenceHelp" : "emptyFileEvidenceHelp", {
            field: record.mapping.target,
            target: record.scope.target,
          })}
        </p>
      </AlertDescription>
    </Alert>
  );
}

export function localTime(time: number) {
  const date = new Date(time);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

export function BulletTextList({ items }: { items: string[] | null | undefined }) {
  if (!items?.length) return null;
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
      {items.map((item) => (
        <li key={item} className="[overflow-wrap:anywhere]">
          {item}
        </li>
      ))}
    </ul>
  );
}

export function AgentCitations({
  refs,
  evidence,
  onSelect,
}: {
  refs: string[] | null | undefined;
  evidence: Map<string, AgentCitedEvent>;
  onSelect: (event: AgentCitedEvent) => void;
}) {
  const t = useTranslations("investigationAgent");
  if (!refs?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {refs.map((ref) => {
        const item = evidence.get(ref);
        return item ? (
          <Button
            key={ref}
            variant="outline"
            size="sm"
            className="h-auto max-w-full py-1 font-mono text-xs tabular-nums"
            onClick={() => onSelect(item)}
          >
            <span className="truncate">
              {item.event.file_name} · {t("line", { n: item.event.line })}
            </span>
          </Button>
        ) : (
          <span key={ref} className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere]">
            {t("unresolvedRef", { ref })}
          </span>
        );
      })}
    </div>
  );
}

const OBSERVATION_STYLE = {
  observed: {
    titleKey: "observed",
    surface: "border-border bg-card border-l-2 border-l-[var(--tone-green)]",
    iconColor: "text-[var(--tone-green)]",
    badgeClass: toneClasses.green,
    dotClass: toneDot.green,
    Icon: ShieldCheckIcon,
  },
  inferred: {
    titleKey: "inferred",
    surface: "border-border bg-card border-l-2 border-l-[var(--tone-amber)]",
    iconColor: "text-[var(--tone-amber)]",
    badgeClass: toneClasses.amber,
    dotClass: toneDot.amber,
    Icon: CpuIcon,
  },
  insufficient_data: {
    titleKey: "unsupported",
    surface: "border-border bg-secondary border-l-2 border-l-[var(--tone-slate)]",
    iconColor: "text-[var(--tone-slate)]",
    badgeClass: toneClasses.slate,
    dotClass: toneDot.slate,
    Icon: FileSearchIcon,
  },
} as const;

export function AgentObservationGroup({
  kind,
  observations,
  evidence,
  onSelect,
}: {
  kind: InvestigationAgentObservation["kind"];
  observations: InvestigationAgentObservation[];
  evidence: Map<string, AgentCitedEvent>;
  onSelect: (event: AgentCitedEvent) => void;
}) {
  const t = useTranslations("investigationAgent");
  const items = observations.filter((item) => item.kind === kind);
  const { titleKey, surface, iconColor, badgeClass, dotClass, Icon } = OBSERVATION_STYLE[kind];
  return (
    <section data-observation-kind={kind} className={cn("overflow-hidden rounded-[8px] border p-4", surface)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon className={cn("size-4 shrink-0", iconColor)} aria-hidden="true" />
          <h4 className="text-sm font-semibold">{t(titleKey)}</h4>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
            badgeClass,
          )}
        >
          <span className={cn("size-1.5 shrink-0", dotClass)} aria-hidden="true" />
          {items.length}
        </span>
      </div>
      {!items.length ? (
        <p className="text-muted-foreground mt-3 text-xs">{t("noClaims")}</p>
      ) : (
        <div className="divide-border mt-3 divide-y">
          {items.map((item) => (
            <div key={item.id} className="space-y-2 py-3 text-sm first:pt-0 last:pb-0">
              <p className="leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">{item.summary}</p>
              {isKnownLiminwallObservation(item) ? <Badge variant="secondary">{t("knownLiminwall")}</Badge> : null}
              <AgentCitations refs={item.evidence_refs} evidence={evidence} onSelect={onSelect} />
              {item.alternatives?.length ? (
                <div className="text-muted-foreground space-y-1">
                  <p className="text-xs font-medium">{t("alternatives")}</p>
                  <BulletTextList items={item.alternatives} />
                </div>
              ) : null}
              {item.next_steps?.length ? (
                <div className="space-y-1">
                  <p className="text-xs font-medium">{t("nextSteps")}</p>
                  <BulletTextList items={item.next_steps} />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function PlanView({ plan }: { plan: InvestigationPlan }) {
  const t = useTranslations("investigation");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary">{t("curatedPlan")}</Badge>
        <span className="text-muted-foreground text-xs">{t("planBoundary")}</span>
      </div>
      <p className="text-sm leading-relaxed">{plan.summary}</p>
      <div className="border-border divide-border divide-y rounded-[8px] border">
        {(plan.hypotheses ?? []).map((hypothesis, index) => (
          <details key={hypothesis.id} className="p-4" open={index === 0}>
            <summary className="cursor-pointer text-sm font-medium">{hypothesis.title}</summary>
            <div className="mt-3 space-y-3">
              <p className="text-sm leading-relaxed">{hypothesis.statement}</p>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1">
                  <h4 className="text-muted-foreground text-xs font-medium">{t("preconditions")}</h4>
                  <BulletTextList items={hypothesis.preconditions} />
                </div>
                <div className="space-y-1">
                  <h4 className="text-muted-foreground text-xs font-medium">{t("requiredLogs")}</h4>
                  <BulletTextList items={hypothesis.required_logs} />
                </div>
              </div>
              <p className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere]">
                {t("requiredFields")}: {(hypothesis.required_fields ?? []).join(", ")}
              </p>
              <div className="border-border bg-secondary rounded-[6px] border p-3 text-sm">
                <span className="font-medium">{t("hunt")}</span>
                <p className="mt-1 leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">{hypothesis.hunt}</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1">
                  <h4 className="text-muted-foreground text-xs font-medium">{t("benignAlternatives")}</h4>
                  <BulletTextList items={hypothesis.benign_alternatives} />
                </div>
                <div className="space-y-1">
                  <h4 className="text-muted-foreground text-xs font-medium">{t("nextSteps")}</h4>
                  <BulletTextList items={hypothesis.next_steps} />
                </div>
              </div>
              {hypothesis.references?.length ? (
                <div className="flex flex-wrap gap-3 text-xs">
                  {hypothesis.references.map((ref) => {
                    const href = safeHttpsUrl(ref.url);
                    if (!href) return null;
                    return (
                      <a
                        key={href}
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 underline underline-offset-2"
                      >
                        {ref.title}
                        <ArrowUpRightIcon className="size-3" aria-hidden="true" />
                      </a>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </details>
        ))}
      </div>
      <BulletTextList items={plan.limitations} />
    </div>
  );
}

function EvidenceButtons({
  refs,
  events,
  onSelect,
}: {
  refs: string[] | null | undefined;
  events: Map<string, InvestigationEvent>;
  onSelect: (event: InvestigationEvent) => void;
}) {
  const t = useTranslations("investigation");
  const allRefs = refs ?? [];
  const visible = allRefs.slice(0, 10);
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {visible.map((ref) => {
        const event = events.get(ref);
        return event ? (
          <Button
            key={ref}
            size="sm"
            variant="outline"
            className="h-auto max-w-full py-1 font-mono text-xs tabular-nums"
            onClick={() => onSelect(event)}
          >
            <span className="truncate">
              {event.file_name} · {t("line", { n: event.line })}
            </span>
          </Button>
        ) : (
          <code key={ref} className="text-muted-foreground font-mono text-xs [overflow-wrap:anywhere]">
            {ref}
          </code>
        );
      })}
      {allRefs.length > visible.length ? (
        <span className="text-muted-foreground self-center text-xs tabular-nums">
          {t("moreRefs", { n: allRefs.length - visible.length })}
        </span>
      ) : null}
    </div>
  );
}

export function InvestigationResult({
  record,
  exporting,
  onExport,
  standalone = false,
}: {
  record: InvestigationEvidenceRecord;
  exporting: boolean;
  onExport: () => void;
  standalone?: boolean;
}) {
  const t = useTranslations("investigation");
  const ta = useTranslations("Aegis");
  const liminwallCheckId = React.useId();
  const [page, setPage] = React.useState(0);
  const [includeLiminwall, setIncludeLiminwall] = React.useState(true);
  const [selectedEvidence, setSelectedEvidence] = React.useState<InvestigationEvent | null>(null);
  const events = React.useMemo(
    () => new Map((record.collection.events ?? []).map((event) => [event.ref, event])),
    [record.collection.events],
  );
  const timeline = (record.analysis.timeline ?? []).filter((event) => includeLiminwall || !event.known_liminwall);
  const pages = Math.max(1, Math.ceil(timeline.length / PAGE_SIZE));
  const activePage = Math.min(page, pages - 1);
  const evidenceRef = React.useRef<HTMLDivElement>(null);

  const selectEvidence = (event: InvestigationEvent) => {
    setSelectedEvidence(event);
    requestAnimationFrame(() =>
      evidenceRef.current?.scrollIntoView({ behavior: preferredScrollBehavior(), block: "nearest" }),
    );
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle className="[overflow-wrap:anywhere]">{record.title || t("resultTitle")}</CardTitle>
          <CardDescription className="font-mono text-xs tabular-nums">
            {fmtDateTime(record.created_at)} · {t(record.source_kind === "splunk" ? "splunkSource" : "fileSource")}
          </CardDescription>
        </div>
        <Button size="sm" variant="outline" onClick={onExport} disabled={exporting}>
          {exporting ? <Spinner aria-hidden="true" /> : <DownloadIcon aria-hidden="true" />}
          {t("export")}
        </Button>
      </CardHeader>
      <CardContent className="space-y-5">
        {record.state === "stale" ? (
          <Alert className="border-l-2 border-l-[var(--tone-amber)]">
            <AlertDescription>{t("stale")}</AlertDescription>
          </Alert>
        ) : null}

        <div className="border-border bg-card overflow-hidden rounded-[8px] border border-l-2 border-l-[var(--tone-blue)]">
          <div className="lw-spec-bar">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                domain="freshness"
                value={record.collection.complete ? "current" : "stale"}
                label={t(record.collection.complete ? "coverageComplete" : "coverageIncomplete")}
                dot
              />
              <span className="tabular-nums">{t("observedCount", { n: record.analysis.observed_count })}</span>
              <span className="tabular-nums">{t("liminwallCount", { n: record.analysis.known_liminwall_count })}</span>
            </div>
            <span className="tabular-nums">
              {fmtDateTime(record.scope.start)} → {fmtDateTime(record.scope.end)}
            </span>
          </div>
          <div className="space-y-2 p-4">
            <p className="text-sm leading-relaxed font-medium [overflow-wrap:anywhere]">{record.analysis.summary}</p>
            <p className="text-muted-foreground text-xs leading-relaxed">{t("resultBoundary")}</p>
          </div>
        </div>

        <div className="space-y-1.5 text-sm">
          <p className="font-mono text-xs [overflow-wrap:anywhere]">
            <span className="text-muted-foreground">{t("scope")}: </span>
            {record.scope.target}
            {record.scope.path_prefix}
          </p>
          {record.question ? <p className="[overflow-wrap:anywhere]">{record.question}</p> : null}
        </div>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("hypothesisResults")}</h3>
          <div className="border-border divide-border divide-y rounded-[8px] border">
            {(record.analysis.hypotheses ?? []).map((result) => (
              <div key={result.hypothesis_id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    domain="hypothesisStatus"
                    value={result.status}
                    label={t(`resultStatus.${result.status}`)}
                    dot
                  />
                  <h4 className="text-sm font-medium [overflow-wrap:anywhere]">
                    {record.plan.hypotheses?.find((hypothesis) => hypothesis.id === result.hypothesis_id)?.title ??
                      result.hypothesis_id}
                  </h4>
                </div>
                <p className="text-sm leading-relaxed [overflow-wrap:anywhere]">{result.summary}</p>
                <EvidenceButtons refs={result.evidence_refs} events={events} onSelect={selectEvidence} />
                <BulletTextList items={result.next_steps} />
              </div>
            ))}
          </div>
        </section>

        {record.analysis.signals?.length ? (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{t("signals")}</h3>
            <div className="border-border divide-border divide-y rounded-[8px] border">
              {record.analysis.signals.map((signal) => (
                <div key={`${signal.kind}:${signal.key}`} className="p-3">
                  <p className="text-sm leading-relaxed [overflow-wrap:anywhere]">{signal.summary}</p>
                  <EvidenceButtons refs={signal.evidence_refs} events={events} onSelect={selectEvidence} />
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">{t("timeline")}</h3>
            <div className="flex items-center gap-2">
              <Checkbox
                id={liminwallCheckId}
                checked={includeLiminwall}
                onCheckedChange={(checked) => {
                  setIncludeLiminwall(checked === true);
                  setPage(0);
                }}
              />
              <Label htmlFor={liminwallCheckId} className="text-xs font-normal">
                {t("includeLiminwall")}
              </Label>
            </div>
          </div>
          {timeline.length === 0 ? (
            <p className="border-border bg-secondary text-muted-foreground rounded-[8px] border p-4 text-sm">
              {t("emptyTimeline")}
            </p>
          ) : (
            <div className="border-border divide-border divide-y rounded-[8px] border">
              {timeline.slice(activePage * PAGE_SIZE, (activePage + 1) * PAGE_SIZE).map((entry) => (
                <div key={entry.evidence_ref} className="grid gap-2 p-3 md:grid-cols-[170px_1fr]">
                  <div className="space-y-1">
                    <time className="text-muted-foreground font-mono text-xs tabular-nums">
                      {fmtDateTime(entry.timestamp)}
                    </time>
                    {entry.known_liminwall ? (
                      <Badge variant="secondary" className="block w-fit">
                        {t("knownLiminwall")}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm leading-relaxed [overflow-wrap:anywhere]">{entry.summary}</p>
                    <EvidenceButtons refs={[entry.evidence_ref]} events={events} onSelect={selectEvidence} />
                  </div>
                </div>
              ))}
            </div>
          )}
          {pages > 1 ? (
            <div className="flex items-center justify-end gap-3">
              <span className="text-muted-foreground font-mono text-xs tabular-nums">
                {t("page", { page: activePage + 1, pages, count: timeline.length })}
              </span>
              <Button size="sm" variant="outline" disabled={activePage === 0} onClick={() => setPage(activePage - 1)}>
                {t("previous")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={activePage + 1 >= pages}
                onClick={() => setPage(activePage + 1)}
              >
                {t("next")}
              </Button>
            </div>
          ) : null}
        </section>

        <div ref={evidenceRef}>
          {selectedEvidence ? (
            <div className="border-border bg-card overflow-hidden rounded-[8px] border border-l-2 border-l-[var(--tone-green)]">
              <div className="lw-spec-bar">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <ShieldCheckIcon className="size-3.5 shrink-0 text-[var(--tone-green)]" aria-hidden="true" />
                  <span className="text-foreground font-semibold">{t("originalEvidence")}</span>
                  <span className="[overflow-wrap:anywhere] tabular-nums">
                    {selectedEvidence.file_name} · {t("line", { n: selectedEvidence.line })} · {t("eventID")}:{" "}
                    {selectedEvidence.id}
                  </span>
                </div>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={t("closeEvidence")}
                  onClick={() => setSelectedEvidence(null)}
                >
                  <XIcon aria-hidden="true" />
                </Button>
              </div>
              <div className="p-4">
                <pre className="border-border bg-secondary max-h-80 overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                  {selectedEvidence.raw ?? JSON.stringify(selectedEvidence, null, 2)}
                </pre>
              </div>
            </div>
          ) : null}
        </div>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("gaps")}</h3>
          <BulletTextList
            items={Array.from(new Set([...(record.collection.warnings ?? []), ...(record.analysis.limitations ?? [])]))}
          />
          <p className="text-muted-foreground text-xs leading-relaxed">
            {standalone ? ta("defensive.liminwallBoundary") : t("liminwallBoundary")}
          </p>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("nextSteps")}</h3>
          <BulletTextList items={record.analysis.next_steps} />
        </section>

        <details className="border-border rounded-[8px] border p-4">
          <summary className="cursor-pointer text-sm font-medium">{t("provenance")}</summary>
          <div className="mt-3 space-y-3">
            <p className="text-muted-foreground font-mono text-xs tabular-nums">
              {t("collectionStats", {
                total: record.collection.stats.total_rows,
                selected: record.collection.stats.selected,
                invalid: record.collection.stats.invalid_events,
                truncated: record.collection.stats.truncated,
              })}
            </p>
            <p className="text-muted-foreground font-mono text-xs tabular-nums">
              {t("scopeStats", {
                window: record.collection.stats.outside_window,
                target: record.collection.stats.unrelated_target,
                path: record.collection.stats.unrelated_path,
                missing: record.collection.stats.missing_target,
              })}
            </p>
            <p className="text-muted-foreground text-xs">
              {t("declarations", {
                coverage: t(record.collection.coverage_confirmed ? "confirmed" : "unconfirmed"),
                target: t(record.collection.target_scope_confirmed ? "confirmed" : "unconfirmed"),
              })}
            </p>
            {toDetectionPresetSelectValue(record.collection.detection_preset) !== "none" ? (
              <p className="text-muted-foreground text-xs">
                {t("detectionPresetSaved", {
                  preset: t(
                    `detectionPresetOptions.${toDetectionPresetSelectValue(record.collection.detection_preset)}`,
                  ),
                })}
              </p>
            ) : null}
            {(record.collection.files ?? []).length ? (
              <div className="border-border bg-secondary divide-border divide-y rounded-[6px] border">
                {(record.collection.files ?? []).map((file) => (
                  <div key={`${file.name}:${file.sha256}`} className="p-3 text-xs">
                    <p className="font-mono [overflow-wrap:anywhere] tabular-nums">
                      {file.name} · {t("fileStats", { bytes: file.bytes, rows: file.rows })} ({fmtBytes(file.bytes)})
                    </p>
                    <code className="text-muted-foreground mt-1 block font-mono [overflow-wrap:anywhere]">
                      SHA-256: {file.sha256}
                    </code>
                  </div>
                ))}
              </div>
            ) : null}
            {record.collection.query ? (
              <pre className="border-border bg-secondary overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                {record.collection.query}
              </pre>
            ) : null}
            <p className="text-muted-foreground text-xs">{t("exportHelp")}</p>
            <details>
              <summary className="cursor-pointer text-xs font-medium">{t("savedPlan")}</summary>
              <div className="mt-3">
                <PlanView plan={record.plan} />
              </div>
            </details>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

export function InvestigationHistoryCard({
  data,
  activeId,
  disabled,
  onOpen,
}: {
  data: FindingInvestigations;
  activeId?: string;
  disabled: boolean;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("investigation");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("history")}</CardTitle>
        <CardDescription>{t("historyHelp")}</CardDescription>
      </CardHeader>
      <CardContent>
        {data.history_truncated ? <p className="text-muted-foreground mb-3 text-xs">{t("historyTruncated")}</p> : null}
        {data.investigations.length ? (
          <div className="space-y-2">
            {data.investigations.map((item) => (
              <button
                type="button"
                key={item.id}
                disabled={disabled}
                onClick={() => onOpen(item.id)}
                className={cn(
                  "w-full space-y-2 rounded-[8px] border p-4 text-left transition-colors duration-[120ms] disabled:opacity-50",
                  activeId === item.id
                    ? "border-input bg-secondary border-l-2 border-l-[var(--accent-brand)]"
                    : "border-border bg-card hover:bg-secondary",
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium [overflow-wrap:anywhere]">{item.title || t("resultTitle")}</span>
                  <Badge variant="outline">{t(item.source_kind === "splunk" ? "splunkSource" : "fileSource")}</Badge>
                  {item.state === "stale" ? (
                    <StatusBadge domain="freshness" value="stale" label={t("staleShort")} dot />
                  ) : null}
                  <span className="text-muted-foreground font-mono text-xs tabular-nums">
                    {fmtDateTime(item.created_at)}
                  </span>
                </div>
                <p className="text-muted-foreground text-sm [overflow-wrap:anywhere]">{item.summary}</p>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{t("emptyHistory")}</p>
        )}
      </CardContent>
    </Card>
  );
}

export function InvestigationMappingDetails({
  fieldId,
  mapping,
  onChange,
}: {
  fieldId: string;
  mapping: InvestigationMapping;
  onChange: (key: keyof InvestigationMapping, value: string) => void;
}) {
  const t = useTranslations("investigation");
  return (
    <details className="border-border rounded-[8px] border p-4">
      <summary className="cursor-pointer text-sm font-medium">{t("mapping")}</summary>
      <p className="text-muted-foreground mt-3 text-xs leading-relaxed">{t("mappingHelp")}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(Object.keys(mapping) as (keyof InvestigationMapping)[]).map((key) => (
          <div key={key} className="space-y-1.5">
            <Label htmlFor={`${fieldId}-map-${key}`}>{t(`fields.${key}`)}</Label>
            <Input
              id={`${fieldId}-map-${key}`}
              value={mapping[key]}
              onChange={(e) => onChange(key, e.target.value)}
              maxLength={128}
            />
          </div>
        ))}
      </div>
      <p className="text-muted-foreground mt-3 text-xs leading-relaxed">{t("actionHelp")}</p>
    </details>
  );
}
