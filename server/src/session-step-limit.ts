// Per-session upper bound on logical model steps in one ordinary turn (v4.82).
// It changes only the turn budget offered to the Runtime; it never edits the frozen Agent.
export const MAX_SESSION_STEPS = 64;
export const DEFAULT_SESSION_STEPS = 12;

export type SessionMaxStepsResult =
  | { ok: true; value: number | null }
  | { ok: false; code: string; message: string };

/** Strict API input: an integer 1..64 sets an override; null restores the server default. */
export function normalizeSessionMaxSteps(value: unknown): SessionMaxStepsResult {
  if (value === null) return { ok: true, value: null };
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_SESSION_STEPS) {
    return { ok: false, code: 'invalid_max_steps', message: '每轮步骤上限必须是 1–64 的整数；传 null 可恢复服务器默认。' };
  }
  return { ok: true, value };
}

/** Same fallback semantics as the original YANGCLOUD_MAX_STEPS handling. */
export function serverDefaultMaxSteps(envRaw: string | undefined = process.env.YANGCLOUD_MAX_STEPS): number {
  const n = Number(envRaw ?? "");
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_SESSION_STEPS;
  return Math.max(1, Math.floor(n));
}

export function sessionMaxSteps(session: any): number {
  const v = Number(session?.max_steps);
  if (Number.isInteger(v) && v >= 1 && v <= MAX_SESSION_STEPS) return v;
  return serverDefaultMaxSteps();
}

export function sessionMaxStepsSource(session: any): "session" | "server" {
  const v = Number(session?.max_steps);
  return Number.isInteger(v) && v >= 1 && v <= MAX_SESSION_STEPS ? "session" : "server";
}
