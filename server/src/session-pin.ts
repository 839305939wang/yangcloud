/** Strict validation for explicit workspace-session pin toggles. */
export type SessionPinResult = { ok: true; pinned: boolean } | { ok: false; code: 'invalid_pinned'; message: string };

export function normalizeSessionPinned(value: unknown): SessionPinResult {
  if (typeof value !== 'boolean') return { ok: false, code: 'invalid_pinned', message: 'pinned 必须是布尔值 true 或 false。' };
  return { ok: true, pinned: value };
}
