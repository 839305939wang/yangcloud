import express from 'express';
import { all, get } from '../../db.ts';
import { sessionPublic } from '../../serialize.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { consolePaging, pageInfo, qs, err, likePattern, searchTerm } from '../../http.ts';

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
    if (q) { where.push("(title LIKE ? ESCAPE '!' OR id LIKE ? ESCAPE '!' OR COALESCE(agent_snapshot,'') LIKE ? ESCAPE '!' OR COALESCE(environment_id,'') LIKE ? ESCAPE '!' OR COALESCE(model,'') LIKE ? ESCAPE '!')"); const like = likePattern(q); args.push(like, like, like, like, like); }
    const total = get<any>('SELECT COUNT(*) AS n FROM sessions WHERE ' + where.join(' AND '), ...args)?.n || 0;
    const rows = all<any>('SELECT * FROM sessions WHERE ' + where.join(' AND ') + ' ORDER BY updated_at DESC, rowid DESC LIMIT ? OFFSET ?', ...args, p.limit, p.offset);
    const base = "SELECT COUNT(*) AS n FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL";
    const counts = { all: get<any>(base + ' AND archived_at IS NULL', ws)?.n || 0, active: get<any>(base + " AND archived_at IS NULL AND status IN ('running','rescheduling')", ws)?.n || 0, idle: get<any>(base + " AND archived_at IS NULL AND status = 'idle'", ws)?.n || 0, archived: get<any>(base + ' AND archived_at IS NOT NULL', ws)?.n || 0 };
    res.json({ data: rows.map(sessionPublic), pagination: pageInfo(total, p.page, p.pageSize), counts });
  });
}
