"use client";

import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/status-badge";
import type { DefenseState, ReplayVerdict } from "@/lib/purple-api";

export function DefenseStateBadge({ state }: { state: DefenseState }) {
  const t = useTranslations("purple");
  return <StatusBadge domain="defenseState" value={state} label={t(`state.${state}`)} />;
}

export function DefenseReplayBadge({ verdict, stale = false }: { verdict: ReplayVerdict; stale?: boolean }) {
  const t = useTranslations("purple.replay");
  return (
    <StatusBadge
      domain="replayVerdict"
      value={stale ? "stale" : verdict}
      label={stale ? t("stale") : t(`verdict.${verdict}`)}
    />
  );
}
