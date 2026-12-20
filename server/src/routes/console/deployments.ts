import express from 'express';
import { all, get, run } from '../../db.ts';
import { rid, now } from '../../util.ts';
import { sessionPublic, publicDeployment } from '../../serialize.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { emitWebhookEvent } from '../../webhooks.ts';
import { err, B, strField, existsOr404, consolePaging, pageInfo } from '../../http.ts';
import { runDeploymentNow } from '../../services/deployment-service.ts';

export function registerDeploymentRoutes(router: express.Router): void {
// Deployments
function deploymentFields(b: any, cur?: any): any {
  const out: any = {};
  if (b.name !== undefined || !cur) out.name = strField(b.name, 'name', 1, 200);
  if (b.agent_id !== undefined || !cur) { const ag = existsOr404(get<any>('SELECT id FROM agents WHERE id = ? AND workspace_id = ? AND archived_at IS NULL', b.agent_id, currentWorkspaceId()), 'Agent'); out.agent_id = ag.id; }
  if (b.environment_id !== undefined || !cur) { const id = b.environment_id || get<any>('SELECT id FROM environments WHERE workspace_id = ? AND is_default = 1 AND archived_at IS NULL ORDER BY created_at ASC LIMIT 1', currentWorkspaceId())?.id; if (!id) throw err(400, '当前工作区没有可用环境。'); const env = existsOr404(get<any>('SELECT id FROM environments WHERE id = ? AND workspace_id = ? AND archived_at IS NULL', id, currentWorkspaceId()), 'Environment'); out.environment_id = env.id; }
  if (b.prompt !== undefined || !cur) out.prompt = strField(b.prompt ?? '', 'prompt', 0, 20000);
  if (b.description !== undefined || !cur) out.description = String(b.description || '').slice(0, 1000);
  if (b.interval_minutes !== undefined || !cur) { const n = b.interval_minutes; if (n !== null && n !== undefined && n !== '') { const v = Math.trunc(Number(n)); if (!(v >= 1 && v <= 10080)) throw err(400, 'interval_minutes 必须在 1–10080 之间。'); out.interval_minutes = v; } else out.interval_minutes = null; }
  if (b.enabled !== undefined) out.enabled = b.enabled ? 1 : 0;
  return out;
}
router.get('/deployments', (req, res) => {
  const p = consolePaging(req, 12, 100); const ws = currentWorkspaceId();
  const total = get<any>('SELECT COUNT(*) AS n FROM deployments WHERE workspace_id = ?', ws)?.n || 0;
  const rows = all<any>('SELECT * FROM deployments WHERE workspace_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?', ws, p.limit, p.offset);
  const runs = rows.flatMap((d: any) => all<any>('SELECT * FROM deployment_runs WHERE deployment_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 3', d.id));
  res.json({ data: rows.map(publicDeployment), runs, pagination: pageInfo(total, p.page, p.pageSize) });
});
router.post('/deployments', (req, res) => {
  const f = deploymentFields(B(req)); const id = rid('dep'); const ts = now();
  run('INSERT INTO deployments (id,workspace_id,name,agent_id,environment_id,prompt,description,interval_minutes,enabled,last_run_at,next_run_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', id, currentWorkspaceId(), f.name, f.agent_id, f.environment_id, f.prompt, f.description, f.interval_minutes, f.enabled ?? 1, null, f.interval_minutes && (f.enabled ?? 1) ? new Date(Date.now() + f.interval_minutes * 60000).toISOString() : null, ts, ts);
  emitWebhookEvent(currentWorkspaceId(), 'deployment.created', id);
  res.json(publicDeployment(get('SELECT * FROM deployments WHERE id = ?', id)));
});
router.post('/deployments/:id', (req, res) => {
  const d = existsOr404(get<any>('SELECT * FROM deployments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Deployment'); const f = deploymentFields(B(req), d);
  if (f.interval_minutes !== undefined) f.next_run_at = f.interval_minutes && (f.enabled ?? d.enabled) ? new Date(Date.now() + f.interval_minutes * 60000).toISOString() : null;
  if (f.enabled !== undefined) f.next_run_at = f.enabled ? new Date(Date.now() + Number(f.interval_minutes ?? d.interval_minutes ?? 60) * 60000).toISOString() : null;
  const keys = Object.keys(f); if (keys.length) run('UPDATE deployments SET ' + keys.map(k => k + ' = ?').join(', ') + ', updated_at = ? WHERE id = ?', ...keys.map(k => f[k]), now(), d.id);
  if (f.enabled !== undefined && f.enabled !== d.enabled) emitWebhookEvent(currentWorkspaceId(), f.enabled ? 'deployment.unpaused' : 'deployment.paused', d.id);
  else emitWebhookEvent(currentWorkspaceId(), 'deployment.updated', d.id);
  res.json(publicDeployment(get('SELECT * FROM deployments WHERE id = ?', d.id)));
});
router.delete('/deployments/:id', (req, res) => { run('DELETE FROM deployments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()); res.json({ id: req.params.id, deleted: true }); });
router.post('/deployments/:id/run', (req, res) => { const d = existsOr404(get<any>('SELECT * FROM deployments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Deployment'); const s = runDeploymentNow(d); if (!s) throw err(409, '该部署正在运行，请稍后再试。'); res.json({ session: sessionPublic(s), session_id: s.id }); });
}
