import { all, get, run } from '../db.ts';
import { rid, now } from '../util.ts';
import { runWithContext } from '../tenant.ts';
import { newSessionFromBody, sendPromptToSession } from './session-service.ts';
import { observeArchitectureCall } from '../telemetry/architecture.ts';
import { deploymentScheduleFromRow, nextDeploymentRunAt } from '../deployment-schedule.ts';

function deploymentHasActiveRun(id: string): boolean {
  return !!get<any>("SELECT 1 AS x FROM deployment_runs dr JOIN turns t ON t.session_id = dr.session_id WHERE dr.deployment_id = ? AND t.status IN ('queued','running') LIMIT 1", id);
}
const runningDeps = new Set<string>();
export function runDeploymentNow(d: any): any {
  if (runningDeps.has(d.id) || deploymentHasActiveRun(d.id)) return null; runningDeps.add(d.id);
  const startedMs = Date.now();
  try {
    const session = newSessionFromBody({ agent: d.agent_id, environment_id: d.environment_id || undefined, title: d.name.slice(0, 120), metadata: { deployment_id: d.id } });
    const runId = rid('deprun');
    run('INSERT INTO deployment_runs (id,deployment_id,session_id,status,created_at) VALUES (?,?,?,?,?)', runId, d.id, session.id, 'started', now());
    const nextRunAt = nextDeploymentRunAt(deploymentScheduleFromRow(d), startedMs);
    run('UPDATE deployments SET last_run_at = ?, next_run_at = ?, updated_at = ? WHERE id = ?', now(), nextRunAt, now(), d.id);
    sendPromptToSession(session.id, d.prompt || '请按照部署配置执行本次任务。');
    const endedMs = Date.now();
    observeArchitectureCall({ workspaceId: String(d.workspace_id), sessionId: session.id, category: 'control', source: 'scheduler', target: 'orchestrator', operation: '按计划触发部署', startedMs, endedMs, durationMs: endedMs - startedMs, outcome: 'ok', meta: { trigger: 'schedule' } });
    return session;
  } catch (e: any) {
    const endedMs = Date.now();
    observeArchitectureCall({ workspaceId: String(d.workspace_id), category: 'control', source: 'scheduler', target: 'orchestrator', operation: '按计划触发部署', startedMs, endedMs, durationMs: endedMs - startedMs, outcome: 'error', meta: { trigger: 'schedule', error_code: 'deployment_schedule_failed' } });
    run('INSERT INTO deployment_runs (id,deployment_id,session_id,status,created_at) VALUES (?,?,?,?,?)', rid('deprun'), d.id, null, 'failed: ' + String(e.message).slice(0, 120), now());
    const nextRunAt = nextDeploymentRunAt(deploymentScheduleFromRow(d), Date.now());
    run('UPDATE deployments SET last_run_at = ?, next_run_at = ?, updated_at = ? WHERE id = ?', now(), nextRunAt, now(), d.id);
    return null;
  } finally { runningDeps.delete(d.id); }
}

export function runDueDeployments(): void {
  const nowMs = Date.now(); const due = all<any>("SELECT * FROM deployments WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ? AND COALESCE(schedule_kind, CASE WHEN interval_minutes IS NOT NULL THEN 'interval' ELSE 'manual' END) IN ('interval','daily','weekly')", new Date(nowMs).toISOString());
  for (const d of due) runWithContext({ workspaceId: d.workspace_id, userId: null, role: 'system', auth: 'system', sessionId: null }, () => runDeploymentNow(d));
}
