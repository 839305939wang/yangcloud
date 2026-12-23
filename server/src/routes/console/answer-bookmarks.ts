import express from 'express';
import { all, get, run } from '../../db.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { consolePaging, pageInfo, err, searchTerm } from '../../http.ts';
import { now, rid } from '../../util.ts';
import { findSession } from '../../services/session-service.ts';
import { bookmarkExcerpt, normalizeBookmarkNote, readableAnswerFromEvent } from '../../answer-bookmarks.ts';
import { BOOKMARK_SEARCH_SCAN_LIMIT, bookmarkSearchMatch, boundedBookmarkScan } from '../../bookmark-search.ts';
import { normalizeSearchText } from '../../session-search-text.ts';

function bookmarkSummary(row: any): Record<string, any> {
  return {
    id: String(row.id), session_id: String(row.session_id), session_title: String(row.session_title || ''), session_status: String(row.session_status || ''),
    session_archived: !!row.archived_at, event_id: String(row.event_id), created_at: String(row.created_at),
    note: String(row.note || ''), note_updated_at: row.note_updated_at ? String(row.note_updated_at) : null,
    answer_created_at: String(row.answer_created_at), answer_chars: Array.from(String(row.answer_text)).length, excerpt: bookmarkExcerpt(String(row.answer_text)),
  };
}

const JOIN = " FROM answer_bookmarks b JOIN sessions s ON s.id = b.session_id AND s.workspace_id = b.workspace_id JOIN events e ON e.session_id = b.session_id AND e.id = b.event_id WHERE b.workspace_id = ? AND s.deleted_at IS NULL AND e.type = 'agent.message'";
const SELECT = 'SELECT b.id, b.session_id, b.event_id, b.created_at, b.note, b.note_updated_at, s.title AS session_title, s.status AS session_status, s.archived_at, e.payload, e.created_at AS answer_created_at';
const ORDER = ' ORDER BY b.created_at DESC, b.rowid DESC';

/** Authenticated workspace-scoped saved readable answers. Never writes events, messages or session state. */
export function registerAnswerBookmarkRoutes(router: express.Router): void {
  router.get('/answer-bookmarks', (req, res) => {
    const p = consolePaging(req, 10, 50); const ws = currentWorkspaceId();
    const query = normalizeSearchText(searchTerm(req));
    if (query) {
      // Bounded latest-first scan. Matching, Unicode folding and excerpts all run on
      // readable canonical text; no index table or stored derived text is written.
      const rows = all<any>(SELECT + JOIN + ORDER + ' LIMIT ?', ws, BOOKMARK_SEARCH_SCAN_LIMIT + 1);
      const { scanned, truncated } = boundedBookmarkScan(rows);
      const matched = scanned.flatMap(row => {
        const answer = readableAnswerFromEvent('agent.message', row.payload);
        if (answer === null) return [];
        const match = bookmarkSearchMatch(query, { session_title: row.session_title, note: row.note, answer_text: answer });
        if (!match) return [];
        const summary = bookmarkSummary({ ...row, answer_text: answer });
        return [{ ...summary, excerpt: match.excerpt ?? summary.excerpt, matched_in: match.fields }];
      });
      res.json({
        data: matched.slice(p.offset, p.offset + p.limit), pagination: pageInfo(matched.length, p.page, p.pageSize),
        search: { query, scanned: scanned.length, limit: BOOKMARK_SEARCH_SCAN_LIMIT, truncated },
      });
      return;
    }
    const rows = all<any>(SELECT + JOIN + ORDER + ' LIMIT ? OFFSET ?', ws, p.limit, p.offset);
    const total = get<any>('SELECT COUNT(*) AS n' + JOIN, ws)?.n || 0;
    const data = rows.flatMap(row => { const answer = readableAnswerFromEvent('agent.message', row.payload); return answer === null ? [] : [bookmarkSummary({ ...row, answer_text: answer })]; });
    res.json({ data, pagination: pageInfo(total, p.page, p.pageSize) });
  });
  router.get('/answer-bookmarks/:id', (req, res) => {
    const row = get<any>(SELECT + JOIN + ' AND b.id = ?', currentWorkspaceId(), req.params.id);
    const answer = row ? readableAnswerFromEvent('agent.message', row.payload) : null;
    if (!row || answer === null) throw err(404, '收藏的回答不存在，或所属会话已删除。', 'not_found_error', 'bookmark_not_found');
    res.json({ ...bookmarkSummary({ ...row, answer_text: answer }), answer_text: answer });
  });
  router.patch('/answer-bookmarks/:id', (req, res) => {
    const ws = currentWorkspaceId(); const id = String(req.params.id);
    const row = get<any>('SELECT b.id, b.session_id, b.event_id, b.note, b.note_updated_at, e.payload' + JOIN + ' AND b.id = ?', ws, id);
    const answer = row ? readableAnswerFromEvent('agent.message', row.payload) : null;
    if (!row || answer === null) throw err(404, '收藏的回答不存在，或所属会话已删除。', 'not_found_error', 'bookmark_not_found');
    const input = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body.note : undefined;
    const parsed = normalizeBookmarkNote(input);
    if (!parsed.ok) throw err(400, parsed.message, 'invalid_request_error', parsed.code);
    let updated = false; let changedAt: string | null = row.note_updated_at || null;
    if (parsed.note !== String(row.note || '')) {
      changedAt = parsed.note === '' ? null : now();
      run('UPDATE answer_bookmarks SET note = ?, note_updated_at = ? WHERE id = ? AND workspace_id = ?', parsed.note, changedAt, row.id, ws);
      updated = true;
    }
    res.json({ id: String(row.id), session_id: String(row.session_id), event_id: String(row.event_id), note: parsed.note, note_updated_at: changedAt, updated });
  });
  router.get('/sessions/:id/answer-bookmarks', (req, res) => {
    const s = findSession(req.params.id); const ws = currentWorkspaceId();
    const rows = all<any>('SELECT id, event_id, created_at, note, note_updated_at FROM answer_bookmarks WHERE workspace_id = ? AND session_id = ? ORDER BY created_at ASC, rowid ASC', ws, s.id);
    res.json({ data: rows.map(row => ({ id: String(row.id), event_id: String(row.event_id), created_at: String(row.created_at), note: String(row.note || ''), note_updated_at: row.note_updated_at || null })), total: rows.length });
  });
  router.put('/sessions/:id/answer-bookmarks/:eventId', (req, res) => {
    const s = findSession(req.params.id); const ws = currentWorkspaceId(); const eventId = req.params.eventId;
    const event = get<any>('SELECT id, type, payload FROM events WHERE workspace_id = ? AND session_id = ? AND id = ?', ws, s.id, eventId);
    if (!event) throw err(404, '要收藏的回答不存在于这个会话中。', 'not_found_error', 'answer_not_found');
    if (readableAnswerFromEvent(event.type, event.payload) === null) throw err(400, '只能收藏已保存的可读文字回答；工具过程、空回答或异常输出不会进入收藏。', 'invalid_request_error', 'answer_not_bookmarkable');
    let row = get<any>('SELECT id, session_id, event_id, created_at, note, note_updated_at FROM answer_bookmarks WHERE workspace_id = ? AND session_id = ? AND event_id = ?', ws, s.id, event.id);
    let created = false;
    if (!row) {
      const id = rid('abm'); const createdAt = now();
      run('INSERT OR IGNORE INTO answer_bookmarks (id, workspace_id, session_id, event_id, created_at) VALUES (?, ?, ?, ?, ?)', id, ws, s.id, event.id, createdAt);
      row = get<any>('SELECT id, session_id, event_id, created_at, note, note_updated_at FROM answer_bookmarks WHERE workspace_id = ? AND session_id = ? AND event_id = ?', ws, s.id, event.id);
      created = !!row && row.id === id;
    }
    res.status(created ? 201 : 200).json(row);
  });
  router.delete('/sessions/:id/answer-bookmarks/:eventId', (req, res) => {
    const s = findSession(req.params.id); const ws = currentWorkspaceId();
    const eventId = String(req.params.eventId);
    const existing = get<any>('SELECT id FROM answer_bookmarks WHERE workspace_id = ? AND session_id = ? AND event_id = ?', ws, s.id, eventId);
    if (existing) run('DELETE FROM answer_bookmarks WHERE id = ? AND workspace_id = ?', existing.id, ws);
    res.json({ removed: !!existing, session_id: s.id, event_id: eventId });
  });
}
