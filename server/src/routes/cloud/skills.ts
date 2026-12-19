import express from 'express';
import { all, get, run } from '../../db.ts';
import { rid, now } from '../../util.ts';
import { publicSkill } from '../../serialize.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { B, qs, strField, paging, paged, existsOr404 } from '../../http.ts';

export function registerSkillRoutes(router: express.Router): void {
// ---- Skills ----
router.get('/skills', (req, res) => {
  const p = paging(req); const where: string[] = ['workspace_id = ?']; if (qs(req, 'include_archived') !== 'true') where.push('1=1');
  const total = get<any>('SELECT COUNT(*) AS n FROM skills WHERE ' + where.join(' AND '), currentWorkspaceId())?.n || 0;
  const rows = all<any>('SELECT * FROM skills WHERE ' + where.join(' AND ') + ' ORDER BY updated_at DESC LIMIT ? OFFSET ?', currentWorkspaceId(), p.limit, p.offset);
  res.json(paged(rows.map(publicSkill), total, p));
});
router.post('/skills', (req, res) => {
  const b = B(req); const name = strField(b.name, 'name', 1, 200); const content = strField(b.content ?? '', 'content', 0, 200000);
  const id = rid('skill'); const ts = now();
  run('INSERT INTO skills (id,workspace_id,name,description,content,enabled,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)', id, currentWorkspaceId(), name, String(b.description || '').slice(0, 1000), content, b.enabled === false ? 0 : 1, 1, ts, ts);
  res.json(publicSkill(get('SELECT * FROM skills WHERE id = ?', id)));
});
router.post('/skills/:id', (req, res) => {
  const s = existsOr404(get<any>('SELECT * FROM skills WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Skill'); const b = B(req);
  const next = { name: b.name !== undefined ? strField(b.name, 'name', 1, 200) : s.name, description: b.description !== undefined ? String(b.description).slice(0, 1000) : s.description, content: b.content !== undefined ? strField(b.content, 'content', 0, 200000) : s.content, enabled: b.enabled !== undefined ? (b.enabled ? 1 : 0) : s.enabled, version: (s.version || 1) + 1, updated_at: now() };
  run('UPDATE skills SET name=?, description=?, content=?, enabled=?, version=?, updated_at=? WHERE id=?', next.name, next.description, next.content, next.enabled, next.version, next.updated_at, s.id);
  res.json(publicSkill(get('SELECT * FROM skills WHERE id = ?', s.id)));
});
router.delete('/skills/:id', (req, res) => {
  existsOr404(get<any>('SELECT id FROM skills WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Skill'); run('DELETE FROM skills WHERE id = ?', req.params.id); res.json({ id: req.params.id, deleted: true });
});
router.get('/skills/:id', (req, res) => { res.json(publicSkill(existsOr404(get<any>('SELECT * FROM skills WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Skill'))); });
}
