"use client";

import { Lock, ShieldCheck } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { SiteDictionary } from "@/data/types";

interface PqcStackInstrumentProps {
  instruments: SiteDictionary["instruments"];
}

export function PqcStackInstrument({ instruments }: PqcStackInstrumentProps) {
  const baseId = useId();
  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const layers = instruments.pqcLayers;
  const active = layers[activeIndex] ?? layers[0];

  function selectIndex(next: number) {
    const wrapped = (next + layers.length) % layers.length;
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
      selectIndex(layers.length - 1);
    }
  }

  return (
    <div className="instrument-bench" data-testid="instrument-pqc">
      <div className="instrument-header">
        <span className="font-semibold text-[var(--text)]">{instruments.pqcHeaderCode}</span>
        <span className="tabular">{instruments.pqcHeaderIo}</span>
        <span className="hidden sm:inline">{instruments.pqcHeaderKeys}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div
          role="tablist"
          aria-label={instruments.pqcTabListLabel}
          className="flex flex-row gap-1 overflow-x-auto border-b border-[var(--edge)] bg-[var(--ground)] p-2 lg:col-span-4 lg:flex-col lg:overflow-x-visible lg:border-b-0 lg:border-r lg:p-3"
        >
          {layers.map((layer, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <button
                key={layer.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                id={`${baseId}-tab-${layer.id}`}
                aria-selected={isSelected}
                aria-controls={`${baseId}-panel`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveIndex(idx)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                className={`ui-transition-fast flex shrink-0 cursor-pointer items-center justify-between gap-2.5 rounded-[5px] border px-3 py-2.5 text-left lg:w-full ${
                  isSelected
                    ? "border-[var(--accent)] bg-[var(--panel)] text-[var(--text)]"
                    : "border-transparent bg-transparent text-[var(--text-secondary)] hover:border-[var(--edge)] hover:bg-[var(--panel)] hover:text-[var(--text)]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`font-mono text-[11px] font-semibold tabular ${
                      isSelected ? "text-[var(--accent)]" : "text-[var(--text-faint)]"
                    }`}
                  >
                    {layer.index}
                  </span>
                  <span className="whitespace-nowrap text-[13px] font-medium lg:whitespace-normal">
                    {layer.shortLabel.replace(/^\d+\s+/, "")}
                  </span>
                </div>
                <Lock
                  size={13}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className={`hidden shrink-0 lg:inline ${
                    isSelected ? "text-[var(--accent)]" : "text-[var(--text-faint)]"
                  }`}
                />
              </button>
            );
          })}
        </div>

        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${active.id}`}
          className="flex min-h-[340px] flex-col justify-between gap-5 bg-[var(--panel)] p-5 sm:p-6 lg:col-span-8"
        >
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--edge)] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] font-semibold text-[var(--accent)] tabular">
                  LAYER {active.index} / 06
                </span>
                <h3 className="m-0 text-[18px] font-semibold text-[var(--text)]">
                  {active.layerName}
                </h3>
              </div>
              <span className="ice-badge" style={{ ["--badge-color" as string]: "var(--accent)" }}>
                <span className="ice-pip" aria-hidden="true" />
                <span>RFC 0008</span>
              </span>
            </div>

            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] p-3.5">
                <div className="mb-1.5 font-mono text-[10.5px] font-semibold tracking-[0.04em] text-[var(--text-faint)] uppercase">
                  {instruments.pqcLabelClassical}
                </div>
                <div className="font-mono text-[12.5px] leading-[1.55] text-[var(--text-secondary)]">
                  {active.classical}
                </div>
              </div>
              <div className="rounded-[6px] border border-[var(--accent)] bg-[var(--raised)] p-3.5">
                <div className="mb-1.5 font-mono text-[10.5px] font-semibold tracking-[0.04em] text-[var(--accent)] uppercase">
                  {instruments.pqcLabelUpgrade}
                </div>
                <div className="font-mono text-[12.5px] font-semibold leading-[1.55] text-[var(--text)]">
                  {active.pqcUpgrade}
                </div>
              </div>
            </div>

            <dl className="m-0 grid grid-cols-1 gap-3.5 text-[13.5px]">
              <div>
                <dt className="mb-0.5 font-mono text-[11px] font-semibold text-[var(--text-faint)]">
                  {instruments.pqcLabelThreat}
                </dt>
                <dd className="m-0 text-[var(--text-secondary)]">{active.threatAddressed}</dd>
              </div>
              <div>
                <dt className="mb-0.5 font-mono text-[11px] font-semibold text-[var(--text-faint)]">
                  {instruments.pqcLabelCompat}
                </dt>
                <dd className="m-0 text-[var(--text-secondary)]">{active.compatibility}</dd>
              </div>
              <div>
                <dt className="mb-1 font-mono text-[11px] font-semibold text-[var(--text-faint)]">
                  {instruments.pqcLabelSources}
                </dt>
                <dd className="m-0 flex flex-wrap gap-1.5">
                  {active.sourcePaths.map((src) => (
                    <code
                      key={src}
                      className="break-token rounded-[4px] border border-[var(--edge)] bg-[var(--ground)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--text)]"
                    >
                      {src}
                    </code>
                  ))}
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex items-start gap-2 rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] px-3.5 py-2.5 text-[12px] text-[var(--text-secondary)]">
            <ShieldCheck
              size={15}
              strokeWidth={1.75}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-[var(--accent)]"
            />
            <div>
              <span className="mr-2 font-mono text-[11px] font-semibold text-[var(--text-faint)]">
                {instruments.pqcLabelVerification}:
              </span>
              <span className="font-mono text-[11.5px] text-[var(--text)]">
                {active.verificationNote}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
