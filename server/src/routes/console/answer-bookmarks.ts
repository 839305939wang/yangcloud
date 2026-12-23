import express from 'express';
import { all, get, run } from '../../db.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { consolePaging, pageInfo, err } from '../../http.ts';
import { now, rid } from '../../util.ts';
import { findSession } from '../../services/session-service.ts';
import { bookmarkExcerpt, readableAnswerFromEvent } from '../../answer-bookmarks.ts';

function bookmarkSummary(row: any): Record<string, any> {
  return {
    id: String(row.id), session_id: String(row.session_id), session_title: String(row.session_title || ''), session_status: String(row.session_status || ''),
    session_archived: !!row.archived_at, event_id: String(row.event_id), created_at: String(row.created_at),
    answer_created_at: String(row.answer_created_at), answer_chars: Array.from(String(row.answer_text)).length, excerpt: bookmarkExcerpt(String(row.answer_text)),
  };
}

const JOIN = " FROM answer_bookmarks b JOIN sessions s ON s.id = b.session_id AND s.workspace_id = b.workspace_id JOIN events e ON e.session_id = b.session_id AND e.id = b.event_id WHERE b.workspace_id = ? AND s.deleted_at IS NULL AND e.type = 'agent.message'";

/** Authenticated workspace-scoped saved readable answers. Never writes events, messages or session state. */
export function registerAnswerBookmarkRoutes(router: express.Router): void {
  router.get('/answer-bookmarks', (req, res) => {
    const p = consolePaging(req, 10, 50); const ws = currentWorkspaceId();
    const rows = all<any>('SELECT b.id, b.session_id, b.event_id, b.created_at, s.title AS session_title, s.status AS session_status, s.archived_at, e.payload, e.created_at AS answer_created_at' + JOIN + ' ORDER BY b.created_at DESC, b.rowid DESC LIMIT ? OFFSET ?', ws, p.limit, p.offset);
    const total = get<any>('SELECT COUNT(*) AS n' + JOIN, ws)?.n || 0;
    const data = rows.flatMap(row => { const answer = readableAnswerFromEvent('agent.message', row.payload); return answer === null ? [] : [bookmarkSummary({ ...row, answer_text: answer })]; });
    res.json({ data, pagination: pageInfo(total, p.page, p.pageSize) });
  });
  router.get('/answer-bookmarks/:id', (req, res) => {
    const row = get<any>('SELECT b.id, b.session_id, b.event_id, b.created_at, s.title AS session_title, s.status AS session_status, s.archived_at, e.payload, e.created_at AS answer_created_at' + JOIN + ' AND b.id = ?', currentWorkspaceId(), req.params.id);
    const answer = row ? readableAnswerFromEvent('agent.message', row.payload) : null;
    if (!row || answer === null) throw err(404, '收藏的回答不存在，或所属会话已删除。', 'not_found_error', 'bookmark_not_found');
    res.json({ ...bookmarkSummary({ ...row, answer_text: answer }), answer_text: answer });
  });
  router.get('/sessions/:id/answer-bookmarks', (req, res) => {
    const s = findSession(req.params.id); const ws = currentWorkspaceId();
    const rows = all<any>('SELECT id, event_id, created_at FROM answer_bookmarks WHERE workspace_id = ? AND session_id = ? ORDER BY created_at ASC, rowid ASC', ws, s.id);
    res.json({ data: rows.map(row => ({ id: String(row.id), event_id: String(row.event_id), created_at: String(row.created_at) })), total: rows.length });
  });
  router.put('/sessions/:id/answer-bookmarks/:eventId', (req, res) => {
    const s = findSession(req.params.id); const ws = currentWorkspaceId(); const eventId = req.params.eventId;
    const event = get<any>('SELECT id, type, payload FROM events WHERE workspace_id = ? AND session_id = ? AND id = ?', ws, s.id, eventId);
    if (!event) throw err(404, '要收藏的回答不存在于这个会话中。', 'not_found_error', 'answer_not_found');
    if (readableAnswerFromEvent(event.type, event.payload) === null) throw err(400, '只能收藏已保存的可读文字回答；工具过程、空回答或异常输出不会进入收藏。', 'invalid_request_error', 'answer_not_bookmarkable');
    let row = get<any>('SELECT id, session_id, event_id, created_at FROM answer_bookmarks WHERE workspace_id = ? AND session_id = ? AND event_id = ?', ws, s.id, event.id);
    let created = false;
    if (!row) {
      const id = rid('abm'); const createdAt = now();
      run('INSERT OR IGNORE INTO answer_bookmarks (id, workspace_id, session_id, event_id, created_at) VALUES (?, ?, ?, ?, ?)', id, ws, s.id, event.id, createdAt);
      row = get<any>('SELECT id, session_id, event_id, created_at FROM answer_bookmarks WHERE workspace_id = ? AND session_id = ? AND event_id = ?', ws, s.id, event.id);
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

