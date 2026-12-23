import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(LIB_DIR, "..");

const BASELINE_TYPES_EXPORTS = [
  "ActiveFindingRetest",
  "Activity",
  "ActivityKind",
  "Agent",
  "AgentDetail",
  "AgentTrigger",
  "ArchiveBatchItem",
  "Asset",
  "AssetInterceptAction",
  "AssetInterceptKind",
  "AssetInterceptRule",
  "AssetInterceptRuleInput",
  "AssetNode",
  "AssetRel",
  "AssetType",
  "Audit",
  "AuditEntry",
  "BatchCategoryItem",
  "BatchControlItem",
  "ChatAttachment",
  "CommandRecord",
  "Company",
  "CompanyScopeKind",
  "CompanyScopeMutation",
  "CompanyScopeRule",
  "ConstraintKind",
  "ConvTokenSummary",
  "Conversation",
  "CoverageAssetRef",
  "CoverageAssetRefs",
  "CoverageGraphData",
  "CoverageGraphEdge",
  "CoverageGraphNode",
  "DailyTokenBucket",
  "DeleteTaskOptions",
  "DeleteTaskResult",
  "Edge",
  "EngineMode",
  "EvidenceBodyPreview",
  "ExplorationNodePage",
  "ExplorationNodeQuery",
  "ExploreKind",
  "ExploreRel",
  "Finding",
  "FindingAsset",
  "FindingAssetKind",
  "FindingAssetNode",
  "FindingAssetTree",
  "FindingDeepenResponse",
  "FindingGroup",
  "FindingGroupsPage",
  "FindingQuery",
  "FindingRetest",
  "FindingStats",
  "FindingStatus",
  "FindingTaskOption",
  "FindingTraffic",
  "FindingTrafficBinding",
  "FindingTrafficDetail",
  "FindingsPage",
  "GameAchievementMeta",
  "GameActionID",
  "GameActionMeta",
  "GameAuditEntry",
  "GameCatalogResponse",
  "GameHistoryItem",
  "GameICELevel",
  "GameInterrupt",
  "GameInterruptResult",
  "GameLLMProfileOption",
  "GameLogEntry",
  "GameModuleID",
  "GameModuleMeta",
  "GameNode",
  "GameNodeKind",
  "GameNodeStatus",
  "GamePhase",
  "GameProgress",
  "GameRuleCandidate",
  "GameRuleDryRunPreview",
  "GameRuleEvalSummary",
  "GameRunOptions",
  "GameRunState",
  "GameRunStatus",
  "GameStageMeta",
  "ICEDecoySpec",
  "ICEDecoysResponse",
  "ICEEvent",
  "ICEEvidenceRecord",
  "ICEEvidenceResponse",
  "ICELiminalStats",
  "ICELockdownInfo",
  "ICERevokeResult",
  "ICERevokedSession",
  "ICEStatus",
  "IntentAsset",
  "IntentState",
  "InterceptAction",
  "InterceptApprovalFilter",
  "InterceptApprovalRow",
  "InterceptAudit",
  "InterceptDetail",
  "InterceptExecution",
  "InterceptMatchTarget",
  "InterceptMatchType",
  "InterceptPending",
  "InterceptReviewInput",
  "InterceptRule",
  "JudgeConfig",
  "LLMAuditProfile",
  "LLMPoolMember",
  "LLMPoolStatus",
  "LLMProfile",
  "LLMRecordDetail",
  "LLMRecordItem",
  "LLMRetryOverride",
  "LLMRetryPolicy",
  "LLMRetryRule",
  "LLMTask",
  "LLMTransition",
  "LogLine",
  "MCPServer",
  "MCPTool",
  "MissingSkill",
  "ModelTokenStat",
  "NewAssetType",
  "NodeState",
  "NotificationChannel",
  "NotificationDelivery",
  "NotificationFilter",
  "NotificationKind",
  "NotificationMeta",
  "ProfileDayUsage",
  "ProfileUsage",
  "PromptVar",
  "PromptVersion",
  "SSProject",
  "SSTask",
  "ScopeRow",
  "Session",
  "SessionRole",
  "SessionStatus",
  "SessionTokenUsage",
  "Settings",
  "Severity",
  "SkillCall",
  "SkillItem",
  "Stats",
  "TargetOwnership",
  "Task",
  "TaskArchive",
  "TaskArchivePage",
  "TaskArchiveState",
  "TaskArchiveTokenStats",
  "TaskAssetItem",
  "TaskAssetMutation",
  "TaskAssetRef",
  "TaskAssetScopeMutation",
  "TaskCategory",
  "TaskConstraint",
  "TaskGoal",
  "TaskLLMResolution",
  "TaskLLMResolutions",
  "TaskNode",
  "TaskScopeRow",
  "TaskStatus",
  "TaskTemplate",
  "TokenTotal",
  "TokenUsage",
  "Tool",
  "ToolStat",
  "TrafficDetail",
  "TrafficEvidenceRef",
  "TrafficEvidenceRole",
  "TrafficEvidenceSnapshot",
  "TrafficExchange",
  "TrafficHost",
  "TrafficResp",
  "UpdateCheck",
  "UpdateProgress",
  "UsageStats",
  "WorkspaceEntry",
  "WorkspaceFile",
  "WorkspaceListing",
];

const BASELINE_API_EXPORTS = ["HttpError", "api", "http", "openSse"];

const BASELINE_MOCK_DATA_EXPORTS = [
  "ACTIVE_TASK",
  "ContainmentEvent",
  "activity",
  "agentDetail",
  "agents",
  "assetRefsFor",
  "assets",
  "audit",
  "commandRecords",
  "companies",
  "convTokens",
  "conversationMessages",
  "conversations",
  "coverage",
  "coverageGraph",
  "dailyTokens",
  "explorationGraph",
  "findings",
  "frontier",
  "intents",
  "interceptDetails",
  "interceptHistory",
  "interceptPending",
  "interceptRules",
  "judgmentAnswers",
  "judgmentQuestions",
  "judgmentResult",
  "judgmentRuns",
  "llmConfig",
  "llmPool",
  "llmProfiles",
  "llmRecordDetail",
  "llmRecords",
  "mcpServers",
  "mcpToolsById",
  "missingSkills",
  "nodeAssetsFor",
  "settings",
  "skillCalls",
  "skills",
  "stats",
  "taskCategories",
  "taskContainment",
  "taskTemplates",
  "tasks",
  "tokenSessions",
  "tokenTotal",
  "tokenWorkers",
  "tools",
  "traffic",
  "trafficDetail",
  "trafficHosts",
  "workspaceList",
  "workspaceRead",
];

const BASELINE_MOCK_HANDLER_EXPORTS = ["mockHandle"];

function listTsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes(".test.")) {
      out.push(full);
    }
  }
  return out;
}

function resolveModuleFile(fromFile, spec) {
  let base;
  if (spec.startsWith("@/")) {
    base = path.join(SRC_DIR, spec.slice(2));
  } else if (spec.startsWith(".")) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else {
    return null;
  }
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return path.resolve(c);
    }
  }
  return null;
}

function extractImportSpecifiers(source) {
  const specs = [];
  const re = /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;
  for (const match of source.matchAll(re)) {
    specs.push(match[1]);
  }
  return specs;
}

function findCycles(graph) {
  const state = new Map();
  const stack = [];
  const cycles = [];

  function dfs(node) {
    state.set(node, 1);
    stack.push(node);
    for (const next of graph.get(node) ?? []) {
      const s = state.get(next) ?? 0;
      if (s === 1) {
        cycles.push([...stack.slice(stack.indexOf(next)), next]);
      } else if (s === 0) {
        dfs(next);
      }
    }
    stack.pop();
    state.set(node, 2);
  }

  for (const node of [...graph.keys()].sort()) {
    if ((state.get(node) ?? 0) === 0) {
      dfs(node);
    }
  }
  return cycles;
}

function collectExportedSymbols(entryFile, seen = new Set()) {
  const resolved = path.resolve(entryFile);
  if (seen.has(resolved)) return new Set();
  seen.add(resolved);
  const src = fs.readFileSync(resolved, "utf8");
  const symbols = new Set();

  for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:type|interface|function|const|let|class|enum)\s+([A-Za-z0-9_]+)/gm)) {
    symbols.add(m[1]);
  }
  for (const m of src.matchAll(/^export\s+(?:type\s+)?\{([^}]+)\}(?:\s+from\s+["']([^"']+)["'])?/gm)) {
    for (const item of m[1].split(",")) {
      const cleaned = item.replace(/\btype\b/g, "").trim();
      if (!cleaned) continue;
      const parts = cleaned.split(/\s+as\s+/);
      symbols.add((parts[1] ?? parts[0]).trim());
    }
  }
  for (const m of src.matchAll(/^export\s+\*\s+from\s+["']([^"']+)["']/gm)) {
    const target = resolveModuleFile(resolved, m[1]);
    if (target) {
      for (const sym of collectExportedSymbols(target, seen)) {
        symbols.add(sym);
      }
    }
  }
  return symbols;
}

test("cycle detector catches synthetic circular dependency", () => {
  const graph = new Map([
    ["a.ts", ["b.ts"]],
    ["b.ts", ["c.ts"]],
    ["c.ts", ["a.ts"]],
  ]);
  const cycles = findCycles(graph);
  assert.equal(cycles.length, 1);
  assert.deepEqual(cycles[0], ["a.ts", "b.ts", "c.ts", "a.ts"]);
});

test("web/src/lib has zero circular imports", () => {
  const files = listTsFiles(LIB_DIR);
  const libSet = new Set(files.map((f) => path.resolve(f)));
  const graph = new Map();
  for (const f of files) {
    const key = path.relative(LIB_DIR, f).replace(/\\/g, "/");
    const src = fs.readFileSync(f, "utf8");
    const deps = new Set();
    for (const spec of extractImportSpecifiers(src)) {
      const target = resolveModuleFile(f, spec);
      if (target && libSet.has(target) && target !== path.resolve(f)) {
        deps.add(path.relative(LIB_DIR, target).replace(/\\/g, "/"));
      }
    }
    graph.set(key, [...deps].sort());
  }
  const cycles = findCycles(graph);
  assert.deepEqual(
    cycles,
    [],
    `Circular imports detected in web/src/lib:\n${cycles.map((c) => c.join(" -> ")).join("\n")}`,
  );
});

test("web/src/lib public barrels preserve all baseline exported symbols", () => {
  const checks = [
    ["types.ts", BASELINE_TYPES_EXPORTS],
    ["api.ts", BASELINE_API_EXPORTS],
    [path.join("mock", "data.ts"), BASELINE_MOCK_DATA_EXPORTS],
    [path.join("mock", "handler.ts"), BASELINE_MOCK_HANDLER_EXPORTS],
  ];
  for (const [rel, expected] of checks) {
    const actual = collectExportedSymbols(path.join(LIB_DIR, rel));
    const missing = expected.filter((name) => !actual.has(name));
    assert.deepEqual(missing, [], `Missing exports in web/src/lib/${rel}: ${missing.join(", ")}`);
  }
});
