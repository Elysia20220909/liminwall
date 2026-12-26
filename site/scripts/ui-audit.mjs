#!/usr/bin/env node
/**
 * Liminwall Official Website — Automated Real-Browser Quality Audit (Playwright)
 *
 * Verifies:
 *  1. Zero dead internal links across every exported HTML file in site/out/
 *  2. Zero external network requests (self-hosted fonts & local assets only)
 *  3. Root "/" auto-redirect for ja-JP -> /ja/, en-US -> /en/, and ?stay=1 static gate
 *  4. Full bilingual matrix (ja/en x light/dark x 390/768/1440 [+2560 with --wide]) across all 7 routes:
 *     - zero console errors, pageerrors, failed requests, broken images, leaked NaN/undefined
 *     - <html lang>, canonical, hreflang ja/en/x-default
 *     - 0px horizontal overflow
 *     - composited WCAG 2.1 AA contrast (>= 4.5:1 normal, >= 3.0:1 large text)
 *     - strict motion cap (all transition/animation durations <= 0.18s)
 *     - tabular-nums enforcement on tables/keycaps/tabular counters
 *  5. Interactive verification:
 *     - Light/Dark toggle & reload persistence
 *     - JA <-> EN subpath-preserving switch (/ja/rfcs/ <-> /en/rfcs/)
 *     - Instrument #1 (ICE 5-stage FSM click + ArrowRight, SHA-256 chain update, AI_OVERRIDE: DENIED)
 *     - Instrument #2 (Liminal Inspector 4 probes, REAL_DB_READ: 0 B)
 *     - Instrument #3 (PQC 6-layer tabs)
 *     - RFC Explorer live search, 0-match empty state, and reset
 *     - Command Search (Ctrl+K open, search, Escape close, exact focus restoration)
 *     - prefers-reduced-motion: reduce (0 running animations, 0s max transitionDuration)
 */

import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(__dirname, "..");
const OUT_DIR = path.join(SITE_DIR, "out");

const args = process.argv.slice(2);
const INCLUDE_WIDE = args.includes("--wide");
const outFlagIdx = args.indexOf("--out");
const SCREENSHOT_DIR =
  outFlagIdx !== -1 && args[outFlagIdx + 1] ? path.resolve(args[outFlagIdx + 1]) : null;

const ROUTES = [
  { id: "home", subpath: "" },
  { id: "quickstart", subpath: "quickstart/" },
  { id: "rfcs", subpath: "rfcs/" },
  { id: "detections", subpath: "detections/" },
  { id: "whitehat", subpath: "legal/whitehat/" },
  { id: "terms", subpath: "legal/terms/" },
  { id: "notice", subpath: "legal/notice/" },
];

const LOCALES = ["ja", "en"];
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
  ".xml": "application/xml; charset=utf-8",
  ".ico": "image/x-icon",
};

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
  throw new Error(
    "Playwright not found. Set PLAYWRIGHT_PATH or install playwright in a reachable workspace.",
  );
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
    throw new Error("Unable to launch Chromium, Chrome, or Edge for Playwright audit.");
  }
}

function collectHtmlFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectHtmlFiles(full, out);
    } else if (entry.name.endsWith(".html")) {
      out.push(full);
    }
  }
  return out;
}

function verifyStaticLinks(failures) {
  const htmlFiles = collectHtmlFiles(OUT_DIR);
  if (htmlFiles.length === 0) {
    failures.push(`No exported HTML files found in ${OUT_DIR}`);
    return 0;
  }
  let checked = 0;
  const hrefRegex = /href="(\/[^"]*)"/g;
  for (const file of htmlFiles) {
    const content = fs.readFileSync(file, "utf8");
    const relFile = path.relative(OUT_DIR, file);
    for (const match of content.matchAll(hrefRegex)) {
      const raw = match[1];
      if (raw.startsWith("//")) continue;
      const cleanPath = raw.split("#")[0].split("?")[0];
      if (!cleanPath) continue;
      checked++;
      const diskPath = path.join(OUT_DIR, cleanPath.replace(/^\/+/, ""));
      const existsExact = fs.existsSync(diskPath) && fs.statSync(diskPath).isFile();
      const existsIndex =
        fs.existsSync(path.join(diskPath, "index.html")) &&
        fs.statSync(path.join(diskPath, "index.html")).isFile();
      if (!existsExact && !existsIndex) {
        failures.push(`Dead internal link "${raw}" referenced from ${relFile}`);
      }
    }
  }
  return checked;
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlObj = new URL(req.url || "/", "http://127.0.0.1");
      const rel = decodeURIComponent(urlObj.pathname).replace(/^\/+/, "");
      let filePath = path.join(OUT_DIR, rel);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, "index.html");
      } else if (!fs.existsSync(filePath) && fs.existsSync(`${filePath}.html`)) {
        filePath = `${filePath}.html`;
      }

      if (!filePath.startsWith(OUT_DIR) || !fs.existsSync(filePath)) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME[ext] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function inspectCurrentPage(page, expectedLocale, expectedTheme, routeLabel) {
  const result = await page.evaluate(
    ({ expectedLocale: expLoc, expectedTheme: expTheme }) => {
      const issues = [];

      function parseCssColor(str) {
        if (!str || str === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
        const m = str.match(
          /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)/i,
        );
        if (!m) return null;
        return {
          r: Number(m[1]),
          g: Number(m[2]),
          b: Number(m[3]),
          a: m[4] === undefined ? 1 : Number(m[4]),
        };
      }

      function composite(fg, bg) {
        const a = fg.a;
        return {
          r: fg.r * a + bg.r * (1 - a),
          g: fg.g * a + bg.g * (1 - a),
          b: fg.b * a + bg.b * (1 - a),
          a: 1,
        };
      }

      function luminance(c) {
        const vals = [c.r, c.g, c.b].map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2];
      }

      function ratio(c1, c2) {
        const l1 = luminance(c1);
        const l2 = luminance(c2);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      }

      function getEffectiveBg(el) {
        const chain = [];
        let cur = el;
        while (cur && cur.nodeType === 1) {
          const bg = parseCssColor(getComputedStyle(cur).backgroundColor);
          if (bg && bg.a > 0) chain.push(bg);
          cur = cur.parentElement;
        }
        const rootFallback = document.documentElement.classList.contains("dark")
          ? { r: 9, g: 11, b: 14, a: 1 }
          : { r: 246, g: 247, b: 249, a: 1 };
        let acc = rootFallback;
        for (let i = chain.length - 1; i >= 0; i--) {
          acc = composite(chain[i], acc);
        }
        return acc;
      }

      function isVisible(el) {
        const style = getComputedStyle(el);
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          Number(style.opacity) === 0
        ) {
          return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      }

      // 1. HTML lang & theme
      const actualLang = document.documentElement.getAttribute("lang");
      if (expLoc && actualLang !== expLoc) {
        issues.push(`Expected <html lang="${expLoc}">, got "${actualLang}"`);
      }
      const isDark = document.documentElement.classList.contains("dark");
      if (expTheme === "dark" && !isDark) issues.push("Expected dark theme class on <html>");
      if (expTheme === "light" && isDark) issues.push("Unexpected dark theme class in light mode");

      // 2. Canonical, hreflang, and OGP / Twitter card meta
      const canonical = document.querySelector('link[rel="canonical"]');
      if (!canonical?.getAttribute("href")) issues.push("Missing <link rel='canonical'>");
      for (const hl of ["ja", "en", "x-default"]) {
        const link = document.querySelector(`link[rel="alternate"][hreflang="${hl}"]`);
        if (!link?.getAttribute("href")) issues.push(`Missing hreflang="${hl}" link`);
      }
      const ogImg =
        document.querySelector('meta[property="og:image"]')?.getAttribute("content") || "";
      if (expLoc && !ogImg.endsWith(`/og/${expLoc}.png`)) {
        issues.push(`Expected og:image ending with /og/${expLoc}.png, got "${ogImg}"`);
      }
      const twCard =
        document.querySelector('meta[name="twitter:card"]')?.getAttribute("content") || "";
      if (twCard !== "summary_large_image") {
        issues.push(`Expected twitter:card=summary_large_image, got "${twCard}"`);
      }
      const twImg =
        document.querySelector('meta[name="twitter:image"]')?.getAttribute("content") || "";
      if (expLoc && !twImg.endsWith(`/og/${expLoc}.png`)) {
        issues.push(`Expected twitter:image ending with /og/${expLoc}.png, got "${twImg}"`);
      }

      // 3. Horizontal overflow
      const overflowX = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      if (overflowX > 0) {
        issues.push(
          `Horizontal overflow: scrollWidth(${document.documentElement.scrollWidth}) > clientWidth(${document.documentElement.clientWidth})`,
        );
      }

      // 4. Broken images
      for (const img of Array.from(document.querySelectorAll("img"))) {
        if (!isVisible(img)) continue;
        if (!img.complete || img.naturalWidth === 0) {
          issues.push(`Broken image: ${img.getAttribute("src")}`);
        }
      }

      // 5. Leaked strings (walk visible text nodes only, skipping scripts/styles)
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const chunks = [];
      let textNode = walker.nextNode();
      while (textNode) {
        const parentTag = textNode.parentElement?.tagName;
        if (parentTag !== "SCRIPT" && parentTag !== "STYLE" && parentTag !== "NOSCRIPT") {
          chunks.push(textNode.textContent || "");
        }
        textNode = walker.nextNode();
      }
      const text = chunks.join(" ");
      for (const leaked of [
        "NaN",
        "undefined",
        "[object Object]",
        "{count}",
        "{shown}",
        "{total}",
      ]) {
        const escaped = leaked.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const pattern = leaked.startsWith("{")
          ? new RegExp(escaped)
          : new RegExp(`\\b${escaped}\\b`);
        if (pattern.test(text)) {
          issues.push(`Leaked literal "${leaked}" in rendered body text`);
        }
      }

      // 6. Motion cap <= 0.18s & composited WCAG AA contrast & tabular-nums
      let maxTransitionSec = 0;
      let maxAnimationSec = 0;
      let minContrast = 21;
      const contrastFailures = [];

      const allEls = Array.from(document.querySelectorAll("body *"));
      for (const el of allEls) {
        const style = getComputedStyle(el);

        for (const durStr of style.transitionDuration.split(",")) {
          const val = Number.parseFloat(durStr.trim());
          if (!Number.isNaN(val) && val > maxTransitionSec) maxTransitionSec = val;
        }
        const iterCounts = style.animationIterationCount.split(",");
        style.animationDuration.split(",").forEach((durStr, idx) => {
          const iter = (iterCounts[idx] || iterCounts[0] || "1").trim();
          const val = Number.parseFloat(durStr.trim());
          if (iter !== "infinite" && !Number.isNaN(val) && val > maxAnimationSec) {
            maxAnimationSec = val;
          }
        });

        if (!isVisible(el)) continue;

        // Check direct non-empty text nodes for contrast
        let hasDirectText = false;
        for (const child of el.childNodes) {
          if (child.nodeType === 3 && child.textContent && child.textContent.trim().length > 0) {
            hasDirectText = true;
            break;
          }
        }
        if (hasDirectText) {
          // Skip sr-only visually hidden helpers (1x1 clipped)
          const rect = el.getBoundingClientRect();
          if (!(rect.width <= 2 && rect.height <= 2)) {
            const fgRaw = parseCssColor(style.color);
            if (fgRaw && fgRaw.a > 0) {
              const bg = getEffectiveBg(el);
              const fg = composite(fgRaw, bg);
              const cr = ratio(fg, bg);
              if (cr < minContrast) minContrast = cr;
              const fontSize = Number.parseFloat(style.fontSize) || 15;
              const fontWeight = Number.parseInt(style.fontWeight, 10) || 400;
              const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
              const threshold = isLarge ? 3.0 : 4.5;
              if (cr < threshold) {
                contrastFailures.push(
                  `${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 32)}" contrast ${cr.toFixed(2)}:1 < ${threshold}:1`,
                );
              }
            }
          }
        }

        // Check tabular-nums on numeric containers
        if (el.matches("table, td, th, kbd, .tabular")) {
          if (!style.fontVariantNumeric.includes("tabular-nums")) {
            issues.push(`Element ${el.tagName.toLowerCase()} missing tabular-nums`);
          }
        }
      }

      if (maxTransitionSec > 0.181) {
        issues.push(`Transition duration ${maxTransitionSec.toFixed(3)}s exceeds 0.18s ceiling`);
      }
      if (maxAnimationSec > 0.181) {
        issues.push(`Animation duration ${maxAnimationSec.toFixed(3)}s exceeds 0.18s ceiling`);
      }
      if (contrastFailures.length > 0) {
        issues.push(...contrastFailures.slice(0, 6));
      }

      return { issues, minContrast, maxTransitionSec, maxAnimationSec };
    },
    { expectedLocale, expectedTheme },
  );

  return {
    routeLabel,
    ...result,
  };
}

async function run() {
  if (!fs.existsSync(OUT_DIR)) {
    console.error(`FAIL: Static export directory missing: ${OUT_DIR}. Run "bun run build" first.`);
    process.exit(1);
  }
  if (SCREENSHOT_DIR) {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  }

  const failures = [];
  const checkedLinks = verifyStaticLinks(failures);
  for (const loc of LOCALES) {
    const ogFile = path.join(OUT_DIR, "og", `${loc}.png`);
    if (!fs.existsSync(ogFile)) {
      failures.push(`Missing exported OGP image: ${ogFile}`);
    } else {
      const buf = fs.readFileSync(ogFile);
      if (buf.length < 24 || buf.readUInt32BE(16) !== 1200 || buf.readUInt32BE(20) !== 630) {
        failures.push(`Invalid OGP PNG dimensions for ${ogFile}`);
      }
    }
  }
  console.log(
    `[1/4] Static HTML link crawl checked ${checkedLinks} internal links + verified exported OGP PNGs.`,
  );

  const playwright = loadPlaywright();
  const { server, baseUrl } = await startStaticServer();
  const browser = await launchBrowser(playwright);

  let totalMatrixChecks = 0;
  let globalMinContrast = 21;
  let globalMaxTransition = 0;

  try {
    // 2. Root "/" redirect & static gate check
    console.log("[2/4] Verifying root '/' locale redirect & '?stay=1' gate...");
    for (const [browserLocale, expectedPath] of [
      ["ja-JP", "/ja/"],
      ["en-US", "/en/"],
    ]) {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        locale: browserLocale,
      });
      const page = await ctx.newPage();
      await page.route("**/*", (route) => {
        const url = route.request().url();
        if (!url.startsWith(baseUrl)) {
          failures.push(`External request blocked on root redirect (${browserLocale}): ${url}`);
          return route.abort();
        }
        return route.continue();
      });
      await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
      await page.waitForURL(`**${expectedPath}`, { timeout: 5000 });
      const actualPath = new URL(page.url()).pathname;
      if (actualPath !== expectedPath) {
        failures.push(
          `Root redirect for ${browserLocale} went to ${actualPath}, expected ${expectedPath}`,
        );
      }
      await ctx.close();
    }

    // Static gate /?stay=1
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/?stay=1`, { waitUntil: "networkidle" });
      const gateRes = await inspectCurrentPage(page, "ja", "light", "/?stay=1");
      for (const issue of gateRes.issues) failures.push(`/?stay=1: ${issue}`);
      await ctx.close();
    }

    // 3. Full matrix audit across ja/en x light/dark x viewports x 7 routes
    console.log(
      `[3/4] Running full matrix audit (${LOCALES.length} locales x ${THEMES.length} themes x ${VIEWPORTS.length} viewports x ${ROUTES.length} routes)...`,
    );

    const screenshotTargets = new Set([
      "ja-light-1440-home",
      "ja-dark-1440-home",
      "en-light-1440-home",
      "en-dark-1440-home",
      "ja-light-390-home",
      "ja-dark-390-home",
      "en-dark-2560-home",
      "ja-dark-1440-rfcs",
      "en-light-1440-detections",
      "ja-light-1440-quickstart",
      "ja-dark-1440-terms",
    ]);

    for (const locale of LOCALES) {
      for (const theme of THEMES) {
        for (const vp of VIEWPORTS) {
          const ctx = await browser.newContext({
            viewport: { width: vp.width, height: vp.height },
            colorScheme: theme,
          });
          await ctx.addInitScript((t) => {
            if (window.top === window && !sessionStorage.getItem("__audit_theme_init")) {
              localStorage.setItem("liminwall-theme", t);
              sessionStorage.setItem("__audit_theme_init", "1");
            }
          }, theme);

          const page = await ctx.newPage();
          const pageErrors = [];
          page.on("console", (msg) => {
            if (msg.type() === "error") pageErrors.push(`console.error: ${msg.text()}`);
          });
          page.on("pageerror", (err) => {
            pageErrors.push(`pageerror: ${err.message}`);
          });
          await page.route("**/*", (route) => {
            const url = route.request().url();
            if (!url.startsWith(baseUrl)) {
              pageErrors.push(`Blocked external request: ${url}`);
              return route.abort();
            }
            return route.continue();
          });

          for (const route of ROUTES) {
            pageErrors.length = 0;
            const url = `${baseUrl}/${locale}/${route.subpath}`;
            const label = `${locale}-${theme}-${vp.name}-${route.id}`;
            const resp = await page.goto(url, { waitUntil: "networkidle" });
            if (!resp || resp.status() >= 400) {
              failures.push(`${label}: HTTP status ${resp ? resp.status() : "null"}`);
              continue;
            }
            const res = await inspectCurrentPage(page, locale, theme, label);
            totalMatrixChecks++;
            if (res.minContrast < globalMinContrast) globalMinContrast = res.minContrast;
            if (res.maxTransitionSec > globalMaxTransition) {
              globalMaxTransition = res.maxTransitionSec;
            }
            for (const err of pageErrors) failures.push(`${label}: ${err}`);
            for (const issue of res.issues) failures.push(`${label}: ${issue}`);

            if (SCREENSHOT_DIR && screenshotTargets.has(label)) {
              await page.screenshot({
                path: path.join(SCREENSHOT_DIR, `${label}.png`),
                fullPage: false,
              });
              if (label === "ja-light-1440-home") {
                await page.locator('[data-testid="instrument-liminal"]').scrollIntoViewIfNeeded();
                await page.screenshot({
                  path: path.join(SCREENSHOT_DIR, "ja-light-1440-liminal.png"),
                  fullPage: false,
                });
                await page.locator('[data-testid="instrument-pqc"]').scrollIntoViewIfNeeded();
                await page.screenshot({
                  path: path.join(SCREENSHOT_DIR, "ja-light-1440-pqc.png"),
                  fullPage: false,
                });
                await page.locator('[data-testid="screenshot-gallery"]').scrollIntoViewIfNeeded();
                await page.screenshot({
                  path: path.join(SCREENSHOT_DIR, "ja-light-1440-gallery.png"),
                  fullPage: false,
                });
              }
            }
          }

          await ctx.close();
        }
      }
    }

    // 4. Interactive checks (theme toggle persistence, locale subpath swap, 3 instruments, RFC filter, Ctrl+K focus restore, reduced motion)
    console.log("[4/4] Running interactive & prefers-reduced-motion verification...");
    {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        colorScheme: "light",
      });
      const page = await ctx.newPage();
      await page.route("**/*", (route) => {
        if (!route.request().url().startsWith(baseUrl)) {
          failures.push(`External request in interactive test: ${route.request().url()}`);
          return route.abort();
        }
        return route.continue();
      });

      // Home interactive checks
      await page.goto(`${baseUrl}/ja/`, { waitUntil: "networkidle" });

      // Theme toggle + reload persistence
      const beforeDark = await page.evaluate(() =>
        document.documentElement.classList.contains("dark"),
      );
      await page.locator('[data-testid="theme-toggle"]').click();
      const afterToggleDark = await page.evaluate(() =>
        document.documentElement.classList.contains("dark"),
      );
      if (afterToggleDark === beforeDark) {
        failures.push("Theme toggle did not flip html.dark class");
      }
      await page.reload({ waitUntil: "networkidle" });
      const afterReloadDark = await page.evaluate(() =>
        document.documentElement.classList.contains("dark"),
      );
      if (afterReloadDark !== afterToggleDark) {
        failures.push("Theme toggle preference did not persist across reload");
      }

      // Instrument #1: ICE 5-Stage FSM via click + ArrowRight
      const whiteTab = page.locator('[data-testid="ice-tab-white"]');
      await whiteTab.click();
      const seenHashes = new Set();
      for (let i = 0; i < 5; i++) {
        const hashText = await page.locator('[data-testid="ice-hash-chain"]').innerText();
        const aiOverride = await page.locator('[data-testid="ice-ai-override"]').innerText();
        seenHashes.add(hashText);
        if (!aiOverride.includes("DENIED")) {
          failures.push(`ICE level ${i + 1} missing AI_OVERRIDE: DENIED`);
        }
        if (i < 4) await page.keyboard.press("ArrowRight");
      }
      if (seenHashes.size !== 5) {
        failures.push(`ICE FSM expected 5 distinct SHA-256 chain entries, saw ${seenHashes.size}`);
      }

      // Instrument #2: Liminal Inspector 4 probes
      for (const probeId of ["env", "bypass", "corridor", "canary"]) {
        await page.locator(`[data-testid="liminal-tab-${probeId}"]`).click();
        const dbRead = await page.locator('[data-testid="liminal-db-read"]').innerText();
        if (!dbRead.includes("0 B")) {
          failures.push(
            `Liminal probe ${probeId} did not assert 0 B real DB read (got: ${dbRead})`,
          );
        }
      }

      // Instrument #3: PQC 6 layers via keyboard
      const pqcFirstTab = page.locator('[data-testid="instrument-pqc"] [role="tab"]').first();
      await pqcFirstTab.click();
      for (let i = 0; i < 5; i++) {
        await page.keyboard.press("ArrowRight");
      }
      const pqcLastSelected = await page
        .locator('[data-testid="instrument-pqc"] [role="tab"]')
        .nth(5)
        .getAttribute("aria-selected");
      if (pqcLastSelected !== "true") {
        failures.push("PQC stack keyboard navigation did not reach layer 6");
      }

      // Command Search Ctrl+K + search + Esc focus restoration
      const searchTrigger = page.locator('[data-testid="search-trigger"]');
      await searchTrigger.focus();
      await page.keyboard.press("Control+k");
      const dialog = page.locator('[role="dialog"][aria-modal="true"]');
      if (!(await dialog.isVisible())) {
        failures.push("CommandSearch dialog did not open on Ctrl+K");
      } else {
        await page.keyboard.type("0009");
        const dialogText = await dialog.innerText();
        if (!dialogText.includes("RFC 0009")) {
          failures.push("CommandSearch failed to match RFC 0009");
        }
        await page.keyboard.press("Escape");
        if (await dialog.isVisible()) {
          failures.push("CommandSearch dialog did not close on Escape");
        }
        const restored = await page.evaluate(
          () => document.activeElement?.getAttribute("data-testid") === "search-trigger",
        );
        if (!restored) {
          failures.push("CommandSearch Escape did not restore focus to search-trigger");
        }
      }

      // RFC Explorer + Locale Subpath Preservation (/ja/rfcs/ -> /en/rfcs/)
      await page.goto(`${baseUrl}/ja/rfcs/`, { waitUntil: "networkidle" });
      await page.locator('[data-testid="rfc-search-input"]').fill("zzzz-no-match-xyz");
      if (!(await page.locator('[data-testid="rfc-empty-state"]').isVisible())) {
        failures.push("RFC Explorer did not render empty state for 0-match query");
      }
      await page.locator('[data-testid="rfc-reset-button"]').click();
      const countAfterReset = await page.locator('[data-testid="rfc-count"]').innerText();
      if (!countAfterReset.includes("11")) {
        failures.push(`RFC Explorer reset did not restore all 11 RFCs (got: ${countAfterReset})`);
      }

      await page.locator('[data-testid="locale-switch"]').click();
      await page.waitForURL("**/en/rfcs/", { timeout: 5000 });
      const switchedLang = await page.evaluate(() => document.documentElement.getAttribute("lang"));
      if (switchedLang !== "en") {
        failures.push(
          `Locale switch from /ja/rfcs/ did not update lang to en (got: ${switchedLang})`,
        );
      }

      await ctx.close();
    }

    // prefers-reduced-motion: reduce check
    {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
      });
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/ja/`, { waitUntil: "networkidle" });
      const rmStats = await page.evaluate(() => {
        const running = document.getAnimations().filter((a) => a.playState === "running").length;
        let maxTrans = 0;
        for (const el of Array.from(document.querySelectorAll("body *"))) {
          const style = getComputedStyle(el);
          for (const d of style.transitionDuration.split(",")) {
            const v = Number.parseFloat(d.trim());
            if (!Number.isNaN(v) && v > maxTrans) maxTrans = v;
          }
        }
        return { running, maxTrans };
      });
      if (rmStats.running > 0) {
        failures.push(`prefers-reduced-motion: reduce had ${rmStats.running} running animations`);
      }
      if (rmStats.maxTrans > 0) {
        failures.push(
          `prefers-reduced-motion: reduce had non-zero transitionDuration (${rmStats.maxTrans}s)`,
        );
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  console.log(
    `Audit summary: ${totalMatrixChecks} matrix pages checked | min WCAG contrast = ${globalMinContrast.toFixed(2)}:1 | max transition = ${globalMaxTransition.toFixed(3)}s | failures = ${failures.length}`,
  );
  if (failures.length > 0) {
    console.error("\nFAILURES:");
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log("ALL PLAYWRIGHT AUDIT GATES PASSED.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
