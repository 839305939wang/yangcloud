import { get } from './db.ts';
import { getModelInfo } from './model-catalog.ts';
import { sessionModelKey, usableChatModel } from './session-model.ts';

// A read-only snapshot of the most recent recorded agent request for the currently selected model.
// It is token accounting from usage_ledger, not a tokenizer estimate of the next request.
export type SessionContextUsage = {
  input_tokens: number;
  output_tokens: number;
  used_tokens: number;
  context_window: number;
  used_percent: number;
  model_key: string;
  recorded_at: string;
};

function parseSnapshot(value: unknown): any {
  if (value && typeof value === 'object') return value;
  if (typeof value !== 'string' || !value.trim()) return {};
  try { return JSON.parse(value) || {}; } catch { return {}; }
}

export function contextUsageForSession(session: any): SessionContextUsage | null {
  if (!session || !session.id) return null;
  const snapshot = parseSnapshot(session.agent_snapshot);
  const info = getModelInfo(sessionModelKey(session.model || snapshot.model || '', session.model_override));
  if (!info || !usableChatModel(info)) return null;
  const window = Number(info.context_window);
  if (!Number.isFinite(window) || window <= 0) return null;
  const row = get<any>(
    "SELECT model_key, input_tokens, output_tokens, created_at FROM usage_ledger WHERE session_id = ? AND category = 'agent' AND model_key = ? AND (input_tokens + output_tokens) > 0 ORDER BY created_at DESC, rowid DESC LIMIT 1",
    session.id, info.model_key,
  );
  if (!row) return null;
  const input = Math.max(0, Math.floor(Number(row.input_tokens) || 0));
  const output = Math.max(0, Math.floor(Number(row.output_tokens) || 0));
  const used = input + output;
  if (!used) return null;
  return {
    input_tokens: input,
    output_tokens: output,
    used_tokens: used,
    context_window: window,
    used_percent: Math.round((used / window) * 10000) / 100,
    model_key: info.model_key,
    recorded_at: row.created_at,
  };
}
