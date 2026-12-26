import type { ReactNode } from "react";

interface BlueprintSectionProps {
  id: string;
  index: string;
  title: string;
  rfcRef: string;
  invariant: string;
  children: ReactNode;
}

export function BlueprintSection({
  id,
  index,
  title,
  rfcRef,
  invariant,
  children,
}: BlueprintSectionProps) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className="bp-datum">
      <div className="bp-shell bp-ticks">
        <div className="bp-monograph">
          <div className="bp-rail">
            <div className="bp-rail-sticky">
              <div className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)] tabular">
                {index}
              </div>
              <h2
                id={headingId}
                className="m-0 text-[22px] font-semibold text-[var(--text)] sm:text-[24px]"
              >
                {title}
              </h2>
              <div className="flex flex-col gap-2 border-t border-[var(--edge)] pt-3">
                <div className="font-mono text-[11px] font-medium text-[var(--text-faint)] tabular">
                  {rfcRef}
                </div>
                <p className="m-0 font-mono text-[11px] leading-[1.6] text-[var(--text-secondary)]">
                  {invariant}
                </p>
              </div>
            </div>
          </div>
          <div className="bp-body">{children}</div>
        </div>
      </div>
    </section>
  );
}
