"use client";

import * as React from "react";

import Link from "next/link";

import { PlayIcon, RefreshCwIcon, SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { formatJson, isLoopRuleWithAny } from "@/components/closed-loop/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { type FindingDefense, purpleApi } from "@/lib/purple-api";
import type { DefenseFileConfig, SecuritySource } from "@/lib/security-api";
import type { Finding } from "@/lib/types";

export interface LivePrepareCardProps {
  createOpen: boolean;
  setCreateOpen: React.Dispatch<React.SetStateAction<boolean>>;
  disabled: boolean;
  busy: string | null;
  isPrimaryCta: boolean;
  scenario: string;
  setScenario: (value: string) => void;
  findingQuery: string;
  setFindingQuery: (value: string) => void;
  findings: Finding[];
  setFindings: (items: Finding[]) => void;
  findingId: string;
  setFindingId: (value: string) => void;
  finding: Finding | null;
  defense: FindingDefense | null;
  setDefense: (value: FindingDefense | null) => void;
  sourceKind: "file" | "splunk";
  setSourceKind: (value: "file" | "splunk") => void;
  sourceId: string;
  setSourceId: (value: string) => void;
  readySources: SecuritySource[];
  sourceReady: boolean;
  fileConfig: DefenseFileConfig;
  setFileConfig: React.Dispatch<React.SetStateAction<DefenseFileConfig>>;
  logTarget: string;
  setLogTarget: (value: string) => void;
  logPath: string;
  setLogPath: (value: string) => void;
  baselineText: string;
  setBaselineText: (value: string) => void;
  notes: string;
  setNotes: (value: string) => void;
  scopeConfirmed: boolean;
  setScopeConfirmed: (value: boolean) => void;
  onAction: (kind: string, work: () => Promise<void>) => Promise<void>;
  onCreate: () => Promise<void>;
}

export function LivePrepareCard({
  createOpen,
  setCreateOpen,
  disabled,
  busy,
  isPrimaryCta,
  scenario,
  setScenario,
  findingQuery,
  setFindingQuery,
  findings,
  setFindings,
  findingId,
  setFindingId,
  finding,
  defense,
  setDefense,
  sourceKind,
  setSourceKind,
  sourceId,
  setSourceId,
  readySources,
  sourceReady,
  fileConfig,
  setFileConfig,
  logTarget,
  setLogTarget,
  logPath,
  setLogPath,
  baselineText,
  setBaselineText,
  notes,
  setNotes,
  scopeConfirmed,
  setScopeConfirmed,
  onAction,
  onCreate,
}: LivePrepareCardProps) {
  const t = useTranslations("LiveLoop");
  const tu = useTranslations("purple.upload");

  const findingOptions = React.useMemo(() => {
    if (!finding || findings.some((item) => (item.finding_id ?? item.id) === (finding.finding_id ?? finding.id))) {
      return findings;
    }
    return [finding, ...findings];
  }, [finding, findings]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <CardTitle>{t("prepare")}</CardTitle>
          <CardDescription>{t("prepareHelp")}</CardDescription>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => setCreateOpen((value) => !value)}>
          {t(createOpen ? "collapse" : "newCycle")}
        </Button>
      </CardHeader>

      {createOpen ? (
        <CardContent>
          <fieldset disabled={disabled} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="live-scenario">{t("scenario")}</Label>
              <Input
                id="live-scenario"
                value={scenario}
                onChange={(event) => setScenario(event.target.value)}
                maxLength={200}
              />
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  className="w-full sm:w-80"
                  aria-label={t("findingSearch")}
                  placeholder={t("findingSearch")}
                  value={findingQuery}
                  onChange={(event) => setFindingQuery(event.target.value)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void onAction("find", async () => {
                      const result = await api.findingsPage({ page: 1, pageSize: 50, query: findingQuery });
                      setFindings(result.items ?? []);
                    })
                  }
                >
                  <SearchIcon />
                  {t("search")}
                </Button>
                <Button size="sm" variant="ghost" asChild>
                  <Link href="/function/findings/">{t("allFindings")}</Link>
                </Button>
              </div>

              <div className="space-y-2">
                <Label htmlFor="live-finding">{t("finding")}</Label>
                <Select value={findingId || undefined} onValueChange={setFindingId} disabled={disabled}>
                  <SelectTrigger id="live-finding" className="w-full">
                    <SelectValue placeholder={t("chooseFinding")} />
                  </SelectTrigger>
                  <SelectContent>
                    {findingOptions.map((item) => {
                      const idValue = item.finding_id ?? item.id;
                      return (
                        <SelectItem key={item.id} value={idValue} disabled={item.inherited}>
                          <span className="truncate">{item.name || item.vulnclass}</span>
                          <span className="text-muted-foreground ml-1.5 font-mono text-xs tabular-nums">
                            #{idValue}
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {finding && defense ? (
              <div className="border-border bg-secondary space-y-2.5 rounded-[6px] border p-3.5">
                <p className="text-foreground text-sm font-medium [overflow-wrap:anywhere]">
                  {(finding.name ?? "") || finding.vulnclass}
                </p>
                {finding.summary ? (
                  <p className="text-muted-foreground text-xs leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                    {finding.summary}
                  </p>
                ) : null}
                <p className="text-xs [overflow-wrap:anywhere]">
                  {t("targets")}: {(finding.assets ?? []).map((asset) => asset.label).join(", ") || t("unknown")}
                </p>
                {defense.plan ? (
                  <div className="space-y-1">
                    <p className="font-mono text-xs tabular-nums">
                      {t("versions", { plan: defense.plan.revision, evidence: defense.evidence_version })}
                    </p>
                    <code className="text-muted-foreground block font-mono text-[11px] [overflow-wrap:anywhere] tabular-nums">
                      {defense.source_fingerprint}
                    </code>
                  </div>
                ) : (
                  <Alert className="border-input border-l-2 border-l-[var(--tone-amber)]">
                    <AlertDescription>{t("planRequired")}</AlertDescription>
                  </Alert>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/function/findings/detail/?id=${encodeURIComponent(findingId)}&tab=defense`}>
                      {t("openPlan")}
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void onAction("plan", async () => {
                        const latest = await purpleApi.findingDefense(findingId);
                        setDefense(latest);
                        setScopeConfirmed(false);
                        if (latest.plan?.rule_format === "event_filter") {
                          try {
                            const parsed: unknown = JSON.parse(latest.plan.rule_text);
                            if (isLoopRuleWithAny(parsed)) setBaselineText(formatJson(parsed));
                          } catch {
                            /* Keep the user's rule draft. */
                          }
                        }
                      })
                    }
                  >
                    <RefreshCwIcon />
                    {t("refreshPlan")}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="live-source-kind">{t("source")}</Label>
                <Select
                  value={sourceKind}
                  onValueChange={(value) => setSourceKind(value as "file" | "splunk")}
                  disabled={disabled}
                >
                  <SelectTrigger id="live-source-kind" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="file">{t("file")}</SelectItem>
                    <SelectItem value="splunk">Splunk</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {sourceKind === "splunk" ? (
                <div className="space-y-2">
                  <Label htmlFor="live-source">{t("sourceConnection")}</Label>
                  <Select value={sourceId || undefined} onValueChange={setSourceId} disabled={disabled}>
                    <SelectTrigger id="live-source" className="w-full">
                      <SelectValue placeholder={t("chooseSource")} />
                    </SelectTrigger>
                    <SelectContent>
                      {readySources.map((source) => (
                        <SelectItem key={source.id} value={source.id}>
                          <span>{source.name}</span>
                          <span className="text-muted-foreground ml-1.5 font-mono text-xs tabular-nums">
                            r{source.revision}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Link href="/function/purple/sources/" className="inline-block text-xs underline underline-offset-4">
                    {t("manageSources")}
                  </Link>
                  {!readySources.length ? <p className="text-muted-foreground text-xs">{t("noSources")}</p> : null}
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="live-file-label">{t("fileLabel")}</Label>
                  <Input
                    id="live-file-label"
                    value={fileConfig.label}
                    onChange={(event) => setFileConfig((value) => ({ ...value, label: event.target.value }))}
                    maxLength={120}
                  />
                </div>
              )}
            </div>

            {sourceKind === "file" ? (
              <details className="border-border border-t pt-3">
                <summary className="cursor-pointer text-sm font-medium">{t("fileMapping")}</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {(["timestamp_field", "correlation_field", "action_field", "event_id_field"] as const).map((key) => (
                    <div key={key} className="space-y-1.5">
                      <Label htmlFor={`live-${key}`}>{tu(key)}</Label>
                      <Input
                        id={`live-${key}`}
                        className="font-mono text-xs"
                        value={fileConfig[key]}
                        onChange={(event) => setFileConfig((value) => ({ ...value, [key]: event.target.value }))}
                        maxLength={128}
                      />
                    </div>
                  ))}
                </div>
              </details>
            ) : null}

            <details className="border-border border-t pt-3">
              <summary className="cursor-pointer text-sm font-medium">{t("logScope")}</summary>
              <p className="text-muted-foreground mt-2 text-xs leading-relaxed">{t("logScopeHelp")}</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="live-log-target">{t("logTarget")}</Label>
                  <Input
                    id="live-log-target"
                    value={logTarget}
                    onChange={(event) => setLogTarget(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="live-log-path">{t("logPath")}</Label>
                  <Input
                    id="live-log-path"
                    className="font-mono text-xs"
                    value={logPath}
                    onChange={(event) => setLogPath(event.target.value)}
                  />
                </div>
              </div>
            </details>

            <div className="space-y-2">
              <Label htmlFor="live-baseline-rule">{t("baselineRule")}</Label>
              <Textarea
                id="live-baseline-rule"
                value={baselineText}
                onChange={(event) => setBaselineText(event.target.value)}
                rows={7}
                className="[scrollbar-gutter:stable] font-mono text-xs"
                placeholder={t("rulePlaceholder")}
              />
              <p className="text-muted-foreground text-xs leading-relaxed">{t("ruleHelp")}</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="live-notes">{t("notes")}</Label>
              <Textarea
                id="live-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows={2}
                maxLength={4000}
              />
            </div>

            <div className="flex items-start gap-2">
              <Checkbox
                id="live-scope-confirmed"
                checked={scopeConfirmed}
                onCheckedChange={(value) => setScopeConfirmed(value === true)}
              />
              <Label htmlFor="live-scope-confirmed" className="text-sm leading-relaxed">
                {t("scopeConfirmed")}
              </Label>
            </div>

            <div className="space-y-2">
              <Button
                type="button"
                variant={isPrimaryCta ? "default" : "outline"}
                disabled={
                  !scenario.trim() ||
                  !finding ||
                  !defense?.plan ||
                  !sourceReady ||
                  !baselineText.trim() ||
                  !scopeConfirmed ||
                  finding.inherited
                }
                onClick={() => void onCreate()}
              >
                {busy === "create" ? <Spinner /> : <PlayIcon />}
                {t("startBaseline")}
              </Button>
              <p className="text-muted-foreground text-xs leading-relaxed">{t("llmDisclosure")}</p>
            </div>
          </fieldset>
        </CardContent>
      ) : null}
    </Card>
  );
}
