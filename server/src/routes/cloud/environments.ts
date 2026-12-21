import express from 'express';
import { all, get, run } from '../../db.ts';
import { rid, now } from '../../util.ts';
import { publicEnvironment } from '../../serialize.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { emitWebhookEvent } from '../../webhooks.ts';
import { err, B, qs, strField, paging, paged, existsOr404 } from '../../http.ts';
import { environmentConfigFromRow, normalizeEnvironmentConfig } from '../../environment-config.ts';

export function registerEnvironmentRoutes(router: express.Router): void {
// ---- Environments ----
function envFields(b: any, current: any = {}): any {
  const out: any = {};
  if (b.name !== undefined || !current.id) out.name = strField(b.name, 'name', 1, 120);
  if (b.description !== undefined || !current.id) out.description = String(b.description || '').slice(0, 1000);
  if (b.image !== undefined || !current.id) out.image = strField(b.image, 'image', 1, 500);
  if (b.cpu !== undefined || !current.id) { const c = Number(b.cpu ?? 1); if (!(c > 0 && c <= 64)) throw err(400, 'cpu 必须是 0–64 之间的数字。'); out.cpu = c; }
  if (b.memory_mb !== undefined || !current.id) { const m = Math.trunc(Number(b.memory_mb ?? 1536)); if (!(m >= 128 && m <= 262144)) throw err(400, 'memory_mb 必须在 128–262144 之间。'); out.memory_mb = m; }
  if (b.network !== undefined || !current.id) { const n = b.network ?? 'enabled'; if (!['enabled', 'disabled'].includes(n)) throw err(400, 'network 只能是 enabled 或 disabled。'); out.network = n; }
  if (b.timeout_s !== undefined || !current.id) { const t = Math.trunc(Number(b.timeout_s ?? 120)); if (!(t >= 5 && t <= 3600)) throw err(400, 'timeout_s 必须在 5–3600 之间。'); out.timeout_s = t; }
  if (b.is_default !== undefined) out.is_default = b.is_default ? 1 : 0;
  const cfg = normalizeEnvironmentConfig(b.config === undefined ? {} : b.config, environmentConfigFromRow(current));
  out.packages = JSON.stringify(cfg.packages); out.setup_script = cfg.setup_script; out.startup_script = cfg.startup_script;
  return out;
}
router.get('/environments', (req, res) => {
  const p = paging(req); const include = qs(req, 'include_archived') === 'true';
  const where = ['workspace_id = ?']; if (!include) where.push('archived_at IS NULL');
  const total = get<any>('SELECT COUNT(*) AS n FROM environments WHERE ' + where.join(' AND '), currentWorkspaceId())?.n || 0;
  const rows = all<any>('SELECT * FROM environments WHERE ' + where.join(' AND ') + ' ORDER BY is_default DESC, created_at ASC LIMIT ? OFFSET ?', currentWorkspaceId(), p.limit, p.offset);
  res.json(paged(rows.map(publicEnvironment), total, p));
});
router.post('/environments', (req, res) => {
  const f = envFields(B(req)); const id = rid('env'); const ts = now();
  if (f.is_default) run('UPDATE environments SET is_default = 0 WHERE workspace_id = ?', currentWorkspaceId());
  run('INSERT INTO environments (id,workspace_id,name,description,image,cpu,memory_mb,network,timeout_s,is_default,archived_at,created_at,updated_at,packages,setup_script,startup_script) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id, currentWorkspaceId(), f.name, f.description, f.image, f.cpu, f.memory_mb, f.network, f.timeout_s, f.is_default || 0, null, ts, ts, f.packages, f.setup_script, f.startup_script);
  emitWebhookEvent(currentWorkspaceId(), 'environment.created', id);
  res.json(publicEnvironment(get('SELECT * FROM environments WHERE id = ?', id)));
});
router.post('/environments/:id', (req, res) => {
  const e = existsOr404(get<any>('SELECT * FROM environments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Environment');
  if (e.archived_at) throw err(409, '已归档的 Environment 不能更新。');
  const f = envFields(B(req), e);
  if (f.is_default) run('UPDATE environments SET is_default = 0 WHERE workspace_id = ?', currentWorkspaceId());
  const keys = Object.keys(f); if (keys.length) run('UPDATE environments SET ' + keys.map(k => k + ' = ?').join(', ') + ', updated_at = ? WHERE id = ?', ...keys.map(k => f[k]), now(), e.id);
  emitWebhookEvent(currentWorkspaceId(), 'environment.updated', e.id);
  res.json(publicEnvironment(get('SELECT * FROM environments WHERE id = ?', e.id)));
});
router.post('/environments/:id/archive', (req, res) => {
  const e = existsOr404(get<any>('SELECT * FROM environments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Environment');
  run('UPDATE environments SET archived_at = ?, is_default = 0, updated_at = ? WHERE id = ?', now(), now(), e.id);
  emitWebhookEvent(currentWorkspaceId(), 'environment.archived', e.id);
  res.json(publicEnvironment(get('SELECT * FROM environments WHERE id = ?', e.id)));
});
router.post('/environments/:id/unarchive', (req, res) => {
  const e = existsOr404(get<any>('SELECT * FROM environments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Environment');
  if (e.archived_at) {
    const changed = run('UPDATE environments SET archived_at = NULL, updated_at = ? WHERE id = ? AND workspace_id = ? AND archived_at IS NOT NULL', now(), e.id, currentWorkspaceId()).changes;
    if (changed === 1) emitWebhookEvent(currentWorkspaceId(), 'environment.updated', e.id);
  }
  res.json(publicEnvironment(get('SELECT * FROM environments WHERE id = ?', e.id)));
});
router.delete('/environments/:id', (req, res) => {
  const e = existsOr404(get<any>('SELECT * FROM environments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Environment');
  const used = get<any>('SELECT COUNT(*) AS n FROM sessions WHERE environment_id = ? AND workspace_id = ?', e.id, currentWorkspaceId())?.n || 0;
  if (used) throw err(409, '该环境已被 ' + used + ' 个 Session 使用，请归档代替删除。');
  run('DELETE FROM environments WHERE id = ?', e.id); emitWebhookEvent(currentWorkspaceId(), 'environment.deleted', e.id); res.json({ id: e.id, deleted: true });
});
router.get('/environments/:id', (req, res) => { res.json(publicEnvironment(existsOr404(get<any>('SELECT * FROM environments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Environment'))); });
}
