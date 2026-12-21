import { all, run } from './db.ts';
import { normalizeSearchText, searchableMessageText } from './session-search-text.ts';

export type SessionSearchSnippet = {
  event_id: string; role: 'user' | 'assistant'; created_at: string;
  excerpt: string; highlight_start: number; highlight_end: number;
};
export type SessionSearchMatches = { total: number; items: SessionSearchSnippet[] };

/**
 * Index one newly appended natural-language message inside the same process that
 * appended the event. Startup backfill in db.ts heals any rows missed by a crash
 * or by an older build. Only public visible text is stored; no binary data.
 */
export function indexSearchableMessage(event: { seq: number; sessionId: string; eventId: string; type: string; payload: string; createdAt: string }): boolean {
  const message = searchableMessageText(event.type, event.payload);
  if (!message) return false;
  run('INSERT OR REPLACE INTO session_search_messages (event_seq, session_id, event_id, role, body, search_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    event.seq, event.sessionId, event.eventId, message.role, message.body, normalizeSearchText(message.body), event.createdAt);
  return true;
}

/**
 * Returns up to the two newest matching messages for each listed session. Excerpts
 * are sliced by SQLite in Unicode code points to avoid loading full long messages;
 * highlight offsets are converted to UTF-16 indices for the browser renderer.
 */
export function sessionSearchHits(sessionIds: string[], normalizedQuery: string): Map<string, SessionSearchMatches> {
  const hits = new Map<string, SessionSearchMatches>();
  if (!sessionIds.length || !normalizedQuery) return hits;
  const marks = sessionIds.map(() => '?').join(', ');
  const totals = all<{ session_id: string; n: number }>(
    'SELECT session_id, COUNT(*) AS n FROM session_search_messages WHERE session_id IN (' + marks + ') AND instr(search_text, ?) > 0 GROUP BY session_id',
    ...sessionIds, normalizedQuery);
  for (const row of totals) hits.set(row.session_id, { total: Number(row.n), items: [] });
  if (!hits.size) return hits;
  const rows = all<any>(
    'WITH matched AS (' +
      ' SELECT session_id, event_id, role, created_at, event_seq, search_text, instr(search_text, ?) AS hit' +
      ' FROM session_search_messages WHERE session_id IN (' + marks + ') AND instr(search_text, ?) > 0' +
    '), ranked AS (' +
      ' SELECT session_id, event_id, role, created_at, event_seq, hit, length(search_text) AS total_chars,' +
      ' max(1, hit - 56) AS snippet_start, search_text,' +
      ' ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY event_seq DESC) AS rn' +
      ' FROM matched' +
    ')' +
    ' SELECT session_id, event_id, role, created_at, event_seq, hit, total_chars, snippet_start, substr(search_text, snippet_start, 180) AS raw_excerpt' +
    ' FROM ranked WHERE rn <= 2 ORDER BY session_id, event_seq DESC',
    normalizedQuery, ...sessionIds, normalizedQuery);
  for (const row of rows) {
    const hit = hits.get(row.session_id); if (!hit) continue;
    const raw = String(row.raw_excerpt || '');
    const before = Number(row.hit) > Number(row.snippet_start);
    const after = Number(row.snippet_start) + Array.from(raw).length - 1 < Number(row.total_chars);
    const prefix = before ? '…'.repeat(1) : '';
    const excerpt = prefix + raw + (after ? '…' : '');
    const codePointOffset = Math.max(0, Number(row.hit) - Number(row.snippet_start));
    const utf16Offset = Array.from(raw).slice(0, codePointOffset).join('').length;
    const highlightStart = prefix.length + utf16Offset;
    hit.items.push({
      event_id: row.event_id, role: row.role === 'user' ? 'user' : 'assistant', created_at: row.created_at,
      excerpt, highlight_start: highlightStart, highlight_end: Math.min(excerpt.length, highlightStart + normalizedQuery.length),
    });
  }
  return hits;
}
