import express from 'express';
import { all, get } from '../../db.ts';
import { publicAgent, publicEnvironment, publicSkill } from '../../serialize.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { consolePaging, pageInfo, qs, err, existsOr404, likePattern, searchTerm } from '../../http.ts';
import { versionView } from '../../services/skill-service.ts';

/** One-based, server-filtered console lists. Cloud API pagination remains untouched. */
export function registerResourceListRoutes(router: express.Router): void {
  router.get('/agents', (req, res) => {
    const p = consolePaging(req, 12, 100); const ws = currentWorkspaceId();
    const status = qs(req, 'status') || 'all';
    if (!['all', 'active', 'archived'].includes(status)) throw err(400, 'status 必须是 all、active 或 archived。');
    const q = searchTerm(req); const where = ['workspace_id = ?']; const args: any[] = [ws];
    if (status === 'active') where.push('archived_at IS NULL');
    if (status === 'archived') where.push('archived_at IS NOT NULL');
    if (q) { where.push("(name LIKE ? ESCAPE '!' OR description LIKE ? ESCAPE '!' OR id LIKE ? ESCAPE '!' OR model LIKE ? ESCAPE '!')"); const like = likePattern(q); args.push(like, like, like, like); }
    const total = get<any>('SELECT COUNT(*) AS n FROM agents WHERE ' + where.join(' AND '), ...args)?.n || 0;
    const rows = all<any>('SELECT * FROM agents WHERE ' + where.join(' AND ') + ' ORDER BY updated_at DESC, rowid DESC LIMIT ? OFFSET ?', ...args, p.limit, p.offset);
    const counts = { all: get<any>('SELECT COUNT(*) AS n FROM agents WHERE workspace_id = ?', ws)?.n || 0, active: get<any>('SELECT COUNT(*) AS n FROM agents WHERE workspace_id = ? AND archived_at IS NULL', ws)?.n || 0, archived: get<any>('SELECT COUNT(*) AS n FROM agents WHERE workspace_id = ? AND archived_at IS NOT NULL', ws)?.n || 0 };
    res.json({ data: rows.map(publicAgent), pagination: pageInfo(total, p.page, p.pageSize), counts });
  });
  router.get('/environments', (req, res) => {
    const p = consolePaging(req, 12, 100); const ws = currentWorkspaceId(); const q = searchTerm(req);
    const include = qs(req, 'include_archived') !== 'false'; const where = ['workspace_id = ?']; const args: any[] = [ws];
    if (!include) where.push('archived_at IS NULL');
    if (q) { where.push("(name LIKE ? ESCAPE '!' OR description LIKE ? ESCAPE '!' OR id LIKE ? ESCAPE '!' OR image LIKE ? ESCAPE '!')"); const like = likePattern(q); args.push(like, like, like, like); }
    const total = get<any>('SELECT COUNT(*) AS n FROM environments WHERE ' + where.join(' AND '), ...args)?.n || 0;
    const rows = all<any>('SELECT * FROM environments WHERE ' + where.join(' AND ') + ' ORDER BY is_default DESC, created_at ASC, rowid ASC LIMIT ? OFFSET ?', ...args, p.limit, p.offset);
    res.json({ data: rows.map(publicEnvironment), pagination: pageInfo(total, p.page, p.pageSize) });
  });
  router.get('/skills', (req, res) => {
    const p = consolePaging(req, 9, 100); const ws = currentWorkspaceId(); const q = searchTerm(req);
    const status = qs(req, 'status') || 'all'; if (!['all', 'enabled', 'disabled'].includes(status)) throw err(400, 'status 必须是 all、enabled 或 disabled。');
    const where = ['workspace_id = ?']; const args: any[] = [ws];
    if (status === 'enabled') where.push('enabled = 1'); if (status === 'disabled') where.push('enabled = 0');
    if (q) { where.push("(display_title LIKE ? ESCAPE '!' OR package_name LIKE ? ESCAPE '!' OR name LIKE ? ESCAPE '!' OR description LIKE ? ESCAPE '!' OR content LIKE ? ESCAPE '!')"); const like = likePattern(q); args.push(like, like, like, like, like); }
    const total = get<any>('SELECT COUNT(*) AS n FROM skills WHERE ' + where.join(' AND '), ...args)?.n || 0;
    const rows = all<any>('SELECT * FROM skills WHERE ' + where.join(' AND ') + ' ORDER BY updated_at DESC, rowid DESC LIMIT ? OFFSET ?', ...args, p.limit, p.offset);
    const agents = all<any>('SELECT skills FROM agents WHERE workspace_id = ? AND archived_at IS NULL', ws);
    let boundAgents = 0; for (const a of agents) { try { if (Array.isArray(JSON.parse(a.skills || '[]')) && JSON.parse(a.skills || '[]').length) boundAgents++; } catch { /* ignore malformed historical snapshot */ } }
    const counts = { all: get<any>('SELECT COUNT(*) AS n FROM skills WHERE workspace_id = ?', ws)?.n || 0, enabled: get<any>('SELECT COUNT(*) AS n FROM skills WHERE workspace_id = ? AND enabled = 1', ws)?.n || 0, disabled: get<any>('SELECT COUNT(*) AS n FROM skills WHERE workspace_id = ? AND enabled = 0', ws)?.n || 0, bound_agents: boundAgents };
    res.json({ data: rows.map(publicSkill), pagination: pageInfo(total, p.page, p.pageSize), counts });
  });
  router.get('/skills/:id/versions', (req, res) => {
    const p = consolePaging(req, 10, 100); const ws = currentWorkspaceId();
    existsOr404(get<any>('SELECT id FROM skills WHERE id = ? AND workspace_id = ?', req.params.id, ws), 'Skill');
    const total = get<any>('SELECT COUNT(*) AS n FROM skill_versions WHERE skill_id = ? AND workspace_id = ?', req.params.id, ws)?.n || 0;
    const rows = all<any>('SELECT * FROM skill_versions WHERE skill_id = ? AND workspace_id = ? ORDER BY length(version) DESC, version DESC LIMIT ? OFFSET ?', req.params.id, ws, p.limit, p.offset);
    res.json({ data: rows.map(versionView), pagination: pageInfo(total, p.page, p.pageSize) });
  });
  router.get('/memory-stores', (req, res) => {
    const p = consolePaging(req, 8, 100); const ws = currentWorkspaceId(); const q = searchTerm(req);
    const where = ['st.workspace_id = ?']; const args: any[] = [ws];
    if (q) { where.push("(st.name LIKE ? ESCAPE '!' OR st.description LIKE ? ESCAPE '!' OR st.id LIKE ? ESCAPE '!')"); const like = likePattern(q); args.push(like, like, like); }
    const total = get<any>('SELECT COUNT(*) AS n FROM memory_stores st WHERE ' + where.join(' AND '), ...args)?.n || 0;
    const rows = all<any>('SELECT st.*, (SELECT COUNT(*) FROM memories m WHERE m.store_id = st.id) AS entries_count FROM memory_stores st WHERE ' + where.join(' AND ') + ' ORDER BY st.updated_at DESC, st.created_at DESC, st.rowid DESC LIMIT ? OFFSET ?', ...args, p.limit, p.offset);
    res.json({ data: rows.map(s => ({ id: s.id, type: 'memory_store', name: s.name, description: s.description || '', entries_count: Number(s.entries_count || 0), created_at: s.created_at, updated_at: s.updated_at || s.created_at })), pagination: pageInfo(total, p.page, p.pageSize) });
  });
  router.get('/memory-stores/:id/entries', (req, res) => {
    const p = consolePaging(req, 8, 100); const ws = currentWorkspaceId(); const q = searchTerm(req);
    existsOr404(get<any>('SELECT id FROM memory_stores WHERE id = ? AND workspace_id = ?', req.params.id, ws), '记忆库');
    const where = ['store_id = ?']; const args: any[] = [req.params.id];
    if (q) { where.push("content LIKE ? ESCAPE '!'"); args.push(likePattern(q)); }
    const total = get<any>('SELECT COUNT(*) AS n FROM memories WHERE ' + where.join(' AND '), ...args)?.n || 0;
    const rows = all<any>('SELECT id, content, created_at, updated_at, source, source_session_id, source_turn_id FROM memories WHERE ' + where.join(' AND ') + ' ORDER BY created_at ASC, rowid ASC LIMIT ? OFFSET ?', ...args, p.limit, p.offset);
    res.json({ data: rows.map(r => ({ ...r, source: r.source === 'agent' ? 'agent' : 'manual', source_session_id: r.source_session_id || null, source_turn_id: r.source_turn_id || null })), pagination: pageInfo(total, p.page, p.pageSize) });
  });
}
