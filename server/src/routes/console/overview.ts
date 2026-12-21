import express from 'express';
import { all, get, listAgents, listEnvironments } from '../../db.ts';
import { now } from '../../util.ts';
import { getCachedCatalog, getModelInfo, providers } from '../../model-catalog.ts';
import { sessionPublic, publicAgent, publicEnvironment, publicSkill, publicMemoryStore } from '../../serialize.ts';
import { currentWorkspaceId, currentContext } from '../../tenant.ts';
import { consolePaging, pageInfo, likePattern, searchTerm } from '../../http.ts';

export function registerOverviewRoutes(router: express.Router): void {
function usageSummary() {
  const ws = currentWorkspaceId();
  const base = get<any>('SELECT COUNT(*) AS calls, COALESCE(SUM(input_tokens),0) AS input_tokens, COALESCE(SUM(cached_input_tokens),0) AS cached_input_tokens, COALESCE(SUM(output_tokens),0) AS output_tokens, COALESCE(SUM(reasoning_tokens),0) AS reasoning_tokens, COALESCE(SUM(credits),0) AS credits, COALESCE(SUM(cost_usd),0) AS cost_usd FROM usage_ledger WHERE workspace_id = ?', ws) || {};
  const byDay: any[] = all<any>("SELECT substr(created_at,1,10) AS day, COUNT(*) AS calls, ROUND(COALESCE(SUM(credits),0),2) AS credits, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens FROM usage_ledger WHERE workspace_id = ? GROUP BY substr(created_at,1,10) ORDER BY day DESC LIMIT 30", currentWorkspaceId());
  const byModel: any[] = all<any>('SELECT model_key, provider, COUNT(*) AS calls, ROUND(COALESCE(SUM(credits),0),2) AS credits, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens, SUM(cost_usd) AS cost_usd FROM usage_ledger WHERE workspace_id = ? GROUP BY model_key, provider ORDER BY credits DESC', currentWorkspaceId());
  const byCategory: any[] = all<any>("SELECT category, COUNT(*) AS calls, ROUND(COALESCE(SUM(credits),0),2) AS credits, COALESCE(SUM(cost_usd),0) AS cost_usd, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens FROM usage_ledger WHERE workspace_id = ? GROUP BY category ORDER BY CASE category WHEN 'agent' THEN 0 WHEN 'prompt_assist' THEN 1 ELSE 2 END, category", ws).map((x: any) => ({ ...x, credits: Number(x.credits || 0), cost_usd: Number(x.cost_usd || 0) }));
  return { ...base, by_day: byDay.reverse(), by_model: byModel, by_category: byCategory, credits: Number(base.credits || 0) };
}
router.get('/bootstrap', (_req, res) => {
  const ctx = currentContext();
  const viewerRow = ctx?.userId ? get<any>('SELECT id, username, display_name FROM users WHERE id = ?', ctx.userId) : null;
  const viewer = viewerRow ? { id: viewerRow.id, username: viewerRow.username, displayName: viewerRow.display_name, role: ctx?.role || 'member' } : null;
  const cats = getCachedCatalog();
  const ss = all<any>('SELECT id,title,status,updated_at,agent_id,environment_id FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 12', currentWorkspaceId());
  res.json({
    workspace: get<any>('SELECT * FROM workspaces WHERE id = ?', currentWorkspaceId()), viewer, agents: listAgents().map(publicAgent),
    environments: listEnvironments().map(publicEnvironment), skills: all<any>('SELECT * FROM skills WHERE workspace_id = ? ORDER BY updated_at DESC', currentWorkspaceId()).map(publicSkill),
    memory_stores: all<any>('SELECT * FROM memory_stores WHERE workspace_id = ? ORDER BY updated_at DESC', currentWorkspaceId()).map(publicMemoryStore),
    models: cats.models, models_meta: { refreshed_at: cats.refreshed_at, live: cats.live, note: cats.note || '' }, providers: providers(),
    recent_sessions: ss, counts: { agents: get<any>('SELECT COUNT(*) AS n FROM agents WHERE workspace_id = ? AND archived_at IS NULL', currentWorkspaceId())?.n || 0, sessions: get<any>('SELECT COUNT(*) AS n FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL', currentWorkspaceId())?.n || 0, running: get<any>("SELECT COUNT(*) AS n FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL AND status IN ('running','rescheduling')", currentWorkspaceId())?.n || 0 },
    generated_at: now(),
  });
});
router.get('/dashboard', (_req, res) => {
  const s = get<any>('SELECT COUNT(*) AS total, COALESCE(SUM(active_seconds),0) AS active_seconds, COALESCE(SUM(total_credits),0) AS credits FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL', currentWorkspaceId()) || {};
  const running = get<any>("SELECT COUNT(*) AS n FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL AND status IN ('running','rescheduling')", currentWorkspaceId())?.n || 0;
  const recent = all<any>('SELECT * FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 6', currentWorkspaceId()).map(sessionPublic);
  const topModels = all<any>('SELECT model_key, provider, COUNT(*) AS calls, ROUND(COALESCE(SUM(credits),0),2) AS credits, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens FROM usage_ledger WHERE workspace_id = ? GROUP BY model_key, provider ORDER BY credits DESC LIMIT 5', currentWorkspaceId());
  const usage = usageSummary();
  res.json({ totals: { sessions: s.total || 0, running, agents: get<any>('SELECT COUNT(*) AS n FROM agents WHERE workspace_id = ? AND archived_at IS NULL', currentWorkspaceId())?.n || 0, active_seconds: Number(s.active_seconds || 0), credits: Number(s.credits || 0) }, recent_sessions: recent, top_models: topModels.map((m: any) => ({ ...m, name: getModelInfo(m.model_key)?.name || m.model_key, credits: Number(m.credits || 0) })), usage: { calls: usage.calls || 0, credits: Number(usage.credits || 0), input_tokens: usage.input_tokens || 0, output_tokens: usage.output_tokens || 0, by_day: usage.by_day, by_category: usage.by_category }, providers: providers(), generated_at: now() });
});
router.get('/usage', (_req, res) => {
  const usage = usageSummary();
  const ledger = all<any>('SELECT l.*, s.title AS session_title FROM usage_ledger l LEFT JOIN sessions s ON s.id = l.session_id WHERE l.workspace_id = ? ORDER BY l.created_at DESC LIMIT 200', currentWorkspaceId()).map((x: any) => ({ ...x, model_name: getModelInfo(x.model_key)?.name || x.model }));
  res.json({ ...usage, ledger });
});
router.get('/usage/ledger', (req, res) => {
  const p = consolePaging(req, 10, 100); const ws = currentWorkspaceId(); const q = searchTerm(req);
  const where = ['l.workspace_id = ?']; const args: any[] = [ws];
  if (q) { where.push("(COALESCE(s.title,'') LIKE ? ESCAPE '!' OR l.session_id LIKE ? ESCAPE '!' OR l.model_key LIKE ? ESCAPE '!' OR l.model LIKE ? ESCAPE '!' OR l.id LIKE ? ESCAPE '!')"); const like = likePattern(q); args.push(like, like, like, like, like); }
  const from = ' FROM usage_ledger l LEFT JOIN sessions s ON s.id = l.session_id WHERE ' + where.join(' AND ');
  const total = get<any>('SELECT COUNT(*) AS n' + from, ...args)?.n || 0;
  const data = all<any>('SELECT l.*, s.title AS session_title' + from + ' ORDER BY l.created_at DESC, l.rowid DESC LIMIT ? OFFSET ?', ...args, p.limit, p.offset).map((x: any) => ({ ...x, model_name: getModelInfo(x.model_key)?.name || x.model }));
  res.json({ data, pagination: pageInfo(total, p.page, p.pageSize) });
});
router.get('/usage/models', (req, res) => {
  const p = consolePaging(req, 10, 100);
  const grouped = all<any>('SELECT model_key, provider, COUNT(*) AS calls, ROUND(COALESCE(SUM(credits),0),2) AS credits, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens, SUM(cost_usd) AS cost_usd FROM usage_ledger WHERE workspace_id = ? GROUP BY model_key, provider ORDER BY credits DESC, model_key ASC', currentWorkspaceId());
  const data = grouped.slice(p.offset, p.offset + p.limit).map((m: any) => ({ ...m, name: getModelInfo(m.model_key)?.name || m.model_key, credits: Number(m.credits || 0), cost_usd: Number(m.cost_usd || 0) }));
  res.json({ data, pagination: pageInfo(grouped.length, p.page, p.pageSize) });
});
}
