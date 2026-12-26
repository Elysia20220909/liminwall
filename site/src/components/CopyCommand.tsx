"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

interface CopyCommandProps {
  command: string;
  copyLabel: string;
  copiedLabel: string;
  label?: string;
  className?: string;
}

export function CopyCommand({
  command,
  copyLabel,
  copiedLabel,
  label,
  className = "",
}: CopyCommandProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(command);
      } else {
        const el = document.createElement("textarea");
        el.value = command;
        el.setAttribute("readonly", "");
        el.style.position = "absolute";
        el.style.left = "-9999px";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const isMultiline = command.includes("\n");

  return (
    <div className={className}>
      {label ? (
        <div className="mb-1.5 font-mono text-[11px] font-medium tracking-[0.04em] text-[var(--text-faint)]">
          {label}
        </div>
      ) : null}
      <div className="flex items-stretch justify-between gap-2 rounded-[6px] border border-[var(--edge-strong)] bg-[var(--panel)]">
        <div
          className={`flex min-w-0 flex-1 gap-2 overflow-x-auto px-3 py-2.5 ${
            isMultiline ? "items-start" : "items-center"
          }`}
        >
          <span
            aria-hidden="true"
            className="select-none font-mono text-[12px] leading-[1.6] text-[var(--text-faint)]"
          >
            $
          </span>
          {isMultiline ? (
            <pre className="m-0 whitespace-pre font-mono text-[12px] leading-[1.6] text-[var(--text)]">
              <code>{command}</code>
            </pre>
          ) : (
            <code className="whitespace-nowrap font-mono text-[12px] text-[var(--text)]">
              {command}
            </code>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? copiedLabel : copyLabel}
          className="ui-transition-fast inline-flex min-w-[92px] shrink-0 cursor-pointer items-center justify-center gap-1.5 border-l border-[var(--edge)] bg-[var(--raised)] px-3 py-2 font-mono text-[11px] font-medium text-[var(--text)] hover:bg-[var(--panel)]"
        >
          {copied ? (
            <Check size={13} strokeWidth={2} aria-hidden="true" className="text-[var(--accent)]" />
          ) : (
            <Copy
              size={13}
              strokeWidth={1.75}
              aria-hidden="true"
              className="text-[var(--text-faint)]"
            />
          )}
          <span>{copied ? copiedLabel : copyLabel}</span>
        </button>
      </div>
      <span className="sr-only" aria-live="polite">
        {copied ? copiedLabel : ""}
      </span>
    </div>
  );
}
