// Per-session, user-authored standing instructions (v4.84).
// They are prompt guidance only: never permissions, tools, budgets or a security boundary.
export const SESSION_INSTRUCTIONS_MAX_CHARS = 4000;

export type SessionInstructionsResult =
  | { ok: true; value: string }
  | { ok: false; code: 'invalid_session_instructions' | 'session_instructions_too_long'; message: string };

/** Normalize an API value. null or blank text clears the saved instructions (stored as an empty string). */
export function normalizeSessionInstructions(value: unknown): SessionInstructionsResult {
  if (value === null) return { ok: true, value: '' };
  if (typeof value !== 'string') {
    return { ok: false, code: 'invalid_session_instructions', message: 'user_instructions 必须是一段文字或 null；传 null 或空字符串可清除本会话补充要求。' };
  }
  const normalized = value.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
  if (Array.from(normalized).length > SESSION_INSTRUCTIONS_MAX_CHARS) {
    return { ok: false, code: 'session_instructions_too_long', message: '本会话补充要求最多 4000 个字符；请缩短后再保存。原要求没有变化。' };
  }
  return { ok: true, value: normalized };
}

/** Stored values are already canonical; defensive reads only expose a trusted string. */
export function sessionInstructions(session: any): string {
  return typeof session?.user_instructions === 'string' ? session.user_instructions : '';
}
