import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import { all, get, run, db } from './db.ts';
import { now } from './util.ts';
import { indexSearchableMessage } from './session-search.ts';

export class Bus { private e = new EventEmitter(); constructor() { this.e.setMaxListeners(0); } on(ev: string, fn: (...a: any[]) => void) { this.e.on(ev, fn); return () => this.e.off(ev, fn); } emit(ev: string, ...args: any[]) { this.e.emit(ev, ...args); } }
export const bus = new Bus();

export type PublicEvent = { id: string; type: string; processed_at?: string } & Record<string, any>;
export type StoredEvent = { seq: number; event: PublicEvent };

export function newEventId(): string { return 'evt_' + crypto.randomBytes(16).toString('hex'); }

/** Persist a public event and broadcast it to connected SSE clients. */
export function appendEvent(sessionId: string, type: string, fields: Record<string, any> = {}, opts: { id?: string; turnId?: string; processed?: boolean } = {}): StoredEvent {
  const id = opts.id || newEventId();
  const ts = now();
  const processed_at = opts.processed === false ? null : ts;
  const payload = JSON.stringify(fields);
  run('INSERT INTO events (id, workspace_id, session_id, turn_id, type, payload, created_at) VALUES (?, (SELECT workspace_id FROM sessions WHERE id = ?), ?, ?, ?, ?, ?)',
    id, sessionId, sessionId, opts.turnId || null, type, payload, ts);
  const row = get<any>('SELECT seq FROM events WHERE id = ?', id)!;
  const event: PublicEvent = { id, type, ...fields, ...(processed_at ? { processed_at } : {}) };
  const stored = { seq: Number(row.seq), event };
  // The index is derived data: a failure here must never lose the append-only event.
  try { indexSearchableMessage({ seq: stored.seq, sessionId, eventId: id, type, payload, createdAt: ts }); }
  catch (error) { console.warn('[session-search] 无法写入搜索索引，将在下次启动时补建：' + (error instanceof Error ? error.message : String(error))); }
  bus.emit('event:' + sessionId, stored);
  return stored;
}

/** Restore the public event shape from a stored row. The append-only created_at is the
 * server processing time already shown by live SSE; history and cursor replay must retain
 * it so time-based projections do not disappear after reload. A payload timestamp wins. */
export function publicEventFromRow(row: any): PublicEvent {
  const fields = JSON.parse(row.payload || '{}');
  return { id: row.id, type: row.type, ...fields, ...(fields.processed_at || !row.created_at ? {} : { processed_at: row.created_at }) };
}

export function getEvent(sessionId: string, eventId: string): StoredEvent | undefined {
  const row = get<any>('SELECT seq, id, type, payload, created_at FROM events WHERE session_id = ? AND id = ?', sessionId, eventId);
  if (!row) return undefined;
  return { seq: Number(row.seq), event: publicEventFromRow(row) };
}

export function listEventRows(sql: string, ...params: any[]): StoredEvent[] {
  return all<any>(sql, ...params).map(r => ({ seq: Number(r.seq), event: publicEventFromRow(r) }));
}

export function subscribeEvents(sessionId: string, fn: (e: StoredEvent) => void) { return bus.on('event:' + sessionId, fn); }
export function subscribeFrames(sessionId: string, fn: (f: { id: string; event: string; data: any }) => void) { return bus.on('frame:' + sessionId, fn); }
export function sendEventStart(sessionId: string, eventId: string, type: 'agent.message' | 'agent.thinking') { bus.emit('frame:' + sessionId, { id: eventId, event: 'event_start', data: { type: 'event_start', event: { id: eventId, type } } }); }
export function sendContentDelta(sessionId: string, eventId: string, text: string, index = 0) { bus.emit('frame:' + sessionId, { id: eventId, event: 'event_delta', data: { type: 'event_delta', event_id: eventId, delta: { type: 'content_delta', index, content: { type: 'text', text } } } }); }
/** Ephemeral only: clients must discard accumulated text for this uncommitted message id. */
export function sendContentRetract(sessionId: string, eventId: string) { bus.emit('frame:' + sessionId, { id: eventId, event: 'event_delta', data: { type: 'event_delta', event_id: eventId, delta: { type: 'content_retract' } } }); }

export function latestEventSeq(sessionId: string): number { const r = get<any>('SELECT MAX(seq) AS s FROM events WHERE session_id = ?', sessionId); return Number(r?.s || 0); }
export function eventsForCursor(sessionId: string, afterSeq: number): StoredEvent[] {
  return all<any>('SELECT seq, id, type, payload, created_at FROM events WHERE session_id = ? AND seq > ? ORDER BY seq ASC', sessionId, afterSeq).map(r => ({ seq: Number(r.seq), event: publicEventFromRow(r) }));
}
