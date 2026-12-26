import express from 'express';
import { all, get, run } from '../../db.ts';
import { rid, now } from '../../util.ts';
import { publicMemoryStore } from '../../serialize.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { emitWebhookEvent } from '../../webhooks.ts';
import { err, B, strField, paging, paged, existsOr404 } from '../../http.ts';

export function registerMemoryRoutes(router: express.Router): void {
// ---- Memory stores ----
router.get('/memory_stores', (req, res) => {
  const p = paging(req); const total = get<any>('SELECT COUNT(*) AS n FROM memory_stores WHERE workspace_id = ?', currentWorkspaceId())?.n || 0;
  const rows = all<any>('SELECT * FROM memory_stores WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT ? OFFSET ?', currentWorkspaceId(), p.limit, p.offset);
  res.json(paged(rows.map(publicMemoryStore), total, p));
});
router.post('/memory_stores', (req, res) => {
  const b = B(req); const id = rid('memstore'); const ts = now();
  run('INSERT INTO memory_stores (id,workspace_id,name,description,created_at,updated_at) VALUES (?,?,?,?,?,?)', id, currentWorkspaceId(), strField(b.name, 'name', 1, 200), String(b.description || '').slice(0, 1000), ts, ts);
  emitWebhookEvent(currentWorkspaceId(), 'memory_store.created', id);
  res.json(publicMemoryStore(get('SELECT * FROM memory_stores WHERE id = ?', id)));
});
router.post('/memory_stores/:id/entries', (req, res) => {
  const st = existsOr404(get<any>('SELECT * FROM memory_stores WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Memory Store');
  const b = B(req); const content = strField(b.content ?? b.text ?? '', 'content', 1, 20000); const id = rid('mem'); const ts = now();
  run('INSERT INTO memories (id,store_id,content,created_at,updated_at) VALUES (?,?,?,?,?)', id, st.id, content, ts, ts); run('UPDATE memory_stores SET updated_at = ? WHERE id = ?', ts, st.id);
  res.json({ id, type: 'memory', content, created_at: ts, updated_at: ts, source: 'manual', source_session_id: null, source_turn_id: null });
});
router.post('/memory_stores/:id/entries/:mid', (req, res) => {
  const m = existsOr404(get<any>('SELECT m.* FROM memories m JOIN memory_stores s ON s.id = m.store_id WHERE m.id = ? AND m.store_id = ? AND s.workspace_id = ?', req.params.mid, req.params.id, currentWorkspaceId()), 'Memory'); const content = strField(B(req).content, 'content', 1, 20000); const ts = now();
  run('UPDATE memories SET content = ?, updated_at = ?, source = ?, source_session_id = NULL, source_turn_id = NULL WHERE id = ?', content, ts, 'manual', m.id); run('UPDATE memory_stores SET updated_at = ? WHERE id = ?', ts, m.store_id); res.json({ id: m.id, type: 'memory', content, created_at: m.created_at, updated_at: ts, source: 'manual', source_session_id: null, source_turn_id: null });
});
router.delete('/memory_stores/:id/entries/:mid', (req, res) => { existsOr404(get<any>('SELECT m.id FROM memories m JOIN memory_stores s ON s.id = m.store_id WHERE m.id = ? AND m.store_id = ? AND s.workspace_id = ?', req.params.mid, req.params.id, currentWorkspaceId()), 'Memory'); run('DELETE FROM memories WHERE id = ?', req.params.mid); res.json({ id: req.params.mid, deleted: true }); });
router.post('/memory_stores/:id', (req, res) => {
  const st = existsOr404(get<any>('SELECT * FROM memory_stores WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Memory Store'); const b = B(req);
  run('UPDATE memory_stores SET name = ?, description = ?, updated_at = ? WHERE id = ?', b.name !== undefined ? strField(b.name, 'name', 1, 200) : st.name, b.description !== undefined ? String(b.description).slice(0, 1000) : st.description, now(), st.id);
  res.json(publicMemoryStore(get('SELECT * FROM memory_stores WHERE id = ?', st.id)));
});
router.delete('/memory_stores/:id', (req, res) => { existsOr404(get<any>('SELECT id FROM memory_stores WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Memory Store'); if (get<any>('SELECT id FROM sessions WHERE memory_store_id = ? AND workspace_id = ? LIMIT 1', req.params.id, currentWorkspaceId())) throw err(409, '仍有 Session 绑定该记忆库。'); run('DELETE FROM memories WHERE store_id = ?', req.params.id); run('DELETE FROM memory_stores WHERE id = ?', req.params.id); emitWebhookEvent(currentWorkspaceId(), 'memory_store.deleted', req.params.id); res.json({ id: req.params.id, deleted: true }); });
router.get('/memory_stores/:id', (req, res) => { res.json(publicMemoryStore(existsOr404(get<any>('SELECT * FROM memory_stores WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Memory Store'))); });
}
