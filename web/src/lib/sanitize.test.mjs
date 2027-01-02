import {
  escapeHtml,
  safeJsonForInlineScript,
  sanitizeCssColorValue,
  sanitizeCssIdentifier,
  sanitizeMarkdownUrl,
  sanitizePlainText,
} from "./sanitize.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(LIB_DIR, "..");

test("escapeHtml neutralizes HTML tags, event attributes, quotes, and backticks", () => {
  const payload = ["<img src=x onerror=\"alert('xss')\" data-tpl=", "`cmd`", ">&"].join("");
  const escaped = escapeHtml(payload);
  assert.equal(escaped, "&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot; data-tpl=&#96;cmd&#96;&gt;&amp;");
  assert.ok(!escaped.includes("<"));
  assert.ok(!escaped.includes(">"));
});

test("sanitizePlainText strips HTML markup, nested tag reconstructions, C0/C1 control chars, NUL bytes, and Unicode Bidi overrides", () => {
  const dirty = "Hello\x00\u202E<script>alert(1)</script>\x07World\nLine2\tOK\u2066!";
  assert.equal(sanitizePlainText(dirty), "Helloalert(1)World\nLine2\tOK!");
  assert.equal(sanitizePlainText(dirty, { allowNewlines: false }), "Helloalert(1)World Line2 OK!");
  assert.equal(sanitizePlainText("日本語テスト<b>太字</b>", { maxLength: 6 }), "日本語テスト");
  assert.equal(sanitizePlainText("<scr<script>ipt>alert(1)</scr</script>ipt>OK"), "alert(1)OK");
  assert.equal(sanitizePlainText("<!<!-- inner -->-- outer -->Safe"), "Safe");
  assert.equal(sanitizePlainText(`${"<a".repeat(20_000)}Tail`), `${"a".repeat(20_000)}Tail`);
});

test("safeJsonForInlineScript prevents </script>, HTML comment, and line-separator breakouts", () => {
  const obj = {
    evil: "</script><script>alert(1)</script><!--",
    sep: "a\u2028b\u2029c",
    amp: "x&y",
  };
  const serialized = safeJsonForInlineScript(obj);
  assert.ok(!serialized.includes("</script"));
  assert.ok(!serialized.includes("<!--"));
  assert.ok(!serialized.includes("<"));
  assert.ok(!serialized.includes(">"));
  assert.ok(!serialized.includes("\u2028"));
  assert.ok(!serialized.includes("\u2029"));
  assert.deepEqual(JSON.parse(serialized), obj);
});

test("sanitizeCssIdentifier and sanitizeCssColorValue allow valid tokens and block </style> and CSS injection", () => {
  assert.equal(sanitizeCssIdentifier("chart-1_desktop"), "chart-1_desktop");
  assert.equal(sanitizeCssIdentifier("bad] { color: red }"), null);
  assert.equal(sanitizeCssIdentifier("</style><script>"), null);
  assert.equal(sanitizeCssIdentifier(""), null);

  const validColors = [
    "#09f",
    "#112233aa",
    "var(--chart-1)",
    "hsl(var(--primary))",
    "oklch(0.65 0.18 250 / 0.8)",
    "rgb(15, 23, 42)",
    "rgba(15, 23, 42, 0.5)",
    "transparent",
    "currentColor",
  ];
  for (const c of validColors) {
    assert.equal(sanitizeCssColorValue(c), c, `Expected valid CSS color: ${c}`);
  }

  const maliciousColors = [
    "</style><script>alert(1)</script>",
    "red; background: url(https://evil.test/x)",
    "url(javascript:alert(1))",
    "expression(alert(1))",
    "var(--x); } body { display: none",
    '"quoted"',
    "red /* comment */",
    "\\6a avascript",
  ];
  for (const bad of maliciousColors) {
    assert.equal(sanitizeCssColorValue(bad), null, `Expected rejected CSS color: ${bad}`);
  }
});

test("sanitizeMarkdownUrl allows safe links and blocks javascript, data, vbscript, blob, file, and protocol-relative URLs", () => {
  assert.equal(sanitizeMarkdownUrl("https://example.com/docs?q=1#top"), "https://example.com/docs?q=1#top");
  assert.equal(sanitizeMarkdownUrl("http://127.0.0.1:8787/api"), "http://127.0.0.1:8787/api");
  assert.equal(sanitizeMarkdownUrl("mailto:security@example.com"), "mailto:security@example.com");
  assert.equal(sanitizeMarkdownUrl("#heading-2"), "#heading-2");
  assert.equal(sanitizeMarkdownUrl("/function/tasks/detail?id=1"), "/function/tasks/detail?id=1");
  assert.equal(sanitizeMarkdownUrl("./guide.md"), "./guide.md");

  const dangerousUrls = [
    "javascript:alert(1)",
    "JAVASCRIPT:alert(document.cookie)",
    "  java\t\r\nscript:alert(1)",
    "\x00javascript:alert(1)",
    "vbscript:msgbox(1)",
    "data:text/html,<script>alert(1)</script>",
    "data:image/svg+xml,<svg onload=alert(1)>",
    "blob:https://example.com/550e8400",
    "file:///etc/passwd",
    "//evil.example/phish",
    "\\\\evil.example\\share",
  ];
  for (const bad of dangerousUrls) {
    assert.equal(sanitizeMarkdownUrl(bad), "", `Expected dangerous URL neutralized: ${bad}`);
  }
});

test("XSS sink files (chart.tsx, theme-boot.tsx, markdown.tsx) apply sanitization helpers", () => {
  const chartSrc = fs.readFileSync(path.join(SRC_DIR, "components", "ui", "chart.tsx"), "utf8");
  assert.ok(chartSrc.includes("sanitizeCssIdentifier"), "chart.tsx must sanitize CSS identifiers");
  assert.ok(chartSrc.includes("sanitizeCssColorValue"), "chart.tsx must sanitize CSS color values");

  const bootSrc = fs.readFileSync(path.join(SRC_DIR, "scripts", "theme-boot.tsx"), "utf8");
  assert.ok(bootSrc.includes("safeJsonForInlineScript"), "theme-boot.tsx must use safeJsonForInlineScript");

  const mdSrc = fs.readFileSync(path.join(SRC_DIR, "components", "markdown.tsx"), "utf8");
  assert.ok(mdSrc.includes("sanitizeMarkdownUrl"), "markdown.tsx must pass sanitizeMarkdownUrl to urlTransform");
  assert.ok(mdSrc.includes("noopener noreferrer"), "markdown.tsx external links must include noopener noreferrer");
});
