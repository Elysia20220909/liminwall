"use client";

import * as React from "react";

import { Cpu, FileSearch, ShieldAlert, ShieldCheck } from "lucide-react";

import { type Tone, toneClasses, toneDot } from "@/lib/status";
import { cn } from "@/lib/utils";

export type EvidenceIntegrity = "verified" | "unverified" | "tampered";
export type InferenceTone = "amber" | "slate";

export interface EvidenceField {
  id: string;
  label: string;
  value: string;
  mono?: boolean;
}

interface BaseZoneData {
  title?: string;
  badge?: string;
  source?: string;
  fields?: EvidenceField[];
  emptyText?: string;
  children?: React.ReactNode;
}

export interface EvidenceZoneData extends BaseZoneData {
  integrity?: EvidenceIntegrity;
  digest?: string;
  capturedAt?: string;
  summary?: string;
  rawPayload?: string;
}

export interface InferenceZoneData extends BaseZoneData {
  tone?: InferenceTone;
  model?: string;
  confidence?: string;
  rationale?: string;
  disclaimer?: string;
}

export interface EvidenceBoundaryPanelProps {
  evidence?: EvidenceZoneData;
  inference?: InferenceZoneData;
  layout?: "stacked" | "split";
  boundaryCaption?: string;
  headingLevel?: 2 | 3 | 4;
  className?: string;
}

type ZoneTone = "green" | "red" | "amber" | "slate";
type IconComp = React.ComponentType<{ className?: string }>;
const HEADINGS = { 2: "h2", 3: "h3", 4: "h4" } as const;
const INTEGRITY_META: Record<EvidenceIntegrity, readonly [ZoneTone, string]> = {
  verified: ["green", "Verified"],
  tampered: ["red", "Tampered"],
  unverified: ["slate", "Unverified"],
};
const ZONE_CLS: Record<ZoneTone, readonly [string, string]> = {
  green: ["border-l-[var(--tone-green)]", "text-[var(--tone-green)]"],
  red: ["border-l-[var(--tone-red)]", "text-[var(--tone-red)]"],
  amber: ["border-l-[var(--tone-amber)]", "text-[var(--tone-amber)]"],
  slate: ["border-l-[var(--tone-slate)]", "text-[var(--tone-slate)]"],
};
const BADGE =
  "inline-flex items-center gap-1.5 rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium tabular-nums";
const MONO = "text-muted-foreground font-mono text-[11px] [overflow-wrap:anywhere]";
const BODY = "text-foreground mt-2 text-xs leading-relaxed [overflow-wrap:anywhere]";
const DIGEST =
  "border-border bg-secondary text-muted-foreground mt-2 rounded-[4px] border px-2 py-1 font-mono text-[11px] [overflow-wrap:anywhere] tabular-nums";
const PRE =
  "border-border bg-secondary text-foreground mt-2 max-h-48 overflow-auto rounded-[6px] border p-2 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap";

function FieldList({ fields }: { fields?: EvidenceField[] }) {
  if (!fields?.length) return null;
  return (
    <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
      {fields.map((f) => (
        <div key={f.id} className="min-w-0">
          <dt className="text-muted-foreground text-[11px]">{f.label}</dt>
          <dd
            className={cn(
              "text-foreground mt-0.5 text-xs [overflow-wrap:anywhere]",
              f.mono && "font-mono tabular-nums",
            )}
          >
            {f.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function EvidenceBoundaryPanel(props: EvidenceBoundaryPanelProps) {
  const { evidence, inference, boundaryCaption, className } = props;
  const layout = props.layout ?? "stacked";
  const baseId = React.useId();
  if (!evidence && !inference) return null;

  const Heading = HEADINGS[props.headingLevel ?? 3];
  const integrity: EvidenceIntegrity = evidence?.integrity ?? "verified";
  const [evTone, evBadge] = INTEGRITY_META[integrity];
  const infTone: InferenceTone = inference?.tone ?? "amber";
  const evEmpty = !evidence?.summary && !evidence?.fields?.length && !evidence?.rawPayload && !evidence?.children;
  const infEmpty = !inference?.rationale && !inference?.fields?.length && !inference?.children;
  const split = layout === "split" && Boolean(evidence && inference);

  const hdr = (id: string, Icon: IconComp, tone: ZoneTone, title: string, badge: string, meta?: React.ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <Icon className={cn("size-3.5 shrink-0", ZONE_CLS[tone][1])} aria-hidden="true" />
        <Heading id={id} className="text-foreground text-xs font-semibold">
          {title}
        </Heading>
        <span className={cn(BADGE, toneClasses[tone as Tone])}>
          <span className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot[tone as Tone])} aria-hidden="true" />
          {badge}
        </span>
      </div>
      {meta}
    </div>
  );

  const evId = `${baseId}-ev`;
  const infId = `${baseId}-inf`;
  const evIcon = integrity === "verified" ? ShieldCheck : ShieldAlert;
  const infIcon = infTone === "amber" ? Cpu : FileSearch;
  const evMeta = evidence?.capturedAt ? <span className={cn(MONO, "tabular-nums")}>{evidence.capturedAt}</span> : null;
  const infMeta =
    inference?.model || inference?.confidence ? (
      <div className="text-muted-foreground flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
        {inference.model ? <span>{inference.model}</span> : null}
        {inference.confidence ? <span>{inference.confidence}</span> : null}
      </div>
    ) : null;

  return (
    <div
      data-slot="evidence-boundary-panel"
      data-layout={layout}
      className={cn("border-border bg-card overflow-hidden rounded-[8px] border", className)}
    >
      {boundaryCaption ? (
        <div className="border-border bg-secondary text-muted-foreground border-b px-3 py-1.5 text-[11px]">
          {boundaryCaption}
        </div>
      ) : null}
      <div
        className={
          split
            ? "divide-border grid grid-cols-1 divide-y md:grid-cols-2 md:divide-x md:divide-y-0"
            : "divide-border flex flex-col divide-y"
        }
      >
        {evidence ? (
          <section
            aria-labelledby={evId}
            data-zone="evidence"
            data-integrity={integrity}
            className={cn("bg-card min-w-0 border-l-2 p-3", ZONE_CLS[evTone][0])}
          >
            {hdr(evId, evIcon, evTone, evidence.title ?? "Verified Evidence", evidence.badge ?? evBadge, evMeta)}
            {evidence.source ? <p className={cn(MONO, "mt-1")}>{evidence.source}</p> : null}
            {evidence.summary ? <p className={BODY}>{evidence.summary}</p> : null}
            <FieldList fields={evidence.fields} />
            {evidence.digest ? <p className={DIGEST}>{evidence.digest}</p> : null}
            {evidence.rawPayload ? <pre className={PRE}>{evidence.rawPayload}</pre> : null}
            {evidence.children}
            {evEmpty && evidence.emptyText ? (
              <p className="text-muted-foreground mt-2 text-xs">{evidence.emptyText}</p>
            ) : null}
          </section>
        ) : null}
        {inference ? (
          <section
            aria-labelledby={infId}
            data-zone="inference"
            data-tone={infTone}
            className={cn("bg-secondary min-w-0 border-l-2 p-3", ZONE_CLS[infTone][0])}
          >
            {hdr(
              infId,
              infIcon,
              infTone,
              inference.title ?? "Agent Inference",
              inference.badge ?? "Unverified",
              infMeta,
            )}
            {inference.source ? <p className={cn(MONO, "mt-1")}>{inference.source}</p> : null}
            {inference.rationale ? <p className={BODY}>{inference.rationale}</p> : null}
            <FieldList fields={inference.fields} />
            {inference.children}
            {infEmpty && inference.emptyText ? (
              <p className="text-muted-foreground mt-2 text-xs">{inference.emptyText}</p>
            ) : null}
            {inference.disclaimer ? (
              <p className="border-border text-muted-foreground mt-2 border-t pt-1.5 text-[11px]">
                {inference.disclaimer}
              </p>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
