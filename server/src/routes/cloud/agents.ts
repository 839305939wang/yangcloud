import express from 'express';
import { all, get, run } from '../../db.ts';
import { rid, now } from '../../util.ts';
import { publicAgent } from '../../serialize.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { emitWebhookEvent } from '../../webhooks.ts';
import { err, B, qs, strField, paging, paged, existsOr404 } from '../../http.ts';
import { modelSpec, persistAgentSnapshot, restoreAgentVersion, duplicateAgent } from '../../services/agent-service.ts';
import { normalizeSkillBindings } from '../../services/skill-service.ts';

export function registerAgentRoutes(router: express.Router): void {
// ---- Agents ----
router.get('/agents', (req, res) => {
  const p = paging(req);
  const include = qs(req, 'include_archived') === 'true';
  const where: string[] = ['workspace_id = ?']; const args: any[] = [currentWorkspaceId()];
  if (!include) where.push('archived_at IS NULL');
  const search = qs(req, 'search'); if (search) { where.push("(name LIKE ? ESCAPE '!' OR description LIKE ? ESCAPE '!' OR id = ?)"); const like = '%' + search.replace(/[%_!]/g, '!$&') + '%'; args.push(like, like, search); }
  const total = get<any>('SELECT COUNT(*) AS n FROM agents WHERE ' + where.join(' AND '), ...args)?.n || 0;
  const rows = all<any>('SELECT * FROM agents WHERE ' + where.join(' AND ') + ' ORDER BY updated_at DESC, rowid DESC LIMIT ? OFFSET ?', ...args, p.limit, p.offset);
  res.json(paged(rows.map(publicAgent), total, p));
});
router.post('/agents', (req, res) => {
  const b = B(req);
  const name = strField(b.name, 'name', 1, 256);
  if (!b.model) throw err(400, '缺少必填字段 model。');
  const ms = modelSpec(b.model);
  if (b.system !== undefined && b.system !== null) strField(b.system, 'system', 0, 100000);
  const system = b.system !== undefined ? String(b.system) : (b.system_prompt !== undefined ? String(b.system_prompt) : '');
  if (b.tools !== undefined && !Array.isArray(b.tools)) throw err(400, 'tools 必须是数组。');
  const normalizedSkills = b.skills !== undefined ? normalizeSkillBindings(currentWorkspaceId(), b.skills) : [];
  if (b.metadata !== undefined && (typeof b.metadata !== 'object' || b.metadata === null || Array.isArray(b.metadata))) throw err(400, 'metadata 必须是对象。');
  const id = rid('agent'); const ts = now();
  const a = { id, workspace_id: currentWorkspaceId(), name, description: typeof b.description === 'string' ? b.description : '', model: ms.key, system_prompt: system,
    temperature: 0.7, color: b.color || 'emerald', icon: b.icon || 'bot', skills: JSON.stringify(normalizedSkills), version: 1, archived_at: null,
    created_at: ts, updated_at: ts, tools: JSON.stringify(b.tools || []), mcp_servers: JSON.stringify(b.mcp_servers || []), metadata: JSON.stringify(b.metadata || {}),
    multiagent: b.multiagent === undefined ? null : JSON.stringify(b.multiagent), effort: ms.effort, context_window: ms.context_window };
  run('INSERT INTO agents (id,workspace_id,name,description,model,system_prompt,temperature,color,icon,skills,version,archived_at,created_at,updated_at,tools,mcp_servers,metadata,multiagent,effort,context_window) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, a.workspace_id, a.name, a.description, a.model, a.system_prompt, a.temperature, a.color, a.icon, a.skills, 1, null, ts, ts, a.tools, a.mcp_servers, a.metadata, a.multiagent, a.effort, a.context_window);
  persistAgentSnapshot(a);
  emitWebhookEvent(currentWorkspaceId(), 'agent.created', id);
  res.json(publicAgent(get('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', id, currentWorkspaceId())));
});
router.get('/agents/:id/versions', (req, res) => {
  existsOr404(get<any>('SELECT id FROM agents WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Agent');
  const rows = all<any>('SELECT id, agent_id, version, created_at, snapshot FROM agent_versions WHERE agent_id = ? ORDER BY version DESC', req.params.id);
  res.json({ data: rows.map(r => ({ id: r.id, type: 'agent_version', agent_id: r.agent_id, version: r.version, created_at: r.created_at, agent: r.snapshot ? JSON.parse(r.snapshot) : null })), has_more: false });
});
router.post('/agents/:id/versions/:version/restore', (req, res) => {
  const a = existsOr404(get<any>('SELECT id FROM agents WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Agent');
  if (!/^[1-9]\d*$/.test(req.params.version) || !Number.isSafeInteger(Number(req.params.version))) throw err(400, 'version 必须是正整数。', 'invalid_request_error', 'invalid_agent_version');
  const b = B(req);
  if (typeof b.expected_version !== 'number' || !Number.isInteger(b.expected_version) || b.expected_version < 1) throw err(400, 'expected_version 必须是当前 Agent 版本号。', 'invalid_request_error', 'expected_version_required');
  const next = restoreAgentVersion(a.id, currentWorkspaceId(), Number(req.params.version), b.expected_version);
  emitWebhookEvent(currentWorkspaceId(), 'agent.updated', a.id);
  res.json(publicAgent(next));
});
router.post('/agents/:id/archive', (req, res) => {
  const a = existsOr404(get<any>('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Agent');
  if (!a.archived_at) { run('UPDATE agents SET archived_at = ?, updated_at = ? WHERE id = ?', now(), now(), a.id); emitWebhookEvent(currentWorkspaceId(), 'agent.archived', a.id); }
  res.json(publicAgent(get('SELECT * FROM agents WHERE id = ?', a.id)));
});
router.post('/agents/:id/duplicate', (req, res) => {
  const a = existsOr404(get<any>('SELECT id FROM agents WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Agent');
  const b = B(req);
  const next = duplicateAgent(a.id, currentWorkspaceId(), b.name);
  emitWebhookEvent(currentWorkspaceId(), 'agent.created', next.id);
  res.json(publicAgent(next));
});
router.post('/agents/:id/unarchive', (req, res) => {
  const a = existsOr404(get<any>('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Agent');
  if (a.archived_at) {
    const ts = now();
    const changed = run('UPDATE agents SET archived_at = NULL, updated_at = ? WHERE id = ? AND workspace_id = ? AND archived_at IS NOT NULL', ts, a.id, currentWorkspaceId()).changes;
    if (changed === 1) emitWebhookEvent(currentWorkspaceId(), 'agent.updated', a.id);
  }
  res.json(publicAgent(get('SELECT * FROM agents WHERE id = ?', a.id)));
});
router.get('/agents/:id', (req, res) => {
  const a = existsOr404(get<any>('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Agent');
  res.json(publicAgent(a));
});
router.post('/agents/:id', (req, res) => {
  const a = existsOr404(get<any>('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Agent');
  if (a.archived_at) throw err(409, '已归档的 Agent 不能更新。');
  const b = B(req);
  if (b.version !== undefined && Number(b.version) !== Number(a.version)) throw err(409, 'Agent 版本冲突，请先获取最新版本。');
  const patch: any = { updated_at: now() };
  if (b.name !== undefined) patch.name = strField(b.name, 'name', 1, 256);
  if (b.description !== undefined) patch.description = strField(b.description, 'description', 0, 2000);
  if (b.system !== undefined) { strField(b.system, 'system', 0, 100000); patch.system_prompt = b.system; }
  if (b.system_prompt !== undefined) patch.system_prompt = strField(b.system_prompt, 'system_prompt', 0, 100000);
  if (b.model !== undefined) { const ms = modelSpec(b.model); patch.model = ms.key; patch.effort = ms.effort; patch.context_window = ms.context_window; }
  if (b.effort !== undefined) patch.effort = b.effort || null;
  if (b.context_window !== undefined) patch.context_window = b.context_window ? Math.trunc(Number(b.context_window)) || null : null;
  if (b.tools !== undefined) { if (!Array.isArray(b.tools)) throw err(400, 'tools 必须是数组。'); patch.tools = JSON.stringify(b.tools); }
  if (b.mcp_servers !== undefined) patch.mcp_servers = JSON.stringify(b.mcp_servers);
  if (b.skills !== undefined) patch.skills = JSON.stringify(normalizeSkillBindings(currentWorkspaceId(), b.skills));
  if (b.metadata !== undefined) patch.metadata = JSON.stringify(b.metadata);
  if (b.multiagent !== undefined) patch.multiagent = b.multiagent === null ? null : JSON.stringify(b.multiagent);
  if (b.color !== undefined) patch.color = String(b.color).slice(0, 30);
  if (b.icon !== undefined) patch.icon = String(b.icon).slice(0, 30);
  patch.version = Number(a.version) + 1;
  const keys = Object.keys(patch); const vals = keys.map(k => patch[k]);
  run('UPDATE agents SET ' + keys.map(k => k + ' = ?').join(', ') + ' WHERE id = ?', ...vals, a.id);
  const next = get<any>('SELECT * FROM agents WHERE id = ?', a.id); persistAgentSnapshot(next);
  emitWebhookEvent(currentWorkspaceId(), 'agent.updated', a.id);
  res.json(publicAgent(next));
});
}
