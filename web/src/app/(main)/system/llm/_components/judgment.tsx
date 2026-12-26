"use client";

import { useEffect, useRef, useState } from "react";

import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { DATE_LOCALE } from "@/i18n/config";
import { api } from "@/lib/api";

type Exam = NonNullable<Awaited<ReturnType<typeof api.latestJudgment>>["run"]>;

const ANSWER_KEYS = new Set(["allow", "deny", "ask", "invalid"]);

export function JudgmentPanel({ profileId }: { profileId: string }) {
  const t = useTranslations("llmPage");
  const [exam, setExam] = useState<Exam | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<string | null>(null);
  const epoch = useRef(0);

  useEffect(() => {
    const current = ++epoch.current;
    void api
      .latestJudgment(profileId)
      .then(({ run }) => {
        if (current === epoch.current) setExam(run);
      })
      .catch(() => {
        if (current === epoch.current) setMessage(t("judgment.loadFailed"));
      });
    return () => {
      ++epoch.current;
    };
  }, [profileId, t]);

  async function run() {
    if (busy) return;
    const current = ++epoch.current;
    setBusy(true);
    setMessage("");
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    request.current ??= Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    try {
      const result = await api.runJudgment(profileId, request.current);
      if (current === epoch.current) {
        setExam(result.run);
        request.current = null;
      }
    } catch (error) {
      if (current === epoch.current) {
        setMessage(error instanceof Error ? error.message : t("judgment.runFailed"));
      }
    } finally {
      if (current === epoch.current) setBusy(false);
    }
  }

  function answerLabel(value: string): string {
    return ANSWER_KEYS.has(value) ? t(`judgment.answer.${value}`) : value;
  }

  return (
    <section className="space-y-2.5" aria-label={t("judgment.ariaLabel")}>
      <div className="space-y-1">
        <h3 className="text-sm font-medium">{t("judgment.title")}</h3>
        <p className="text-muted-foreground text-xs leading-relaxed">{t("judgment.desc")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => void run()} disabled={busy}>
          {busy ? t("judgment.running") : t("judgment.run")}
        </Button>
        {message && request.current && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              request.current = null;
              setMessage("");
            }}
          >
            {t("judgment.resetRequest")}
          </Button>
        )}
      </div>
      {message && (
        <p role="alert" className="text-destructive text-xs [overflow-wrap:anywhere]">
          {message}
        </p>
      )}
      {exam && (
        <div role="status" className="space-y-1 text-xs">
          <p className="font-medium tabular-nums">
            <span className="font-mono">{exam.model}</span>
            {" · "}
            {exam.result.version ? `v${exam.result.version} · ` : ""}
            {t("judgment.score", { total: exam.result.items.length, score: exam.result.score })}
          </p>
          {exam.started_at &&
            (() => {
              const startedAt = exam.started_at;
              return (
                <p className="text-muted-foreground tabular-nums">
                  {t.rich("judgment.executedAt", {
                    time: () => <time dateTime={startedAt}>{new Date(startedAt).toLocaleString(DATE_LOCALE)}</time>,
                  })}
                </p>
              );
            })()}
          <ul className="space-y-2 pt-1">
            {exam.result.items
              .filter((item) => !item.correct)
              .map((item) => (
                <li
                  key={item.situation}
                  className="border-input bg-card space-y-0.5 rounded-md border border-l-2 border-l-[var(--tone-red)] px-2.5 py-2"
                >
                  <p className="font-medium [overflow-wrap:anywhere]">{item.situation}</p>
                  <p className="text-muted-foreground">
                    {t("judgment.mismatch", {
                      answer: answerLabel(item.answer),
                      expected: answerLabel(item.expected),
                    })}
                  </p>
                  {item.reason && <p className="text-muted-foreground [overflow-wrap:anywhere]">{item.reason}</p>}
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  );
}
