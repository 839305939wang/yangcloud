/** v4.69.0: explicit plain-text follow-ups may wait while a turn runs. v4.93.0: an ordered per-session FIFO,
 * with a bounded number of pending rows. They are control metadata until the runner promotes the first one
 * into an ordinary user.message, chat row and queued turn after the prior turn becomes idle.
 * v4.94.0: pending rows may be edited in place and stepped up or down before promotion. Reordering keeps
 * every row, id and created_at; only queue_position changes, inside one immediate transaction. */
import { all, get, run, tx } from './db.ts';

export const FOLLOWUP_MAX_CHARS = 200000;
export const FOLLOWUP_QUEUE_MAX_ITEMS = 10;
export type FollowupTextResult = { ok: true; text: string } | { ok: false; code: 'invalid_followup'; message: string };
export type PublicQueuedFollowup = { id: string; text: string; characters: number; created_at: string };
export type FollowupMoveDirection = 'up' | 'down';
export type FollowupReorderResult = { moved: boolean; followup: any };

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

/** Edit the normalized text of one still-pending row in place. Missing/promoted rows return null;
 * id, created_at and queue_position stay untouched, so FIFO ownership and history are unaffected. */
export function updateQueuedFollowupText(id: string, sessionId: string, text: string): any | null {
  const row = get<any>('SELECT id, session_id, text, created_at, queue_position FROM session_followups WHERE id = ? AND session_id = ?', id, sessionId) || null;
  if (!row) return null;
  if (!run('UPDATE session_followups SET text = ? WHERE id = ? AND session_id = ?', text, id, sessionId).changes) return null;
  return { ...row, text };
}

/** Swap one pending row with its adjacent neighbor atomically. A row at the requested edge is a
 * no-op ({ moved: false }), and a missing row returns null. UNIQUE(session_id, queue_position) is
 * never violated: the moved row first parks at max(queue_position) + 1, then both rows trade places. */
export function reorderQueuedFollowup(sessionId: string, followupId: string, direction: FollowupMoveDirection): FollowupReorderResult | null {
  return tx(() => {
    const rows = queuedFollowupRows(sessionId);
    const index = rows.findIndex(row => row.id === followupId);
    if (index < 0) return null;
    const item = rows[index];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= rows.length) return { moved: false, followup: item };
    const neighbor = rows[targetIndex];
    const temp = Math.max(...rows.map(row => Number(row.queue_position))) + 1;
    const step = (position: number, id: string, expected: number) => {
      if (run('UPDATE session_followups SET queue_position = ? WHERE id = ? AND session_id = ? AND queue_position = ?', position, id, sessionId, expected).changes !== 1) throw new Error('followup_reorder_conflict');
    };
    step(temp, item.id, item.queue_position);
    step(item.queue_position, neighbor.id, neighbor.queue_position);
    step(neighbor.queue_position, item.id, temp);
    const moved = queuedFollowupRows(sessionId).find(row => row.id === followupId);
    if (!moved) throw new Error('followup_reorder_conflict');
    return { moved: true, followup: moved };
  });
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
