/** v4.69.0: explicit plain-text follow-ups may wait while a turn runs. v4.93.0: an ordered per-session FIFO,
 * with a bounded number of pending rows. They are control metadata until the runner promotes the first one
 * into an ordinary user.message, chat row and queued turn after the prior turn becomes idle. */
import { all, get, run } from './db.ts';

export const FOLLOWUP_MAX_CHARS = 200000;
export const FOLLOWUP_QUEUE_MAX_ITEMS = 10;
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

/** FIFO within one session. queue_position is assigned by the database at append time. */
export function queuedFollowupRows(sessionId: string): any[] {
  return all<any>('SELECT id, session_id, text, created_at, queue_position FROM session_followups WHERE session_id = ? ORDER BY queue_position ASC, created_at ASC, id ASC', sessionId);
}

export function queuedFollowupRow(sessionId: string): any | null {
  return get<any>('SELECT id, session_id, text, created_at, queue_position FROM session_followups WHERE session_id = ? ORDER BY queue_position ASC, created_at ASC, id ASC LIMIT 1', sessionId) || null;
}

export function publicQueuedFollowup(row: any): PublicQueuedFollowup | null {
  if (!row) return null;
  return { id: row.id, text: row.text, characters: Array.from(String(row.text || '')).length, created_at: row.created_at };
}

export function queuedFollowupsFor(sessionId: string): PublicQueuedFollowup[] {
  return queuedFollowupRows(sessionId).map(row => publicQueuedFollowup(row)).filter((row): row is PublicQueuedFollowup => row !== null);
}

/** Backwards-compatible singular projection: always the next message that would be sent. */
export function queuedFollowupFor(sessionId: string): PublicQueuedFollowup | null {
  return queuedFollowupsFor(sessionId)[0] || null;
}

/** Append at the tail. The aggregate SELECT always produces one row, including for an empty queue. */
export function addQueuedFollowup(id: string, sessionId: string, text: string, createdAt: string): void {
  run('INSERT INTO session_followups (id, session_id, text, created_at, queue_position) SELECT ?, ?, ?, ?, COALESCE(MAX(queue_position), 0) + 1 FROM session_followups WHERE session_id = ?', id, sessionId, text, createdAt, sessionId);
}

/** Claim and delete one exact pending item, returning the row only to the caller that removed it. */
export function deleteQueuedFollowup(id: string, sessionId: string): any | null {
  const row = get<any>('SELECT id, session_id, text, created_at, queue_position FROM session_followups WHERE id = ? AND session_id = ?', id, sessionId) || null;
  if (!row) return null;
  if (!run('DELETE FROM session_followups WHERE id = ? AND session_id = ?', id, sessionId).changes) return null;
  return row;
}

export function removeQueuedFollowup(sessionId: string): boolean {
  return run('DELETE FROM session_followups WHERE session_id = ?', sessionId).changes > 0;
}

export function queuedFollowupSessionIds(): string[] {
  return all<any>('SELECT session_id FROM session_followups GROUP BY session_id ORDER BY MIN(created_at) ASC, MIN(queue_position) ASC').map(r => String(r.session_id));
}
