import { get, post } from "./client";
import type {
  GameActionID,
  GameCatalogResponse,
  GameHistoryItem,
  GameInterruptResult,
  GameProgress,
  GameRunOptions,
  GameRunState,
  ICEDecoysResponse,
  ICEEvidenceResponse,
  ICERevokeResult,
  ICEStatus,
} from "@/lib/types";

export const defenseApi = {
  // ---- Liminwall ICE (RFC 0009) ----
  iceStatus: () => get<ICEStatus>(`/ice/status`),
  iceDecoys: () => get<ICEDecoysResponse>(`/ice/decoys`),
  iceEvidence: () => get<ICEEvidenceResponse>(`/ice/evidence`),
  iceRevokeSession: (body: { jti?: string; current?: boolean; shadow?: boolean; reason?: string }) =>
    post<ICERevokeResult>(`/ice/sessions/revoke`, body),
  iceLockdown: (confirm: string, reason: string) => post<ICEStatus>(`/ice/lockdown`, { confirm, reason }),
  iceRecover: (confirm: string, reason: string) => post<ICEStatus>(`/ice/recover`, { confirm, reason }),

  // ---- LIMINWALL // CONTAINMENT OPS (RFC 0011) ----
  gameCatalog: () => get<GameCatalogResponse>(`/game/catalog`),
  gameCreateRun: (input: string | GameRunOptions) =>
    post<{ run: GameRunState; progress: GameProgress }>(
      `/game/runs`,
      typeof input === "string" ? { stage_id: input } : input,
    ),
  gameGetRun: (id: number) => get<{ run: GameRunState }>(`/game/runs/${id}`),
  gameApplyAction: (
    id: number,
    body: {
      action: GameActionID;
      target_id?: string;
      decoy_route?: string;
      rule_candidate_id?: string;
      confirm?: string;
    },
  ) => post<{ run: GameRunState; progress: GameProgress }>(`/game/runs/${id}/action`, body),
  gameAnswerInterrupt: (id: number, choice: "allow" | "deny" | "ask" | "timeout", elapsed_ms: number) =>
    post<{ run: GameRunState; result: GameInterruptResult; progress: GameProgress }>(`/game/runs/${id}/interrupt`, {
      choice,
      elapsed_ms,
    }),
  gameResolveTurn: (id: number) => post<{ run: GameRunState; progress: GameProgress }>(`/game/runs/${id}/resolve`, {}),
  gameHistory: (limit = 20) => get<{ items: GameHistoryItem[] }>(`/game/history?limit=${limit}`),
};
