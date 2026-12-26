"use client";

import type * as React from "react";

import { CheckCircle2Icon, FileDiffIcon, Repeat2Icon, SaveIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PrimaryCtaKind } from "@/components/closed-loop/closed-loop-stage-meter";
import { asArray, formatJson, tx } from "@/components/closed-loop/shared";
import { ChainProfile } from "@/components/closed-loop-range-views";
import { EvidenceBoundaryPanel } from "@/components/instruments";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import {
  type ChainRule,
  isChainRule,
  type RangeCycle,
  type RangeExplanation,
  type RangeRule,
  rangeLoopApi,
} from "@/lib/closedloop-range-api";
import { cn } from "@/lib/utils";

export interface RangeCandidateCardProps {
  selected: RangeCycle;
  chain: boolean;
  ready: boolean;
  active: boolean;
  pairLocked: boolean;
  baselineReady: boolean;
  busy: string | null;
  primaryCta: PrimaryCtaKind;
  candidateText: string;
  setCandidateText: (value: string) => void;
  candidateNote: string;
  setCandidateNote: React.Dispatch<React.SetStateAction<string>>;
  candidateDirty: boolean;
  setCandidateDirty: (value: boolean) => void;
  warnings: string[];
  setWarnings: (value: string[]) => void;
  suggestionExplanation: RangeExplanation | null;
  setSuggestionExplanation: (value: RangeExplanation | null) => void;
  setNotice: (value: string) => void;
  adopt: (cycle: RangeCycle, resetDraft?: boolean) => void;
  onAction: (kind: string, work: () => Promise<void>) => Promise<void>;
}

function parseRangeRule(raw: string, invalidMessage: string): RangeRule {
  try {
    const rule = JSON.parse(raw) as RangeRule;
    if (!rule || typeof rule.name !== "string") throw new Error();
    if (isChainRule(rule)) {
      if (!["powershell_broad", "task_behavior"].includes(rule.profile)) throw new Error();
    } else if (!Array.isArray(rule.any) || !rule.any.length) {
      throw new Error();
    }
    return rule;
  } catch {
    throw new Error(invalidMessage);
  }
}

export function RangeCandidateCard({
  selected,
  chain,
  ready,
  active,
  pairLocked,
  baselineReady,
  busy,
  primaryCta,
  candidateText,
  setCandidateText,
  candidateNote,
  setCandidateNote,
  candidateDirty,
  setCandidateDirty,
  warnings,
  setWarnings,
  suggestionExplanation,
  setSuggestionExplanation,
  setNotice,
  adopt,
  onAction,
}: RangeCandidateCardProps) {
  const t = useTranslations("RangeLoop");

  let chainDraft: ChainRule | null = null;
  try {
    const draft = JSON.parse(candidateText) as RangeRule;
    if (isChainRule(draft)) chainDraft = draft;
  } catch {
    /* A draft is optional until the user reviews a candidate. */
  }

  const hasDraft = chain ? Boolean(chainDraft) : Boolean(candidateText.trim());
  const suggestIsPrimary = primaryCta === "candidate" && !hasDraft;
  const applyIsPrimary = primaryCta === "candidate" && hasDraft;
  const rerunIsPrimary = primaryCta === "rerun";

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("candidateTitle")}</CardTitle>
        <CardDescription>{t(chain ? "chain.candidateHelp" : "candidateHelp")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert className="border-input border-l-2 border-l-[var(--tone-blue)]">
          <AlertDescription>{t("managedDeployment")}</AlertDescription>
        </Alert>

        <Button
          type="button"
          variant={suggestIsPrimary ? "default" : "outline"}
          disabled={!!busy || active || !ready || pairLocked || !baselineReady}
          onClick={() =>
            void onAction("suggest", async () => {
              const suggestion = await rangeLoopApi.suggest(selected.id);
              setCandidateText(formatJson(suggestion.candidate_rule));
              setWarnings(asArray(suggestion.warnings));
              setSuggestionExplanation(suggestion.explanation ?? null);
              if (chain) {
                setCandidateNote((value) => value || suggestion.explanation?.summary || t("chain.defaultNote"));
              }
              setCandidateDirty(true);
            })
          }
        >
          {busy === "suggest" ? <Spinner /> : <FileDiffIcon />}
          {t("suggest")}
        </Button>

        <div className="grid gap-4 xl:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-sm font-medium">{t("baselineRule")}</h3>
            {isChainRule(selected.baseline_rule) ? (
              <ChainProfile rule={selected.baseline_rule} />
            ) : (
              <pre className="border-border bg-secondary max-h-80 [scrollbar-gutter:stable] overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                {formatJson(selected.baseline_rule)}
              </pre>
            )}
          </div>

          {chain ? (
            <fieldset className="space-y-2" disabled={!!busy || active || pairLocked || !baselineReady}>
              <legend className="text-sm font-medium">{t("chain.candidateRule")}</legend>
              <div className="space-y-2">
                {(["task_behavior"] as const).map((profile) => {
                  const isChosen = chainDraft?.profile === profile;
                  return (
                    <button
                      key={profile}
                      type="button"
                      aria-pressed={isChosen}
                      className={cn(
                        "border-border bg-card hover:bg-secondary w-full space-y-1.5 rounded-[6px] border p-3 text-left text-sm transition-colors duration-[120ms] focus-visible:ring-2 focus-visible:ring-[var(--accent-brand)] focus-visible:outline-none disabled:opacity-50",
                        isChosen && "border-input bg-secondary border-l-2 border-l-[var(--accent-brand)]",
                      )}
                      onClick={() => {
                        setCandidateText(
                          formatJson({
                            kind: "scheduled_task_chain",
                            name: t(`chain.profiles.${profile}.title`),
                            profile,
                          }),
                        );
                        setCandidateDirty(true);
                      }}
                    >
                      <span className="flex items-center gap-2 font-medium">
                        {isChosen ? (
                          <CheckCircle2Icon className="size-4 shrink-0 text-[var(--accent-brand)]" aria-hidden="true" />
                        ) : null}
                        {t(`chain.profiles.${profile}.title`)}
                      </span>
                      <span className="text-muted-foreground block text-xs leading-relaxed">
                        {t(`chain.profiles.${profile}.description`)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="range-candidate">{t("candidateRule")}</Label>
              <Textarea
                id="range-candidate"
                className="[scrollbar-gutter:stable] font-mono text-xs"
                rows={10}
                value={candidateText}
                disabled={!!busy || active || pairLocked}
                onChange={(event) => {
                  setCandidateText(event.target.value);
                  setCandidateDirty(true);
                }}
              />
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="range-note">{t("candidateNote")}</Label>
          <Textarea
            id="range-note"
            rows={2}
            maxLength={2000}
            value={candidateNote}
            disabled={!!busy || active || pairLocked}
            onChange={(event) => {
              setCandidateNote(event.target.value);
              setCandidateDirty(true);
            }}
          />
        </div>

        {warnings.length ? (
          <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-xs">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}

        {chain && suggestionExplanation ? (
          <EvidenceBoundaryPanel
            headingLevel={4}
            inference={{
              tone: "amber",
              title: tx(t, "explanationZoneTitle", "候補提案の根拠と限界"),
              badge: tx(t, "explanationZoneBadge", "提案推論"),
              rationale: suggestionExplanation.summary,
              children: (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {(["causes", "evidence", "improvements", "limitations"] as const).map((key) =>
                    suggestionExplanation[key]?.length ? (
                      <div key={key} className="space-y-1">
                        <h5 className="text-foreground text-xs font-semibold">{t(`chain.explanation.${key}`)}</h5>
                        <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-xs">
                          {suggestionExplanation[key].map((item) => (
                            <li key={item} className="[overflow-wrap:anywhere]">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null,
                  )}
                </div>
              ),
            }}
          />
        ) : null}

        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant={applyIsPrimary ? "default" : "outline"}
            disabled={
              !!busy ||
              active ||
              !ready ||
              pairLocked ||
              !baselineReady ||
              !candidateText.trim() ||
              !candidateNote.trim() ||
              !candidateDirty
            }
            onClick={() =>
              void onAction("candidate", async () => {
                const rule = parseRangeRule(candidateText, t("invalidRule"));
                adopt(
                  await rangeLoopApi.candidate(selected.id, {
                    expected_revision: selected.revision,
                    rule,
                    note: candidateNote.trim(),
                  }),
                  true,
                );
                setNotice(t("deploymentStarted"));
              })
            }
          >
            {busy === "candidate" ? <Spinner /> : <SaveIcon />}
            {t("applyCandidate")}
          </Button>

          <Button
            type="button"
            variant={rerunIsPrimary ? "default" : "outline"}
            disabled={
              !!busy ||
              active ||
              !ready ||
              pairLocked ||
              !selected.candidate_rule ||
              candidateDirty ||
              selected.status !== "candidate_ready"
            }
            onClick={() =>
              void onAction("rerun", async () => {
                adopt(await rangeLoopApi.rerun(selected.id, selected.revision));
                setNotice(t("rerunStarted"));
              })
            }
          >
            {busy === "rerun" ? <Spinner /> : <Repeat2Icon />}
            {t("rerun")}
          </Button>
        </div>

        {candidateDirty ? <p className="text-xs font-medium text-[var(--tone-amber)]">{t("dirty")}</p> : null}
        {chain && selected.baseline.evidence && !baselineReady ? (
          <p className="text-xs font-medium text-[var(--tone-amber)]">{t("chain.needComplete")}</p>
        ) : null}
        {pairLocked ? <p className="text-muted-foreground text-xs">{t("pairLocked")}</p> : null}
      </CardContent>
    </Card>
  );
}
