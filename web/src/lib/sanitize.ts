const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
  "`": "&#96;",
};

const BIDI_CONTROL_RE = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CSS_IDENTIFIER_RE = /^[A-Za-z0-9_-]{1,128}$/;
const CSS_HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const CSS_VAR_COLOR_RE = /^var\(--[A-Za-z0-9_-]{1,64}\)$/;
const CSS_KEYWORD_COLOR_RE = /^[A-Za-z]{3,24}$/;
const CSS_FUNC_PREFIX_RE = /^(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(/i;
const CSS_FUNC_ALLOWED_CHARS_RE = /^[A-Za-z0-9.%+\-/\s,()]+$/;
const CSS_FORBIDDEN_TOKEN_RE = /\b(?:url|expression|image-set|attr|env)\b/i;

export interface SanitizePlainTextOptions {
  allowNewlines?: boolean;
  maxLength?: number;
}

export function escapeHtml(raw: string): string {
  if (typeof raw !== "string" || raw.length === 0) return "";
  return raw.replace(/[&<>"'`]/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

function isDisallowedControlCode(code: number, allowNewlines: boolean): boolean {
  if (allowNewlines && (code === 0x09 || code === 0x0a)) {
    return false;
  }
  return (code >= 0x00 && code <= 0x1f) || (code >= 0x7f && code <= 0x9f);
}

function isHtmlTagStart(first: string | undefined, second: string | undefined): boolean {
  if (!first) return false;
  const c1 = first.charCodeAt(0);
  if ((c1 >= 65 && c1 <= 90) || (c1 >= 97 && c1 <= 122) || c1 === 33 || c1 === 63) {
    return true;
  }
  if (c1 === 47 && second) {
    const c2 = second.charCodeAt(0);
    return (c2 >= 65 && c2 <= 90) || (c2 >= 97 && c2 <= 122);
  }
  return false;
}

function stripHtmlMarkup(input: string): string {
  const stack: string[] = [];
  const openAngles: number[] = [];

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "<") {
      openAngles.push(stack.length);
      stack.push(ch);
    } else if (ch === ">") {
      const start = openAngles.pop();
      if (start !== undefined) {
        const first = stack[start + 1];
        const second = stack[start + 2];
        if (isHtmlTagStart(first, second) || (first === "/" && start + 2 === stack.length)) {
          stack.length = start;
        }
      }
    } else {
      stack.push(ch);
    }
  }

  const clean: string[] = [];
  for (let i = 0; i < stack.length; i++) {
    const ch = stack[i];
    if (ch !== "<") {
      clean.push(ch);
    }
  }
  return clean.join("");
}

export function sanitizePlainText(raw: string, options?: SanitizePlainTextOptions): string {
  if (typeof raw !== "string" || raw.length === 0) return "";
  const allowNewlines = options?.allowNewlines ?? true;
  const normalized = allowNewlines ? raw.replace(/\r\n?/g, "\n") : raw.replace(/[\r\n\t]+/g, " ");
  const withoutMarkup = stripHtmlMarkup(normalized).replace(BIDI_CONTROL_RE, "");

  const kept: string[] = [];
  for (const ch of withoutMarkup) {
    const code = ch.codePointAt(0) ?? 0;
    if (!isDisallowedControlCode(code, allowNewlines)) {
      kept.push(ch);
    }
  }

  const maxLength = options?.maxLength;
  if (typeof maxLength === "number" && Number.isInteger(maxLength) && maxLength >= 0 && kept.length > maxLength) {
    return kept.slice(0, maxLength).join("");
  }
  return kept.join("");
}

export function safeJsonForInlineScript(value: unknown): string {
  const json =
    value === undefined || typeof value === "function" || typeof value === "symbol" ? "null" : JSON.stringify(value);
  return json
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function sanitizeCssIdentifier(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!CSS_IDENTIFIER_RE.test(trimmed)) return null;
  return trimmed;
}

function hasBalancedColorParens(expr: string): boolean {
  let depth = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === "(") {
      depth++;
      if (depth > 2) return false;
    } else if (ch === ")") {
      depth--;
      if (depth < 0) return false;
      if (depth === 0 && i !== expr.length - 1) return false;
    }
  }
  return depth === 0;
}

export function sanitizeCssColorValue(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 128) return null;
  if (CSS_FORBIDDEN_TOKEN_RE.test(trimmed)) return null;
  if (CSS_HEX_COLOR_RE.test(trimmed) || CSS_VAR_COLOR_RE.test(trimmed) || CSS_KEYWORD_COLOR_RE.test(trimmed)) {
    return trimmed;
  }
  if (CSS_FUNC_PREFIX_RE.test(trimmed) && CSS_FUNC_ALLOWED_CHARS_RE.test(trimmed) && hasBalancedColorParens(trimmed)) {
    return trimmed;
  }
  return null;
}

function containsControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if ((code >= 0x00 && code <= 0x1f) || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

export function sanitizeMarkdownUrl(raw: string): string {
  if (typeof raw !== "string") return "";
  if (containsControlChar(raw)) return "";
  const trimmed = raw.trim();
  if (trimmed.length === 0) return "";
  if (trimmed.startsWith("//") || trimmed.startsWith("\\")) return "";
  if (trimmed.startsWith("#") || trimmed.startsWith("/")) return trimmed;

  const schemeMatch = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(trimmed);
  if (schemeMatch) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:") {
        return trimmed;
      }
      return "";
    } catch {
      return "";
    }
  }

  const firstDelimiter = trimmed.search(/[/?#]/);
  const colonIdx = trimmed.indexOf(":");
  if (colonIdx !== -1 && (firstDelimiter === -1 || colonIdx < firstDelimiter)) {
    return "";
  }
  return trimmed;
}
