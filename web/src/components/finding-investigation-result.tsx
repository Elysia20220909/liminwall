"use client";

import * as React from "react";

import { ArrowUpRightIcon, DownloadIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import {
  type InvestigationEvent,
  type InvestigationEvidenceRecord,
  type InvestigationPlan,
  type InvestigationRecord,
} from "@/lib/investigation-api";
import { safeHttpsUrl } from "@/lib/safe-url";
import { downloadSecurityJSON } from "@/lib/security-api";

const PAGE_SIZE = 25;

export function InvestigationEvidenceNotice({ record }: { record: InvestigationEvidenceRecord }) {
  const t = useTranslations("investigation");
  if (record.collection.events?.length) return null;
  return (
    <Alert className="border-amber-500/40 bg-amber-500/5">
      <AlertDescription className="space-y-2">
        <p className="font-medium">{t("emptyEvidenceTitle")}</p>
        <p>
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

function TextList({ items }: { items: string[] | null | undefined }) {
  if (!items?.length) return null;
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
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
      <div className="space-y-2">
        {(plan.hypotheses ?? []).map((hypothesis, index) => (
          <details key={hypothesis.id} className="rounded-lg border p-4" open={index === 0}>
            <summary className="cursor-pointer font-medium text-sm">{hypothesis.title}</summary>
            <div className="mt-3 space-y-3">
              <p className="text-sm leading-relaxed">{hypothesis.statement}</p>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1">
                  <h4 className="font-medium text-muted-foreground text-xs">{t("preconditions")}</h4>
                  <TextList items={hypothesis.preconditions} />
                </div>
                <div className="space-y-1">
                  <h4 className="font-medium text-muted-foreground text-xs">{t("requiredLogs")}</h4>
                  <TextList items={hypothesis.required_logs} />
                </div>
              </div>
              <p className="text-muted-foreground text-xs">
                {t("requiredFields")}: {(hypothesis.required_fields ?? []).join(", ")}
              </p>
              <div className="rounded-md bg-muted/50 p-3 text-sm">
                <span className="font-medium">{t("hunt")}</span>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed">{hypothesis.hunt}</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1">
                  <h4 className="font-medium text-muted-foreground text-xs">{t("benignAlternatives")}</h4>
                  <TextList items={hypothesis.benign_alternatives} />
                </div>
                <div className="space-y-1">
                  <h4 className="font-medium text-muted-foreground text-xs">{t("nextSteps")}</h4>
                  <TextList items={hypothesis.next_steps} />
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
                        <ArrowUpRightIcon className="size-3" />
                      </a>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </details>
        ))}
      </div>
      <TextList items={plan.limitations} />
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
            className="h-auto max-w-full py-1 text-xs"
            onClick={() => onSelect(event)}
          >
            <span className="truncate">
              {event.file_name} · {t("line", { n: event.line })}
            </span>
          </Button>
        ) : (
          <code key={ref} className="break-all text-muted-foreground text-xs">
            {ref}
          </code>
        );
      })}
      {allRefs.length > visible.length ? (
        <span className="self-center text-muted-foreground text-xs">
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
    requestAnimationFrame(() => evidenceRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle>{record.title || t("resultTitle")}</CardTitle>
          <CardDescription>
            {new Date(record.created_at).toLocaleString()} ·{" "}
            {t(record.source_kind === "splunk" ? "splunkSource" : "fileSource")}
          </CardDescription>
        </div>
        <Button size="sm" variant="outline" onClick={onExport} disabled={exporting}>
          {exporting ? <Spinner /> : <DownloadIcon />}
          {t("export")}
        </Button>
      </CardHeader>
      <CardContent className="space-y-5">
        {record.state === "stale" ? (
          <Alert>
            <AlertDescription>{t("stale")}</AlertDescription>
          </Alert>
        ) : null}
        <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-4">
          <p className="font-medium text-sm leading-relaxed">{record.analysis.summary}</p>
          <p className="mt-2 text-muted-foreground text-xs">{t("resultBoundary")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge variant="outline">{t("observedCount", { n: record.analysis.observed_count })}</Badge>
            <Badge variant="secondary">{t("liminwallCount", { n: record.analysis.known_liminwall_count })}</Badge>
            <Badge variant="outline">{t(record.collection.complete ? "coverageComplete" : "coverageIncomplete")}</Badge>
          </div>
        </div>
        <div className="space-y-2 text-sm">
          <p className="break-all">
            <span className="text-muted-foreground">{t("scope")}: </span>
            {record.scope.target}
            {record.scope.path_prefix}
          </p>
          <p className="text-muted-foreground">
            {new Date(record.scope.start).toLocaleString()} → {new Date(record.scope.end).toLocaleString()}
          </p>
          {record.question ? <p>{record.question}</p> : null}
        </div>
        <section className="space-y-3">
          <h3 className="font-semibold text-sm">{t("hypothesisResults")}</h3>
          {(record.analysis.hypotheses ?? []).map((result) => (
            <div key={result.hypothesis_id} className="space-y-2 rounded-lg border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={result.status === "suspicious" ? "destructive" : "secondary"}>
                  {t(`resultStatus.${result.status}`)}
                </Badge>
                <h4 className="font-medium text-sm">
                  {record.plan.hypotheses?.find((hypothesis) => hypothesis.id === result.hypothesis_id)?.title ??
                    result.hypothesis_id}
                </h4>
              </div>
              <p className="text-sm leading-relaxed">{result.summary}</p>
              <EvidenceButtons refs={result.evidence_refs} events={events} onSelect={selectEvidence} />
              <TextList items={result.next_steps} />
            </div>
          ))}
        </section>
        {record.analysis.signals?.length ? (
          <section className="space-y-2">
            <h3 className="font-semibold text-sm">{t("signals")}</h3>
            {record.analysis.signals.map((signal) => (
              <div key={`${signal.kind}:${signal.key}`} className="rounded-lg border p-3">
                <p className="text-sm leading-relaxed">{signal.summary}</p>
                <EvidenceButtons refs={signal.evidence_refs} events={events} onSelect={selectEvidence} />
              </div>
            ))}
          </section>
        ) : null}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold text-sm">{t("timeline")}</h3>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={includeLiminwall}
                onChange={(event) => {
                  setIncludeLiminwall(event.target.checked);
                  setPage(0);
                }}
              />
              {t("includeLiminwall")}
            </label>
          </div>
          {timeline.length === 0 ? (
            <p className="rounded-md bg-muted/40 p-4 text-muted-foreground text-sm">{t("emptyTimeline")}</p>
          ) : (
            <div className="space-y-2">
              {timeline.slice(activePage * PAGE_SIZE, (activePage + 1) * PAGE_SIZE).map((entry) => (
                <div key={entry.evidence_ref} className="grid gap-2 rounded-md border p-3 md:grid-cols-[160px_1fr]">
                  <div className="space-y-1">
                    <time className="text-muted-foreground text-xs">{new Date(entry.timestamp).toLocaleString()}</time>
                    {entry.known_liminwall ? (
                      <Badge variant="secondary" className="block w-fit">
                        {t("knownLiminwall")}
                      </Badge>
                    ) : null}
                  </div>
                  <div>
                    <p className="text-sm leading-relaxed">{entry.summary}</p>
                    <EvidenceButtons refs={[entry.evidence_ref]} events={events} onSelect={selectEvidence} />
                  </div>
                </div>
              ))}
            </div>
          )}
          {pages > 1 ? (
            <div className="flex items-center justify-end gap-3">
              <span className="text-muted-foreground text-xs">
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
            <div className="space-y-3 rounded-lg border border-sky-500/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-sm">{t("originalEvidence")}</h3>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={t("closeEvidence")}
                  onClick={() => setSelectedEvidence(null)}
                >
                  <XIcon />
                </Button>
              </div>
              <p className="break-all text-xs">
                {selectedEvidence.file_name} · {t("line", { n: selectedEvidence.line })} · {t("eventID")}:{" "}
                {selectedEvidence.id}
              </p>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted p-3 text-xs">
                {selectedEvidence.raw ?? JSON.stringify(selectedEvidence, null, 2)}
              </pre>
            </div>
          ) : null}
        </div>
        <section className="space-y-2">
          <h3 className="font-semibold text-sm">{t("gaps")}</h3>
          <TextList
            items={Array.from(new Set([...(record.collection.warnings ?? []), ...(record.analysis.limitations ?? [])]))}
          />
          <p className="text-muted-foreground text-xs leading-relaxed">
            {standalone ? ta("defensive.liminwallBoundary") : t("liminwallBoundary")}
          </p>
        </section>
        <section className="space-y-2">
          <h3 className="font-semibold text-sm">{t("nextSteps")}</h3>
          <TextList items={record.analysis.next_steps} />
        </section>
        <details className="rounded-lg border p-4">
          <summary className="cursor-pointer font-medium text-sm">{t("provenance")}</summary>
          <div className="mt-3 space-y-3">
            <p className="text-muted-foreground text-xs">
              {t("collectionStats", {
                total: record.collection.stats.total_rows,
                selected: record.collection.stats.selected,
                invalid: record.collection.stats.invalid_events,
                truncated: record.collection.stats.truncated,
              })}
            </p>
            <p className="text-muted-foreground text-xs">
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
            {(record.collection.files ?? []).map((file) => (
              <div key={`${file.name}:${file.sha256}`} className="rounded-md bg-muted/40 p-3 text-xs">
                <p>
                  {file.name} · {t("fileStats", { bytes: file.bytes, rows: file.rows })}
                </p>
                <code className="mt-1 block break-all">SHA-256: {file.sha256}</code>
              </div>
            ))}
            {record.collection.query ? (
              <pre className="overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted p-3 text-xs">
                {record.collection.query}
              </pre>
            ) : null}
            <p className="text-muted-foreground text-xs">{t("exportHelp")}</p>
            <details>
              <summary className="cursor-pointer font-medium text-xs">{t("savedPlan")}</summary>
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
