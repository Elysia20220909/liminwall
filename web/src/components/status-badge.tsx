"use client";

import { useTranslations } from "next-intl";

import { type StatusDomain, statusMeta, toneClasses, toneDot } from "@/lib/status";
import { cn } from "@/lib/utils";

export function StatusBadge({
  domain,
  value,
  label: labelProp,
  dot = false,
  className,
}: {
  domain: StatusDomain;
  value: string;
  label?: string;
  dot?: boolean;
  className?: string;
}) {
  const meta = statusMeta(domain, value);
  // Shared status labels live in the "status" message namespace; callers whose
  // translations live in a feature namespace can pass `label` explicitly.
  const t = useTranslations("status");
  const key = `${domain}.${value}`;
  const label = labelProp ?? (t.has(key) ? t(key) : value);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums",
        toneClasses[meta.tone],
        className,
      )}
    >
      {dot && <span aria-hidden="true" className={cn("size-1.5 shrink-0", toneDot[meta.tone])} />}
      {label}
    </span>
  );
}
