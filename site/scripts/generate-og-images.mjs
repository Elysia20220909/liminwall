#!/usr/bin/env node
/**
 * Deterministic static OGP image generator (1200x630 PNG) for Liminwall Official Website.
 * Zero external network calls: embeds local Geist Sans / Mono WOFF2 from node_modules
 * paired with native CJK gothic fallback, rendered via headless Chromium/Playwright.
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, "..");
const OG_DIR = path.join(SITE_DIR, "public", "og");

function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_PATH, path.join(SITE_DIR, "package.json")].filter(
    Boolean,
  );

  for (const candidate of candidates) {
    try {
      if (candidate.endsWith(".json")) {
        if (!fs.existsSync(candidate)) continue;
        const req = createRequire(candidate);
        return req("playwright");
      }
      const req = createRequire(import.meta.url);
      return req(candidate);
    } catch {
      // try next candidate
    }
  }
  throw new Error("Playwright not found. Set PLAYWRIGHT_PATH to run generate-og-images.mjs.");
}

async function launchBrowser(playwright) {
  try {
    return await playwright.chromium.launch({ headless: true });
  } catch {
    for (const channel of ["chrome", "msedge"]) {
      try {
        return await playwright.chromium.launch({ headless: true, channel });
      } catch {
        // try next channel
      }
    }
    throw new Error("Unable to launch Chromium, Chrome, or Edge.");
  }
}

function readFontBase64(relPath) {
  const full = path.join(SITE_DIR, "node_modules", "geist", "dist", "fonts", relPath);
  return fs.readFileSync(full).toString("base64");
}

const CARDS = [
  {
    locale: "ja",
    status: "GNU AGPL-3.0 · 防御専用ビルド既定 (RFC 0003)",
    headlineLines: ["侵入を防ぐだけではない。", "侵入されても、", "支配されない。"],
    subtitle: "AegisLoop 閉ループ検知検証 · Liminwall ICE 5 段階封じ込め · 耐量子計算機暗号 (PQC)",
    urlLabel: "liminwall.dev/ja/",
    iceTitle: "INSTRUMENT // ICE-FSM-01",
    iceLevels: [
      { num: "L1", code: "WHITE ICE", desc: "監視・ハッシュ連鎖記録", color: "#cbd5e1" },
      { num: "L2", code: "BLUE ICE", desc: "決定論的操作拒否", color: "#7aa7ff" },
      { num: "L3", code: "RED ICE", desc: "JWT 失効・ストリーム切断", color: "#fb7185" },
      { num: "L4", code: "BLACK ICE", desc: "タスク隔離・PQ 証拠封緘", color: "#fbbf24" },
      { num: "L5", code: "ABSOLUTE ICE", desc: "永続緊急封鎖 (Fail-Closed)", color: "#f87171" },
    ],
  },
  {
    locale: "en",
    status: "GNU AGPL-3.0 · DEFENSE-ONLY DEFAULT (RFC 0003)",
    headlineLines: ["Don't just keep intruders out.", "Refuse to be owned", "past the threshold."],
    subtitle:
      "AegisLoop Closed-Loop Verification · Liminwall ICE 5-Stage Containment · Post-Quantum Crypto",
    urlLabel: "liminwall.dev/en/",
    iceTitle: "INSTRUMENT // ICE-FSM-01",
    iceLevels: [
      { num: "L1", code: "WHITE ICE", desc: "Observe & SHA-256 Chain", color: "#cbd5e1" },
      { num: "L2", code: "BLUE ICE", desc: "Deterministic Deny", color: "#7aa7ff" },
      { num: "L3", code: "RED ICE", desc: "JWT Kill & Stream Eject", color: "#fb7185" },
      { num: "L4", code: "BLACK ICE", desc: "Quarantine & PQ Seal", color: "#fbbf24" },
      { num: "L5", code: "ABSOLUTE ICE", desc: "Persistent Fail-Closed Lock", color: "#f87171" },
    ],
  },
];

function buildCardHtml(card, geistSansB64, geistMonoB64) {
  const headlineHtml = card.headlineLines
    .map((line) => `<span class="h-line">${line}</span>`)
    .join("");
  const iceRowsHtml = card.iceLevels
    .map(
      (lvl) => `
      <div class="ice-row" style="border-left-color:${lvl.color}">
        <span class="ice-num">${lvl.num}</span>
        <span class="ice-code" style="color:${lvl.color}">${lvl.code}</span>
        <span class="ice-desc">${lvl.desc}</span>
      </div>`,
    )
    .join("");

  return `<!doctype html>
<html lang="${card.locale}">
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: "GeistLocal";
    src: url("data:font/woff2;base64,${geistSansB64}") format("woff2");
    font-weight: 100 900;
    font-style: normal;
  }
  @font-face {
    font-family: "GeistMonoLocal";
    src: url("data:font/woff2;base64,${geistMonoB64}") format("woff2");
    font-weight: 100 900;
    font-style: normal;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: #090b0e;
    color: #eef1f6;
    font-family: "GeistLocal", "Yu Gothic UI", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .canvas {
    position: relative;
    width: 1200px;
    height: 630px;
    padding: 40px 44px;
    display: flex;
    flex-direction: column;
  }
  .frame {
    position: relative;
    flex: 1;
    border: 1px solid #252b36;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background: #090b0e;
  }
  .tick {
    position: absolute;
    width: 11px;
    height: 11px;
    background:
      linear-gradient(#536075, #536075) center / 11px 1px no-repeat,
      linear-gradient(#536075, #536075) center / 1px 11px no-repeat;
  }
  .tick.tl { top: -6px; left: -6px; }
  .tick.tr { top: -6px; right: -6px; }
  .tick.bl { bottom: -6px; left: -6px; }
  .tick.br { bottom: -6px; right: -6px; }

  .top-bar {
    height: 62px;
    border-bottom: 1px solid #252b36;
    padding: 0 32px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: #0e1116;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .brand-name {
    font-family: "GeistMonoLocal", monospace;
    font-size: 16px;
    font-weight: 700;
    letter-spacing: 0.14em;
    color: #eef1f6;
  }
  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    padding: 6px 13px;
    border-radius: 4px;
    border: 1px solid #394252;
    background: #111419;
    font-family: "GeistMonoLocal", monospace;
    font-size: 12px;
    font-weight: 600;
    color: #b8c0ce;
  }
  .status-dot {
    width: 7px;
    height: 7px;
    background: #7aa7ff;
  }

  .main {
    flex: 1;
    display: grid;
    grid-template-columns: 1.24fr 0.96fr;
  }
  .left {
    padding: 36px 34px 32px 34px;
    border-right: 1px solid #252b36;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }
  .eyebrow {
    font-family: "GeistMonoLocal", monospace;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.08em;
    color: #7aa7ff;
    margin-bottom: 18px;
  }
  .headline {
    font-size: ${card.locale === "ja" ? "44px" : "37px"};
    font-weight: 700;
    line-height: ${card.locale === "ja" ? "1.24" : "1.18"};
    letter-spacing: ${card.locale === "ja" ? "-0.015em" : "-0.03em"};
    color: #eef1f6;
  }
  .h-line {
    display: block;
  }
  .subtitle {
    margin-top: 22px;
    font-size: 15.5px;
    line-height: 1.6;
    color: #b8c0ce;
  }
  .rfc-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .tag {
    padding: 5px 10px;
    border-radius: 4px;
    border: 1px solid #394252;
    background: #111419;
    font-family: "GeistMonoLocal", monospace;
    font-size: 11.5px;
    font-weight: 600;
    color: #eef1f6;
  }

  .right {
    padding: 28px 30px;
    background: #0d1015;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .bench {
    border: 1px solid #394252;
    border-radius: 8px;
    background: #111419;
    overflow: hidden;
  }
  .bench-head {
    padding: 10px 14px;
    background: #181c23;
    border-bottom: 1px solid #252b36;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: "GeistMonoLocal", monospace;
    font-size: 11.5px;
    font-weight: 600;
    color: #eef1f6;
  }
  .bench-head span:last-child {
    color: #7aa7ff;
  }
  .ice-list {
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .ice-row {
    display: grid;
    grid-template-columns: 30px 118px 1fr;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border: 1px solid #252b36;
    border-left: 3px solid #7aa7ff;
    border-radius: 4px;
    background: #0b0e12;
  }
  .ice-num {
    font-family: "GeistMonoLocal", monospace;
    font-size: 11px;
    font-weight: 600;
    color: #94a0b2;
    font-variant-numeric: tabular-nums;
  }
  .ice-code {
    font-family: "GeistMonoLocal", monospace;
    font-size: 11.5px;
    font-weight: 700;
  }
  .ice-desc {
    font-size: 12.5px;
    color: #eef1f6;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .bench-foot {
    padding: 9px 14px;
    border-top: 1px solid #252b36;
    background: #151921;
    font-family: "GeistMonoLocal", monospace;
    font-size: 10.5px;
    font-weight: 600;
    color: #b8c0ce;
    letter-spacing: 0.02em;
  }

  .bottom-bar {
    height: 46px;
    border-top: 1px solid #252b36;
    padding: 0 32px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: #0e1116;
    font-family: "GeistMonoLocal", monospace;
    font-size: 12px;
    color: #94a0b2;
  }
  .bottom-bar strong {
    color: #7aa7ff;
    font-weight: 600;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="frame">
      <div class="tick tl"></div>
      <div class="tick tr"></div>
      <div class="tick bl"></div>
      <div class="tick br"></div>

      <div class="top-bar">
        <div class="brand">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#eef1f6" stroke-width="1.5" stroke-linecap="square" stroke-linejoin="miter">
            <rect x="2" y="2" width="20" height="20" />
            <path d="M7 2v20M17 2v20" />
            <path d="M10.5 7v10h4" />
            <rect x="11.25" y="10.25" width="1.5" height="1.5" fill="#7aa7ff" stroke="none" />
          </svg>
          <span class="brand-name">LIMINWALL</span>
        </div>
        <div class="status-pill">
          <span class="status-dot"></span>
          <span>${card.status}</span>
        </div>
      </div>

      <div class="main">
        <div class="left">
          <div>
            <div class="eyebrow">00 // SOVEREIGN DEFENSE ARCHITECTURE</div>
            <h1 class="headline">${headlineHtml}</h1>
            <p class="subtitle">${card.subtitle}</p>
          </div>
          <div class="rfc-tags">
            <span class="tag">RFC 0001–0011</span>
            <span class="tag">NIST PQC CAT-5</span>
            <span class="tag">NO HACK BACK</span>
            <span class="tag">FAIL-CLOSED</span>
          </div>
        </div>

        <div class="right">
          <div class="bench">
            <div class="bench-head">
              <span>${card.iceTitle}</span>
              <span>FAIL-CLOSED</span>
            </div>
            <div class="ice-list">${iceRowsHtml}</div>
            <div class="bench-foot">AI_OVERRIDE: DENIED · REAL_DB_READ: 0 B · SHA-256 CHAIN</div>
          </div>
        </div>
      </div>

      <div class="bottom-bar">
        <span>Go + Next.js + PostgreSQL · Self-Hosted Defense-First OSS</span>
        <strong>${card.urlLabel}</strong>
      </div>
    </div>
  </div>
</body>
</html>`;
}

async function main() {
  fs.mkdirSync(OG_DIR, { recursive: true });
  const geistSansB64 = readFontBase64("geist-sans/Geist-Variable.woff2");
  const geistMonoB64 = readFontBase64("geist-mono/GeistMono-Variable.woff2");

  const playwright = loadPlaywright();
  const browser = await launchBrowser(playwright);
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 1,
    });
    const page = await ctx.newPage();
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith("data:") || url.startsWith("about:")) {
        return route.continue();
      }
      return route.abort();
    });

    for (const card of CARDS) {
      const html = buildCardHtml(card, geistSansB64, geistMonoB64);
      await page.setContent(html, { waitUntil: "load" });
      await page.evaluate(async () => {
        if (document.fonts?.ready) await document.fonts.ready;
      });
      const dest = path.join(OG_DIR, `${card.locale}.png`);
      await page.screenshot({ path: dest, type: "png" });
      const sizeKb = (fs.statSync(dest).size / 1024).toFixed(1);
      console.log(`Generated OGP image: ${dest} (1200x630, ${sizeKb} KiB)`);
    }

    await ctx.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
