"use client";

import * as React from "react";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const REMARK_PLUGINS = [remarkGfm];

// Tailwind-styled element overrides (no typography plugin in this project).
// Heading levels shift down by one (h1 -> h2 ... h4 -> h5) so rendered markdown
// never introduces a duplicate page-level h1 inside transcripts or detail panes.
const components: Components = {
  h1: ({ node, ...p }) => <h2 className="mt-2.5 text-base font-semibold [overflow-wrap:anywhere]" {...p} />,
  h2: ({ node, ...p }) => <h3 className="mt-2 text-sm font-semibold [overflow-wrap:anywhere]" {...p} />,
  h3: ({ node, ...p }) => <h4 className="text-foreground mt-1.5 text-sm font-medium [overflow-wrap:anywhere]" {...p} />,
  h4: ({ node, ...p }) => (
    <h5 className="text-muted-foreground mt-1.5 text-xs font-semibold [overflow-wrap:anywhere]" {...p} />
  ),
  p: ({ node, ...p }) => <p className="leading-relaxed [overflow-wrap:anywhere]" {...p} />,
  ul: ({ node, ...p }) => <ul className="my-1 list-disc space-y-0.5 pl-5" {...p} />,
  ol: ({ node, ...p }) => <ol className="my-1 list-decimal space-y-0.5 pl-5" {...p} />,
  strong: ({ node, ...p }) => <strong className="font-semibold" {...p} />,
  a: ({ node, ...p }) => (
    <a
      className="text-primary focus-visible:ring-ring rounded-[2px] [overflow-wrap:anywhere] underline underline-offset-2 focus-visible:ring-2 focus-visible:outline-none"
      target="_blank"
      rel="noreferrer"
      {...p}
    />
  ),
  hr: () => <hr className="border-border my-2" />,
  blockquote: ({ node, ...p }) => (
    <blockquote
      className="border-border text-muted-foreground my-1 border-l-2 pl-2.5 [overflow-wrap:anywhere]"
      {...p}
    />
  ),
  pre: ({ node, ...p }) => (
    <pre
      className="border-border bg-secondary my-1.5 overflow-auto rounded-[6px] border p-2.5 font-mono text-xs leading-relaxed"
      {...p}
    />
  ),
  code: ({ node, className, children, ...rest }) => {
    const block = /language-/.test(className || "");
    return block ? (
      <code className={`font-mono text-xs ${className || ""}`} {...rest}>
        {children}
      </code>
    ) : (
      <code
        className="border-border bg-secondary rounded-[4px] border px-1 py-0.5 font-mono text-[0.85em] [overflow-wrap:anywhere]"
        {...rest}
      >
        {children}
      </code>
    );
  },
  table: ({ node, ...p }) => (
    <div className="my-1.5 overflow-x-auto">
      <table className="w-full border-collapse text-xs tabular-nums" {...p} />
    </div>
  ),
  th: ({ node, ...p }) => (
    <th className="border-border bg-secondary border px-2 py-1 text-left font-medium [overflow-wrap:anywhere]" {...p} />
  ),
  td: ({ node, ...p }) => <td className="border-border border px-2 py-1 align-top [overflow-wrap:anywhere]" {...p} />,
};

export const Markdown = React.memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="min-w-0 space-y-1.5 text-sm [overflow-wrap:anywhere] [&>*:first-child]:mt-0">
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
});
