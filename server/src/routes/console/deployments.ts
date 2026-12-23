import express from 'express';
import { all, get, run } from '../../db.ts';
import { rid, now } from '../../util.ts';
import { sessionPublic, publicDeployment } from '../../serialize.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { emitWebhookEvent } from '../../webhooks.ts';
import { err, B, strField, existsOr404, consolePaging, pageInfo } from '../../http.ts';
import { runDeploymentNow } from '../../services/deployment-service.ts';
import { deploymentScheduleFromRow, normalizeDeploymentSchedule, nextDeploymentRunAt, scheduleColumns, type DeploymentSchedule } from '../../deployment-schedule.ts';

export function registerDeploymentRoutes(router: express.Router): void {
// Deployments
function deploymentFields(b: any, cur?: any): any {
  const out: any = {};
  if (b.name !== undefined || !cur) out.name = strField(b.name, 'name', 1, 200);
  if (b.agent_id !== undefined || !cur) { const ag = existsOr404(get<any>('SELECT id FROM agents WHERE id = ? AND workspace_id = ? AND archived_at IS NULL', b.agent_id, currentWorkspaceId()), 'Agent'); out.agent_id = ag.id; }
  if (b.environment_id !== undefined || !cur) { const id = b.environment_id || get<any>('SELECT id FROM environments WHERE workspace_id = ? AND is_default = 1 AND archived_at IS NULL ORDER BY created_at ASC LIMIT 1', currentWorkspaceId())?.id; if (!id) throw err(400, '当前工作区没有可用环境。'); const env = existsOr404(get<any>('SELECT id FROM environments WHERE id = ? AND workspace_id = ? AND archived_at IS NULL', id, currentWorkspaceId()), 'Environment'); out.environment_id = env.id; }
  if (b.prompt !== undefined || !cur) out.prompt = strField(b.prompt ?? '', 'prompt', 0, 20000);
  if (b.description !== undefined || !cur) out.description = String(b.description || '').slice(0, 1000);
  if (b.enabled !== undefined) out.enabled = b.enabled ? 1 : 0;
  return out;
}
function scheduleInput(b: any, cur?: any): DeploymentSchedule {
  const hasSchedule = b.schedule !== undefined; const hasInterval = b.interval_minutes !== undefined;
  if (hasSchedule && hasInterval) throw err(400, 'schedule 与 interval_minutes 只能提供其中一个。', 'invalid_request_error', 'invalid_schedule');
  if (hasSchedule) { const parsed = normalizeDeploymentSchedule(b.schedule); if (!parsed.ok) throw err(400, parsed.message, 'invalid_request_error', parsed.code); return parsed.schedule; }
  if (hasInterval) {
    const n = b.interval_minutes; if (n === null || n === undefined || n === '') return { type: 'manual' };
    const v = Math.trunc(Number(n)); if (!(v >= 1 && v <= 10080)) throw err(400, 'interval_minutes 必须在 1–10080 之间。', 'invalid_request_error', 'invalid_schedule');
    return { type: 'interval', interval_minutes: v };
  }
  return cur ? deploymentScheduleFromRow(cur) : { type: 'manual' };
}
router.get('/deployments', (req, res) => {
  const p = consolePaging(req, 12, 100); const ws = currentWorkspaceId();
  const total = get<any>('SELECT COUNT(*) AS n FROM deployments WHERE workspace_id = ?', ws)?.n || 0;
  const rows = all<any>('SELECT * FROM deployments WHERE workspace_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?', ws, p.limit, p.offset);
  const runs = rows.flatMap((d: any) => all<any>('SELECT * FROM deployment_runs WHERE deployment_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 3', d.id));
  res.json({ data: rows.map(publicDeployment), runs, pagination: pageInfo(total, p.page, p.pageSize) });
});
router.post('/deployments', (req, res) => {
  const b = B(req); const f = deploymentFields(b); const schedule = scheduleInput(b); const id = rid('dep'); const ts = now();
  const cols = scheduleColumns(schedule); const enabled = f.enabled ?? 1;
  const nextRunAt = enabled ? nextDeploymentRunAt(schedule) : null;
  run('INSERT INTO deployments (id,workspace_id,name,agent_id,environment_id,prompt,description,interval_minutes,schedule_kind,schedule_time,schedule_days,schedule_timezone,enabled,last_run_at,next_run_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, currentWorkspaceId(), f.name, f.agent_id, f.environment_id, f.prompt, f.description, cols.interval_minutes, cols.schedule_kind, cols.schedule_time, cols.schedule_days, cols.schedule_timezone, enabled, null, nextRunAt, ts, ts);
  emitWebhookEvent(currentWorkspaceId(), 'deployment.created', id);
  res.json(publicDeployment(get('SELECT * FROM deployments WHERE id = ?', id)));
});
router.post('/deployments/:id', (req, res) => {
  const d = existsOr404(get<any>('SELECT * FROM deployments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Deployment');
  const b = B(req); const f = deploymentFields(b, d);
  const scheduleTouched = b.schedule !== undefined || b.interval_minutes !== undefined; const enabledTouched = b.enabled !== undefined;
  const schedule = scheduleInput(b, d); if (scheduleTouched) Object.assign(f, scheduleColumns(schedule));
  if (scheduleTouched || enabledTouched) { const enabled = f.enabled !== undefined ? !!f.enabled : !!d.enabled; f.next_run_at = enabled ? nextDeploymentRunAt(schedule) : null; }
  const keys = Object.keys(f); if (keys.length) run('UPDATE deployments SET ' + keys.map(k => k + ' = ?').join(', ') + ', updated_at = ? WHERE id = ?', ...keys.map(k => f[k]), now(), d.id);
  if (f.enabled !== undefined && f.enabled !== d.enabled) emitWebhookEvent(currentWorkspaceId(), f.enabled ? 'deployment.unpaused' : 'deployment.paused', d.id);
  else emitWebhookEvent(currentWorkspaceId(), 'deployment.updated', d.id);
  res.json(publicDeployment(get('SELECT * FROM deployments WHERE id = ?', d.id)));
});
router.delete('/deployments/:id', (req, res) => { const d = existsOr404(get<any>('SELECT id FROM deployments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Deployment'); run('DELETE FROM deployments WHERE id = ? AND workspace_id = ?', d.id, currentWorkspaceId()); res.json({ id: d.id, deleted: true }); });
router.post('/deployments/:id/run', (req, res) => { const d = existsOr404(get<any>('SELECT * FROM deployments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Deployment'); const s = runDeploymentNow(d); if (!s) throw err(409, '该部署正在运行，请稍后再试。'); res.json({ session: sessionPublic(s), session_id: s.id }); });
}
