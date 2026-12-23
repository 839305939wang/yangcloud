/** v4.69.0: one explicit plain-text follow-up may wait beside a busy turn. It is not a transcript event
 * or a second running turn until the scheduler promotes it after the current turn becomes idle.
 * The row is local control state; canonical user.message/turn/chat records are created only on dispatch. */
import { all, get, run } from './db.ts';

export const FOLLOWUP_MAX_CHARS = 200000;
export type FollowupTextResult = { ok: true; text: string } | { ok: false; code: 'invalid_followup'; message: string };
export type PublicQueuedFollowup = { id: string; text: string; characters: number; created_at: string };

export function normalizeFollowupText(value: unknown): FollowupTextResult {
  if (typeof value !== 'string') return { ok: false, code: 'invalid_followup', message: '排队消息必须是一段文字。' };
  const text = value.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
  if (!text) return { ok: false, code: 'invalid_followup', message: '排队消息不能为空；请先写下要在下一轮发送的文字。' };
  const characters = Array.from(text).length;
  if (characters > FOLLOWUP_MAX_CHARS) return { ok: false, code: 'invalid_followup', message: '排队消息最多 ' + FOLLOWUP_MAX_CHARS + ' 个字符；请缩短后再试，草稿仍会保留。' };
  return { ok: true, text };
}

export function queuedFollowupRow(sessionId: string): any | null {
  return get<any>('SELECT id, session_id, text, created_at FROM session_followups WHERE session_id = ?', sessionId) || null;
}

export function publicQueuedFollowup(row: any): PublicQueuedFollowup | null {
  if (!row) return null;
  return { id: row.id, text: row.text, characters: Array.from(String(row.text || '')).length, created_at: row.created_at };
}

export function queuedFollowupFor(sessionId: string): PublicQueuedFollowup | null {
  return publicQueuedFollowup(queuedFollowupRow(sessionId));
}

export function removeQueuedFollowup(sessionId: string): boolean {
  return run('DELETE FROM session_followups WHERE session_id = ?', sessionId).changes > 0;
}

export function queuedFollowupSessionIds(): string[] {
  return all<any>('SELECT session_id FROM session_followups ORDER BY created_at ASC').map(r => String(r.session_id));
}
