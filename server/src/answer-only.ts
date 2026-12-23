// Explicit one-turn answer-only input is a request option, never a persisted Session/Agent mode.
import { effectiveResponseMode, type AgentResponseMode } from './agent-response-mode.ts';

export type AnswerOnlyInput = { ok: true; answerOnly: boolean } | { ok: false; code: 'invalid_answer_only'; message: string };

export function normalizeAnswerOnly(value: unknown): AnswerOnlyInput {
  if (value === undefined) return { ok: true, answerOnly: false };
  if (typeof value !== 'boolean') return { ok: false, code: 'invalid_answer_only', message: 'answer_only 必须是布尔值 true 或 false。' };
  return { ok: true, answerOnly: value };
}

/** Only the queued turn selects recap; later ordinary turns ignore that historical flag. */
export function responseModeForTurn(answerOnly: unknown, agentMetadata: unknown, sessionOverride: unknown): AgentResponseMode | 'recap' {
  return Number(answerOnly || 0) === 1 ? 'recap' : effectiveResponseMode(agentMetadata, sessionOverride);
}
