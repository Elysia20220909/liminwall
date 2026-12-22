"use client";

import { ArrowRight, ShieldAlert } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { SiteDictionary } from "@/data/types";

interface IceEscalationInstrumentProps {
  instruments: SiteDictionary["instruments"];
  compact?: boolean;
}

export function IceEscalationInstrument({
  instruments,
  compact = false,
}: IceEscalationInstrumentProps) {
  const baseId = useId();
  const [activeIndex, setActiveIndex] = useState(2);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const levels = instruments.iceLevels;
  const active = levels[activeIndex] ?? levels[0];

  function selectIndex(next: number) {
    const wrapped = (next + levels.length) % levels.length;
    setActiveIndex(wrapped);
    tabRefs.current[wrapped]?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      selectIndex(idx + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      selectIndex(idx - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      selectIndex(levels.length - 1);
    }
  }

  return (
    <div className="instrument-bench" data-testid="instrument-ice">
      <div className="instrument-header">
        <span className="font-semibold text-[var(--text)]">{instruments.iceHeaderCode}</span>
        <span className="tabular">{instruments.iceHeaderIo}</span>
        <span className="hidden sm:inline">{instruments.iceHeaderKeys}</span>
      </div>

      <div
        role="tablist"
        aria-label={instruments.iceTabListLabel}
        className="grid grid-cols-2 border-b border-[var(--edge)] bg-[var(--ground)] sm:grid-cols-5"
      >
        {levels.map((level, idx) => {
          const isSelected = idx === activeIndex;
          return (
            <button
              key={level.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${level.id}`}
              data-testid={`ice-tab-${level.id}`}
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveIndex(idx)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              style={{
                borderTopColor: isSelected ? level.colorVar : "transparent",
              }}
              className={`ui-transition-fast flex cursor-pointer flex-col items-start gap-1 border-b border-r border-t-2 border-b-[var(--edge)] border-r-[var(--edge)] px-3 py-2.5 text-left last:border-r-0 sm:border-b-0 ${
                isSelected
                  ? "bg-[var(--panel)] text-[var(--text)]"
                  : "bg-transparent text-[var(--text-secondary)] hover:bg-[var(--panel)] hover:text-[var(--text)]"
              }`}
            >
              <div className="flex w-full items-center justify-between gap-1.5">
                <span className="font-mono text-[10px] font-semibold text-[var(--text-faint)] tabular">
                  {level.levelNumber}
                </span>
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0"
                  style={{ backgroundColor: level.colorVar }}
                />
              </div>
              <span className="font-mono text-[11px] font-semibold leading-tight tracking-[0.02em]">
                {level.code}
              </span>
            </button>
          );
        })}
      </div>

      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        data-testid="ice-panel"
        aria-labelledby={`${baseId}-tab-${active.id}`}
        style={{ borderLeftColor: active.colorVar }}
        className={`flex flex-col justify-between gap-4 border-l-2 bg-[var(--panel)] p-4 sm:p-5 ${
          compact ? "min-h-[392px]" : "min-h-[360px]"
        }`}
      >
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--edge)] pb-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className="ice-badge"
                data-testid="ice-active-badge"
                style={{ ["--badge-color" as string]: active.colorVar }}
              >
                <span className="ice-pip" aria-hidden="true" />
                <span>
                  {active.levelNumber} · {active.code}
                </span>
              </span>
              <h3 className="m-0 text-[16px] font-semibold text-[var(--text)] sm:text-[17px]">
                {active.name}
              </h3>
            </div>
            <div
              data-testid="ice-ai-override"
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--edge-strong)] bg-[var(--raised)] px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[var(--text)]"
            >
              <ShieldAlert
                size={12}
                strokeWidth={2}
                aria-hidden="true"
                className="shrink-0 text-[var(--ice-red)]"
              />
              <span>AI_OVERRIDE: {active.aiOverride}</span>
            </div>
          </div>

          <p className="m-0 mb-4 text-[13.5px] text-[var(--text-secondary)]">{active.summary}</p>

          <dl className="m-0 mb-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] p-3">
              <dt className="mb-1 font-mono text-[10.5px] font-semibold text-[var(--text-faint)]">
                {instruments.iceLabelTrigger}
              </dt>
              <dd className="m-0 text-[12.5px] leading-[1.55] text-[var(--text)]">
                {active.trigger}
              </dd>
            </div>
            <div className="rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] p-3">
              <dt className="mb-1 font-mono text-[10.5px] font-semibold text-[var(--text-faint)]">
                {instruments.iceLabelHttp}
              </dt>
              <dd className="m-0 text-[12.5px] leading-[1.55] text-[var(--text)]">
                {active.httpBehavior}
              </dd>
            </div>
            <div className="rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] p-3">
              <dt className="mb-1 font-mono text-[10.5px] font-semibold text-[var(--text-faint)]">
                {instruments.iceLabelPersistence}
              </dt>
              <dd className="m-0 text-[12.5px] leading-[1.55] text-[var(--text)]">
                {active.persistence}
              </dd>
            </div>
            <div className="rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] p-3">
              <dt className="mb-1 font-mono text-[10.5px] font-semibold text-[var(--text-faint)]">
                {instruments.iceLabelRecovery}
              </dt>
              <dd className="m-0 font-mono text-[12px] leading-[1.55] text-[var(--text)]">
                {active.recoveryGate}
              </dd>
            </div>
          </dl>

          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10.5px] font-semibold text-[var(--text-faint)]">
              {instruments.iceLabelPackages}:
            </span>
            {active.enforcedPackages.map((pkg) => (
              <code
                key={pkg}
                className="break-token rounded-[4px] border border-[var(--edge)] bg-[var(--raised)] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]"
              >
                {pkg}
              </code>
            ))}
          </div>
        </div>

        <div className="rounded-[6px] border border-[var(--edge-strong)] bg-[var(--ground)] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
            <span className="font-semibold text-[var(--text-faint)]">
              {instruments.iceLabelChain}
            </span>
            <span className="font-semibold text-[var(--accent)]">{active.eventType}</span>
          </div>
          <div
            data-testid="ice-hash-chain"
            className="flex flex-col gap-1.5 font-mono text-[11px] tabular sm:flex-row sm:items-center"
          >
            <code className="break-all text-[var(--text-secondary)]">
              prev:{active.prevHash.slice(0, 24)}…
            </code>
            <ArrowRight
              size={12}
              strokeWidth={1.75}
              aria-hidden="true"
              className="hidden shrink-0 text-[var(--text-faint)] sm:inline"
            />
            <code className="break-all font-semibold text-[var(--text)]">
              hash:{active.eventHash.slice(0, 24)}…
            </code>
          </div>
          <div className="mt-2.5 grid grid-cols-5 gap-1.5" aria-hidden="true">
            {levels.map((lvl, idx) => (
              <div
                key={lvl.id}
                className="h-1 rounded-[1px]"
                style={{
                  backgroundColor: idx <= activeIndex ? active.colorVar : "var(--edge)",
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
