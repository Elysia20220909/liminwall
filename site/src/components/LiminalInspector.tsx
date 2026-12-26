"use client";

import { Database, Shield } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { IceLevelId, SiteDictionary } from "@/data/types";

interface LiminalInspectorProps {
  instruments: SiteDictionary["instruments"];
}

const ICE_COLOR_VAR: Record<IceLevelId, string> = {
  white: "var(--ice-white)",
  blue: "var(--ice-blue)",
  red: "var(--ice-red)",
  black: "var(--ice-black)",
  absolute: "var(--ice-absolute)",
};

export function LiminalInspector({ instruments }: LiminalInspectorProps) {
  const baseId = useId();
  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const probes = instruments.liminalProbes;
  const active = probes[activeIndex] ?? probes[0];
  const levelColor = ICE_COLOR_VAR[active.defenderLevel];

  function selectIndex(next: number) {
    const wrapped = (next + probes.length) % probes.length;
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
      selectIndex(probes.length - 1);
    }
  }

  return (
    <div className="instrument-bench" data-testid="instrument-liminal">
      <div className="instrument-header">
        <span className="font-semibold text-[var(--text)]">{instruments.liminalHeaderCode}</span>
        <span className="tabular">{instruments.liminalHeaderIo}</span>
        <span className="hidden sm:inline">{instruments.liminalHeaderKeys}</span>
      </div>

      <div
        role="tablist"
        aria-label={instruments.liminalTabListLabel}
        className="grid grid-cols-1 border-b border-[var(--edge)] bg-[var(--ground)] sm:grid-cols-2 lg:grid-cols-4"
      >
        {probes.map((probe, idx) => {
          const isSelected = idx === activeIndex;
          return (
            <button
              key={probe.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${probe.id}`}
              data-testid={`liminal-tab-${probe.id}`}
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveIndex(idx)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`ui-transition-fast flex cursor-pointer flex-col items-start gap-1 border-b border-r border-t-2 border-b-[var(--edge)] border-r-[var(--edge)] px-3.5 py-2.5 text-left last:border-r-0 lg:border-b-0 ${
                isSelected
                  ? "border-t-[var(--accent)] bg-[var(--panel)] text-[var(--text)]"
                  : "border-t-transparent bg-transparent text-[var(--text-secondary)] hover:bg-[var(--panel)] hover:text-[var(--text)]"
              }`}
            >
              <span className="font-mono text-[10px] font-semibold tracking-[0.04em] text-[var(--accent)] tabular">
                PROBE 0{idx + 1} · {probe.method}
              </span>
              <span className="break-token font-mono text-[11.5px] font-medium leading-snug text-[var(--text)]">
                {probe.label}
              </span>
            </button>
          );
        })}
      </div>

      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        data-testid="liminal-panel"
        aria-labelledby={`${baseId}-tab-${active.id}`}
        className="grid grid-cols-1 bg-[var(--panel)] lg:grid-cols-[minmax(0,1fr)_32px_minmax(0,1fr)]"
      >
        {/* Left Zone: Attacker Surface */}
        <div className="flex min-w-0 flex-col gap-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--edge)] pb-2.5">
            <span className="font-mono text-[11px] font-semibold tracking-[0.04em] text-[var(--text)] uppercase">
              {instruments.liminalAttackerTitle}
            </span>
            <span className="font-mono text-[11px] font-semibold text-[var(--accent)] tabular">
              {active.attackerStatus}
            </span>
          </div>

          <p className="m-0 text-[13px] text-[var(--text-secondary)]">{active.scenario}</p>

          <div className="break-token rounded-[5px] border border-[var(--edge)] bg-[var(--raised)] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[var(--text)]">
            {active.method} {active.path}
          </div>

          <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
            <div className="rounded-[5px] border border-[var(--edge)] bg-[var(--ground)] px-2.5 py-2">
              <div className="text-[10px] text-[var(--text-faint)]">
                {instruments.liminalLabelStatus}
              </div>
              <div className="font-semibold text-[var(--text)] tabular">
                {active.attackerStatus}
              </div>
            </div>
            <div className="rounded-[5px] border border-[var(--edge)] bg-[var(--ground)] px-2.5 py-2">
              <div className="text-[10px] text-[var(--text-faint)]">
                {instruments.liminalLabelLatency}
              </div>
              <div className="font-semibold text-[var(--text)] tabular">
                {active.attackerLatency}
              </div>
            </div>
          </div>

          <div className="rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] p-3">
            <div className="mb-2 flex flex-col gap-0.5 border-b border-[var(--edge)] pb-2 font-mono text-[11px] text-[var(--text-secondary)]">
              {active.attackerHeaders.map((header) => (
                <div key={header} className="break-token">
                  {header}
                </div>
              ))}
            </div>
            <pre className="m-0 overflow-x-auto font-mono text-[11.5px] leading-[1.55] text-[var(--text)]">
              <code>{active.attackerBody}</code>
            </pre>
          </div>
        </div>

        {/* Center Zone: Physical Double-Rule Containment Threshold Wall */}
        <div className="flex items-center justify-center border-y border-[var(--edge-strong)] bg-[var(--raised)] py-2 lg:border-x lg:border-y-0 lg:py-4">
          <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-[var(--text-faint)] uppercase lg:[writing-mode:vertical-rl]">
            {instruments.liminalThresholdLabel}
          </span>
        </div>

        {/* Right Zone: Defender Telemetry */}
        <div className="flex min-w-0 flex-col gap-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--edge)] pb-2.5">
            <span className="font-mono text-[11px] font-semibold tracking-[0.04em] text-[var(--text)] uppercase">
              {instruments.liminalDefenderTitle}
            </span>
            <span className="ice-badge" style={{ ["--badge-color" as string]: levelColor }}>
              <span className="ice-pip" aria-hidden="true" />
              <span>{active.defenderLevelLabel}</span>
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-[6px] border border-[var(--edge-strong)] bg-[var(--raised)] px-3 py-2.5">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
              <Database
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
                className="text-[var(--accent)]"
              />
              <span>{instruments.liminalLabelDbRead}</span>
            </div>
            <span
              data-testid="liminal-db-read"
              className="font-mono text-[12px] font-semibold text-[var(--text)] tabular"
            >
              {active.realDbRead}
            </span>
          </div>

          <dl className="m-0 flex flex-col gap-2.5 text-[12.5px]">
            <div className="rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] p-3">
              <dt className="mb-1 flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[var(--text-faint)]">
                <Shield size={12} strokeWidth={1.75} aria-hidden="true" />
                <span>{instruments.liminalLabelAction}</span>
              </dt>
              <dd className="m-0 text-[var(--text)]">{active.defenderAction}</dd>
            </div>

            <div className="rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] p-3">
              <dt className="mb-1 font-mono text-[10.5px] font-semibold text-[var(--text-faint)]">
                {instruments.liminalLabelCanary}
              </dt>
              <dd className="break-token m-0 font-mono text-[11.5px] text-[var(--text)]">
                {active.canaryToken}
              </dd>
            </div>

            <div className="rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] p-3">
              <dt className="mb-1 font-mono text-[10.5px] font-semibold text-[var(--text-faint)]">
                {instruments.liminalLabelTarpit}
              </dt>
              <dd className="m-0 font-mono text-[11.5px] text-[var(--text-secondary)]">
                {active.tarpitState}
              </dd>
            </div>

            <div className="rounded-[6px] border border-[var(--edge-strong)] bg-[var(--ground)] p-3">
              <dt className="mb-1 font-mono text-[10.5px] font-semibold text-[var(--text-faint)]">
                {instruments.liminalLabelChain}
              </dt>
              <dd className="break-token m-0 font-mono text-[11.5px] font-semibold text-[var(--accent)] tabular">
                {active.chainRecord}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
