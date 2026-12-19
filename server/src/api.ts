import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { all, get, run, exec, initDb, getAgent, listAgents, listEnvironments } from './db.ts';
import { rid, now, parseJson, asInt, AppError } from './util.ts';
import { appendEvent, getEvent, listEventRows, subscribeEvents, subscribeFrames, latestEventSeq, eventsForCursor } from './events.ts';
import { getCachedCatalog, getModelInfo, providers, refreshCatalog, modelPricesMap } from './model-catalog.ts';
import { sessionPublic, publicAgent, publicEnvironment, publicSkill, publicMemoryStore, publicDeployment, listResponse } from './serialize.ts';
import { activeTurn, isBusy, requestCancel, scheduleRunner, recordUserMessage, shutdownRunners } from './runner.ts';
import { authenticate, hashToken, authRouter } from './auth.ts';
import { currentWorkspaceId, currentContext, runWithContext } from './tenant.ts';
import { getSandboxInfo, stopSandbox, removeSandbox, listSessionFiles, readSandboxFile, writeSandboxFile, deleteSandboxFile, workspaceDir } from './sandbox.ts';
import { listScenarioTemplates, getScenarioTemplate, TEMPLATE_LIBRARY_VERSION } from './scenario-templates.ts';
import { WEBHOOK_EVENT_TYPES, WEBHOOK_DEFAULT_EVENTS, newWebhookSecret, emitWebhookEvent } from './webhooks.ts';

type AnyReq = express.Request;
type AnyRes = express.Response;

export const ALLOWED_EVENTS = ['user.message', 'user.interrupt', 'user.tool_confirmation', 'user.tool_result', 'user.custom_tool_result', 'user.define_outcome', 'system.message'];
const SSE_DELTA_TYPES = ['agent.message', 'agent.thinking'];

function err(status: number, message: string, type?: string, code?: string): AppError {
  return new AppError(status, message, { type: type || (status === 404 ? 'not_found_error' : status === 409 ? 'conflict_error' : status === 401 ? 'authentication_error' : status === 403 ? 'permission_error' : status >= 500 ? 'api_error' : 'invalid_request_error'), code });
}
function B(req: AnyReq): any { const b = req.body; return b && typeof b === 'object' && !Array.isArray(b) ? b : {}; }
function qs(req: AnyReq, name: string): string | undefined { const v = (req.query as any)[name]; if (Array.isArray(v)) return String(v[0]); return v === undefined ? undefined : String(v); }
function qa(req: AnyReq, ...names: string[]): string[] {
  const out: string[] = [];
  for (const n of names) { const v = (req.query as any)[n]; if (Array.isArray(v)) for (const x of v) out.push(String(x)); else if (typeof v === 'string') out.push(v); }
  return out;
}
function strField(v: any, name: string, min = 0, max = 100000): string {
  if (typeof v !== 'string') throw err(400, name + ' 必须是字符串。');
  if (v.length < min || v.length > max) throw err(400, name + ' 长度必须在 ' + min + ' 到 ' + max + ' 之间。');
  return v;
}
function paging(req: AnyReq): { limit: number; offset: number; page: string | null } {
  let limit = 20;
  if (req.query.limit !== undefined) { const n = Number(qs(req, 'limit')); if (!Number.isInteger(n) || n < 1 || n > 100) throw err(400, 'limit 必须是 1–100 的整数。'); limit = n; }
  let offset = 0; const page = qs(req, 'page');
  if (page) { const n = Number(page); if (!Number.isInteger(n) || n < 0) throw err(400, '无效的 page 游标。'); offset = n; }
  return { limit, offset, page: null };
}
function paged(data: any[], total: number, p: { limit: number; offset: number }): any {
  const r = listResponse(data, total, p.offset, p.limit);
  return { ...r, next_page: r.has_more ? String(p.offset + data.length) : null };
}
function existsOr404<T>(row: T | undefined, what: string): T { if (!row) throw err(404, what + ' 不存在。'); return row as T; }

function modelSpec(input: any): { key: string; effort: string | null; context_window: number | null } {
  let key: any, effort: any = null, cw: any = null;
  if (typeof input === 'string') key = input;
  else if (input && typeof input === 'object') { key = input.id; effort = input.effort ?? null; cw = input.context_window ?? null; }
  if (!key || typeof key !== 'string') throw err(400, 'model 必须是模型 ID 或包含 id 的模型对象。');
  const info = getModelInfo(key);
  if (!info) throw err(400, '未知模型：' + key + '。请从 /api/v1/cloud/models 中选择。');
  if (info.availability === 'policy_restricted') throw err(400, info.availability_detail || '该模型已被策略限制。', 'invalid_request_error', 'model_not_available');
  return { key, effort: effort ? String(effort) : null, context_window: cw ? Math.trunc(Number(cw)) || null : null };
}
function persistAgentSnapshot(a: any): void {
  if (!get('SELECT 1 AS x FROM agent_versions WHERE agent_id = ? AND version = ?', a.id, a.version))
    run('INSERT INTO agent_versions (id, agent_id, version, snapshot, created_at) VALUES (?, ?, ?, ?, ?)', rid('agv'), a.id, a.version, JSON.stringify(a), now());
}

const cloud = express.Router();
cloud.use(authenticate);

cloud.get('/models', (_req, res) => {
  const cat = getCachedCatalog();
  const data = cat.models.map((m: any) => ({
    id: m.model_key, type: 'model', display_name: m.name, source: m.provider, is_enabled: m.availability === 'available', is_new: !!m.featured,
    is_vl: Array.isArray(m.modalities) && m.modalities.some((x: string) => String(x).includes('image')), input_audio: false, price_factor: 1,
    efforts: m.effort || [], default_effort: (m.effort && m.effort[0]) || null, max_input_tokens: m.context_window || 0, default_context_window: m.context_window || 0,
    available_context_windows: m.context_window ? [m.context_window] : [], context_window: m.context_window, max_output: m.max_output,
    description: m.description || '', provider_name: m.provider_name, family: m.family || '', reasoning: !!m.reasoning, tools: !!m.tools,
    availability: m.availability, availability_detail: m.availability_detail || null, pricing_estimated: !!m.pricing_estimated, pricing: m.pricing || null,
  }));
  res.json({ data, has_more: false });
});

// ---- Agents ----
cloud.get('/agents', (req, res) => {
  const p = paging(req);
  const include = qs(req, 'include_archived') === 'true';
  const where: string[] = ['workspace_id = ?']; const args: any[] = [currentWorkspaceId()];
  if (!include) where.push('archived_at IS NULL');
  const search = qs(req, 'search'); if (search) { where.push("(name LIKE ? ESCAPE '!' OR description LIKE ? ESCAPE '!' OR id = ?)"); const like = '%' + search.replace(/[%_!]/g, '!$&') + '%'; args.push(like, like, search); }
  const total = get<any>('SELECT COUNT(*) AS n FROM agents WHERE ' + where.join(' AND '), ...args)?.n || 0;
  const rows = all<any>('SELECT * FROM agents WHERE ' + where.join(' AND ') + ' ORDER BY updated_at DESC, rowid DESC LIMIT ? OFFSET ?', ...args, p.limit, p.offset);
  res.json(paged(rows.map(publicAgent), total, p));
});
cloud.post('/agents', (req, res) => {
  const b = B(req);
  const name = strField(b.name, 'name', 1, 256);
  if (!b.model) throw err(400, '缺少必填字段 model。');
  const ms = modelSpec(b.model);
  if (b.system !== undefined && b.system !== null) strField(b.system, 'system', 0, 100000);
  const system = b.system !== undefined ? String(b.system) : (b.system_prompt !== undefined ? String(b.system_prompt) : '');
  if (b.tools !== undefined && !Array.isArray(b.tools)) throw err(400, 'tools 必须是数组。');
  if (b.skills !== undefined && !Array.isArray(b.skills)) throw err(400, 'skills 必须是数组。');
  if (b.metadata !== undefined && (typeof b.metadata !== 'object' || b.metadata === null || Array.isArray(b.metadata))) throw err(400, 'metadata 必须是对象。');
  const id = rid('agent'); const ts = now();
  const a = { id, workspace_id: currentWorkspaceId(), name, description: typeof b.description === 'string' ? b.description : '', model: ms.key, system_prompt: system,
    temperature: 0.7, color: b.color || 'emerald', icon: b.icon || 'bot', skills: JSON.stringify(b.skills || []), version: 1, archived_at: null,
    created_at: ts, updated_at: ts, tools: JSON.stringify(b.tools || []), mcp_servers: JSON.stringify(b.mcp_servers || []), metadata: JSON.stringify(b.metadata || {}),
    multiagent: b.multiagent === undefined ? null : JSON.stringify(b.multiagent), effort: ms.effort, context_window: ms.context_window };
  run('INSERT INTO agents (id,workspace_id,name,description,model,system_prompt,temperature,color,icon,skills,version,archived_at,created_at,updated_at,tools,mcp_servers,metadata,multiagent,effort,context_window) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, a.workspace_id, a.name, a.description, a.model, a.system_prompt, a.temperature, a.color, a.icon, a.skills, 1, null, ts, ts, a.tools, a.mcp_servers, a.metadata, a.multiagent, a.effort, a.context_window);
  persistAgentSnapshot(a);
  emitWebhookEvent(currentWorkspaceId(), 'agent.created', id);
  res.json(publicAgent(get('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', id, currentWorkspaceId())));
});
cloud.get('/agents/:id/versions', (req, res) => {
  existsOr404(get<any>('SELECT id FROM agents WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Agent');
  const rows = all<any>('SELECT id, agent_id, version, created_at, snapshot FROM agent_versions WHERE agent_id = ? ORDER BY version DESC', req.params.id);
  res.json({ data: rows.map(r => ({ id: r.id, type: 'agent_version', agent_id: r.agent_id, version: r.version, created_at: r.created_at, agent: r.snapshot ? JSON.parse(r.snapshot) : null })), has_more: false });
});
cloud.post('/agents/:id/archive', (req, res) => {
  const a = existsOr404(get<any>('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Agent');
  if (!a.archived_at) { run('UPDATE agents SET archived_at = ?, updated_at = ? WHERE id = ?', now(), now(), a.id); emitWebhookEvent(currentWorkspaceId(), 'agent.archived', a.id); }
  res.json(publicAgent(get('SELECT * FROM agents WHERE id = ?', a.id)));
});
cloud.get('/agents/:id', (req, res) => {
  const a = existsOr404(get<any>('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Agent');
  res.json(publicAgent(a));
});
cloud.post('/agents/:id', (req, res) => {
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
  if (b.skills !== undefined) { if (!Array.isArray(b.skills)) throw err(400, 'skills 必须是数组。'); patch.skills = JSON.stringify(b.skills); }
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

// ---- Session helpers ----
function newSessionFromBody(b: any): any {
  let agentInput = b.agent; if (!agentInput) throw err(400, '缺少必填字段 agent。');
  const agId = typeof agentInput === 'string' ? agentInput : agentInput.id; const wantedVersion = typeof agentInput === 'object' ? agentInput.version : undefined;
  const agent = existsOr404(get<any>('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', agId, currentWorkspaceId()), 'Agent');
  if (agent.archived_at) throw err(409, '不能使用已归档的 Agent 创建 Session。');
  let snapshot = agent;
  if (wantedVersion !== undefined) { const av = get<any>('SELECT snapshot FROM agent_versions WHERE agent_id = ? AND version = ?', agId, wantedVersion); if (!av) throw err(404, 'Agent 版本不存在。'); snapshot = JSON.parse(av.snapshot); }
  let envId = b.environment_id;
  if (!envId) envId = get<any>('SELECT id FROM environments WHERE workspace_id = ? AND is_default = 1 AND archived_at IS NULL ORDER BY created_at ASC LIMIT 1', currentWorkspaceId())?.id;
  if (!envId) throw err(400, '当前工作区没有可用环境，请先创建一个环境。');
  const env = existsOr404(get<any>('SELECT * FROM environments WHERE id = ? AND workspace_id = ? AND archived_at IS NULL', envId, currentWorkspaceId()), 'Environment');
  if (b.title !== undefined && typeof b.title !== 'string') throw err(400, 'title 必须是字符串。');
  const title = (b.title || '').slice(0, 200);
  const budget = b.budget === undefined ? null : b.budget;
  if (budget && (typeof budget !== 'object' || budget.type !== 'limit' || !(Number(budget.max_credit_cost) > 0))) throw err(400, 'budget 格式无效，应为 {type:"limit",max_credit_cost:"100.00"} 或 null。');
  const id = rid('sess'); const ts = now();
  const memory = b.memory_store_id || (Array.isArray(b.resources) ? b.resources.find((r: any) => r?.type === 'memory_store')?.memory_store_id : null) || null;
  if (memory) existsOr404(get<any>('SELECT id FROM memory_stores WHERE id = ? AND workspace_id = ?', memory, currentWorkspaceId()), 'Memory Store');
  if (Array.isArray(b.resources)) for (const r of b.resources) if (r && r.type === 'memory_store' && r.memory_store_id) existsOr404(get<any>('SELECT id FROM memory_stores WHERE id = ? AND workspace_id = ?', r.memory_store_id, currentWorkspaceId()), 'Memory Store');
  run('INSERT INTO sessions (id,workspace_id,agent_id,environment_id,memory_store_id,title,status,model,metadata,archived_at,created_at,updated_at,budget,environment_variables,resources,vault_ids,agent_snapshot,agent_version,stop_reason,total_credits,input_tokens,output_tokens,active_seconds,model_credits,sandbox_runtime_credits,tool_credits) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, currentWorkspaceId(), agId, envId, memory, title, 'idle', snapshot.model || agent.model, JSON.stringify(b.metadata || {}), null, ts, ts,
    budget ? JSON.stringify(budget) : null, JSON.stringify(b.environment_variables || {}), JSON.stringify(b.resources || []), JSON.stringify(b.vault_ids || []), JSON.stringify(snapshot), snapshot.version || 1, null, 0, 0, 0, 0, 0, 0, '{}');
  const created = get<any>('SELECT * FROM sessions WHERE id = ?', id);
  emitWebhookEvent(currentWorkspaceId(), 'session.created', id);
  return created;
}
export function createSessionInternal(b: any): any { return newSessionFromBody(b); }

function findSession(id: string, opts: { includeDeleted?: boolean } = {}): any {
  const s = get<any>('SELECT * FROM sessions WHERE id = ? AND workspace_id = ?', id, currentWorkspaceId());
  if (!s || (!opts.includeDeleted && s.deleted_at)) throw err(404, 'Session 不存在。');
  return s;
}
function sessionForWrite(id: string): any {
  const s = get<any>('SELECT * FROM sessions WHERE id = ? AND workspace_id = ?', id, currentWorkspaceId());
  if (!s || s.deleted_at || s.archived_at) throw err(404, 'Session 不存在。');
  return s;
}
function blockText(blocks: any): string {
  return (Array.isArray(blocks) ? blocks : []).map((b: any) => b?.type === 'text' ? String(b.text || '') : b?.type ? '[' + b.type + ']' : '').join('').trim();
}
const DEFAULT_NEW_TITLES = ['', '新会话', '新的会话', 'Untitled'];
function submitUserEvent(sessionId: string, blocks: any[]): { ev: any; turnId: string | null } {
  const s = findSession(sessionId);
  const isFirst = !all<any>('SELECT id FROM chat_messages WHERE session_id = ? LIMIT 1', sessionId).length;
  const ev = appendEvent(sessionId, 'user.message', { content: blocks, processed_at: now() }, { processed: true });
  if (DEFAULT_NEW_TITLES.includes(s.title || '') && isFirst) {
    const t = (blockText(blocks) || '新会话').replace(/\s+/g, ' ').trim().slice(0, 48);
    run('UPDATE sessions SET title = ?, updated_at = ? WHERE id = ?', t, now(), sessionId);
    appendEvent(sessionId, 'session.updated', { title: t });
    emitWebhookEvent(currentWorkspaceId(), 'session.updated', sessionId);
  }
  let active = activeTurn(sessionId);
  if (active) return { ev, turnId: active.id };
  const turnId = rid('turn');
  run('INSERT INTO turns (id, session_id, user_event_id, status, created_at) VALUES (?, ?, ?, ?, ?)', turnId, sessionId, ev.event.id, 'queued', now());
  recordUserMessage(sessionId, turnId, ev.event.id, blocks);
  run('UPDATE sessions SET updated_at = ?, last_message_at = ? WHERE id = ?', now(), now(), sessionId);
  scheduleRunner(sessionId);
  return { ev, turnId };
}
export function sendPromptToSession(sessionId: string, text: string): any {
  return submitUserEvent(sessionId, [{ type: 'text', text }]).ev.event;
}

// ---- Sessions ----
cloud.get('/sessions', (req, res) => {
  const p = paging(req);
  const where: string[] = ['workspace_id = ?']; const args: any[] = [currentWorkspaceId()];
  if (qs(req, 'include_archived') !== 'true') where.push('archived_at IS NULL');
  where.push('deleted_at IS NULL');
  const sts = [...qa(req, 'statuses', 'statuses[]'), ...(qs(req, 'statuses') ? [] : [])].flatMap(x => x.split(',')).map(x => x.trim()).filter(Boolean);
  if (sts.length) { for (const st of sts) if (!['running', 'idle', 'rescheduling', 'terminated'].includes(st)) throw err(400, '无效的 status 过滤值：' + st); where.push('status IN (' + sts.map(() => '?').join(',') + ')'); args.push(...sts); }
  const af = qs(req, 'agent_id'); if (af) { where.push('agent_id = ?'); args.push(af); }
  if (qs(req, 'environment_id')) { where.push('environment_id = ?'); args.push(qs(req, 'environment_id')); }
  if (qs(req, 'memory_store_id')) { where.push('memory_store_id = ?'); args.push(qs(req, 'memory_store_id')); }
  for (const op of ['gt', 'gte', 'lt', 'lte']) { const v = qs(req, 'created_at[' + op + ']'); if (v) { where.push('created_at ' + ({ gt: '>', gte: '>=', lt: '<', lte: '<=' } as any)[op] + ' ?'); args.push(v); } }
  const order = (qs(req, 'order') || 'desc').toLowerCase(); if (!['asc', 'desc'].includes(order)) throw err(400, 'order 只能是 asc 或 desc。');
  const total = get<any>('SELECT COUNT(*) AS n FROM sessions WHERE ' + where.join(' AND '), ...args)?.n || 0;
  const rows = all<any>('SELECT * FROM sessions WHERE ' + where.join(' AND ') + ' ORDER BY created_at ' + order.toUpperCase() + ', rowid ' + order.toUpperCase() + ' LIMIT ? OFFSET ?', ...args, p.limit, p.offset);
  res.json(paged(rows.map(sessionPublic), total, p));
});
cloud.post('/sessions', (req, res) => {
  const s = newSessionFromBody(B(req));
  res.json(sessionPublic(s));
});
cloud.get('/sessions/:id', (req, res) => { res.json(sessionPublic(findSession(req.params.id))); });
cloud.post('/sessions/:id/cancel', (req, res) => {
  const s = sessionForWrite(req.params.id);
  const active = !!activeTurn(s.id);
  if (active) requestCancel(s.id);
  else if (s.status !== 'idle') requestCancel(s.id);
  res.status(active ? 202 : 200).json({ id: s.id, type: 'session', status: 'canceling' });
});
cloud.post('/sessions/:id/archive', (req, res) => {
  const s = sessionForWrite(req.params.id);
  if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '只有空闲（idle）的 Session 可以归档。请等待当前 turn 完成或取消后再试。');
  run('UPDATE sessions SET archived_at = ?, updated_at = ? WHERE id = ?', now(), now(), s.id);
  appendEvent(s.id, 'session.updated', { archived_at: now() });
  emitWebhookEvent(currentWorkspaceId(), 'session.archived', s.id);
  stopSandbox(s.id).catch(() => {});
  res.json(sessionPublic(get<any>('SELECT * FROM sessions WHERE id = ?', s.id)));
});
cloud.delete('/sessions/:id', (req, res) => {
  const s = findSession(req.params.id);
  if (s.archived_at) throw err(409, '已归档的 Session 不能删除。');
  if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '只有空闲的 Session 可以删除。');
  run('UPDATE sessions SET deleted_at = ?, status = ?, updated_at = ? WHERE id = ?', now(), 'terminated', now(), s.id);
  appendEvent(s.id, 'session.deleted', {});
  emitWebhookEvent(currentWorkspaceId(), 'session.deleted', s.id);
  res.json({ id: s.id, type: 'session', deleted: true });
});
cloud.post('/sessions/:id', (req, res) => {
  const s = sessionForWrite(req.params.id); const b = B(req); const patch: any = { updated_at: now() };
  if (b.title !== undefined) { patch.title = String(b.title).slice(0, 200); }
  if (b.metadata !== undefined) { patch.metadata = JSON.stringify(b.metadata); }
  if (b.budget !== undefined) { if (b.budget === null) patch.budget = null; else if (b.budget && b.budget.type === 'limit' && Number(b.budget.max_credit_cost) > 0) patch.budget = JSON.stringify(b.budget); else throw err(400, 'budget 格式无效，应为 {type:"limit",max_credit_cost:"100.00"} 或 null。'); }
  const keys = Object.keys(patch);
  run('UPDATE sessions SET ' + keys.map(k => k + ' = ?').join(', ') + ' WHERE id = ?', ...keys.map(k => patch[k]), s.id);
  const next = get<any>('SELECT * FROM sessions WHERE id = ?', s.id); appendEvent(s.id, 'session.updated', { title: next.title });
  emitWebhookEvent(currentWorkspaceId(), 'session.updated', s.id);
  res.json(sessionPublic(next));
});

// ---- Events list / send / stream ----
cloud.get('/sessions/:id/events', (req, res) => {
  const s = findSession(req.params.id);
  let limit = 20; if (req.query.limit !== undefined) { limit = Number(qs(req, 'limit')); if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw err(400, 'limit 必须是 1–100 的整数。'); }
  const types = qa(req, 'types', 'types[]').flatMap(x => x.split(',')).map(x => x.trim()).filter(Boolean);
  const where: string[] = ['session_id = ?']; const args: any[] = [s.id];
  if (types.length) { where.push('type IN (' + types.map(() => '?').join(',') + ')'); args.push(...types); }
  let order: 'ASC' | 'DESC' = (qs(req, 'order') || 'asc').toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
  const after = qs(req, 'after_id'); const before = qs(req, 'before_id');
  if (after) { const e = getEvent(s.id, after); if (!e) throw err(404, 'after_id 不存在。'); where.push('seq > ?'); args.push(e.seq); order = 'ASC'; }
  if (before) { const e = getEvent(s.id, before); if (!e) throw err(404, 'before_id 不存在。'); where.push('seq < ?'); args.push(e.seq); }
  if (qs(req, 'page')) { const off = Number(qs(req, 'page')); if (Number.isInteger(off) && off > 0) { // offset pagination via subquery is handled below
      const rowsAll = all<any>('SELECT seq FROM events WHERE ' + where.join(' AND ') + ' ORDER BY seq ' + order + ' LIMIT ? OFFSET ?', ...args, limit, off);
      const seqs = rowsAll.map(r => r.seq); const rows = seqs.length ? all<any>('SELECT seq, id, type, payload, created_at FROM events WHERE session_id = ? AND seq IN (' + seqs.map(() => '?').join(',') + ') ORDER BY seq ' + order, s.id, ...seqs) : [];
      const mapped = rows.map(r => ({ seq: r.seq, event: { id: r.id, type: r.type, ...JSON.parse(r.payload) } }));
      return res.json({ data: mapped.map(m => m.event), first_id: mapped[0]?.event.id || null, last_id: mapped[mapped.length - 1]?.event.id || null, has_more: rowsAll.length === limit, next_page: rowsAll.length === limit ? String(off + rowsAll.length) : null });
    } }
  const rows = all<any>('SELECT seq, id, type, payload, created_at FROM events WHERE ' + where.join(' AND ') + ' ORDER BY seq ' + order + ' LIMIT ?', ...args, limit + 1);
  const more = rows.length > limit; const cut = more ? rows.slice(0, limit) : rows;
  const data = cut.map(r => ({ id: r.id, type: r.type, ...JSON.parse(r.payload) }));
  res.json({ data, first_id: data[0]?.id || null, last_id: data[data.length - 1]?.id || null, has_more: more, next_page: more ? data[data.length - 1]?.id : null });
});

cloud.post('/sessions/:id/events', (req, res) => {
  const s = sessionForWrite(req.params.id); const b = B(req);
  if (!Array.isArray(b.events) || b.events.length === 0) throw err(400, 'events 必须是非空数组。');
  const busyMode = b.busy_mode === undefined ? 'reject' : b.busy_mode;
  if (!['reject', 'steer'].includes(busyMode)) throw err(400, 'busy_mode 只能是 reject 或 steer。');
  if (activeTurn(s.id) && busyMode === 'reject') throw err(409, 'Session 当前正在运行一个 turn，请等待完成后再发送用户消息，或使用 busy_mode:"steer"。');
  // Validate the whole batch first.
  for (const ev of b.events) {
    if (!ev || typeof ev !== 'object' || typeof ev.type !== 'string' || !ALLOWED_EVENTS.includes(ev.type)) throw err(400, '不支持的事件类型。');
    if (ev.type === 'user.message') {
      if (!Array.isArray(ev.content) || !ev.content.length) throw err(400, 'user.message.content 必须是非空内容块数组。');
      if (!ev.content.every((c: any) => c && typeof c === 'object')) throw err(400, 'content 块格式无效。');
      if (!blockText(ev.content)) throw err(400, 'user.message.content 必须包含文本。');
    }
  }
  if (busyMode === 'reject' && b.events.filter((e: any) => e.type === 'user.message').length > 1) {
    // multiple messages in one batch are accepted as a single logical turn
  }
  const out: any[] = []; let hadTurn = false;
  for (const ev of b.events) {
    if (ev.type === 'user.message') {
      if (activeTurn(s.id) && busyMode === 'steer' && hadTurn) { /* subsequent steer */ }
      if (hadTurn) throw err(400, '一个批次中仅支持一个 user.message。');
      hadTurn = true;
      const r = submitUserEvent(s.id, ev.content); out.push(r.ev.event);
    } else if (ev.type === 'user.interrupt') {
      const active = activeTurn(s.id); if (active) requestCancel(s.id);
      const r = appendEvent(s.id, 'user.interrupt', { ...(ev.session_thread_id ? { session_thread_id: ev.session_thread_id } : {}) });
      out.push(r.event);
    } else if (ev.type === 'system.message') {
      if (!Array.isArray(ev.content)) throw err(400, 'system.message.content 必须是数组。');
      const r = appendEvent(s.id, 'system.message', { content: ev.content });
      out.push(r.event);
    } else {
      // Keep public contract history for user-supplied confirmation/result events.
      const r = appendEvent(s.id, ev.type, { ...ev, type: undefined, id: undefined });
      out.push(r.event);
    }
  }
  res.json({ data: out });
});

cloud.get('/sessions/:id/events/stream', (req, res, next) => {
  try {
    const s = findSession(req.params.id);
    const rawDeltas = [...qa(req, 'event_deltas[]', 'event_deltas')].flatMap(x => x.split(',')).filter(Boolean);
    for (const d of rawDeltas) if (!SSE_DELTA_TYPES.includes(d)) throw err(400, '无效的 event_deltas 类型：' + d + '。');
    const allowed = new Set(rawDeltas);
    const lastId = String(req.headers['last-event-id'] || '').trim();
    let cursor: number;
    if (lastId) {
      if (!lastId.startsWith('evt_')) throw err(400, '无效的 Last-Event-ID。');
      const e = getEvent(s.id, lastId); if (!e) throw err(404, 'Last-Event-ID 不存在。');
      cursor = e.seq;
    } else cursor = latestEventSeq(s.id);
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    const write = (frame: string) => { try { res.write(frame); } catch {} };
    const sseId = (r: any) => write('id: ' + r.event.id + '\nevent: ' + r.event.type + '\ndata: ' + JSON.stringify(r.event) + '\n\n');
    let closed = false;
    const knownTypes = new Map<string, string>();
    const off1 = subscribeEvents(s.id, (r: any) => { if (closed || r.seq <= cursor) return; cursor = r.seq; sseId(r); });
    const off2 = subscribeFrames(s.id, (f: any) => {
      if (closed) return;
      if (f.event === 'event_start') { const tp = f.data?.event?.type; if (tp) knownTypes.set(f.id, tp); if (tp && allowed.has(tp)) write('id: ' + f.id + '\nevent: event_start\ndata: ' + JSON.stringify(f.data) + '\n\n'); return; }
      if (f.event === 'event_delta') { if (allowed.size === 0) return; const tp = knownTypes.get(f.id); if (tp && !allowed.has(tp)) return; write('id: ' + f.id + '\nevent: event_delta\ndata: ' + JSON.stringify(f.data) + '\n\n'); }
    });
    for (const r of eventsForCursor(s.id, cursor)) { cursor = Math.max(cursor, r.seq); sseId(r); }
    write(': connected\n\n');
    const hb = setInterval(() => write(': heartbeat\n\n'), 15000);
    const cleanup = () => { if (closed) return; closed = true; clearInterval(hb); off1(); off2(); };
    req.on('close', cleanup); res.on('close', cleanup); req.on('aborted', cleanup);
  } catch (e) { next(e); }
});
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
  return out;
}
cloud.get('/environments', (req, res) => {
  const p = paging(req); const include = qs(req, 'include_archived') === 'true';
  const where = ['workspace_id = ?']; if (!include) where.push('archived_at IS NULL');
  const total = get<any>('SELECT COUNT(*) AS n FROM environments WHERE ' + where.join(' AND '), currentWorkspaceId())?.n || 0;
  const rows = all<any>('SELECT * FROM environments WHERE ' + where.join(' AND ') + ' ORDER BY is_default DESC, created_at ASC LIMIT ? OFFSET ?', currentWorkspaceId(), p.limit, p.offset);
  res.json(paged(rows.map(publicEnvironment), total, p));
});
cloud.post('/environments', (req, res) => {
  const f = envFields(B(req)); const id = rid('env'); const ts = now();
  if (f.is_default) run('UPDATE environments SET is_default = 0 WHERE workspace_id = ?', currentWorkspaceId());
  run('INSERT INTO environments (id,workspace_id,name,description,image,cpu,memory_mb,network,timeout_s,is_default,archived_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', id, currentWorkspaceId(), f.name, f.description, f.image, f.cpu, f.memory_mb, f.network, f.timeout_s, f.is_default || 0, null, ts, ts);
  emitWebhookEvent(currentWorkspaceId(), 'environment.created', id);
  res.json(publicEnvironment(get('SELECT * FROM environments WHERE id = ?', id)));
});
cloud.post('/environments/:id', (req, res) => {
  const e = existsOr404(get<any>('SELECT * FROM environments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Environment');
  if (e.archived_at) throw err(409, '已归档的 Environment 不能更新。');
  const f = envFields(B(req), e);
  if (f.is_default) run('UPDATE environments SET is_default = 0 WHERE workspace_id = ?', currentWorkspaceId());
  const keys = Object.keys(f); if (keys.length) run('UPDATE environments SET ' + keys.map(k => k + ' = ?').join(', ') + ', updated_at = ? WHERE id = ?', ...keys.map(k => f[k]), now(), e.id);
  emitWebhookEvent(currentWorkspaceId(), 'environment.updated', e.id);
  res.json(publicEnvironment(get('SELECT * FROM environments WHERE id = ?', e.id)));
});
cloud.post('/environments/:id/archive', (req, res) => {
  const e = existsOr404(get<any>('SELECT * FROM environments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Environment');
  run('UPDATE environments SET archived_at = ?, is_default = 0, updated_at = ? WHERE id = ?', now(), now(), e.id);
  emitWebhookEvent(currentWorkspaceId(), 'environment.archived', e.id);
  res.json(publicEnvironment(get('SELECT * FROM environments WHERE id = ?', e.id)));
});
cloud.delete('/environments/:id', (req, res) => {
  const e = existsOr404(get<any>('SELECT * FROM environments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Environment');
  const used = get<any>('SELECT COUNT(*) AS n FROM sessions WHERE environment_id = ? AND workspace_id = ?', e.id, currentWorkspaceId())?.n || 0;
  if (used) throw err(409, '该环境已被 ' + used + ' 个 Session 使用，请归档代替删除。');
  run('DELETE FROM environments WHERE id = ?', e.id); emitWebhookEvent(currentWorkspaceId(), 'environment.deleted', e.id); res.json({ id: e.id, deleted: true });
});
cloud.get('/environments/:id', (req, res) => { res.json(publicEnvironment(existsOr404(get<any>('SELECT * FROM environments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Environment'))); });

// ---- Skills ----
cloud.get('/skills', (req, res) => {
  const p = paging(req); const where: string[] = ['workspace_id = ?']; if (qs(req, 'include_archived') !== 'true') where.push('1=1');
  const total = get<any>('SELECT COUNT(*) AS n FROM skills WHERE ' + where.join(' AND '), currentWorkspaceId())?.n || 0;
  const rows = all<any>('SELECT * FROM skills WHERE ' + where.join(' AND ') + ' ORDER BY updated_at DESC LIMIT ? OFFSET ?', currentWorkspaceId(), p.limit, p.offset);
  res.json(paged(rows.map(publicSkill), total, p));
});
cloud.post('/skills', (req, res) => {
  const b = B(req); const name = strField(b.name, 'name', 1, 200); const content = strField(b.content ?? '', 'content', 0, 200000);
  const id = rid('skill'); const ts = now();
  run('INSERT INTO skills (id,workspace_id,name,description,content,enabled,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)', id, currentWorkspaceId(), name, String(b.description || '').slice(0, 1000), content, b.enabled === false ? 0 : 1, 1, ts, ts);
  res.json(publicSkill(get('SELECT * FROM skills WHERE id = ?', id)));
});
cloud.post('/skills/:id', (req, res) => {
  const s = existsOr404(get<any>('SELECT * FROM skills WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Skill'); const b = B(req);
  const next = { name: b.name !== undefined ? strField(b.name, 'name', 1, 200) : s.name, description: b.description !== undefined ? String(b.description).slice(0, 1000) : s.description, content: b.content !== undefined ? strField(b.content, 'content', 0, 200000) : s.content, enabled: b.enabled !== undefined ? (b.enabled ? 1 : 0) : s.enabled, version: (s.version || 1) + 1, updated_at: now() };
  run('UPDATE skills SET name=?, description=?, content=?, enabled=?, version=?, updated_at=? WHERE id=?', next.name, next.description, next.content, next.enabled, next.version, next.updated_at, s.id);
  res.json(publicSkill(get('SELECT * FROM skills WHERE id = ?', s.id)));
});
cloud.delete('/skills/:id', (req, res) => {
  existsOr404(get<any>('SELECT id FROM skills WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Skill'); run('DELETE FROM skills WHERE id = ?', req.params.id); res.json({ id: req.params.id, deleted: true });
});
cloud.get('/skills/:id', (req, res) => { res.json(publicSkill(existsOr404(get<any>('SELECT * FROM skills WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Skill'))); });

// ---- Memory stores ----
cloud.get('/memory_stores', (req, res) => {
  const p = paging(req); const total = get<any>('SELECT COUNT(*) AS n FROM memory_stores WHERE workspace_id = ?', currentWorkspaceId())?.n || 0;
  const rows = all<any>('SELECT * FROM memory_stores WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT ? OFFSET ?', currentWorkspaceId(), p.limit, p.offset);
  res.json(paged(rows.map(publicMemoryStore), total, p));
});
cloud.post('/memory_stores', (req, res) => {
  const b = B(req); const id = rid('memstore'); const ts = now();
  run('INSERT INTO memory_stores (id,workspace_id,name,description,created_at,updated_at) VALUES (?,?,?,?,?,?)', id, currentWorkspaceId(), strField(b.name, 'name', 1, 200), String(b.description || '').slice(0, 1000), ts, ts);
  emitWebhookEvent(currentWorkspaceId(), 'memory_store.created', id);
  res.json(publicMemoryStore(get('SELECT * FROM memory_stores WHERE id = ?', id)));
});
cloud.post('/memory_stores/:id/entries', (req, res) => {
  const st = existsOr404(get<any>('SELECT * FROM memory_stores WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Memory Store');
  const b = B(req); const content = strField(b.content ?? b.text ?? '', 'content', 1, 20000); const id = rid('mem'); const ts = now();
  run('INSERT INTO memories (id,store_id,content,created_at,updated_at) VALUES (?,?,?,?,?)', id, st.id, content, ts, ts); run('UPDATE memory_stores SET updated_at = ? WHERE id = ?', ts, st.id);
  res.json({ id, type: 'memory', content, created_at: ts, updated_at: ts });
});
cloud.post('/memory_stores/:id/entries/:mid', (req, res) => {
  const m = existsOr404(get<any>('SELECT m.* FROM memories m JOIN memory_stores s ON s.id = m.store_id WHERE m.id = ? AND m.store_id = ? AND s.workspace_id = ?', req.params.mid, req.params.id, currentWorkspaceId()), 'Memory'); const content = strField(B(req).content, 'content', 1, 20000); const ts = now();
  run('UPDATE memories SET content = ?, updated_at = ? WHERE id = ?', content, ts, m.id); res.json({ id: m.id, type: 'memory', content, created_at: m.created_at, updated_at: ts });
});
cloud.delete('/memory_stores/:id/entries/:mid', (req, res) => { existsOr404(get<any>('SELECT m.id FROM memories m JOIN memory_stores s ON s.id = m.store_id WHERE m.id = ? AND m.store_id = ? AND s.workspace_id = ?', req.params.mid, req.params.id, currentWorkspaceId()), 'Memory'); run('DELETE FROM memories WHERE id = ?', req.params.mid); res.json({ id: req.params.mid, deleted: true }); });
cloud.post('/memory_stores/:id', (req, res) => {
  const st = existsOr404(get<any>('SELECT * FROM memory_stores WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Memory Store'); const b = B(req);
  run('UPDATE memory_stores SET name = ?, description = ?, updated_at = ? WHERE id = ?', b.name !== undefined ? strField(b.name, 'name', 1, 200) : st.name, b.description !== undefined ? String(b.description).slice(0, 1000) : st.description, now(), st.id);
  res.json(publicMemoryStore(get('SELECT * FROM memory_stores WHERE id = ?', st.id)));
});
cloud.delete('/memory_stores/:id', (req, res) => { existsOr404(get<any>('SELECT id FROM memory_stores WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Memory Store'); if (get<any>('SELECT id FROM sessions WHERE memory_store_id = ? AND workspace_id = ? LIMIT 1', req.params.id, currentWorkspaceId())) throw err(409, '仍有 Session 绑定该记忆库。'); run('DELETE FROM memories WHERE store_id = ?', req.params.id); run('DELETE FROM memory_stores WHERE id = ?', req.params.id); emitWebhookEvent(currentWorkspaceId(), 'memory_store.deleted', req.params.id); res.json({ id: req.params.id, deleted: true }); });
cloud.get('/memory_stores/:id', (req, res) => { res.json(publicMemoryStore(existsOr404(get<any>('SELECT * FROM memory_stores WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Memory Store'))); });

// ---- Console API ----
const consoleRouter = express.Router();
consoleRouter.use(authenticate);

function usageSummary() {
  const base = get<any>('SELECT COUNT(*) AS calls, COALESCE(SUM(input_tokens),0) AS input_tokens, COALESCE(SUM(cached_input_tokens),0) AS cached_input_tokens, COALESCE(SUM(output_tokens),0) AS output_tokens, COALESCE(SUM(reasoning_tokens),0) AS reasoning_tokens, COALESCE(SUM(credits),0) AS credits, COALESCE(SUM(cost_usd),0) AS cost_usd FROM usage_ledger WHERE workspace_id = ?', currentWorkspaceId()) || {};
  const byDay: any[] = all<any>("SELECT substr(created_at,1,10) AS day, COUNT(*) AS calls, ROUND(COALESCE(SUM(credits),0),2) AS credits, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens FROM usage_ledger WHERE workspace_id = ? GROUP BY substr(created_at,1,10) ORDER BY day DESC LIMIT 30", currentWorkspaceId());
  const byModel: any[] = all<any>('SELECT model_key, provider, COUNT(*) AS calls, ROUND(COALESCE(SUM(credits),0),2) AS credits, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens, SUM(cost_usd) AS cost_usd FROM usage_ledger WHERE workspace_id = ? GROUP BY model_key, provider ORDER BY credits DESC', currentWorkspaceId());
  return { ...base, by_day: byDay.reverse(), by_model: byModel, credits: Number(base.credits || 0) };
}
// ---- Scenario template library (curated, workspace-independent) ----
consoleRouter.get('/templates', (_req, res) => {
  const data = listScenarioTemplates();
  const cats = new Map<string, { id: string; label: string; count: number }>();
  for (const t of data) { const c = cats.get(t.category) || { id: t.category, label: t.category_label, count: 0 }; c.count++; cats.set(t.category, c); }
  res.json({ data, categories: Array.from(cats.values()), version: TEMPLATE_LIBRARY_VERSION, note: '模板只创建当前工作区自己的普通 Agent；不会跨租户共享会话或文件。' });
});
consoleRouter.post('/templates/:id/instantiate', (req, res) => {
  const t = getScenarioTemplate(req.params.id);
  if (!t) throw err(404, '模板不存在或已下线。');
  const b = B(req);
  const name = b.name === undefined ? t.name : strField(b.name, 'name', 1, 256).trim();
  if (!name) throw err(400, 'name 不能为空。');
  let model = t.model; let effort: string | null = t.effort;
  if (b.model !== undefined) { const ms = modelSpec(b.model); model = ms.key; effort = ms.effort === null ? (model === t.model ? t.effort : null) : ms.effort; }
  const info = getModelInfo(model);
  if (!info) throw err(400, '未知模型：' + model + '。');
  if (info.type !== 'chat') throw err(400, '模板只能使用 chat 类型的对话模型。', 'invalid_request_error', 'model_not_available');
  if (info.availability === 'policy_restricted') throw err(400, info.availability_detail || '该模型已被策略限制。', 'invalid_request_error', 'model_not_available');
  if (b.effort !== undefined && b.effort !== null) { effort = String(b.effort); if (Array.isArray(info.effort) && info.effort.length && !info.effort.includes(effort)) throw err(400, '该模型不支持所选推理强度：' + effort + '。'); }
  const skillIds = (t.skills || []).filter(id => !!get('SELECT 1 AS x FROM skills WHERE id = ? AND workspace_id = ?', id, currentWorkspaceId()));
  const tools = JSON.stringify([{ type: 'agent_toolset_20260401', enabled_tools: t.tools }]);
  const metadata = JSON.stringify({ template_id: t.id, template_version: t.version, library_version: TEMPLATE_LIBRARY_VERSION });
  const id = rid('agent'); const ts = now();
  run('INSERT INTO agents (id,workspace_id,name,description,model,system_prompt,temperature,color,icon,skills,version,archived_at,created_at,updated_at,tools,mcp_servers,metadata,multiagent,effort,context_window) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, currentWorkspaceId(), name, t.description, model, t.system_prompt, 0.7, t.color, t.icon, JSON.stringify(skillIds), 1, null, ts, ts, tools, '[]', metadata, null, effort, info.context_window || null);
  persistAgentSnapshot(get('SELECT * FROM agents WHERE id = ?', id));
  res.json({ template_id: t.id, template_version: t.version, agent: publicAgent(get('SELECT * FROM agents WHERE id = ?', id)) });
});
consoleRouter.get('/bootstrap', (_req, res) => {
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
consoleRouter.get('/dashboard', (_req, res) => {
  const s = get<any>('SELECT COUNT(*) AS total, COALESCE(SUM(active_seconds),0) AS active_seconds, COALESCE(SUM(total_credits),0) AS credits FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL', currentWorkspaceId()) || {};
  const running = get<any>("SELECT COUNT(*) AS n FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL AND status IN ('running','rescheduling')", currentWorkspaceId())?.n || 0;
  const recent = all<any>('SELECT * FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 6', currentWorkspaceId()).map(sessionPublic);
  const topModels = all<any>('SELECT model_key, provider, COUNT(*) AS calls, ROUND(COALESCE(SUM(credits),0),2) AS credits, SUM(input_tokens) AS input_tokens, SUM(output_tokens) AS output_tokens FROM usage_ledger WHERE workspace_id = ? GROUP BY model_key, provider ORDER BY credits DESC LIMIT 5', currentWorkspaceId());
  const usage = usageSummary();
  res.json({ totals: { sessions: s.total || 0, running, agents: get<any>('SELECT COUNT(*) AS n FROM agents WHERE workspace_id = ? AND archived_at IS NULL', currentWorkspaceId())?.n || 0, active_seconds: Number(s.active_seconds || 0), credits: Number(s.credits || 0) }, recent_sessions: recent, top_models: topModels.map((m: any) => ({ ...m, name: getModelInfo(m.model_key)?.name || m.model_key, credits: Number(m.credits || 0) })), usage: { calls: usage.calls || 0, credits: Number(usage.credits || 0), input_tokens: usage.input_tokens || 0, output_tokens: usage.output_tokens || 0, by_day: usage.by_day }, providers: providers(), generated_at: now() });
});
consoleRouter.get('/usage', (_req, res) => {
  const usage = usageSummary();
  const ledger = all<any>('SELECT l.*, s.title AS session_title FROM usage_ledger l LEFT JOIN sessions s ON s.id = l.session_id WHERE l.workspace_id = ? ORDER BY l.created_at DESC LIMIT 200', currentWorkspaceId()).map((x: any) => ({ ...x, model_name: getModelInfo(x.model_key)?.name || x.model }));
  res.json({ ...usage, ledger });
});
consoleRouter.get('/models', (_req, res) => {
  const cat = getCachedCatalog(); res.json({ models: cat.models, refreshed_at: cat.refreshed_at, live: cat.live, note: cat.note || '', providers: providers() });
});
consoleRouter.post('/models/refresh', async (_req, res) => { const cat = await refreshCatalog(); res.json({ models: cat.models, refreshed_at: cat.refreshed_at, live: cat.live, note: cat.note || '', providers: providers() }); });

consoleRouter.get('/api-keys', (_req, res) => res.json({ data: all<any>('SELECT id, name, prefix, last4, created_at, last_used_at FROM api_keys WHERE workspace_id = ? ORDER BY created_at DESC', currentWorkspaceId()) }));
consoleRouter.post('/api-keys', (req, res) => {
  const name = strField(B(req).name ?? '未命名 API Key', 'name', 1, 100); const token = 'yc_live_' + crypto.randomBytes(24).toString('hex'); const id = rid('key'); const ts = now();
  run('INSERT INTO api_keys (id,workspace_id,name,token_hash,prefix,last4,created_at) VALUES (?,?,?,?,?,?,?)', id, currentWorkspaceId(), name, hashToken(token), token.slice(0, 14), token.slice(-4), ts);
  res.json({ data: { id, name, prefix: token.slice(0, 14), last4: token.slice(-4), created_at: ts, last_used_at: null }, token });
});
consoleRouter.delete('/api-keys/:id', (req, res) => { run('DELETE FROM api_keys WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()); res.json({ id: req.params.id, deleted: true }); });

// Files are read from the persisted per-session workspace directory; the same root is bind-mounted at /workspace inside the sandbox.
consoleRouter.get('/files', (req, res) => {
  const sid = qs(req, 'session_id'); if (!sid) throw err(400, '缺少 session_id。');
  const s = findSession(sid); let files;
  try { files = listSessionFiles(sid); } catch (e: any) { throw err(500, '读取工作区文件失败：' + e.message, 'api_error'); }
  res.json({ data: files.map(f => ({ ...f, session_title: s.title || '' })) });
});
consoleRouter.get('/files/read', (req, res) => {
  const sid = qs(req, 'session_id'); const fp = qs(req, 'path'); if (!sid || !fp) throw err(400, '缺少 session_id 或 path。'); findSession(sid);
  const r = readSandboxFile(sid, fp); res.json({ ...r, session_id: sid });
});
consoleRouter.post('/files/write', (req, res) => {
  const b = B(req); if (!b.session_id || !b.path) throw err(400, '缺少 session_id 或 path。'); findSession(b.session_id);
  const r = writeSandboxFile(b.session_id, b.path, String(b.content ?? '')); res.json({ ...r, session_id: b.session_id });
});
consoleRouter.post('/files/delete', (req, res) => {
  const b = B(req); if (!b.session_id || !b.path) throw err(400, '缺少 session_id 或 path。'); findSession(b.session_id); deleteSandboxFile(b.session_id, b.path); res.json({ deleted: true, path: b.path });
});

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
consoleRouter.get('/deployments', (_req, res) => res.json({ data: all<any>('SELECT * FROM deployments WHERE workspace_id = ? ORDER BY created_at DESC', currentWorkspaceId()).map(publicDeployment), runs: all<any>('SELECT dr.* FROM deployment_runs dr JOIN deployments d ON d.id = dr.deployment_id WHERE d.workspace_id = ? ORDER BY dr.created_at DESC LIMIT 60', currentWorkspaceId()) }));
consoleRouter.post('/deployments', (req, res) => {
  const f = deploymentFields(B(req)); const id = rid('dep'); const ts = now();
  run('INSERT INTO deployments (id,workspace_id,name,agent_id,environment_id,prompt,description,interval_minutes,enabled,last_run_at,next_run_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', id, currentWorkspaceId(), f.name, f.agent_id, f.environment_id, f.prompt, f.description, f.interval_minutes, f.enabled ?? 1, null, f.interval_minutes && (f.enabled ?? 1) ? new Date(Date.now() + f.interval_minutes * 60000).toISOString() : null, ts, ts);
  emitWebhookEvent(currentWorkspaceId(), 'deployment.created', id);
  res.json(publicDeployment(get('SELECT * FROM deployments WHERE id = ?', id)));
});
consoleRouter.post('/deployments/:id', (req, res) => {
  const d = existsOr404(get<any>('SELECT * FROM deployments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Deployment'); const f = deploymentFields(B(req), d);
  if (f.interval_minutes !== undefined) f.next_run_at = f.interval_minutes && (f.enabled ?? d.enabled) ? new Date(Date.now() + f.interval_minutes * 60000).toISOString() : null;
  if (f.enabled !== undefined) f.next_run_at = f.enabled ? new Date(Date.now() + Number(f.interval_minutes ?? d.interval_minutes ?? 60) * 60000).toISOString() : null;
  const keys = Object.keys(f); if (keys.length) run('UPDATE deployments SET ' + keys.map(k => k + ' = ?').join(', ') + ', updated_at = ? WHERE id = ?', ...keys.map(k => f[k]), now(), d.id);
  if (f.enabled !== undefined && f.enabled !== d.enabled) emitWebhookEvent(currentWorkspaceId(), f.enabled ? 'deployment.unpaused' : 'deployment.paused', d.id);
  else emitWebhookEvent(currentWorkspaceId(), 'deployment.updated', d.id);
  res.json(publicDeployment(get('SELECT * FROM deployments WHERE id = ?', d.id)));
});
consoleRouter.delete('/deployments/:id', (req, res) => { run('DELETE FROM deployments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()); res.json({ id: req.params.id, deleted: true }); });
function deploymentHasActiveRun(id: string): boolean {
  return !!get<any>("SELECT 1 AS x FROM deployment_runs dr JOIN turns t ON t.session_id = dr.session_id WHERE dr.deployment_id = ? AND t.status IN ('queued','running') LIMIT 1", id);
}
const runningDeps = new Set<string>();
export function runDeploymentNow(d: any): any {
  if (runningDeps.has(d.id) || deploymentHasActiveRun(d.id)) return null; runningDeps.add(d.id);
  try {
    const session = newSessionFromBody({ agent: d.agent_id, environment_id: d.environment_id || undefined, title: d.name.slice(0, 120), metadata: { deployment_id: d.id } });
    const runId = rid('deprun');
    run('INSERT INTO deployment_runs (id,deployment_id,session_id,status,created_at) VALUES (?,?,?,?,?)', runId, d.id, session.id, 'started', now());
    run('UPDATE deployments SET last_run_at = ?, next_run_at = ?, updated_at = ? WHERE id = ?', now(), d.interval_minutes ? new Date(Date.now() + Number(d.interval_minutes) * 60000).toISOString() : null, now(), d.id);
    sendPromptToSession(session.id, d.prompt || '请按照部署配置执行本次任务。');
    return session;
  } catch (e: any) {
    run('INSERT INTO deployment_runs (id,deployment_id,session_id,status,created_at) VALUES (?,?,?,?,?)', rid('deprun'), d.id, null, 'failed: ' + String(e.message).slice(0, 120), now());
    run('UPDATE deployments SET last_run_at = ?, next_run_at = ?, updated_at = ? WHERE id = ?', now(), d.interval_minutes ? new Date(Date.now() + Number(d.interval_minutes) * 60000).toISOString() : null, now(), d.id);
    return null;
  } finally { runningDeps.delete(d.id); }
}
consoleRouter.post('/deployments/:id/run', (req, res) => { const d = existsOr404(get<any>('SELECT * FROM deployments WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Deployment'); const s = runDeploymentNow(d); if (!s) throw err(409, '该部署正在运行，请稍后再试。'); res.json({ session: sessionPublic(s), session_id: s.id }); });
export function runDueDeployments(): void {
  const nowMs = Date.now(); const due = all<any>('SELECT * FROM deployments WHERE enabled = 1 AND interval_minutes IS NOT NULL AND next_run_at IS NOT NULL AND next_run_at <= ?', new Date(nowMs).toISOString());
  for (const d of due) runWithContext({ workspaceId: d.workspace_id, userId: null, role: 'system', auth: 'system', sessionId: null }, () => runDeploymentNow(d));
}

// Webhooks
function webhookEvents(input: any): string[] {
  if (input === undefined) return [...WEBHOOK_DEFAULT_EVENTS];
  if (!Array.isArray(input) || input.length === 0) throw err(400, 'events 必须是非空数组。');
  const out = [...new Set(input.map((x: any) => String(x)))];
  for (const ev of out) if (!WEBHOOK_EVENT_TYPES.includes(ev)) throw err(400, 'events 包含不支持的事件类型：' + ev);
  return out;
}
function webhookUrl(input: any): string {
  const value = strField(input, 'url', 1, 2000);
  try { const u = new URL(value); if (!['http:', 'https:'].includes(u.protocol)) throw new Error('protocol'); } catch { throw err(400, 'url 必须是有效的 http(s) URL。'); }
  return value;
}
function webhookOut(w: any) {
  const deliveries = all<any>('SELECT id, webhook_id, event_type, event_id, attempt, status_code, ok, duration_ms, error, created_at FROM webhook_deliveries WHERE webhook_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100', w.id).map(d => ({ ...d, ok: !!d.ok }));
  const pending = get<any>("SELECT COUNT(*) AS n FROM webhook_outbox WHERE webhook_id = ? AND status = 'pending'", w.id)?.n || 0;
  return { ...w, events: parseJson(w.events, []), enabled: !!w.enabled, deliveries, pending_deliveries: pending };
}
consoleRouter.get('/webhooks', (_req, res) => res.json({ data: all<any>('SELECT * FROM webhooks WHERE workspace_id = ? ORDER BY created_at DESC', currentWorkspaceId()).map(webhookOut) }));
consoleRouter.post('/webhooks', (req, res) => {
  const b = B(req); const name = strField(b.name, 'name', 1, 200); const url = webhookUrl(b.url);
  const events = webhookEvents(b.events); const ts = now(); const id = rid('whk');
  run('INSERT INTO webhooks (id,workspace_id,name,url,events,enabled,last_status,last_delivery_at,created_at,updated_at,secret) VALUES (?,?,?,?,?,?,?,?,?,?,?)', id, currentWorkspaceId(), name, url, JSON.stringify(events), b.enabled === false ? 0 : 1, null, null, ts, ts, newWebhookSecret());
  res.json(webhookOut(get('SELECT * FROM webhooks WHERE id = ?', id)));
});
consoleRouter.post('/webhooks/:id', (req, res) => {
  const w = existsOr404(get<any>('SELECT * FROM webhooks WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Webhook'); const b = B(req);
  const name = b.name !== undefined ? strField(b.name, 'name', 1, 200) : w.name;
  const url = b.url !== undefined ? webhookUrl(b.url) : w.url;
  const events = b.events !== undefined ? JSON.stringify(webhookEvents(b.events)) : w.events;
  const enabled = b.enabled !== undefined ? (b.enabled ? 1 : 0) : w.enabled;
  const disabledReason = b.enabled === true ? null : w.disabled_reason;
  run('UPDATE webhooks SET name = ?, url = ?, events = ?, enabled = ?, disabled_reason = ?, updated_at = ? WHERE id = ?', name, url, events, enabled, disabledReason, now(), w.id);
  res.json(webhookOut(get('SELECT * FROM webhooks WHERE id = ?', w.id)));
});
consoleRouter.delete('/webhooks/:id', (req, res) => { run('DELETE FROM webhooks WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()); res.json({ id: req.params.id, deleted: true }); });

// ---- Errors and application ----
export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));
  app.use((req, res, next) => { res.locals.requestId = crypto.randomUUID(); res.setHeader('x-request-id', String(res.locals.requestId)); next(); });
  app.use((req, res, next) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    if (req.path.startsWith('/api/')) res.setHeader('cache-control', 'no-store');
    next();
  });
  app.use((req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.headers.origin;
      if (origin) {
        let sameHost = false;
        try { sameHost = new URL(origin).host === req.headers.host; } catch { sameHost = false; }
        if (!sameHost) return next(new AppError(403, '不允许跨源写入请求。', { type: 'permission_error', code: 'cross_origin_forbidden' }));
      }
    }
    next();
  });
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, name: 'yangcloud', version: '2.1.0', time: now() });
  });
  app.use('/api/auth', authRouter);
  app.use('/api/v1/cloud', cloud);
  app.use('/api/console', consoleRouter);
  app.use('/api', (_req, res) => { throw err(404, 'API 路径不存在。'); });

  const dist = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../web/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: 'no-cache' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api/')) return next();
      res.setHeader('cache-control', 'no-cache'); res.sendFile(path.join(dist, 'index.html'));
    });
  } else {
    app.use((req, res, next) => { if (req.path.startsWith('/api/')) return next(); res.type('text/plain; charset=utf-8').send('YangCloud API is running. Build the web UI with: pnpm build'); });
  }
  app.use((error: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (res.headersSent) return;
    let status = Number(error?.status || 500); let type = error?.type; let message = String(error?.message || 'Internal server error');
    if (error?.type === 'entity.too.large') { status = 413; message = '请求体超过 4MB 上限。'; }
    if (error instanceof SyntaxError && status === 400) message = 'Request body must be valid JSON.';
    if (status < 400 || status > 599) status = 500;
    if (type === 'entity.too.large' || !type || !/^[a-z_]+$/.test(type) || error instanceof SyntaxError) type = status === 404 ? 'not_found_error' : status === 401 ? 'authentication_error' : status >= 500 ? 'api_error' : 'invalid_request_error';
    if (status >= 500) console.error('[api] ' + req.method + ' ' + req.path, error);
    res.status(status).json({ type: 'error', request_id: res.locals.requestId || crypto.randomUUID(), error: { type, message, ...(error?.code ? { code: error.code } : {}) } });
  });
  return app;
}
