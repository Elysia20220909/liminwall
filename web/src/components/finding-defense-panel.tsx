"use client";

import * as React from "react";

import { ArrowUpRightIcon, RefreshCwIcon, ShieldCheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { DefenseStateBadge } from "@/components/defense-state-badge";
import { FindingDefenseExecutionPanel } from "@/components/finding-defense-execution-panel";
import { FindingDefenseReplayPanel } from "@/components/finding-defense-replay-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { HttpError } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import {
  type DefensePlanFields,
  type DetectionResult,
  type FindingDefense,
  type PreventionResult,
  purpleApi,
  type RuleFormat,
} from "@/lib/purple-api";

const EMPTY_PLAN: DefensePlanFields = {
  hypothesis: "",
  log_source: "",
  rule_format: "query",
  rule_text: "",
  remediation: "",
};

const EXAMPLE_EVENT_RULE = JSON.stringify(
  { version: 1, all: [{ field: "event.action", op: "eq", value: "access_denied" }] },
  null,
  2,
);

function planFields(data: FindingDefense): DefensePlanFields {
  if (!data.plan) return { ...EMPTY_PLAN };
  const { hypothesis, log_source, rule_format, rule_text, remediation } = data.plan;
  return { hypothesis, log_source, rule_format, rule_text, remediation };
}

function localNow() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function FindingDefensePanel({
  findingId,
  readOnly = false,
  onOpenRetest,
}: {
  findingId: string;
  readOnly?: boolean;
  onOpenRetest: () => void;
}) {
  const t = useTranslations("purple");
  const fieldId = React.useId();
  const [data, setData] = React.useState<FindingDefense | null>(null);
  const [draft, setDraft] = React.useState<DefensePlanFields>({ ...EMPTY_PLAN });
  const [error, setError] = React.useState("");
  const [conflictDraft, setConflictDraft] = React.useState<DefensePlanFields | null>(null);
  const [busy, setBusy] = React.useState<"load" | "plan" | "validation" | "replay" | "execution" | null>("load");
  const [detection, setDetection] = React.useState<DetectionResult>("not_tested");
  const [prevention, setPrevention] = React.useState<PreventionResult>("not_tested");
  const [observedAt, setObservedAt] = React.useState(localNow);
  const [evidence, setEvidence] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const requestSeq = React.useRef(0);

  const accept = React.useCallback((result: FindingDefense) => {
    setData(result);
    setDraft(planFields(result));
  }, []);

  const load = React.useCallback(async () => {
    const seq = ++requestSeq.current;
    setBusy("load");
    setError("");
    try {
      const result = await purpleApi.findingDefense(findingId);
      if (seq !== requestSeq.current) return false;
      accept(result);
      return true;
    } catch (e) {
      if (seq === requestSeq.current) setError((e as Error).message);
      return false;
    } finally {
      if (seq === requestSeq.current) setBusy(null);
    }
  }, [accept, findingId]);

  React.useEffect(() => {
    void load();
    return () => {
      requestSeq.current++;
    };
  }, [load]);

  const dirty = data !== null && JSON.stringify(draft) !== JSON.stringify(planFields(data));
  const latest = data?.validations?.[0];

  // Single primary CTA across the entire Defense tab based on current lifecycle phase.
  const planIsPrimary = Boolean(data && (!data.plan || dirty));
  const executionIsPrimary = Boolean(data?.plan && !dirty && data.state !== "current");

  const mutationError = async (e: unknown, keepDraft = false) => {
    if (e instanceof HttpError && e.status === 409) {
      if (keepDraft) setConflictDraft({ ...draft });
      if (await load()) setError(t("conflict"));
    } else {
      setError((e as Error).message);
    }
  };

  const savePlan = async () => {
    if (!data || busy || readOnly) return;
    setBusy("plan");
    setError("");
    try {
      accept(await purpleApi.savePlan(findingId, draft, data.plan?.revision ?? 0));
      setConflictDraft(null);
      toast.success(t("planSaved"));
    } catch (e) {
      await mutationError(e, true);
    } finally {
      setBusy(null);
    }
  };

  const recordValidation = async () => {
    if (!data?.plan || busy || dirty || readOnly) return;
    const date = new Date(observedAt);
    if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1970 || date.getTime() > Date.now() + 5 * 60000) {
      setError(t("invalidTime"));
      return;
    }
    setBusy("validation");
    setError("");
    try {
      accept(
        await purpleApi.recordValidation(findingId, {
          plan_revision: data.plan.revision,
          expected_evidence_version: data.evidence_version,
          expected_source_fingerprint: data.source_fingerprint,
          detection,
          prevention,
          evidence: evidence.trim(),
          observed_at: date.toISOString(),
          notes: notes.trim(),
        }),
      );
      setEvidence("");
      setNotes("");
      setDetection("not_tested");
      setPrevention("not_tested");
      setObservedAt(localNow());
      toast.success(t("validationSaved"));
    } catch (e) {
      await mutationError(e);
    } finally {
      setBusy(null);
    }
  };

  const planControlsDisabled = !!busy || readOnly;
  const validationControlsDisabled = !!busy || dirty;

  return (
    <div className="flex w-full flex-col gap-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <CardTitle className="flex items-center gap-2">
              <ShieldCheckIcon className="size-5 text-[var(--tone-violet)]" aria-hidden="true" />
              {t("title")}
            </CardTitle>
            <CardDescription>{t("panelDescription")}</CardDescription>
          </div>
          <Button variant="outline" size="sm" disabled={!!busy || dirty} onClick={() => void load()}>
            <RefreshCwIcon
              className={busy === "load" ? "animate-spin motion-reduce:animate-none" : undefined}
              aria-hidden="true"
            />
            {t("refresh")}
          </Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          {conflictDraft ? (
            <Alert className="border-l-2 border-l-[var(--tone-amber)]">
              <AlertDescription className="flex flex-wrap items-center gap-3">
                <span>{t("draftRetained")}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!!busy}
                  onClick={() => {
                    setDraft(conflictDraft);
                    setConflictDraft(null);
                  }}
                >
                  {t("restoreDraft")}
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          {!data && busy ? <Skeleton className="h-16 w-full" /> : null}
          {data ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <DefenseStateBadge state={data.state} />
                <Badge variant="secondary">{t("manualRecord")}</Badge>
                {data.plan ? (
                  <span className="text-muted-foreground font-mono text-xs tabular-nums">
                    {t("revision", { n: data.plan.revision })} · {t("evidenceVersion", { n: data.evidence_version })}
                  </span>
                ) : null}
              </div>
              <p className="text-muted-foreground text-sm">{t(`stateDescription.${data.state}`)}</p>
              {data.state === "current" && latest ? (
                <div className="flex flex-wrap gap-4 text-sm">
                  <span>
                    {t("detection")}: <strong>{t(`detectionResult.${latest.detection}`)}</strong>
                  </span>
                  <span>
                    {t("prevention")}: <strong>{t(`preventionResult.${latest.prevention}`)}</strong>
                  </span>
                </div>
              ) : null}
              {readOnly ? <p className="text-muted-foreground text-sm">{t("readOnly")}</p> : null}
            </>
          ) : null}
        </CardContent>
      </Card>

      {data ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t("planTitle")}</CardTitle>
              <CardDescription>{t("planDescription")}</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void savePlan();
                }}
              >
                <fieldset className="flex flex-col gap-4" disabled={planControlsDisabled}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-2">
                      <Label htmlFor={`${fieldId}-hypothesis`}>{t("hypothesis")}</Label>
                      <Textarea
                        id={`${fieldId}-hypothesis`}
                        required
                        maxLength={4000}
                        rows={3}
                        placeholder={t("hypothesisPlaceholder")}
                        value={draft.hypothesis}
                        onChange={(event) => setDraft({ ...draft, hypothesis: event.target.value })}
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor={`${fieldId}-source`}>{t("logSource")}</Label>
                      <Textarea
                        id={`${fieldId}-source`}
                        maxLength={2000}
                        rows={3}
                        placeholder={t("logSourcePlaceholder")}
                        value={draft.log_source}
                        onChange={(event) => setDraft({ ...draft, log_source: event.target.value })}
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 sm:max-w-xs">
                    <Label htmlFor={`${fieldId}-format`}>{t("ruleFormat")}</Label>
                    <Select
                      value={draft.rule_format}
                      disabled={planControlsDisabled}
                      onValueChange={(value) => setDraft({ ...draft, rule_format: value as RuleFormat })}
                    >
                      <SelectTrigger id={`${fieldId}-format`} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="event_filter">{t("replay.eventFilter")}</SelectItem>
                        <SelectItem value="query">{t("format.query")}</SelectItem>
                        <SelectItem value="sigma">Sigma</SelectItem>
                        <SelectItem value="other">{t("format.other")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor={`${fieldId}-rule`}>{t("ruleText")}</Label>
                    <Textarea
                      id={`${fieldId}-rule`}
                      className="min-h-32 font-mono text-xs"
                      rows={6}
                      maxLength={32000}
                      placeholder={t("rulePlaceholder")}
                      value={draft.rule_text}
                      onChange={(event) => setDraft({ ...draft, rule_text: event.target.value })}
                    />
                    <p className="text-muted-foreground text-xs">
                      {draft.rule_format === "event_filter" ? t("replay.ruleHelp") : t("draftOnly")}
                    </p>
                    {!readOnly ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!!draft.rule_text.trim()}
                          onClick={() =>
                            setDraft({ ...draft, rule_format: "event_filter", rule_text: EXAMPLE_EVENT_RULE })
                          }
                        >
                          {t("replay.fillRule")}
                        </Button>
                        <span className="text-muted-foreground text-xs">{t("replay.fillRuleHelp")}</span>
                      </div>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor={`${fieldId}-remediation`}>{t("remediation")}</Label>
                    <Textarea
                      id={`${fieldId}-remediation`}
                      rows={3}
                      maxLength={8000}
                      placeholder={t("remediationPlaceholder")}
                      value={draft.remediation}
                      onChange={(event) => setDraft({ ...draft, remediation: event.target.value })}
                    />
                  </div>
                  {!readOnly ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        type="submit"
                        variant={planIsPrimary ? "default" : "outline"}
                        disabled={!dirty || !draft.hypothesis.trim()}
                      >
                        {busy === "plan" ? <Spinner aria-hidden="true" /> : null}
                        {t("savePlan")}
                      </Button>
                      {dirty ? (
                        <>
                          <Button type="button" variant="ghost" onClick={() => setDraft(planFields(data))}>
                            {t("discard")}
                          </Button>
                          <span className="text-xs text-[var(--tone-amber)]">{t("unsaved")}</span>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </fieldset>
              </form>
            </CardContent>
          </Card>

          <FindingDefenseExecutionPanel
            findingId={findingId}
            data={data}
            dirty={dirty}
            readOnly={readOnly}
            parentBusy={busy !== null && busy !== "execution"}
            isPrimaryPhase={executionIsPrimary}
            onRefresh={load}
            onRunningChange={(running) => setBusy(running ? "execution" : null)}
          />

          <FindingDefenseReplayPanel
            findingId={findingId}
            data={data}
            dirty={dirty}
            readOnly={readOnly}
            parentBusy={busy !== null && busy !== "replay"}
            isPrimaryPhase={false}
            onRefresh={load}
            onRunningChange={(running) => setBusy(running ? "replay" : null)}
          />

          <Card>
            <CardHeader className="flex flex-row flex-wrap justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <CardTitle>{t("validationTitle")}</CardTitle>
                <CardDescription>{t("validationDescription")}</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={onOpenRetest}>
                {t("viewRetest")}
                <ArrowUpRightIcon aria-hidden="true" />
              </Button>
            </CardHeader>
            <CardContent>
              {!data.plan ? <p className="text-muted-foreground text-sm">{t("savePlanFirst")}</p> : null}
              {dirty ? <p className="mb-4 text-sm text-[var(--tone-amber)]">{t("saveChangesFirst")}</p> : null}
              {data.plan && !readOnly ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void recordValidation();
                  }}
                >
                  <fieldset className="flex flex-col gap-4" disabled={validationControlsDisabled}>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <div className="flex flex-col gap-2">
                        <Label htmlFor={`${fieldId}-detection`}>{t("detection")}</Label>
                        <Select
                          value={detection}
                          disabled={validationControlsDisabled}
                          onValueChange={(value) => setDetection(value as DetectionResult)}
                        >
                          <SelectTrigger id={`${fieldId}-detection`} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(["not_tested", "detected", "missed"] as const).map((value) => (
                              <SelectItem key={value} value={value}>
                                {t(`detectionResult.${value}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex flex-col gap-2">
                        <Label htmlFor={`${fieldId}-prevention`}>{t("prevention")}</Label>
                        <Select
                          value={prevention}
                          disabled={validationControlsDisabled}
                          onValueChange={(value) => setPrevention(value as PreventionResult)}
                        >
                          <SelectTrigger id={`${fieldId}-prevention`} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(["not_tested", "blocked", "not_blocked"] as const).map((value) => (
                              <SelectItem key={value} value={value}>
                                {t(`preventionResult.${value}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex flex-col gap-2">
                        <Label htmlFor={`${fieldId}-observed`}>{t("observedAt")}</Label>
                        <Input
                          id={`${fieldId}-observed`}
                          type="datetime-local"
                          required
                          className="tabular-nums"
                          value={observedAt}
                          onChange={(event) => setObservedAt(event.target.value)}
                        />
                      </div>
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor={`${fieldId}-evidence`}>{t("evidence")}</Label>
                      <Textarea
                        id={`${fieldId}-evidence`}
                        required
                        rows={5}
                        maxLength={32000}
                        placeholder={t("evidencePlaceholder")}
                        value={evidence}
                        onChange={(event) => setEvidence(event.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor={`${fieldId}-notes`}>{t("notes")}</Label>
                      <Textarea
                        id={`${fieldId}-notes`}
                        rows={2}
                        maxLength={4000}
                        value={notes}
                        onChange={(event) => setNotes(event.target.value)}
                      />
                    </div>
                    <p className="text-muted-foreground text-xs">{t("immutableNotice")}</p>
                    <Button
                      className="self-start"
                      type="submit"
                      variant="outline"
                      disabled={!evidence.trim() || (detection === "not_tested" && prevention === "not_tested")}
                    >
                      {busy === "validation" ? <Spinner aria-hidden="true" /> : null}
                      {t("recordValidation")}
                    </Button>
                  </fieldset>
                </form>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="tabular-nums">{t("historyTitle", { n: data.validations?.length ?? 0 })}</CardTitle>
              <CardDescription>{t("historyDescription")}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {!data.validations?.length ? (
                <p className="text-muted-foreground text-sm">{t("historyEmpty")}</p>
              ) : (
                <div className="divide-border border-border divide-y rounded-[8px] border">
                  {data.validations.map((item, index) => (
                    <div key={item.id} className="min-w-0 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">{t("manualRecord")}</Badge>
                        {index === 0 && data.state === "current" ? <DefenseStateBadge state="current" /> : null}
                        <span className="text-muted-foreground font-mono text-xs tabular-nums">
                          {t("revision", { n: item.plan_revision })} ·{" "}
                          {t("evidenceVersion", { n: item.evidence_version })}
                        </span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-4 text-sm">
                        <span>
                          {t("detection")}: <strong>{t(`detectionResult.${item.detection}`)}</strong>
                        </span>
                        <span>
                          {t("prevention")}: <strong>{t(`preventionResult.${item.prevention}`)}</strong>
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-2 font-mono text-xs tabular-nums">
                        {t("observedAt")}: {fmtDateTime(item.observed_at)} · {t("recordedAt")}:{" "}
                        {fmtDateTime(item.created_at)}
                      </p>
                      <pre className="border-border bg-secondary mt-3 max-h-64 overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                        {item.evidence}
                      </pre>
                      {item.notes ? (
                        <p className="text-muted-foreground mt-2 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap">
                          {item.notes}
                        </p>
                      ) : null}
                      {item.plan_snapshot ? (
                        <details className="mt-3 text-sm">
                          <summary className="text-muted-foreground hover:text-foreground cursor-pointer">
                            {t("snapshot")}
                          </summary>
                          <dl className="mt-3 grid gap-3">
                            <div>
                              <dt className="font-medium">{t("hypothesis")}</dt>
                              <dd className="text-muted-foreground [overflow-wrap:anywhere] whitespace-pre-wrap">
                                {item.plan_snapshot.hypothesis}
                              </dd>
                            </div>
                            <div>
                              <dt className="font-medium">{t("logSource")}</dt>
                              <dd className="text-muted-foreground [overflow-wrap:anywhere] whitespace-pre-wrap">
                                {item.plan_snapshot.log_source}
                              </dd>
                            </div>
                            <div>
                              <dt className="font-medium">
                                {t("ruleText")} · {item.plan_snapshot.rule_format}
                              </dt>
                              <dd className="mt-1">
                                <pre className="border-border bg-secondary max-h-64 overflow-auto rounded-[6px] border p-3 font-mono text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
                                  {item.plan_snapshot.rule_text || "—"}
                                </pre>
                              </dd>
                            </div>
                            <div>
                              <dt className="font-medium">{t("remediation")}</dt>
                              <dd className="text-muted-foreground [overflow-wrap:anywhere] whitespace-pre-wrap">
                                {item.plan_snapshot.remediation || "—"}
                              </dd>
                            </div>
                          </dl>
                        </details>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
