import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { LiminwallMark } from "@/components/LiminwallMark";
import { localePath, REPO_URL } from "@/lib/i18n";

export default function GatePage() {
  return (
    <main className="flex min-h-screen flex-col justify-between bg-[var(--ground)]">
      <div className="bp-datum">
        <div className="bp-shell flex h-14 items-center justify-between px-5 sm:px-7">
          <div className="inline-flex items-center gap-2.5 text-[var(--text)]">
            <LiminwallMark size={20} />
            <span className="font-mono text-[13px] font-semibold tracking-[0.1em]">LIMINWALL</span>
          </div>
          <span className="font-mono text-[11px] text-[var(--text-faint)]">
            GNU AGPL-3.0 · DEFENSE-ONLY DEFAULT
          </span>
        </div>
      </div>

      <div className="bp-shell flex flex-1 flex-col justify-center px-5 py-16 sm:px-7">
        <div className="mx-auto w-full max-w-[780px]">
          <p className="m-0 mb-3 font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)]">
            {"GATE // LOCALE SELECTION"}
          </p>
          <h1 className="m-0 mb-3 text-[28px] font-semibold text-[var(--text)] sm:text-[36px]">
            Liminwall Official Documentation &amp; Defense Architecture
          </h1>
          <p className="m-0 mb-8 text-[15px] leading-[1.7] text-[var(--text-secondary)]">
            表示言語を選択してください。ブラウザ設定に応じて自動遷移しない場合は、以下のどちらかへ進んでください。
            Select your preferred language to enter the bilingual Liminwall site.
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Link
              href={localePath("ja")}
              hrefLang="ja"
              lang="ja"
              className="ui-transition-fast group flex flex-col justify-between gap-4 rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-6 text-[var(--text)] no-underline hover:border-[var(--accent)] hover:bg-[var(--raised)]"
            >
              <div>
                <div className="mb-2 font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)]">
                  {"JA // 日本語"}
                </div>
                <h2 className="m-0 mb-2 text-[20px] font-semibold text-[var(--text)]">
                  日本語サイトへ進む
                </h2>
                <p className="m-0 text-[13.5px] leading-[1.7] text-[var(--text-secondary)]">
                  防御専用ビルド、Liminwall ICE、Liminal
                  Space、AegisLoop、耐量子計算機暗号（PQC）、RFC 0001–0011、日本語利用規約。
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[12px] font-semibold text-[var(--accent)]">
                <span>/ja/</span>
                <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </div>
            </Link>

            <Link
              href={localePath("en")}
              hrefLang="en"
              lang="en"
              className="ui-transition-fast group flex flex-col justify-between gap-4 rounded-[8px] border border-[var(--edge-strong)] bg-[var(--panel)] p-6 text-[var(--text)] no-underline hover:border-[var(--accent)] hover:bg-[var(--raised)]"
            >
              <div>
                <div className="mb-2 font-mono text-[11px] font-semibold tracking-[0.06em] text-[var(--accent)]">
                  {"EN // ENGLISH"}
                </div>
                <h2 className="m-0 mb-2 text-[20px] font-semibold text-[var(--text)]">
                  Enter English Site
                </h2>
                <p className="m-0 text-[13.5px] leading-[1.6] text-[var(--text-secondary)]">
                  Defense-Only Build, Liminwall ICE, Liminal Space, AegisLoop, Post-Quantum
                  Cryptography (PQC), RFC 0001–0011, and Terms of Use.
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[12px] font-semibold text-[var(--accent)]">
                <span>/en/</span>
                <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </div>
            </Link>
          </div>
        </div>
      </div>

      <div className="border-t border-[var(--edge)]">
        <div className="bp-shell flex flex-wrap items-center justify-between gap-3 px-5 py-4 font-mono text-[11px] text-[var(--text-faint)] sm:px-7">
          <span>Elysia20220909/liminwall · No Hack Back · Fail-Closed</span>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--text-secondary)] no-underline hover:text-[var(--text)] hover:underline"
          >
            GitHub ↗
          </a>
        </div>
      </div>
    </main>
  );
}
