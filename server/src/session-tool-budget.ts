// Per-session upper bound on executed tool calls in one ordinary turn (v4.97).
// It changes only the Runtime's tool-call budget; it never edits the frozen Agent.
export const MAX_SESSION_TOOL_CALLS = 100;
export const DEFAULT_SESSION_TOOL_CALLS = 24;

export type RuntimeToolPermission = 'allow' | 'approved' | 'denied' | 'cancelled' | 'unavailable' | 'budget_skipped';
const RUNTIME_TOOL_PERMISSIONS: readonly RuntimeToolPermission[] = ['allow', 'approved', 'denied', 'cancelled', 'unavailable', 'budget_skipped'];

/** Preserve Runtime permission labels on persisted tool_use events; legacy/unknown values default to allow. */
export function normalizeRuntimeToolPermission(value: unknown): RuntimeToolPermission {
  return typeof value === 'string' && (RUNTIME_TOOL_PERMISSIONS as readonly string[]).includes(value) ? value as RuntimeToolPermission : 'allow';
}

export type SessionMaxToolCallsResult =
  | { ok: true; value: number | null }
  | { ok: false; code: string; message: string };

/** Strict API input: an integer 1..100 sets an override; null restores the server default. */
export function normalizeSessionMaxToolCalls(value: unknown): SessionMaxToolCallsResult {
  if (value === null) return { ok: true, value: null };
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_SESSION_TOOL_CALLS) {
    return { ok: false, code: 'invalid_max_tool_calls', message: '每轮工具调用上限必须是 1–100 的整数；传 null 可恢复服务器默认。' };
  }
  return { ok: true, value };
}

/** Server default from YANGCLOUD_MAX_TOOL_CALLS, clamped to the supported range. */
export function serverDefaultMaxToolCalls(envRaw: string | undefined = process.env.YANGCLOUD_MAX_TOOL_CALLS): number {
  const n = Number(envRaw ?? "");
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_SESSION_TOOL_CALLS;
  return Math.min(MAX_SESSION_TOOL_CALLS, Math.max(1, Math.floor(n)));
}

export function sessionMaxToolCalls(session: any): number {
  const v = Number(session?.max_tool_calls);
  if (Number.isInteger(v) && v >= 1 && v <= MAX_SESSION_TOOL_CALLS) return v;
  return serverDefaultMaxToolCalls();
}

export function sessionMaxToolCallsSource(session: any): "session" | "server" {
  const v = Number(session?.max_tool_calls);
  return Number.isInteger(v) && v >= 1 && v <= MAX_SESSION_TOOL_CALLS ? "session" : "server";
}

/** Crash-recovery accounting from persisted agent.tool_use events: count dispatched calls, never budget_skipped or non-dispatched rejections. */
export function countBudgetedToolUses(rows: Array<{ payload?: unknown }>): number {
  let count = 0;
  for (const row of rows) {
    let payload: any = row?.payload;
    if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch { continue; } }
    if (!payload || typeof payload !== 'object') continue;
    if (payload.evaluated_permission === 'budget_skipped' || payload.budget_counted === false) continue;
    if (payload.budget_counted === true || payload.evaluated_permission === undefined || payload.evaluated_permission === 'allow' || payload.evaluated_permission === 'approved') count++;
  }
  return count;
}
