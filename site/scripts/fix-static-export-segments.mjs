#!/usr/bin/env node
/**
 * Workaround for Next.js 16.4 static export on Windows:
 * `next/dist/export/index.js` builds segment paths with `path.relative()` (emitting `\`
 * on Windows) before calling `convertSegmentPathToStaticExportFilename()` (which only
 * converts `/`), creating nested `__next.<group>/<seg>/<leaf>.txt` directories instead
 * of flat `__next.<group>.<seg>.<leaf>.txt` files.
 *
 * This script flattens any nested `__next.*` directories in `site/out/` into the exact
 * dot-delimited filenames expected by the Next.js App Router client on static hosts.
 * On POSIX systems where Next.js already emits flat files, it is a clean no-op.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "..", "out");

function flattenNestedSegmentDir(parentDir, segmentRootName) {
  const segmentRootPath = path.join(parentDir, segmentRootName);
  let moved = 0;

  function walk(curDir, relParts) {
    for (const entry of fs.readdirSync(curDir, { withFileTypes: true })) {
      const full = path.join(curDir, entry.name);
      if (entry.isDirectory()) {
        walk(full, [...relParts, entry.name]);
      } else if (entry.isFile()) {
        const flatName = [segmentRootName, ...relParts, entry.name].join(".");
        const dest = path.join(parentDir, flatName);
        fs.copyFileSync(full, dest);
        moved++;
      }
    }
  }

  walk(segmentRootPath, []);
  fs.rmSync(segmentRootPath, { recursive: true, force: true });
  return moved;
}

function walkOut(dir) {
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith("__next.")) {
      count += flattenNestedSegmentDir(dir, entry.name);
    } else {
      count += walkOut(path.join(dir, entry.name));
    }
  }
  return count;
}

if (fs.existsSync(OUT_DIR)) {
  const flattened = walkOut(OUT_DIR);
  if (flattened > 0) {
    console.log(
      `fix-static-export-segments: flattened ${flattened} Windows RSC segment files in site/out/.`,
    );
  }
}
