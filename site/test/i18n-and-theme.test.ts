import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DICTIONARIES } from "../src/data";
import { localePath, pageAlternates, swapLocaleInPath } from "../src/lib/i18n";

function extractPlaceholders(str: string): string[] {
  const matches = str.match(/\{[a-zA-Z0-9_]+\}/g) ?? [];
  return [...new Set(matches)].sort();
}

function collectStrings(
  node: unknown,
  path = "",
  out: Array<{ path: string; value: string }> = [],
) {
  if (typeof node === "string") {
    out.push({ path, value: node });
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((item, idx) => {
      collectStrings(item, `${path}[${idx}]`, out);
    });
    return out;
  }
  if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      collectStrings(value, path ? `${path}.${key}` : key, out);
    }
  }
  return out;
}

function assertDeepStructureParity(a: unknown, b: unknown, path = "root") {
  expect(typeof a).toBe(typeof b);
  if (typeof a === "string" && typeof b === "string") {
    expect(a.trim().length, `${path} (ja) must be non-empty`).toBeGreaterThan(0);
    expect(b.trim().length, `${path} (en) must be non-empty`).toBeGreaterThan(0);
    expect(extractPlaceholders(a), `${path} placeholders must match`).toEqual(
      extractPlaceholders(b),
    );
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    expect(a.length, `${path} array length parity`).toBe(b.length);
    for (let i = 0; i < a.length; i++) {
      assertDeepStructureParity(a[i], b[i], `${path}[${i}]`);
    }
    return;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const keysA = Object.keys(a).sort();
    const keysB = Object.keys(b).sort();
    expect(keysA, `${path} object keys parity`).toEqual(keysB);
    for (const key of keysA) {
      assertDeepStructureParity(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
        `${path}.${key}`,
      );
    }
  }
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length !== 6) {
    throw new Error(`Expected 6-digit hex color, got: ${hex}`);
  }
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractCssVars(css: string, selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`));
  if (!match) {
    throw new Error(`Could not find CSS block for selector: ${selector}`);
  }
  const vars: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const m = line.match(/^\s*(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/);
    if (m) {
      vars[m[1]] = m[2].toLowerCase();
    }
  }
  return vars;
}

describe("Liminwall i18n dictionary parity & tone discipline", () => {
  test("JA and EN dictionaries have 100% recursive key, array, non-empty, and placeholder parity", () => {
    assertDeepStructureParity(DICTIONARIES.ja, DICTIONARIES.en);
  });

  test("RFC index contains all 11 RFCs (0001–0011) and ICE contains all 5 levels", () => {
    expect(DICTIONARIES.ja.rfcsPage.items.length).toBe(11);
    expect(DICTIONARIES.en.rfcsPage.items.length).toBe(11);
    expect(DICTIONARIES.ja.instruments.iceLevels.length).toBe(5);
    expect(DICTIONARIES.en.instruments.iceLevels.length).toBe(5);
    expect(DICTIONARIES.ja.instruments.liminalProbes.length).toBe(4);
    expect(DICTIONARIES.ja.instruments.pqcLayers.length).toBe(6);
    expect(DICTIONARIES.ja.home.screenshots.length).toBe(6);
  });

  test("Japanese prose avoids exclamation marks and English prose avoids banned marketing hype", () => {
    const jaStrings = collectStrings(DICTIONARIES.ja);
    for (const { path, value } of jaStrings) {
      if (
        path.includes("Invariant") ||
        path.includes("invariant") ||
        path.includes("Command") ||
        path.includes("command") ||
        path.includes("attackerBody")
      ) {
        continue;
      }
      expect(value, `Unexpected exclamation mark in JA copy at ${path}: ${value}`).not.toMatch(
        /[!！]/,
      );
    }

    const enStrings = collectStrings(DICTIONARIES.en);
    const bannedHype = /\b(revolutionary|military-grade|unhackable|next-gen|game-changing)\b/i;
    for (const { path, value } of enStrings) {
      expect(value, `Banned hype phrase in EN copy at ${path}: ${value}`).not.toMatch(bannedHype);
    }
  });

  test("Key legal and product terms are grounded across both locales", () => {
    const jaJoined = collectStrings(DICTIONARIES.ja)
      .map((s) => s.value)
      .join("\n");
    const enJoined = collectStrings(DICTIONARIES.en)
      .map((s) => s.value)
      .join("\n");

    expect(jaJoined).toContain("東京地方裁判所");
    expect(jaJoined).toContain("GNU AGPL-3.0");
    expect(jaJoined).toContain("Liminwall ICE");
    expect(enJoined).toContain("Tokyo District Court");
    expect(enJoined).toContain("GNU AGPL-3.0");
    expect(enJoined).toContain("Liminwall ICE");
  });
});

describe("Locale routing helpers", () => {
  test("swapLocaleInPath preserves deep subpaths cleanly", () => {
    expect(swapLocaleInPath("/ja/", "en")).toBe("/en/");
    expect(swapLocaleInPath("/ja/rfcs/", "en")).toBe("/en/rfcs/");
    expect(swapLocaleInPath("/en/legal/terms/", "ja")).toBe("/ja/legal/terms/");
    expect(swapLocaleInPath("/ja/detections", "en")).toBe("/en/detections/");
  });

  test("pageAlternates emits canonical and hreflang ja/en/x-default", () => {
    const alt = pageAlternates("ja", "rfcs");
    expect(alt.canonical).toEndWith(localePath("ja", "rfcs"));
    expect(alt.languages.ja).toEndWith("/ja/rfcs/");
    expect(alt.languages.en).toEndWith("/en/rfcs/");
    expect(alt.languages["x-default"]).toEndWith("/");
  });
});

describe("Theme tokens & WCAG 2.1 AA mathematical contrast", () => {
  const cssPath = join(import.meta.dir, "..", "src", "app", "globals.css");
  const css = readFileSync(cssPath, "utf8");
  const light = extractCssVars(css, ":root");
  const dark = extractCssVars(css, "html.dark");

  for (const [modeName, tokens] of [
    ["Light (:root)", light],
    ["Dark (html.dark)", dark],
  ] as const) {
    test(`${modeName} defines 4 distinct neutral surfaces and passes WCAG AA >= 4.5:1`, () => {
      const surfaces = ["--ground", "--panel", "--raised", "--overlay"] as const;
      const surfaceValues = surfaces.map((key) => {
        expect(tokens[key], `${modeName} missing ${key}`).toBeDefined();
        return tokens[key];
      });
      expect(new Set(surfaceValues).size, `${modeName} must have 4 distinct neutral surfaces`).toBe(
        4,
      );

      const foregrounds = [
        "--text",
        "--text-secondary",
        "--text-faint",
        "--accent",
        "--ice-white",
        "--ice-blue",
        "--ice-red",
        "--ice-black",
        "--ice-absolute",
      ] as const;

      for (const fg of foregrounds) {
        expect(tokens[fg], `${modeName} missing ${fg}`).toBeDefined();
        for (const bg of surfaces) {
          const ratio = contrastRatio(tokens[fg], tokens[bg]);
          expect(
            ratio,
            `${modeName} contrast ${fg}(${tokens[fg]}) on ${bg}(${tokens[bg]}) = ${ratio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }

      const accentInkRatio = contrastRatio(tokens["--accent-ink"], tokens["--accent"]);
      expect(
        accentInkRatio,
        `${modeName} --accent-ink on --accent = ${accentInkRatio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("Static bilingual OGP images (1200x630 PNG)", () => {
  for (const locale of ["ja", "en"] as const) {
    test(`public/og/${locale}.png exists with valid PNG header and exact 1200x630 dimensions`, () => {
      const ogPath = join(import.meta.dir, "..", "public", "og", `${locale}.png`);
      const buf = readFileSync(ogPath);
      // PNG signature: 89 50 4E 47 0D 0A 1A 0A
      expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      // IHDR width & height at byte offsets 16..23 (big-endian uint32)
      expect(buf.readUInt32BE(16)).toBe(1200);
      expect(buf.readUInt32BE(20)).toBe(630);
    });
  }
});
