import { FileCheck2, Info, Shield } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CopyCommand } from "@/components/CopyCommand";
import { getDictionary } from "@/data";
import { isLocale, LOCALES, pageAlternates } from "@/lib/i18n";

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
    title: dict.meta.detectionsTitle,
    description: dict.meta.detectionsDescription,
    alternates: pageAlternates(locale, "detections"),
  };
}

export default async function DetectionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const d = dict.detectionsPage;

  return (
    <div>
      <section className="bp-datum">
        <div className="bp-shell bp-ticks px-5 py-12 sm:px-7 lg:px-8 lg:py-16">
          <div className="max-w-[820px]">
            <div className="mb-3 font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)] tabular">
              {d.index}
            </div>
            <h1 className="m-0 mb-4 text-[30px] font-semibold text-[var(--text)] sm:text-[38px]">
              {d.title}
            </h1>
            <p className="m-0 mb-6 text-[15.5px] leading-[1.75] text-[var(--text-secondary)]">
              {d.lead}
            </p>
            <div className="flex items-start gap-2.5 rounded-[6px] border border-[var(--edge-strong)] border-l-2 border-l-[var(--accent)] bg-[var(--panel)] px-4 py-3 text-[13px] text-[var(--text-secondary)]">
              <Info
                size={15}
                strokeWidth={1.75}
                aria-hidden="true"
                className="mt-0.5 shrink-0 text-[var(--accent)]"
              />
              <span>{d.honestyBanner}</span>
            </div>
          </div>
        </div>
      </section>

      <section id="sigma" className="bp-datum">
        <div className="bp-shell bp-ticks">
          <div className="bp-monograph">
            <div className="bp-rail">
              <div className="bp-rail-sticky">
                <div className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)] tabular">
                  {"01 // SIGMA (9 RULES)"}
                </div>
                <h2 className="m-0 text-[20px] font-semibold text-[var(--text)]">{d.sigmaTitle}</h2>
                <p className="m-0 text-[13px] text-[var(--text-secondary)]">{d.sigmaLead}</p>
              </div>
            </div>
            <div className="bp-body">
              <div className="grid grid-cols-1 gap-3">
                {d.sigmaRules.map((rule) => (
                  <article
                    key={rule.name}
                    className="rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-4"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <code className="break-token font-mono text-[13px] font-semibold text-[var(--text)]">
                        {rule.name}
                      </code>
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="rounded-[4px] border border-[var(--edge)] bg-[var(--raised)] px-2 py-0.5 text-[var(--text-secondary)]">
                          {rule.kind}
                        </span>
                        <span className="rounded-[4px] border border-[var(--edge-strong)] bg-[var(--ground)] px-2 py-0.5 font-semibold text-[var(--accent)]">
                          {rule.level}
                        </span>
                      </div>
                    </div>
                    <p className="m-0 mb-2 text-[13.5px] text-[var(--text-secondary)]">
                      {rule.description}
                    </p>
                    <div className="font-mono text-[11px] text-[var(--text-faint)]">
                      {rule.sourceEvidence}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="suricata" className="bp-datum">
        <div className="bp-shell bp-ticks">
          <div className="bp-monograph">
            <div className="bp-rail">
              <div className="bp-rail-sticky">
                <div className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)] tabular">
                  {"02 // SURICATA & ATT&CK"}
                </div>
                <h2 className="m-0 text-[20px] font-semibold text-[var(--text)]">
                  {d.suricataTitle}
                </h2>
                <p className="m-0 text-[13px] text-[var(--text-secondary)]">{d.suricataLead}</p>
              </div>
            </div>
            <div className="bp-body flex flex-col gap-6">
              <div className="grid grid-cols-1 gap-3">
                {d.suricataRules.map((rule) => (
                  <article
                    key={rule.name}
                    className="rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-4"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <code className="break-token font-mono text-[13px] font-semibold text-[var(--text)]">
                        {rule.name}
                      </code>
                      <span className="font-mono text-[11px] font-semibold text-[var(--accent)]">
                        {rule.kind} · {rule.level}
                      </span>
                    </div>
                    <p className="m-0 mb-2 text-[13.5px] text-[var(--text-secondary)]">
                      {rule.description}
                    </p>
                    <div className="font-mono text-[11px] text-[var(--text-faint)]">
                      {rule.sourceEvidence}
                    </div>
                  </article>
                ))}
              </div>

              <div className="rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Shield
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="text-[var(--accent)]"
                  />
                  <h3 className="m-0 text-[16px] font-semibold text-[var(--text)]">
                    {d.attackTitle}
                  </h3>
                </div>
                <p className="m-0 mb-4 text-[13.5px] text-[var(--text-secondary)]">
                  {d.attackSummary}
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {d.attackStats.map((st) => (
                    <div
                      key={st.label}
                      className="rounded-[6px] border border-[var(--edge)] bg-[var(--ground)] p-3"
                    >
                      <div className="font-mono text-[20px] font-semibold text-[var(--text)] tabular">
                        {st.value}
                      </div>
                      <div className="mt-1 text-[12px] text-[var(--text-secondary)]">
                        {st.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-[8px] border border-[var(--edge)] bg-[var(--panel)] p-5">
                <h3 className="m-0 mb-2 text-[16px] font-semibold text-[var(--text)]">
                  {d.iocTitle}
                </h3>
                <p className="m-0 text-[13.5px] text-[var(--text-secondary)]">{d.iocBody}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="triage" className="bp-datum">
        <div className="bp-shell bp-ticks">
          <div className="bp-monograph">
            <div className="bp-rail">
              <div className="bp-rail-sticky">
                <div className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)] tabular">
                  {"03 // TRIAGE & VERIFY"}
                </div>
                <h2 className="m-0 text-[20px] font-semibold text-[var(--text)]">
                  {d.triageTitle}
                </h2>
                <p className="m-0 font-mono text-[11px] text-[var(--text-faint)]">
                  detections/triage/liminwall_host_triage.py
                </p>
              </div>
            </div>

            <div className="bp-body flex flex-col gap-5">
              <div className="rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-5">
                <p className="m-0 mb-4 text-[14px] text-[var(--text-secondary)]">{d.triageBody}</p>
                <CopyCommand
                  command={d.triageCommand}
                  copyLabel={dict.chrome.copy}
                  copiedLabel={dict.chrome.copied}
                  className="mb-4"
                />
                <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-[13.5px] text-[var(--text-secondary)]">
                  {d.triageLimits.map((lim) => (
                    <li key={lim}>{lim}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-5">
                <div className="mb-3 flex items-center gap-2">
                  <FileCheck2
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="text-[var(--accent)]"
                  />
                  <h3 className="m-0 text-[16px] font-semibold text-[var(--text)]">
                    {d.verifyTitle}
                  </h3>
                </div>
                <CopyCommand
                  command={d.verifyCommand}
                  copyLabel={dict.chrome.copy}
                  copiedLabel={dict.chrome.copied}
                />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
