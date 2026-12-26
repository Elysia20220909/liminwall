// Mock dataset barrel — preserves every public export from '@/lib/mock/data'.
export { activity } from "./data/activity";
export { assets, companies, findings } from "./data/assets";
export { explorationGraph, frontier, intents } from "./data/exploration";
export {
  interceptDetails,
  interceptHistory,
  interceptPending,
  interceptRules,
} from "./data/intercept";
export {
  agentDetail,
  agents,
  judgmentAnswers,
  judgmentQuestions,
  judgmentResult,
  judgmentRuns,
  llmConfig,
  llmPool,
  llmProfiles,
  mcpServers,
  mcpToolsById,
  missingSkills,
  settings,
  skillCalls,
  skills,
  tools,
} from "./data/system";
export {
  ACTIVE_TASK,
  type ContainmentEvent,
  taskCategories,
  taskContainment,
  tasks,
  taskTemplates,
} from "./data/tasks";
export {
  audit,
  stats,
  convTokens,
  dailyTokens,
  tokenSessions,
  tokenTotal,
  tokenWorkers,
  traffic,
  trafficDetail,
  trafficHosts,
} from "./data/telemetry";
export {
  assetRefsFor,
  commandRecords,
  conversationMessages,
  conversations,
  coverage,
  coverageGraph,
  llmRecordDetail,
  llmRecords,
  nodeAssetsFor,
  workspaceList,
  workspaceRead,
} from "./data/workspace";
