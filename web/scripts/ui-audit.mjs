#!/usr/bin/env node
/**
 * Liminwall Console UI — Automated Real-Browser Quality Audit (Playwright)
 *
 * Modes (--mode):
 *  - defense          : Core 5 Defense-Only routes + boundary/theme/search/reduced-motion checks
 *  - full             : Core 4 Full Build routes + boundary/theme/search/reduced-motion checks
 *  - settings-defense : 5 Defense-Only sub-settings routes (/system/llm, /system/notify, /system/logs, /system/settings, /function/llm-records)
 *  - settings-full    : 5 Full-Build sub-settings routes (/system/agents, /system/mcp, /system/skills, /system/tools, /system/intercept)
 *  - auth             : Non-mock static export (/setup and /login) with local stateful /api/auth/* harness
 *                       (Light/Dark x 390/768/1440 [+2560] WCAG AA contrast, motion <= 0.18s, validation, terms scroll, submit & redirect)
 */

import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, "..");
const OUT_DIR = path.join(WEB_DIR, "out");

const cliArgs = process.argv.slice(2);
const INCLUDE_WIDE = cliArgs.includes("--wide");
const modeIdx = cliArgs.indexOf("--mode");
const MODE = modeIdx !== -1 && cliArgs[modeIdx + 1] ? cliArgs[modeIdx + 1] : "defense";
const outIdx = cliArgs.indexOf("--out");
const SCREENSHOT_DIR = outIdx !== -1 && cliArgs[outIdx + 1] ? path.resolve(cliArgs[outIdx + 1]) : null;

const VALID_MODES = new Set(["defense", "full", "settings-defense", "settings-full", "auth"]);
if (!VALID_MODES.has(MODE)) {
  console.error(`Invalid --mode "${MODE}". Expected one of: ${[...VALID_MODES].join(", ")}.`);
  process.exit(1);
}

const ROUTE_SETS = {
  defense: [
    { id: "dashboard", subpath: "dashboard/" },
    { id: "defensive", subpath: "defensive/" },
    { id: "closed-loop", subpath: "closed-loop/" },
    { id: "system-ice", subpath: "system/ice/" },
    { id: "game", subpath: "game/" },
  ],
  full: [
    { id: "dashboard-full", subpath: "dashboard/" },
    { id: "offensive", subpath: "offensive/" },
    { id: "findings", subpath: "function/findings/" },
    { id: "chat", subpath: "chat/" },
  ],
  "settings-defense": [
    { id: "system-llm", subpath: "system/llm/" },
    { id: "system-notify", subpath: "system/notify/" },
    { id: "system-logs", subpath: "system/logs/" },
    { id: "system-settings", subpath: "system/settings/" },
    { id: "llm-records", subpath: "function/llm-records/" },
  ],
  "settings-full": [
    { id: "system-agents", subpath: "system/agents/" },
    { id: "system-mcp", subpath: "system/mcp/" },
    { id: "system-skills", subpath: "system/skills/" },
    { id: "system-tools", subpath: "system/tools/" },
    { id: "system-intercept", subpath: "system/intercept/" },
  ],
};

const THEMES = ["light", "dark"];
const VIEWPORTS = [
  { name: "390", width: 390, height: 844 },
  { name: "768", width: 768, height: 1024 },
  { name: "1440", width: 1440, height: 900 },
  ...(INCLUDE_WIDE ? [{ name: "2560", width: 2560, height: 1440 }] : []),
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".ico": "image/x-icon",
};

function loadPlaywright() {
  const pkgName = "playwright";
  const candidates = [process.env.PLAYWRIGHT_PATH, path.join(WEB_DIR, "package.json")].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (candidate.endsWith(".json")) {
        if (!fs.existsSync(candidate)) continue;
        const req = createRequire(candidate);
        return req(pkgName);
      }
      const req = createRequire(import.meta.url);
      return req(candidate);
    } catch {
      // Try next Playwright installation path.
    }
  }
  throw new Error("Playwright not found. Set PLAYWRIGHT_PATH or install playwright in a reachable workspace.");
}

async function launchBrowser(playwright) {
  try {
    return await playwright.chromium.launch({ headless: true });
  } catch {
    for (const channel of ["chrome", "msedge"]) {
      try {
        return await playwright.chromium.launch({ headless: true, channel });
      } catch {
        // Try next installed Chromium-family browser channel.
      }
    }
    throw new Error("Unable to launch Chromium, Chrome, or Edge for Playwright audit.");
  }
}

function resolveStaticFile(outDir, reqUrl) {
  const rawPathname = decodeURIComponent(new URL(reqUrl, "http://127.0.0.1").pathname);
  const rel = rawPathname.replace(/^\/+/, "");
  const direct = path.resolve(outDir, rel);
  if (!direct.startsWith(path.resolve(outDir))) {
    return null;
  }
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) {
    return direct;
  }
  const asIndex = path.join(direct, "index.html");
  if (fs.existsSync(asIndex) && fs.statSync(asIndex).isFile()) {
    return asIndex;
  }
  // Handle Next.js 16 Windows static-export nested __next.* segment files cleanly
  // without masking genuine missing assets.
  if (rel.includes("__next.") && rel.endsWith(".txt")) {
    const idx = rel.indexOf("__next.");
    const prefix = rel.slice(0, idx);
    const tail = rel.slice(idx);
    const segments = tail.split(".");
    if (segments.length >= 4) {
      const ext = segments.pop();
      const leaf = `${segments.pop()}.${ext}`;
      const head = `${segments.shift()}.${segments.shift()}`;
      const nested = path.resolve(outDir, prefix, head, ...segments, leaf);
      if (nested.startsWith(path.resolve(outDir)) && fs.existsSync(nested) && fs.statSync(nested).isFile()) {
        return nested;
      }
    }
  }
  return null;
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        resolve({});
      }
    });
  });
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function startServer(outDir, apiHandler = null) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const urlObj = new URL(req.url ?? "/", "http://127.0.0.1");
      if (apiHandler && urlObj.pathname.startsWith("/api/")) {
        const handled = await apiHandler(req, res, urlObj);
        if (handled) return;
      }
      const filePath = resolveStaticFile(outDir, req.url ?? "/");
      if (!filePath) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME[ext] ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("Failed to bind local audit server."));
        return;
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function isLocalOrigin(urlStr) {
  try {
    const parsed = new URL(urlStr);
    return parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  } catch {
    return true;
  }
}

async function auditCurrentPage(page) {
  return page.evaluate(() => {
    const colorCanvas = document.createElement("canvas");
    colorCanvas.width = 1;
    colorCanvas.height = 1;
    const colorCtx = colorCanvas.getContext("2d", { willReadFrequently: true });
    const colorCache = new Map();

    function parseRgba(input) {
      if (!input || input === "transparent" || input === "none") {
        return { r: 0, g: 0, b: 0, a: 0 };
      }
      const cached = colorCache.get(input);
      if (cached !== undefined) return cached;

      const m = input.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/i);
      if (m) {
        const parsed = {
          r: Number(m[1]),
          g: Number(m[2]),
          b: Number(m[3]),
          a: m[4] === undefined ? 1 : Number(m[4]),
        };
        colorCache.set(input, parsed);
        return parsed;
      }

      if (colorCtx) {
        colorCtx.clearRect(0, 0, 1, 1);
        colorCtx.fillStyle = "rgba(0, 0, 0, 0)";
        colorCtx.fillStyle = input;
        colorCtx.fillRect(0, 0, 1, 1);
        const [r, g, b, aByte] = colorCtx.getImageData(0, 0, 1, 1).data;
        const parsed = { r, g, b, a: aByte / 255 };
        colorCache.set(input, parsed);
        return parsed;
      }
      colorCache.set(input, null);
      return null;
    }

    function composite(fg, bg) {
      const a = fg.a + bg.a * (1 - fg.a);
      if (a <= 0) return { r: 255, g: 255, b: 255, a: 1 };
      return {
        r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
        g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
        b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
        a,
      };
    }

    function luminance(c) {
      const toLinear = (v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * toLinear(c.r) + 0.7152 * toLinear(c.g) + 0.0722 * toLinear(c.b);
    }

    function contrastRatio(c1, c2) {
      const l1 = luminance(c1);
      const l2 = luminance(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    function isVisibleElement(el) {
      if (!(el instanceof HTMLElement)) return false;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || Number.parseFloat(cs.opacity) <= 0.01) {
        return false;
      }
      if (el.closest("[aria-hidden='true']")) return false;
      if (el.classList.contains("sr-only")) return false;
      const rect = el.getBoundingClientRect();
      return rect.width >= 2 && rect.height >= 2;
    }

    function resolveEffectiveBg(el) {
      const layers = [];
      let cur = el;
      while (cur && cur instanceof HTMLElement) {
        const cs = getComputedStyle(cur);
        const bg = parseRgba(cs.backgroundColor);
        const opacity = Number.parseFloat(cs.opacity);
        if (bg && bg.a > 0) {
          layers.push({ r: bg.r, g: bg.g, b: bg.b, a: bg.a * (Number.isFinite(opacity) ? opacity : 1) });
        }
        cur = cur.parentElement;
      }
      const isDark = document.documentElement.classList.contains("dark");
      let acc = isDark ? { r: 11, g: 15, b: 23, a: 1 } : { r: 247, g: 246, b: 242, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) {
        acc = composite(layers[i], acc);
      }
      return acc;
    }

    function resolveEffectiveOpacity(el) {
      let op = 1;
      let cur = el;
      while (cur && cur instanceof HTMLElement) {
        const v = Number.parseFloat(getComputedStyle(cur).opacity);
        if (Number.isFinite(v)) op *= v;
        cur = cur.parentElement;
      }
      return op;
    }

    function parseDurationSec(raw) {
      if (!raw) return 0;
      let max = 0;
      for (const token of raw.split(",")) {
        const t = token.trim();
        if (t.endsWith("ms")) {
          const val = Number.parseFloat(t) / 1000;
          if (Number.isFinite(val)) max = Math.max(max, val);
        } else if (t.endsWith("s")) {
          const val = Number.parseFloat(t);
          if (Number.isFinite(val)) max = Math.max(max, val);
        }
      }
      return max;
    }

    const overflowPx = document.documentElement.scrollWidth - window.innerWidth;

    const brokenImages = [];
    for (const img of document.querySelectorAll("img")) {
      if (!isVisibleElement(img)) continue;
      if (!img.complete || img.naturalWidth === 0) {
        brokenImages.push(img.getAttribute("src") ?? "(no src)");
      }
    }

    const visibleChunks = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let textNode = walker.nextNode();
    while (textNode) {
      const parent = textNode.parentElement;
      if (parent && !parent.closest("script, style, noscript, template") && isVisibleElement(parent)) {
        const val = (textNode.textContent ?? "").trim();
        if (val) visibleChunks.push(val);
      }
      textNode = walker.nextNode();
    }
    const bodyText = visibleChunks.join(" ");
    const leaks = [];
    if (/\bNaN\b/.test(bodyText)) leaks.push("NaN");
    if (/\bundefined\b/.test(bodyText)) leaks.push("undefined");
    if (bodyText.includes("[object Object]")) leaks.push("[object Object]");
    if (/\bkurogaki\b/i.test(bodyText)) leaks.push("Kurogaki");

    const contrastFailures = [];
    const motionViolations = [];
    let maxTransitionSec = 0;
    let maxAnimationSec = 0;

    for (const el of document.querySelectorAll("*")) {
      if (!(el instanceof HTMLElement)) continue;
      if (!isVisibleElement(el)) continue;
      const cs = getComputedStyle(el);

      const td = parseDurationSec(cs.transitionDuration);
      if (td > maxTransitionSec) maxTransitionSec = td;
      if (td > 0.181) {
        motionViolations.push({
          kind: "transition",
          sec: Number(td.toFixed(3)),
          tag: el.tagName.toLowerCase(),
          cls: String(el.className).slice(0, 80),
        });
      }

      const animName = cs.animationName;
      const animIter = cs.animationIterationCount;
      const ad = parseDurationSec(cs.animationDuration);
      if (animName && animName !== "none" && animIter !== "infinite") {
        if (ad > maxAnimationSec) maxAnimationSec = ad;
        if (ad > 0.181) {
          motionViolations.push({
            kind: "animation",
            sec: Number(ad.toFixed(3)),
            name: animName,
            tag: el.tagName.toLowerCase(),
          });
        }
      }

      if (el.closest("button[disabled], input[disabled], select[disabled], [aria-disabled='true']")) {
        continue;
      }
      let directText = "";
      for (const node of el.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          directText += node.textContent ?? "";
        }
      }
      const trimmed = directText.replace(/\s+/g, " ").trim();
      if (!trimmed) continue;

      const fgRaw = parseRgba(cs.color);
      if (!fgRaw) continue;
      const effOp = resolveEffectiveOpacity(el);
      const bg = resolveEffectiveBg(el);
      const fg = composite({ r: fgRaw.r, g: fgRaw.g, b: fgRaw.b, a: fgRaw.a * effOp }, bg);
      const ratio = contrastRatio(fg, bg);
      const fontSize = Number.parseFloat(cs.fontSize) || 14;
      const fontWeight = Number.parseInt(cs.fontWeight, 10) || 400;
      const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
      const minRequired = isLarge ? 3.0 : 4.5;

      if (ratio + 0.02 < minRequired) {
        contrastFailures.push({
          ratio: Number(ratio.toFixed(2)),
          minRequired,
          text: trimmed.slice(0, 48),
          tag: el.tagName.toLowerCase(),
          color: cs.color,
          bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
          fontSize: Math.round(fontSize),
        });
      }
    }

    const tabularViolations = [];
    for (const el of document.querySelectorAll("table td, [class*='tabular-nums']")) {
      if (!(el instanceof HTMLElement) || !isVisibleElement(el)) continue;
      const text = (el.textContent ?? "").trim();
      if (!/\d/.test(text)) continue;
      const fvn = getComputedStyle(el).fontVariantNumeric;
      if (!fvn.includes("tabular-nums")) {
        tabularViolations.push({
          tag: el.tagName.toLowerCase(),
          text: text.slice(0, 30),
          fvn,
        });
      }
    }

    return {
      overflowPx,
      brokenImages,
      leaks,
      contrastFailures: contrastFailures.slice(0, 12),
      contrastFailureCount: contrastFailures.length,
      motionViolations: motionViolations.slice(0, 10),
      motionViolationCount: motionViolations.length,
      maxTransitionSec: Number(maxTransitionSec.toFixed(3)),
      maxAnimationSec: Number(maxAnimationSec.toFixed(3)),
      tabularViolations: tabularViolations.slice(0, 8),
      tabularViolationCount: tabularViolations.length,
    };
  });
}

function recordPageAuditFailures(failures, label, net, res) {
  if (net.externalUrls.length > 0) {
    failures.push(`[${label}] External requests: ${net.externalUrls.join(", ")}`);
  }
  if (net.failedRequests.length > 0) {
    failures.push(`[${label}] Failed requests: ${net.failedRequests.slice(0, 5).join("; ")}`);
  }
  if (net.consoleErrors.length > 0) {
    failures.push(`[${label}] Console errors: ${net.consoleErrors.slice(0, 4).join("; ")}`);
  }
  if (net.pageErrors.length > 0) {
    failures.push(`[${label}] Page errors: ${net.pageErrors.slice(0, 4).join("; ")}`);
  }
  if (res.brokenImages.length > 0) {
    failures.push(`[${label}] Broken images: ${res.brokenImages.join(", ")}`);
  }
  if (res.overflowPx > 0) {
    failures.push(`[${label}] Horizontal overflow: +${res.overflowPx}px`);
  }
  if (res.leaks.length > 0) {
    failures.push(`[${label}] Leaked tokens: ${res.leaks.join(", ")}`);
  }
  if (res.contrastFailureCount > 0) {
    const sample = res.contrastFailures
      .slice(0, 4)
      .map((c) => `"${c.text}" (${c.ratio}:1 < ${c.minRequired}:1, fg=${c.color}, bg=${c.bg})`)
      .join(" | ");
    failures.push(`[${label}] Contrast failures (${res.contrastFailureCount}): ${sample}`);
  }
  if (res.motionViolationCount > 0) {
    const sample = res.motionViolations
      .slice(0, 3)
      .map((m) => `${m.kind}:${m.sec}s<${m.tag}>`)
      .join(", ");
    failures.push(`[${label}] Motion > 0.18s (${res.motionViolationCount}): ${sample}`);
  }
  if (res.tabularViolationCount > 0) {
    const sample = res.tabularViolations
      .slice(0, 3)
      .map((t) => `<${t.tag}>"${t.text}"(${t.fvn})`)
      .join(", ");
    failures.push(`[${label}] Missing tabular-nums (${res.tabularViolationCount}): ${sample}`);
  }
}

async function runInteractiveChecks(browser, baseUrl, failures) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ja-JP" });
  await ctx.addCookies([{ name: "theme_mode", value: "light", url: baseUrl }]);
  const page = await ctx.newPage();

  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (!isLocalOrigin(url)) {
      failures.push(`[interactive] External request blocked: ${url}`);
      void route.abort("blockedbyclient");
      return;
    }
    void route.continue();
  });

  await page.goto(`${baseUrl}/dashboard/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(350);

  const boundaryBadge = page.locator("[data-testid='sidebar-build-boundary']");
  const boundaryText = ((await boundaryBadge.textContent()) ?? "").trim();
  const offensiveLinkCount = await page.locator("a[href='/offensive'], a[href='/offensive/']").count();
  if (MODE === "defense") {
    if (!boundaryText.includes("DEFENSE-ONLY")) {
      failures.push(`[interactive] Expected DEFENSE-ONLY boundary badge, got: "${boundaryText}"`);
    }
    if (offensiveLinkCount > 0) {
      failures.push(`[interactive] Defense-Only build exposed ${offensiveLinkCount} /offensive sidebar link(s).`);
    }
  } else {
    if (!boundaryText.includes("FULL BUILD")) {
      failures.push(`[interactive] Expected FULL BUILD boundary badge, got: "${boundaryText}"`);
    }
    if (offensiveLinkCount === 0) {
      failures.push("[interactive] Full build did not render /offensive sidebar link.");
    }
  }

  const initialDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  await page.locator("[data-testid='console-theme-toggle']").click();
  await page.waitForTimeout(150);
  const toggledDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  if (toggledDark === initialDark) {
    failures.push("[interactive] console-theme-toggle did not flip dark mode class.");
  }
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(250);
  const persistedDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  if (persistedDark !== toggledDark) {
    failures.push("[interactive] Theme preference did not persist across reload.");
  }

  await page.keyboard.press("Control+k");
  const cmdDialog = page.locator("[role='dialog']");
  let dialogVisible = false;
  try {
    await cmdDialog.waitFor({ state: "visible", timeout: 2000 });
    dialogVisible = true;
  } catch {
    dialogVisible = false;
  }
  if (!dialogVisible) {
    failures.push("[interactive] Ctrl+K did not open Command Search dialog.");
  } else {
    await page.keyboard.press("Escape");
    let closedCleanly = false;
    try {
      await cmdDialog.waitFor({ state: "hidden", timeout: 2000 });
      closedCleanly = true;
    } catch {
      closedCleanly = false;
    }
    if (!closedCleanly) {
      failures.push("[interactive] Escape did not close Command Search dialog.");
    }
  }

  await ctx.close();
  await runReducedMotionCheck(browser, baseUrl, "/dashboard/", failures);
}

async function runReducedMotionCheck(browser, baseUrl, routePath, failures) {
  const rmCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "ja-JP",
    reducedMotion: "reduce",
  });
  await rmCtx.addCookies([{ name: "theme_mode", value: "dark", url: baseUrl }]);
  const rmPage = await rmCtx.newPage();
  await rmPage.goto(`${baseUrl}${routePath}`, { waitUntil: "networkidle" });
  await rmPage.waitForTimeout(300);
  const rmAudit = await rmPage.evaluate(() => {
    const runningAnims = document
      .getAnimations()
      .filter((a) => a.playState === "running")
      .map((a) => a.animationName ?? "unnamed");
    let maxTd = 0;
    for (const el of document.querySelectorAll("*")) {
      const raw = getComputedStyle(el).transitionDuration;
      if (!raw) continue;
      for (const token of raw.split(",")) {
        const t = token.trim();
        const sec = t.endsWith("ms") ? Number.parseFloat(t) / 1000 : Number.parseFloat(t);
        if (Number.isFinite(sec)) maxTd = Math.max(maxTd, sec);
      }
    }
    return { runningAnims, maxTd };
  });
  if (rmAudit.runningAnims.length > 0) {
    failures.push(`[reduced-motion] Found running animations under reduce on ${routePath}: ${rmAudit.runningAnims.join(", ")}`);
  }
  if (rmAudit.maxTd > 0.002) {
    failures.push(`[reduced-motion] Max transitionDuration under reduce on ${routePath} was ${rmAudit.maxTd}s.`);
  }
  await rmCtx.close();
}

async function runAuthAudit(browser, failures) {
  const authState = {
    initialized: false,
    authenticated: false,
    expectedSetupToken: "setup-audit-token-0001",
    savedPassword: "",
  };

  // Throwaway passwords for the in-process mock /api/auth/* harness below. They are generated per
  // run so that no password-shaped literal lives in the repository (secret scanners flag those).
  const newAuditPassword = () => `audit-${randomBytes(12).toString("hex")}`;
  const validPassword = newAuditPassword();
  const mismatchedPassword = newAuditPassword();
  const wrongPassword = newAuditPassword();

  const apiHandler = async (req, res, urlObj) => {
    const p = urlObj.pathname;
    if (p === "/api/auth/status" && req.method === "GET") {
      sendJson(res, 200, { initialized: authState.initialized });
      return true;
    }
    if (p === "/api/auth/session" && req.method === "GET") {
      const hasCookie = (req.headers.cookie ?? "").includes("liminwall_audit_session=valid");
      const isSignedIn = Boolean(authState.authenticated) && hasCookie;
      sendJson(res, 200, isSignedIn ? { authenticated: true, user: "Liminwall" } : { authenticated: false });
      return true;
    }
    if (p === "/api/auth/init" && req.method === "POST") {
      const body = await readJsonBody(req);
      if (body.setup_token !== authState.expectedSetupToken) {
        sendJson(res, 403, { error: "invalid setup token" });
        return true;
      }
      if (typeof body.password !== "string" || [...body.password].length < 12) {
        sendJson(res, 400, { error: "password too short" });
        return true;
      }
      authState.initialized = true;
      authState.authenticated = true;
      authState.savedPassword = body.password;
      sendJson(res, 200, { ok: true }, { "Set-Cookie": "liminwall_audit_session=valid; Path=/; HttpOnly; SameSite=Lax" });
      return true;
    }
    if (p === "/api/auth/login" && req.method === "POST") {
      const body = await readJsonBody(req);
      if (body.username !== "Liminwall" || body.password !== authState.savedPassword) {
        sendJson(res, 401, { error: "invalid credentials" });
        return true;
      }
      authState.authenticated = true;
      sendJson(res, 200, { ok: true }, { "Set-Cookie": "liminwall_audit_session=valid; Path=/; HttpOnly; SameSite=Lax" });
      return true;
    }
    if (p === "/api/auth/logout" && req.method === "POST") {
      authState.authenticated = false;
      sendJson(res, 200, { ok: true }, { "Set-Cookie": "liminwall_audit_session=; Path=/; Max-Age=0" });
      return true;
    }
    if (p === "/api/health") {
      sendJson(res, 200, { ok: true, version: "audit" });
      return true;
    }
    sendJson(res, 200, { ok: true, tasks: [], cases: [], items: [], runs: [] });
    return true;
  };

  const { server, baseUrl } = await startServer(OUT_DIR, apiHandler);
  let totalChecks = 0;

  try {
    const authTargets = [
      { id: "setup", subpath: "setup/", initialized: false },
      { id: "login", subpath: "login/", initialized: true },
    ];

    for (const target of authTargets) {
      authState.initialized = target.initialized;
      authState.authenticated = false;

      for (const theme of THEMES) {
        for (const vp of VIEWPORTS) {
          const ctx = await browser.newContext({
            viewport: { width: vp.width, height: vp.height },
            locale: "ja-JP",
          });
          await ctx.addCookies([{ name: "theme_mode", value: theme, url: baseUrl }]);
          const page = await ctx.newPage();

          const net = { externalUrls: [], failedRequests: [], consoleErrors: [], pageErrors: [] };
          await page.route("**/*", (route) => {
            const url = route.request().url();
            if (!isLocalOrigin(url)) {
              net.externalUrls.push(url);
              void route.abort("blockedbyclient");
              return;
            }
            void route.continue();
          });
          page.on("response", (r) => {
            if (r.status() >= 400) net.failedRequests.push(`${r.status()} ${r.url()}`);
          });
          page.on("requestfailed", (reqObj) => {
            const err = reqObj.failure()?.errorText ?? "failed";
            if (!err.includes("ERR_ABORTED")) net.failedRequests.push(`${err} ${reqObj.url()}`);
          });
          page.on("console", (msg) => {
            if (msg.type() === "error") net.consoleErrors.push(msg.text());
          });
          page.on("pageerror", (err) => net.pageErrors.push(String(err)));

          const label = `auth/${target.id}/${theme}/${vp.name}`;
          totalChecks += 1;

          await page.goto(`${baseUrl}/${target.subpath}`, { waitUntil: "networkidle" });
          await page.waitForTimeout(400);

          if (!page.url().includes(`/${target.id}`)) {
            failures.push(`[${label}] Unexpected redirect away from /${target.id} to ${page.url()}`);
          } else {
            const res = await auditCurrentPage(page);
            recordPageAuditFailures(failures, label, net, res);
            if (SCREENSHOT_DIR && (vp.name === "1440" || (vp.name === "390" && theme === "dark"))) {
              await page.screenshot({
                path: path.join(SCREENSHOT_DIR, `auth-${target.id}-${theme}-${vp.name}.png`),
                fullPage: true,
              });
            }
          }

          await ctx.close();
        }
      }
    }

    // End-to-end interactive auth flows: /setup validation + submit -> /login terms scroll + bad password + valid login
    authState.initialized = false;
    authState.authenticated = false;
    const flowCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ja-JP" });
    await flowCtx.addCookies([{ name: "theme_mode", value: "dark", url: baseUrl }]);
    const flowPage = await flowCtx.newPage();

    await flowPage.goto(`${baseUrl}/setup/`, { waitUntil: "networkidle" });
    await flowPage.fill("#setup-token", authState.expectedSetupToken);
    await flowPage.fill("#password", "short");
    await flowPage.fill("#confirm", "short");
    await flowPage.locator("button[type='submit']").click();
    await flowPage.waitForTimeout(150);
    if (!flowPage.url().includes("/setup")) {
      failures.push("[auth-flow] /setup accepted a password shorter than 12 chars.");
    }

    await flowPage.fill("#password", validPassword);
    await flowPage.fill("#confirm", mismatchedPassword);
    await flowPage.locator("button[type='submit']").click();
    await flowPage.waitForTimeout(150);
    if (!flowPage.url().includes("/setup")) {
      failures.push("[auth-flow] /setup accepted mismatched confirmation password.");
    }

    await flowPage.fill("#confirm", validPassword);
    await flowPage.locator("button[type='submit']").click();
    await flowPage.waitForURL((u) => u.pathname.startsWith("/dashboard"), { timeout: 5000 });
    await flowCtx.close();

    // Now test /login flow in a fresh unauthenticated browser context
    authState.authenticated = false;
    const loginCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "ja-JP" });
    await loginCtx.addCookies([{ name: "theme_mode", value: "light", url: baseUrl }]);
    const loginPage = await loginCtx.newPage();
    await loginPage.goto(`${baseUrl}/login/`, { waitUntil: "networkidle" });
    await loginPage.waitForTimeout(250);

    // Open terms dialog, verify scroll-to-end gate, accept terms
    await loginPage.locator("label[for='agree-terms'] button").click();
    await loginPage.waitForTimeout(200);
    const termsDialog = loginPage.locator("[role='dialog']");
    if (!(await termsDialog.isVisible())) {
      failures.push("[auth-flow] Terms dialog did not open on /login.");
    } else {
      const agreeBtn = termsDialog.locator("[data-slot='dialog-footer'] button").first();
      if (await agreeBtn.isEnabled()) {
        failures.push("[auth-flow] Terms agree button was enabled before scrolling to bottom.");
      }
      await termsDialog.locator("div.overflow-y-auto").evaluate((el) => {
        el.scrollTop = el.scrollHeight;
        el.dispatchEvent(new Event("scroll"));
      });
      await loginPage.waitForTimeout(150);
      await agreeBtn.click();
      await loginPage.waitForTimeout(150);
    }

    // Wrong password should show error & stay on /login
    await loginPage.fill("#password", wrongPassword);
    await loginPage.locator("button[type='submit']").click();
    await loginPage.waitForTimeout(250);
    if (!loginPage.url().includes("/login")) {
      failures.push("[auth-flow] /login did not reject wrong password.");
    }

    // Correct password should authenticate and redirect to /dashboard
    await loginPage.fill("#password", validPassword);
    await loginPage.locator("button[type='submit']").click();
    await loginPage.waitForURL((u) => u.pathname.startsWith("/dashboard"), { timeout: 5000 });

    await loginCtx.close();

    // Reduced-motion check on /login
    authState.initialized = true;
    authState.authenticated = false;
    await runReducedMotionCheck(browser, baseUrl, "/login/", failures);
  } finally {
    server.close();
  }

  return totalChecks;
}

async function main() {
  if (!fs.existsSync(OUT_DIR)) {
    console.error(`Static export directory not found: ${OUT_DIR}`);
    process.exit(1);
  }
  if (SCREENSHOT_DIR) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  const playwright = loadPlaywright();
  const browser = await launchBrowser(playwright);
  const failures = [];
  let totalChecks = 0;

  try {
    if (MODE === "auth") {
      totalChecks = await runAuthAudit(browser, failures);
    } else {
      const routes = ROUTE_SETS[MODE];
      const { server, baseUrl } = await startServer(OUT_DIR);
      try {
        for (const theme of THEMES) {
          for (const vp of VIEWPORTS) {
            const ctx = await browser.newContext({
              viewport: { width: vp.width, height: vp.height },
              locale: "ja-JP",
            });
            await ctx.addCookies([{ name: "theme_mode", value: theme, url: baseUrl }]);
            const page = await ctx.newPage();

            const net = { externalUrls: [], failedRequests: [], consoleErrors: [], pageErrors: [] };
            await page.route("**/*", (route) => {
              const url = route.request().url();
              if (!isLocalOrigin(url)) {
                net.externalUrls.push(url);
                void route.abort("blockedbyclient");
                return;
              }
              void route.continue();
            });
            page.on("response", (res) => {
              if (res.status() >= 400) net.failedRequests.push(`${res.status()} ${res.url()}`);
            });
            page.on("requestfailed", (req) => {
              const err = req.failure()?.errorText ?? "failed";
              if (!err.includes("ERR_ABORTED")) net.failedRequests.push(`${err} ${req.url()}`);
            });
            page.on("console", (msg) => {
              if (msg.type() === "error") net.consoleErrors.push(msg.text());
            });
            page.on("pageerror", (err) => net.pageErrors.push(String(err)));

            for (const r of routes) {
              net.externalUrls.length = 0;
              net.failedRequests.length = 0;
              net.consoleErrors.length = 0;
              net.pageErrors.length = 0;

              const label = `${MODE}/${r.id}/${theme}/${vp.name}`;
              totalChecks += 1;

              await page.goto(`${baseUrl}/${r.subpath}`, { waitUntil: "networkidle" });
              await page.waitForTimeout(450);

              const res = await auditCurrentPage(page);
              recordPageAuditFailures(failures, label, net, res);

              if (
                SCREENSHOT_DIR &&
                (vp.name === "1440" || (vp.name === "390" && theme === "dark") || vp.name === "2560")
              ) {
                const shotPath = path.join(SCREENSHOT_DIR, `${MODE}-${r.id}-${theme}-${vp.name}.png`);
                await page.screenshot({ path: shotPath, fullPage: vp.name === "1440" });
              }
            }

            await ctx.close();
          }
        }

        if (MODE === "defense" || MODE === "full") {
          await runInteractiveChecks(browser, baseUrl, failures);
        }
      } finally {
        server.close();
      }
    }
  } finally {
    await browser.close();
  }

  console.log(`Liminwall Console UI audit (${MODE}) checked ${totalChecks} route/theme/viewport combinations.`);
  if (failures.length > 0) {
    console.error(`FAILED (${failures.length} issue(s)):`);
    for (const f of failures) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }
  console.log(`ALL CHECKS PASSED (${MODE}, 0 failures).`);
}

await main();
