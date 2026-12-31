"use client";

import { useCallback, useState } from "react";

import Link from "next/link";

import { useVisibilityPoll, type VisibilityPollCallbackContext } from "@/hooks/use-visibility-poll";
import { DATE_LOCALE } from "@/i18n/config";
import { api } from "@/lib/api";
import { candidateOutcome, canProposeAllowRule, containmentKindLabel } from "@/lib/containment";
import { cn } from "@/lib/utils";

type Report = Awaited<ReturnType<typeof api.taskContainment>>;
type Candidate = Awaited<ReturnType<typeof api.taskAllowCandidate>>;

// The task's rule card listens for this, so a new candidate shows up without reloading the page.
export const TASK_INTERCEPT_RULES_CHANGED = "task-intercept-rules-changed";

// 履歴は最大 50 件で、日をまたぐことがある。ブラウザーの言語ではなく画面の言語で、日付も付けて出す。
function eventTime(iso: string) {
  return new Date(iso).toLocaleString(DATE_LOCALE, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const ownershipLink = (
  <Link href="/system/intercept/ownership" className="underline underline-offset-2">
    所有の確認
  </Link>
);

// 候補を作った結果の知らせ。すでに有効なルールなら、有効にするよう勧めず、それでも断られた理由を書く。
function CandidateMessage({ target, result, error }: { target: string; result?: Candidate; error?: string }) {
  if (error || !result) return <>{`${target} を許可ルールの候補にできませんでした: ${error ?? ""}`}</>;
  const unowned = result.needs_ownership && !result.owned;
  if (candidateOutcome(result) === "enabled") {
    return unowned ? (
      <>
        {target} の許可ルールは、すでに有効です。公開された対象なので、{ownershipLink}
        が済むまでは、有効なルールがあっても接続は断られます。
      </>
    ) : (
      <>
        {target}{" "}
        の許可ルールは、すでに有効です。この拒否は、ルールを有効にする前か、冷却中に記録されたものと考えられます。
      </>
    );
  }
  return (
    <>
      {target}{" "}
      {candidateOutcome(result) === "created"
        ? "を無効のまま許可ルールの候補に加えました"
        : "の許可ルールは、すでにあります"}
      。タスクの許可ルールの一覧で内容を確かめてから、有効にしてください。
      {unowned && <> 公開された対象なので、{ownershipLink}が済むまで有効にできません。</>}
    </>
  );
}

export function TaskContainment({ id }: { id: string }) {
  const [trackedId, setTrackedId] = useState(id);
  const [report, setReport] = useState<Report>();
  const [failed, setFailed] = useState(false);
  const [candidate, setCandidate] = useState<{ target: string; result?: Candidate; error?: string }>();
  const [busyEvent, setBusyEvent] = useState<number>();

  if (trackedId !== id) {
    setTrackedId(id);
    setReport(undefined);
    setFailed(false);
    setCandidate(undefined);
  }

  async function proposeAllowRule(eventId: number, target: string) {
    setBusyEvent(eventId);
    try {
      const result = await api.taskAllowCandidate(id, eventId);
      setCandidate({ target, result });
      window.dispatchEvent(new Event(TASK_INTERCEPT_RULES_CHANGED));
    } catch (e) {
      setCandidate({ target, error: (e as Error).message });
    } finally {
      setBusyEvent(undefined);
    }
  }

  const refreshContainment = useCallback(
    async ({ isActive, signal }: VisibilityPollCallbackContext) => {
      const data = await api.taskContainment(id, signal);
      if (!isActive()) return;
      setReport(data);
      setFailed(false);
    },
    [id],
  );

  useVisibilityPoll(refreshContainment, {
    intervalMs: 5000,
    onError: () => setFailed(true),
  });

  if (!report?.events.length && report?.stage !== "cooling" && !failed) return null;

  const hasQuarantine = report?.events.some((item) => item.stage === "quarantined") ?? false;
  const urgent = failed || hasQuarantine;

  return (
    <section
      className={cn(
        "border-border bg-card space-y-1.5 rounded-[6px] border border-l-2 px-3 py-2 text-xs",
        urgent ? "border-l-[var(--tone-red)]" : "border-l-[var(--tone-amber)]",
      )}
      aria-label="通信と操作の拒否"
    >
      {failed && (
        <p role="status" className="font-medium text-[var(--tone-red)]">
          遮断の履歴を更新できませんでした。
        </p>
      )}
      {report?.stage === "cooling" && (
        <p role="status" className="font-medium text-[var(--tone-amber)]">
          冷却中のため、このタスクの通信は遮断されています。
        </p>
      )}
      {candidate && (
        <p
          role="status"
          className={cn(
            "border-border bg-secondary rounded-[4px] border px-2 py-1 [overflow-wrap:anywhere]",
            candidate.error ? "text-[var(--tone-red)]" : "text-foreground",
          )}
        >
          <CandidateMessage {...candidate} />
        </p>
      )}
      {report && report.events.length > 0 && (
        <details className="group">
          <summary className="text-foreground cursor-pointer font-medium tabular-nums select-none">
            通信と操作の拒否履歴（直近 {report.events.length} 件）
          </summary>
          <ul className="divide-border border-border mt-1.5 max-h-60 divide-y overflow-y-auto border-t">
            {report.events.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-1.5 [overflow-wrap:anywhere]"
              >
                <span className="text-muted-foreground font-mono text-[11px] tabular-nums">
                  <time dateTime={item.time}>{eventTime(item.time)}</time>
                </span>
                <span className="text-foreground min-w-0 flex-1">
                  {containmentKindLabel(item.kind)} {item.target} · {item.reason}
                  {item.stage === "cooling" && (
                    <span className="ml-1 font-medium text-[var(--tone-amber)]">（冷却開始）</span>
                  )}
                  {item.stage === "quarantined" && (
                    <span className="ml-1 font-medium text-[var(--tone-red)]">（隔離）</span>
                  )}
                </span>
                {canProposeAllowRule(item) && (
                  <button
                    type="button"
                    className="border-border bg-secondary text-foreground hover:bg-accent focus-visible:ring-ring inline-flex shrink-0 items-center rounded-[4px] border px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
                    disabled={busyEvent !== undefined}
                    onClick={() => void proposeAllowRule(item.id, item.target)}
                  >
                    許可ルールの候補にする
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
