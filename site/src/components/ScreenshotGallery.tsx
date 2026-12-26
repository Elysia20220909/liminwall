"use client";

import Image from "next/image";
import { useId, useRef, useState } from "react";
import type { ScreenshotItem } from "@/data/types";

interface ScreenshotGalleryProps {
  tabListLabel: string;
  items: ScreenshotItem[];
}

export function ScreenshotGallery({ tabListLabel, items }: ScreenshotGalleryProps) {
  const baseId = useId();
  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const active = items[activeIndex] ?? items[0];

  function selectIndex(next: number) {
    const wrapped = (next + items.length) % items.length;
    setActiveIndex(wrapped);
    tabRefs.current[wrapped]?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectIndex(idx + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectIndex(idx - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      selectIndex(items.length - 1);
    }
  }

  return (
    <div data-testid="screenshot-gallery">
      <div role="tablist" aria-label={tabListLabel} className="mb-4 flex flex-wrap gap-1.5">
        {items.map((item, idx) => {
          const isSelected = idx === activeIndex;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${item.id}`}
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveIndex(idx)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`ui-transition-fast inline-flex cursor-pointer items-center gap-2 rounded-[6px] border px-3 py-1.5 text-[12.5px] font-medium ${
                isSelected
                  ? "border-[var(--accent)] bg-[var(--panel)] text-[var(--text)]"
                  : "border-[var(--edge)] bg-[var(--ground)] text-[var(--text-secondary)] hover:border-[var(--edge-strong)] hover:bg-[var(--panel)] hover:text-[var(--text)]"
              }`}
            >
              <span className="font-mono text-[10.5px] text-[var(--text-faint)] tabular">
                0{idx + 1}
              </span>
              <span>{item.tabLabel}</span>
            </button>
          );
        })}
      </div>

      <figure
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${active.id}`}
        className="m-0"
      >
        <div className="passe-partout">
          <div className="passe-partout-viewport">
            <div className="passe-partout-bar">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[var(--text)]">{active.routeLabel}</span>
                <span aria-hidden="true" className="text-[var(--text-faint)]">
                  ·
                </span>
                <span>{active.buildTag}</span>
              </div>
              <span className="tabular">
                {active.width}×{active.height} · {active.mockNote}
              </span>
            </div>
            <div className="relative aspect-[16/10] w-full bg-[var(--panel)]">
              <Image
                src={active.src}
                width={active.width}
                height={active.height}
                alt={active.alt}
                loading="eager"
                priority
                unoptimized
                className="block h-full w-full object-cover object-top"
              />
            </div>
          </div>
        </div>
        <figcaption className="mt-3 flex flex-col gap-1 px-1">
          <div className="text-[14px] font-semibold text-[var(--text)]">{active.title}</div>
          <p className="m-0 text-[13.5px] text-[var(--text-secondary)]">{active.caption}</p>
        </figcaption>
      </figure>
    </div>
  );
}
