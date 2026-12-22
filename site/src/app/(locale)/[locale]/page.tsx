import { ArrowRight, CheckCircle2, Info, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BlueprintSection } from "@/components/BlueprintSection";
import { CopyCommand } from "@/components/CopyCommand";
import { IceEscalationInstrument } from "@/components/IceEscalationInstrument";
import { LiminalInspector } from "@/components/LiminalInspector";
import { PqcStackInstrument } from "@/components/PqcStackInstrument";
import { ScreenshotGallery } from "@/components/ScreenshotGallery";
import { getDictionary } from "@/data";
import { isLocale, LOCALES, localePath, pageAlternates } from "@/lib/i18n";

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dict = getDictionary(locale);
  return {
    title: dict.meta.homeTitle,
    description: dict.meta.homeDescription,
    alternates: pageAlternates(locale, ""),
  };
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const h = dict.home;

  return (
    <div>
      {/* Hero Band: Asymmetric 12-col Monograph Lead + Live ICE 5-Stage Instrument */}
      <section className="bp-datum">
        <div className="bp-shell bp-ticks">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="flex flex-col justify-between gap-6 border-b border-[var(--edge)] px-5 py-10 sm:px-7 lg:col-span-5 lg:border-b-0 lg:border-r lg:px-7 lg:py-12">
              <div>
                <div className="mb-5 inline-flex max-w-full items-center gap-2 rounded-[4px] border border-[var(--edge-strong)] bg-[var(--panel)] px-2.5 py-1 font-mono text-[10.5px] font-medium text-[var(--text-secondary)]">
                  <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 bg-[var(--accent)]" />
                  <span>{h.statusBar}</span>
                </div>

                <h1 className="m-0 mb-5 text-[26px] font-semibold text-[var(--text)] sm:text-[38px] lg:text-[40px]">
                  {h.heroTitleParts.map((part, idx) => (
                    <span key={part} className="block">
                      {part}
                      {idx < h.heroTitleParts.length - 1 ? <wbr /> : null}
                    </span>
                  ))}
                </h1>

                <p className="m-0 mb-7 max-w-[54ch] text-[15px] text-[var(--text-secondary)]">
                  {h.heroLead}
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <Link href={localePath(locale, "quickstart")} className="btn-primary">
                    <span>{h.heroPrimaryCta}</span>
                    <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                  <Link href={localePath(locale, "rfcs")} className="btn-secondary">
                    <span>{h.heroSecondaryCta}</span>
                  </Link>
                </div>
              </div>

              <div className="border-t border-[var(--edge)] pt-5">
                <CopyCommand
                  label={h.heroCommandLabel}
                  command={h.heroCommand}
                  copyLabel={dict.chrome.copy}
                  copiedLabel={dict.chrome.copied}
                />
                <p className="m-0 mt-2 font-mono text-[11.5px] leading-[1.55] text-[var(--text-faint)]">
                  {h.heroCommandNote}
                </p>
              </div>
            </div>

            <div className="min-w-0 bg-[var(--ground)] px-5 py-8 sm:px-7 lg:col-span-7 lg:px-7 lg:py-10">
              <IceEscalationInstrument instruments={dict.instruments} compact />
            </div>
          </div>
        </div>
      </section>

      {/* Section 01: Defense-Only Default vs Opt-In Full Build Boundary */}
      <BlueprintSection
        id="boundary"
        index={h.sec01Index}
        title={h.sec01Title}
        rfcRef={h.sec01Rfc}
        invariant={h.sec01Invariant}
      >
        <p className="m-0 mb-6 max-w-[68ch] text-[15px] text-[var(--text-secondary)]">
          {h.sec01Lead}
        </p>

        <div className="mb-5 overflow-x-auto rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)]">
          <table className="w-full min-w-[600px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--edge)] bg-[var(--raised)] font-mono text-[11px] text-[var(--text-faint)]">
                <th className="px-4 py-3 font-semibold">{h.boundaryColCapability}</th>
                <th className="px-4 py-3 font-semibold">{h.boundaryColDefault}</th>
                <th className="px-4 py-3 font-semibold">{h.boundaryColFull}</th>
                <th className="px-4 py-3 font-semibold">{h.boundaryColRfc}</th>
              </tr>
            </thead>
            <tbody>
              {h.boundaryRows.map((row) => {
                const isStripped = row.rfc.includes("0003");
                return (
                  <tr
                    key={row.capability}
                    className="border-b border-[var(--edge)] align-top last:border-b-0"
                  >
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-[var(--text)]">{row.capability}</div>
                      <div className="mt-0.5 text-[12px] text-[var(--text-faint)]">{row.notes}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      {isStripped ? (
                        <span
                          className="ice-badge"
                          style={{ ["--badge-color" as string]: "var(--ice-red)" }}
                        >
                          <span className="ice-pip" aria-hidden="true" />
                          <span>{row.defaultBuild}</span>
                        </span>
                      ) : (
                        <span className="font-medium text-[var(--text)]">{row.defaultBuild}</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-[var(--text-secondary)]">{row.fullBuild}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-[11.5px] font-semibold text-[var(--accent)] tabular">
                      {row.rfc}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="rounded-[8px] border border-[var(--edge-strong)] border-l-2 border-l-[var(--accent)] bg-[var(--panel)] p-4 sm:p-5">
          <div className="mb-1.5 flex items-center gap-2 font-mono text-[11.5px] font-semibold text-[var(--accent)]">
            <ShieldCheck size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{h.boundaryCalloutTitle}</span>
          </div>
          <p className="m-0 text-[13.5px] text-[var(--text-secondary)]">{h.boundaryCalloutBody}</p>
        </div>
      </BlueprintSection>

      {/* Section 02: Liminwall ICE + Liminal Space Containment Inspector */}
      <BlueprintSection
        id="ice"
        index={h.sec02Index}
        title={h.sec02Title}
        rfcRef={h.sec02Rfc}
        invariant={h.sec02Invariant}
      >
        <p className="m-0 mb-6 max-w-[68ch] text-[15px] text-[var(--text-secondary)]">
          {h.sec02Lead}
        </p>

        <div className="mb-7">
          <LiminalInspector instruments={dict.instruments} />
        </div>

        <div className="rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)]">
          <div className="border-b border-[var(--edge)] bg-[var(--raised)] px-4 py-2.5 font-mono text-[11px] font-semibold tracking-[0.04em] text-[var(--text)]">
            {h.icePrinciplesTitle}
          </div>
          <ol className="m-0 list-none divide-y divide-[var(--edge)] p-0">
            {h.icePrinciples.map((p, idx) => (
              <li
                key={p.name}
                className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-12 sm:items-baseline sm:gap-4"
              >
                <div className="flex items-baseline gap-2.5 sm:col-span-4">
                  <span className="font-mono text-[11px] font-semibold text-[var(--accent)] tabular">
                    0{idx + 1}
                  </span>
                  <span className="font-mono text-[12.5px] font-semibold text-[var(--text)]">
                    {p.name}
                  </span>
                </div>
                <div className="text-[13.5px] text-[var(--text-secondary)] sm:col-span-8">
                  {p.detail}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </BlueprintSection>

      {/* Section 03: AegisLoop Closed-Loop Verification & 2026-10-11 Evidence */}
      <BlueprintSection
        id="aegisloop"
        index={h.sec03Index}
        title={h.sec03Title}
        rfcRef={h.sec03Rfc}
        invariant={h.sec03Invariant}
      >
        <p className="m-0 mb-6 max-w-[68ch] text-[15px] text-[var(--text-secondary)]">
          {h.sec03Lead}
        </p>

        <div className="mb-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {h.aegisSteps.map((step) => (
            <div
              key={step.step}
              className="flex flex-col gap-2 rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-4"
            >
              <div className="font-mono text-[11px] font-semibold text-[var(--accent)] tabular">
                STEP {step.step}
              </div>
              <h3 className="m-0 text-[15px] font-semibold text-[var(--text)]">{step.title}</h3>
              <p className="m-0 text-[13px] leading-[1.6] text-[var(--text-secondary)]">
                {step.detail}
              </p>
            </div>
          ))}
        </div>

        <div className="overflow-hidden rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)]">
          <div className="border-b border-[var(--edge)] bg-[var(--raised)] px-4 py-2.5 font-mono text-[11px] font-semibold text-[var(--text)]">
            {h.evidenceCardTag}
          </div>
          <div className="p-5">
            <h3 className="m-0 mb-4 text-[17px] font-semibold text-[var(--text)]">
              {h.evidenceCardTitle}
            </h3>
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {h.evidenceCardMetrics.map((m) => (
                <div
                  key={m.label}
                  className="rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] p-3.5"
                >
                  <div className="mb-1 text-[12px] text-[var(--text-faint)]">{m.label}</div>
                  <div className="font-mono text-[16px] font-semibold text-[var(--text)] tabular">
                    {m.value}
                  </div>
                  <div className="mt-1 text-[12px] text-[var(--text-secondary)]">{m.note}</div>
                </div>
              ))}
            </div>
            <div className="mb-4 flex items-start gap-2 rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] px-3.5 py-2.5 text-[12.5px] text-[var(--text-secondary)]">
              <Info
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-[var(--accent)]"
              />
              <span>{h.evidenceHonestyNote}</span>
            </div>
            <Link href={localePath(locale, "detections")} className="btn-secondary">
              <span>{h.detectionsCta}</span>
              <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </BlueprintSection>

      {/* Section 04: Post-Quantum Cryptography 6-Layer Stack */}
      <BlueprintSection
        id="pqc"
        index={h.sec04Index}
        title={h.sec04Title}
        rfcRef={h.sec04Rfc}
        invariant={h.sec04Invariant}
      >
        <p className="m-0 mb-6 max-w-[68ch] text-[15px] text-[var(--text-secondary)]">
          {h.sec04Lead}
        </p>

        <div className="mb-5">
          <PqcStackInstrument instruments={dict.instruments} />
        </div>

        <div className="flex items-start gap-2.5 rounded-[6px] border border-[var(--edge-strong)] bg-[var(--panel)] px-4 py-3 text-[13px] text-[var(--text-secondary)]">
          <Info
            size={15}
            strokeWidth={1.75}
            aria-hidden="true"
            className="mt-0.5 shrink-0 text-[var(--accent)]"
          />
          <span>{h.pqcQkdNote}</span>
        </div>
      </BlueprintSection>

      {/* Section 05: Real Console Screenshots & Containment Ops */}
      <BlueprintSection
        id="interface"
        index={h.sec05Index}
        title={h.sec05Title}
        rfcRef={h.sec05Rfc}
        invariant={h.sec05Invariant}
      >
        <p className="m-0 mb-6 max-w-[68ch] text-[15px] text-[var(--text-secondary)]">
          {h.sec05Lead}
        </p>

        <div className="mb-8">
          <ScreenshotGallery tabListLabel={h.galleryTabListLabel} items={h.screenshots} />
        </div>

        <div className="overflow-hidden rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)]">
          <div className="border-b border-[var(--edge)] bg-[var(--raised)] px-4 py-2.5 font-mono text-[11px] font-semibold text-[var(--accent)]">
            {h.containmentOpsTag}
          </div>
          <div className="p-5 sm:p-6">
            <h3 className="m-0 mb-2.5 text-[18px] font-semibold text-[var(--text)]">
              {h.containmentOpsTitle}
            </h3>
            <p className="m-0 mb-4 max-w-[68ch] text-[14px] text-[var(--text-secondary)]">
              {h.containmentOpsBody}
            </p>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {h.containmentOpsBullets.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 text-[13.5px] text-[var(--text-secondary)]"
                >
                  <CheckCircle2
                    size={15}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="mt-1 shrink-0 text-[var(--accent)]"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </BlueprintSection>

      {/* Section 06: RFC 0001–0011 Specification Index Strip */}
      <BlueprintSection
        id="rfcs"
        index={h.sec06Index}
        title={h.sec06Title}
        rfcRef={h.sec06Rfc}
        invariant={h.sec06Invariant}
      >
        <p className="m-0 mb-6 max-w-[68ch] text-[15px] text-[var(--text-secondary)]">
          {h.sec06Lead}
        </p>

        <div className="mb-7 overflow-hidden rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)]">
          <ul className="m-0 list-none divide-y divide-[var(--edge)] p-0">
            {dict.rfcsPage.items.map((rfc) => (
              <li key={rfc.id}>
                <Link
                  href={`${localePath(locale, "rfcs")}#${rfc.id}`}
                  className="ui-transition-fast grid grid-cols-1 gap-1.5 px-4 py-3.5 text-[var(--text)] no-underline hover:bg-[var(--raised)] sm:grid-cols-12 sm:items-center sm:gap-4"
                >
                  <span className="font-mono text-[11.5px] font-semibold text-[var(--accent)] tabular sm:col-span-2">
                    {rfc.number}
                  </span>
                  <span className="text-[14px] font-semibold text-[var(--text)] sm:col-span-5">
                    {rfc.title}
                  </span>
                  <span className="truncate font-mono text-[11.5px] text-[var(--text-faint)] sm:col-span-4">
                    {rfc.invariant}
                  </span>
                  <span className="hidden justify-end text-[var(--text-faint)] sm:col-span-1 sm:flex">
                    <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link href={localePath(locale, "quickstart")} className="btn-primary">
            <span>{h.sec06QuickstartCta}</span>
            <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <Link href={localePath(locale, "rfcs")} className="btn-secondary">
            <span>{h.sec06AllRfcsCta}</span>
          </Link>
        </div>
      </BlueprintSection>
    </div>
  );
}
