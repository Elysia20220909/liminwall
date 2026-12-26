"use client";

import * as React from "react";

import { AlertTriangle, Check, CornerDownRight, ShieldAlert, X } from "lucide-react";

import { toneClasses, toneDot } from "@/lib/status";
import { cn } from "@/lib/utils";

import { type DecisionRiskLevel, type DecisionRowStatus, decisionAccent } from "./decision-inbox-row";
import { EvidenceBoundaryPanel, type EvidenceZoneData, type InferenceZoneData } from "./evidence-boundary-panel";

const DEFAULT_LABELS = {
  targetLabel: "Target Asset",
  commandLabel: "Requested Action",
  approve: "Approve execution",
  confirmApprove: "Confirm authorization",
  confirmNotice: "High-risk execution. Confirm again to authorize this command.",
  cancelConfirm: "Cancel",
  deny: "Deny request",
  skip: "Defer",
  reasonLabel: "Decision note",
  reasonPlaceholder: "Optional audit rationale",
  pendingBadge: "Pending Decision",
  allowedBadge: "Allowed",
  deniedBadge: "Denied",
  timeoutBadge: "Timed Out",
  submitting: "Submitting...",
} as const;

export type DecisionInboxCardLabels = Partial<Record<keyof typeof DEFAULT_LABELS, string>> & {
  keyboardHint?: string;
  boundaryCaption?: string;
};

export interface DecisionInboxCardProps {
  id: string | number;
  toolName: string;
  targetAsset: string;
  commandPreview: string;
  agentName?: string;
  status: DecisionRowStatus;
  risk?: DecisionRiskLevel;
  createdAt?: string;
  decidedAt?: string;
  evidence?: EvidenceZoneData;
  inference?: InferenceZoneData;
  boundaryLayout?: "stacked" | "split";
  confirmBeforeApprove?: boolean;
  showReasonInput?: boolean;
  reason?: string;
  onReasonChange?: (reason: string) => void;
  busy?: boolean;
  enableKeyboardShortcuts?: boolean;
  onApprove?: (reason: string) => void | Promise<void>;
  onDeny?: (reason: string) => void | Promise<void>;
  onSkip?: () => void;
  onEscape?: () => void;
  headerExtra?: React.ReactNode;
  footerExtra?: React.ReactNode;
  labels?: DecisionInboxCardLabels;
  className?: string;
}

const BTN =
  "inline-flex items-center gap-1.5 rounded-[6px] border px-3 py-1.5 text-xs font-medium transition-colors duration-[120ms] ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-brand)] disabled:opacity-50 motion-reduce:transition-none";
const PRI = cn(BTN, "border-primary bg-primary text-primary-foreground hover:opacity-90");
const KBD =
  "ml-1 hidden rounded-[4px] border px-1 py-0.5 font-mono text-[10px] leading-none tabular-nums sm:inline-block";

type ActKind = "a" | "confirm" | "cancel" | "d" | "s";
type IconComp = React.ComponentType<{ className?: string }>;
const ACT: Record<ActKind, readonly [string, IconComp | null, string]> = {
  a: [PRI, Check, "A"],
  confirm: [PRI, ShieldAlert, ""],
  cancel: [cn(BTN, "border-input bg-card text-foreground hover:bg-secondary"), null, "Esc"],
  d: [cn(BTN, "bg-card hover:bg-secondary border-[var(--tone-red)] text-[var(--tone-red)]"), X, "D"],
  s: [cn(BTN, "border-input bg-secondary text-foreground hover:bg-card"), CornerDownRight, "S"],
};

export function DecisionInboxCard(props: DecisionInboxCardProps) {
  const { id, toolName, targetAsset, commandPreview, status, risk, onApprove, onDeny, onSkip, onEscape } = props;
  const busy = props.busy ?? false;
  const shortcuts = props.enableKeyboardShortcuts ?? true;
  const confirmFirst = props.confirmBeforeApprove ?? false;
  const l = { ...DEFAULT_LABELS, ...props.labels };
  const reasonId = `${React.useId()}-reason`;
  const [localReason, setLocalReason] = React.useState("");
  const [confirmKey, setConfirmKey] = React.useState<string | null>(null);
  const refs = React.useRef<Record<string, HTMLElement | null>>({});
  const keyId = `${id}:${status}`;
  const confirming = confirmKey === keyId;
  const currentReason = props.reason ?? localReason;
  const isPending = status === "pending";
  const accent = decisionAccent(status, risk);

  React.useEffect(() => {
    if (!shortcuts || !isPending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target;
      const edit =
        t instanceof HTMLElement &&
        (t.isContentEditable || t.getAttribute("role") === "textbox" || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (e.metaKey || e.ctrlKey || e.altKey || edit) return;
      const k = e.key.toLowerCase();
      if (k === "escape") {
        if (!confirming) return onEscape?.();
        e.preventDefault();
        setConfirmKey(null);
        return refs.current.a?.focus();
      }
      if (k.length !== 1 || !"adsr".includes(k)) return;
      const el = refs.current[k === "a" && confirming ? "confirm" : k];
      if (!el) return;
      e.preventDefault();
      el.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirming, isPending, onEscape, shortcuts]);

  const submit = (fn?: (r: string) => void | Promise<void>, needsConfirm = false) => {
    if (!fn || busy) return;
    if (needsConfirm && confirmFirst && !confirming) return setConfirmKey(keyId);
    setConfirmKey(null);
    void Promise.resolve(fn(currentReason));
  };
  const onApproveClick = () => submit(onApprove, true);
  const onCancelConfirm = () => {
    setConfirmKey(null);
    refs.current.a?.focus();
  };
  const setRef = (k: string) => (el: HTMLElement | null) => {
    refs.current[k] = el;
  };
  const act = (kind: ActKind, label: string, onClick: () => void, disabled: boolean) => {
    const [cls, Icon, key] = ACT[kind];
    const kbdCls = cn(KBD, kind === "a" ? "border-current" : "border-border bg-secondary text-muted-foreground");
    return (
      <button ref={setRef(kind)} type="button" disabled={disabled} onClick={onClick} className={cls}>
        {Icon ? (
          <Icon className={cn("size-3.5 shrink-0", kind === "s" && "text-muted-foreground")} aria-hidden="true" />
        ) : null}
        {label}
        {shortcuts && key ? <kbd className={kbdCls}>{key}</kbd> : null}
      </button>
    );
  };
  const metaLine = [props.agentName, props.createdAt, props.decidedAt].filter((v): v is string => Boolean(v));

  return (
    <section
      data-slot="decision-inbox-card"
      data-decision-id={String(id)}
      data-status={status}
      data-risk={risk ?? "none"}
      data-confirming={String(confirming)}
      className={cn(
        "border-border bg-card flex flex-col gap-3 rounded-[8px] border border-l-2 p-4",
        accent.rail,
        props.className,
      )}
    >
      <header className="border-border flex flex-wrap items-start justify-between gap-2 border-b pb-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground font-mono text-xs tabular-nums">#{id}</span>
            <h2 className="text-foreground font-mono text-sm font-semibold [overflow-wrap:anywhere]">{toolName}</h2>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium tabular-nums",
                toneClasses[accent.tone],
              )}
            >
              <span className={cn("size-1.5 shrink-0 rounded-[1px]", toneDot[accent.tone])} aria-hidden="true" />
              {l[`${status}Badge`]}
            </span>
          </div>
          {metaLine.length > 0 ? (
            <p className="text-muted-foreground font-mono text-[11px] tabular-nums">{metaLine.join(" · ")}</p>
          ) : null}
        </div>
        {props.headerExtra ? <div className="flex shrink-0 items-center gap-2">{props.headerExtra}</div> : null}
      </header>
      <div className="border-input bg-secondary space-y-2 rounded-[8px] border p-3">
        <p className="text-muted-foreground text-[11px] font-medium">{l.targetLabel}</p>
        <p className="text-foreground -mt-1.5 font-mono text-xs font-medium [overflow-wrap:anywhere]">{targetAsset}</p>
        <div className="border-border min-w-0 border-t pt-2">
          <p className="text-muted-foreground text-[11px] font-medium">{l.commandLabel}</p>
          <pre className="border-border bg-card text-foreground mt-1 max-h-44 overflow-auto rounded-[6px] border p-2 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
            {commandPreview}
          </pre>
        </div>
      </div>
      {props.evidence || props.inference ? (
        <EvidenceBoundaryPanel
          evidence={props.evidence}
          inference={props.inference}
          layout={props.boundaryLayout ?? "stacked"}
          boundaryCaption={l.boundaryCaption}
          headingLevel={3}
        />
      ) : null}
      {isPending ? (
        <div className="border-border space-y-2.5 border-t pt-3">
          {props.showReasonInput ? (
            <div className="space-y-1">
              <label htmlFor={reasonId} className="text-foreground block text-xs font-medium">
                {l.reasonLabel}
                {shortcuts ? (
                  <kbd className={cn(KBD, "border-border bg-secondary text-muted-foreground")}>R</kbd>
                ) : null}
              </label>
              <input
                ref={setRef("r")}
                id={reasonId}
                type="text"
                value={currentReason}
                disabled={busy}
                placeholder={l.reasonPlaceholder}
                onChange={(e) => {
                  if (props.reason === undefined) setLocalReason(e.target.value);
                  props.onReasonChange?.(e.target.value);
                }}
                className="border-input bg-card text-foreground placeholder:text-muted-foreground w-full rounded-[6px] border px-2.5 py-1.5 text-xs focus-visible:ring-2 focus-visible:ring-[var(--accent-brand)] focus-visible:outline-none disabled:opacity-50"
              />
            </div>
          ) : null}
          {confirming ? (
            <div
              role="alert"
              className="border-input bg-secondary flex flex-col gap-2 rounded-[6px] border border-l-2 border-l-[var(--tone-amber)] p-3"
            >
              <div className="text-foreground flex items-start gap-2 text-xs">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--tone-amber)]" aria-hidden="true" />
                <p>{l.confirmNotice}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {act("confirm", busy ? l.submitting : l.confirmApprove, onApproveClick, busy)}
                {act("cancel", l.cancelConfirm, onCancelConfirm, busy)}
              </div>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {onApprove ? act("a", busy ? l.submitting : l.approve, onApproveClick, busy || confirming) : null}
              {onDeny ? act("d", l.deny, () => submit(onDeny), busy) : null}
              {onSkip ? act("s", l.skip, onSkip, busy) : null}
            </div>
            {props.footerExtra}
          </div>
          {shortcuts && l.keyboardHint ? <p className="text-muted-foreground text-[11px]">{l.keyboardHint}</p> : null}
        </div>
      ) : null}
      {!isPending && props.footerExtra ? (
        <div className="border-border border-t pt-2.5">{props.footerExtra}</div>
      ) : null}
    </section>
  );
}
