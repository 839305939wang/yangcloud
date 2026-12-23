import express from 'express';
import { all, get } from '../../db.ts';
import { sessionPublic } from '../../serialize.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { consolePaging, pageInfo, qs, err, likePattern, searchTerm } from '../../http.ts';
import { getModelInfo } from '../../model-catalog.ts';
import { findSession } from '../../services/session-service.ts';
import { SESSION_EXPORT_EVENT_TYPES, SESSION_EXPORT_MAX_EVENTS, SESSION_EXPORT_MAX_PAYLOAD_BYTES, buildSessionExport, isSessionExportFormat, renderSessionMarkdown, sessionExportContentDisposition } from '../../session-export.ts';
import { sessionSearchHits } from '../../session-search.ts';
import { normalizeSearchText } from '../../session-search-text.ts';

const TABS = new Set(['all', 'active', 'idle', 'archived']);
export function registerSessionListRoutes(router: express.Router): void {
  router.get('/sessions', (req, res) => {
    const p = consolePaging(req, 10, 100); const ws = currentWorkspaceId(); const q = searchTerm(req);
    const tab = qs(req, 'status') || 'all'; if (!TABS.has(tab)) throw err(400, 'status 必须是 all、active、idle 或 archived。');
    const where = ['workspace_id = ?', 'deleted_at IS NULL']; const args: any[] = [ws];
    if (tab === 'all') where.push('archived_at IS NULL');
    else if (tab === 'active') where.push("archived_at IS NULL AND status IN ('running','rescheduling')");
    else if (tab === 'idle') where.push("archived_at IS NULL AND status = 'idle'");
    else where.push('archived_at IS NOT NULL');
    const normalizedQuery = normalizeSearchText(q);
    if (q) {
      const metadata = "(title LIKE ? ESCAPE '!' OR id LIKE ? ESCAPE '!' OR COALESCE(agent_snapshot,'') LIKE ? ESCAPE '!' OR COALESCE(environment_id,'') LIKE ? ESCAPE '!' OR COALESCE(model,'') LIKE ? ESCAPE '!')";
      const like = likePattern(q); args.push(like, like, like, like, like);
      if (normalizedQuery) {
        where.push('(' + metadata + " OR EXISTS (SELECT 1 FROM session_search_messages m WHERE m.session_id = sessions.id AND instr(m.search_text, ?) > 0))");
        args.push(normalizedQuery);
      } else where.push(metadata);
    }
    const total = get<any>('SELECT COUNT(*) AS n FROM sessions WHERE ' + where.join(' AND '), ...args)?.n || 0;
    // Pinned conversations lead every tab and search result; within each group latest activity remains authoritative.
    const rows = all<any>('SELECT * FROM sessions WHERE ' + where.join(' AND ') + ' ORDER BY (pinned_at IS NULL) ASC, pinned_at DESC, updated_at DESC, rowid DESC LIMIT ? OFFSET ?', ...args, p.limit, p.offset);
    const base = "SELECT COUNT(*) AS n FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL";
    const counts = { all: get<any>(base + ' AND archived_at IS NULL', ws)?.n || 0, active: get<any>(base + " AND archived_at IS NULL AND status IN ('running','rescheduling')", ws)?.n || 0, idle: get<any>(base + " AND archived_at IS NULL AND status = 'idle'", ws)?.n || 0, archived: get<any>(base + ' AND archived_at IS NOT NULL', ws)?.n || 0 };
    // Only sessions whose message text matched get match metadata; title/ID/model matches do not invent snippets.
    const hits = q && normalizedQuery ? sessionSearchHits(rows.map(row => String(row.id)), normalizedQuery) : null;
    const data = rows.map(row => { const result = sessionPublic(row); const matches = hits?.get(row.id); if (matches) result.matches = matches; return result; });
    res.json({ data, pagination: pageInfo(total, p.page, p.pageSize), counts });
  });
  // Download a bounded, read-only transcript as Markdown or versioned JSON. The default is Markdown.
  router.get('/sessions/:id/export', (req, res) => {
    const format = qs(req, 'format') ?? 'markdown';
    if (!isSessionExportFormat(format)) throw err(400, 'format 只能是 markdown 或 json。', 'invalid_request_error', 'invalid_export_format');
    const s = findSession(req.params.id);
    const marks = SESSION_EXPORT_EVENT_TYPES.map(() => '?').join(', '); const args = [s.id, ...SESSION_EXPORT_EVENT_TYPES];
    // Bound both row count and retained raw payload bytes before loading content into memory.
    const stats = get<any>('SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(CAST(payload AS BLOB))), 0) AS bytes FROM events WHERE session_id = ? AND type IN (' + marks + ')', ...args);
    if (Number(stats?.n || 0) > SESSION_EXPORT_MAX_EVENTS || Number(stats?.bytes || 0) > SESSION_EXPORT_MAX_PAYLOAD_BYTES) {
      throw err(413, '此会话的可导出记录超过单次上限（' + SESSION_EXPORT_MAX_EVENTS.toLocaleString('en-US') + ' 条或 16 MiB）。未生成文件，会话数据不受影响。', 'invalid_request_error', 'export_too_large');
    }
    const rows = all<any>('SELECT id, type, payload, created_at FROM events WHERE session_id = ? AND type IN (' + marks + ') ORDER BY seq ASC', ...args);
    const doc = buildSessionExport(s, rows, { exportedAt: new Date().toISOString(), modelName: getModelInfo(s.model)?.name || null });
    res.setHeader('Content-Type', format === 'json' ? 'application/json; charset=utf-8' : 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', sessionExportContentDisposition(doc, format));
    res.setHeader('X-YangCloud-Export-Items', String(doc.items.length));
    res.send(format === 'json' ? JSON.stringify(doc, null, 2) + '\n' : renderSessionMarkdown(doc));
  });
}
