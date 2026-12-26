"use client";

import type * as React from "react";

import { PlayIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { ToneTag, tx } from "@/components/closed-loop/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import type { RangeScenario } from "@/lib/closedloop-range-api";
import { cn } from "@/lib/utils";

export interface RangePrepareCardProps {
  createOpen: boolean;
  setCreateOpen: React.Dispatch<React.SetStateAction<boolean>>;
  disabled: boolean;
  busy: string | null;
  isPrimaryCta: boolean;
  name: string;
  setName: (value: string) => void;
  scenarios: RangeScenario[];
  scenarioIDs: string[];
  onToggleScenario: (scenarioId: string, checked: boolean) => void;
  onCreate: () => Promise<void>;
}

export function RangePrepareCard({
  createOpen,
  setCreateOpen,
  disabled,
  busy,
  isPrimaryCta,
  name,
  setName,
  scenarios,
  scenarioIDs,
  onToggleScenario,
  onCreate,
}: RangePrepareCardProps) {
  const t = useTranslations("RangeLoop");

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <CardTitle>{t("prepare")}</CardTitle>
          <CardDescription>{t("prepareHelp")}</CardDescription>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => setCreateOpen((value) => !value)}>
          {createOpen ? tx(t, "collapse", "折りたたむ") : tx(t, "newCycle", "新しい演習を準備")}
        </Button>
      </CardHeader>

      {createOpen ? (
        <CardContent>
          <fieldset disabled={disabled} className="space-y-4">
            <div className="max-w-xl space-y-2">
              <Label htmlFor="range-name">{t("cycleName")}</Label>
              <Input id="range-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} />
            </div>

            <div className="grid gap-3 lg:grid-cols-3">
              {scenarios.map((scenario) => {
                const checked = scenarioIDs.includes(scenario.id);
                return (
                  <div
                    key={scenario.id}
                    className={cn(
                      "border-border bg-card space-y-2 rounded-[6px] border p-3.5 transition-colors duration-[120ms]",
                      checked && "border-input bg-secondary border-l-2 border-l-[var(--accent-brand)]",
                    )}
                  >
                    <div className="flex items-start gap-2">
                      <Checkbox
                        id={`range-scenario-${scenario.id}`}
                        checked={checked}
                        onCheckedChange={(value) => onToggleScenario(scenario.id, value === true)}
                      />
                      <Label
                        htmlFor={`range-scenario-${scenario.id}`}
                        className="leading-snug font-medium [overflow-wrap:anywhere]"
                      >
                        {scenario.name}
                      </Label>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="font-mono tabular-nums">
                        {scenario.technique}
                      </Badge>
                      {scenario.id === "ps_task_chain" ? <ToneTag tone="blue" label={t("chain.recommended")} /> : null}
                    </div>
                    <p className="text-muted-foreground text-xs leading-relaxed [overflow-wrap:anywhere]">
                      {scenario.description}
                    </p>
                  </div>
                );
              })}
            </div>

            {!scenarios.length ? <p className="text-muted-foreground text-sm">{t("noScenarios")}</p> : null}

            {scenarioIDs.includes("ps_task_chain") ? (
              <Alert className="border-input border-l-2 border-l-[var(--tone-blue)]">
                <AlertDescription>{t("chain.packHelp")}</AlertDescription>
              </Alert>
            ) : null}

            <div className="space-y-2">
              <Button
                type="button"
                variant={isPrimaryCta ? "default" : "outline"}
                disabled={
                  !name.trim() ||
                  !scenarioIDs.length ||
                  !scenarioIDs.every((id) => scenarios.some((scenario) => scenario.id === id))
                }
                onClick={() => void onCreate()}
              >
                {busy === "create" ? <Spinner /> : <PlayIcon />}
                {t("startBaseline")}
              </Button>
              <p className="text-muted-foreground text-xs leading-relaxed">{t("baselineDeployment")}</p>
            </div>
          </fieldset>
        </CardContent>
      ) : null}
    </Card>
  );
}
