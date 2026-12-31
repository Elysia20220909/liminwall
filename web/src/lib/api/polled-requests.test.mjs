// A poll gives up on a request after its time limit and aborts it. That frees the connection only if
// every function on the way hands the signal on to fetch.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

// The sources use the `@/` alias and extensionless paths, which Node does not resolve by itself.
const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
function sourceFile(specifier, parentURL) {
  if (specifier.startsWith("@/")) return path.join(src, specifier.slice(2));
  if (specifier.startsWith(".") && parentURL?.startsWith("file:") && !path.extname(specifier))
    return path.resolve(path.dirname(fileURLToPath(parentURL)), specifier);
  return null;
}
registerHooks({
  resolve(specifier, context, nextResolve) {
    const file = sourceFile(specifier, context.parentURL);
    if (file !== null && existsSync(`${file}.ts`)) return nextResolve(pathToFileURL(`${file}.ts`).href, context);
    return nextResolve(specifier, context);
  },
  // HttpError in client.ts uses a parameter property. Node only strips types, so compile that file here.
  load(url, context, nextLoad) {
    if (!url.endsWith("/lib/api/client.ts")) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
const { api } = await import("../api.ts");
const { liveLoopApi } = await import("../closedloop-live-api.ts");
const { rangeLoopApi } = await import("../closedloop-range-api.ts");
const { sideAPI } = await import("../side-questions.ts");

const POLLED = {
  task: (signal) => api.task("1", signal),
  stats: (signal) => api.stats("1", signal),
  tokenStats: (signal) => api.tokenStats("1", signal),
  chatStatus: (signal) => api.chatStatus("1", signal),
  taskLLMResolution: (signal) => api.taskLLMResolution("1", signal),
  taskIntentAssets: (signal) => api.taskIntentAssets("1", signal),
  interceptTask: (signal) => api.interceptTask("1", signal),
  intentsPage: (signal) => api.intentsPage("1", 0, 300, signal),
  explorationGraph: (signal) => api.explorationGraph("1", signal),
  taskContainment: (signal) => api.taskContainment("1", signal),
  "live closed loop": (signal) => liveLoopApi.get("1", signal),
  "range closed loop": (signal) => rangeLoopApi.get("1", signal),
  "side question history": (signal) => sideAPI.history("/api/tasks/1/chat", 0, signal),
};

for (const [name, request] of Object.entries(POLLED)) {
  test(`the ${name} poll can abort its request`, async (t) => {
    const { signal } = new AbortController();
    const fetched = t.mock.method(globalThis, "fetch", async () => Response.json({}));
    await request(signal);
    assert.equal(fetched.mock.callCount(), 1);
    assert.equal(fetched.mock.calls[0].arguments[1].signal, signal);
  });
}
