import { AlertTriangle, Terminal } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyCommand } from "@/components/CopyCommand";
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
    title: dict.meta.quickstartTitle,
    description: dict.meta.quickstartDescription,
    alternates: pageAlternates(locale, "quickstart"),
  };
}

export default async function QuickstartPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const q = dict.quickstart;

  return (
    <div>
      <section className="bp-datum">
        <div className="bp-shell bp-ticks px-5 py-12 sm:px-7 lg:px-8 lg:py-16">
          <div className="max-w-[780px]">
            <div className="mb-3 font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)] tabular">
              {q.index}
            </div>
            <h1 className="m-0 mb-4 text-[30px] font-semibold text-[var(--text)] sm:text-[38px]">
              {q.title}
            </h1>
            <p className="m-0 text-[15.5px] leading-[1.75] text-[var(--text-secondary)]">
              {q.lead}
            </p>
          </div>
        </div>
      </section>

      <section className="bp-datum">
        <div className="bp-shell bp-ticks">
          <div className="bp-monograph">
            <div className="bp-rail">
              <div className="bp-rail-sticky">
                <div className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)] tabular">
                  {"01 // DEFENSE-ONLY"}
                </div>
                <h2 className="m-0 text-[20px] font-semibold text-[var(--text)]">
                  {q.prereqTitle}
                </h2>
                <p className="m-0 text-[13px] leading-[1.65] text-[var(--text-secondary)]">
                  {q.prereqBody}
                </p>
              </div>
            </div>

            <div className="bp-body flex flex-col gap-5">
              {q.steps.map((step) => (
                <div
                  key={step.num}
                  className="rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-5"
                >
                  <div className="mb-2 flex items-center gap-2.5">
                    <span className="font-mono text-[11px] font-semibold text-[var(--accent)] tabular">
                      STEP {step.num}
                    </span>
                    <h3 className="m-0 text-[16px] font-semibold text-[var(--text)]">
                      {step.title}
                    </h3>
                  </div>
                  <p className="m-0 mb-3.5 text-[14px] text-[var(--text-secondary)]">{step.body}</p>
                  {step.command ? (
                    <CopyCommand
                      command={step.command}
                      copyLabel={dict.chrome.copy}
                      copiedLabel={dict.chrome.copied}
                    />
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="bp-datum">
        <div className="bp-shell bp-ticks">
          <div className="bp-monograph">
            <div className="bp-rail">
              <div className="bp-rail-sticky">
                <div className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--ice-black)] tabular">
                  {"02 // OPT-IN FULL BUILD"}
                </div>
                <h2 className="m-0 text-[20px] font-semibold text-[var(--text)]">
                  {q.fullBuildTitle}
                </h2>
                <p className="m-0 font-mono text-[11px] text-[var(--text-faint)]">
                  RFC 0003 · RFC 0004 · -tags liminwall_full
                </p>
              </div>
            </div>

            <div className="bp-body flex flex-col gap-5">
              <div className="rounded-[8px] border border-[var(--edge-strong)] border-l-2 border-l-[var(--ice-black)] bg-[var(--panel)] p-5">
                <div className="mb-2 flex items-center gap-2 font-mono text-[11px] font-semibold text-[var(--ice-black)]">
                  <AlertTriangle size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>EXPLICIT AUTHORIZATION REQUIRED</span>
                </div>
                <p className="m-0 mb-4 text-[14px] text-[var(--text-secondary)]">
                  {q.fullBuildWarning}
                </p>
                <CopyCommand
                  command={q.fullBuildCommand}
                  copyLabel={dict.chrome.copy}
                  copiedLabel={dict.chrome.copied}
                  className="mb-4"
                />
                <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-[13.5px] text-[var(--text-secondary)]">
                  {q.fullBuildBullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bp-datum">
        <div className="bp-shell bp-ticks">
          <div className="bp-monograph">
            <div className="bp-rail">
              <div className="bp-rail-sticky">
                <div className="font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)] tabular">
                  {"03 // AI STUDIO & DEV"}
                </div>
                <h2 className="m-0 text-[20px] font-semibold text-[var(--text)]">
                  {q.aiStudioTitle}
                </h2>
                <p className="m-0 text-[13px] text-[var(--text-secondary)]">{q.aiStudioLead}</p>
              </div>
            </div>

            <div className="bp-body flex flex-col gap-6">
              <div className="overflow-x-auto rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)]">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--edge)] bg-[var(--raised)] font-mono text-[11px] text-[var(--text-faint)]">
                      <th className="px-4 py-2.5 font-semibold">METHOD</th>
                      <th className="px-4 py-2.5 font-semibold">ENDPOINT</th>
                      <th className="px-4 py-2.5 font-semibold">
                        {locale === "ja" ? "役割" : "ROLE"}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {q.aiStudioEndpoints.map((ep) => (
                      <tr
                        key={`${ep.method}-${ep.path}`}
                        className="border-b border-[var(--edge)] last:border-b-0"
                      >
                        <td className="px-4 py-3 font-mono text-[11.5px] font-semibold text-[var(--accent)]">
                          {ep.method}
                        </td>
                        <td className="break-token px-4 py-3 font-mono text-[12px] text-[var(--text)]">
                          {ep.path}
                        </td>
                        <td className="px-4 py-3 text-[var(--text-secondary)]">{ep.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-3">
                <h3 className="m-0 flex items-center gap-2 text-[17px] font-semibold text-[var(--text)]">
                  <Terminal
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="text-[var(--accent)]"
                  />
                  <span>{q.devTitle}</span>
                </h3>
                {q.devCommands.map((cmd) => (
                  <div
                    key={cmd.command}
                    className="rounded-[8px] border border-[var(--edge)] bg-[var(--panel)] p-4"
                  >
                    <div className="mb-1 text-[13.5px] font-semibold text-[var(--text)]">
                      {cmd.label}
                    </div>
                    <p className="m-0 mb-2.5 text-[12.5px] text-[var(--text-secondary)]">
                      {cmd.note}
                    </p>
                    <CopyCommand
                      command={cmd.command}
                      copyLabel={dict.chrome.copy}
                      copiedLabel={dict.chrome.copied}
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <Link href={localePath(locale, "rfcs")} className="btn-primary">
                  {dict.home.sec06AllRfcsCta}
                </Link>
                <Link href={localePath(locale, "legal/whitehat")} className="btn-secondary">
                  {locale === "ja"
                    ? "ホワイトハット方針・法令告知"
                    : "Whitehat Policy & Legal Notice"}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
