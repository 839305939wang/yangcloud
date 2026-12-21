import { get, run, tx } from '../db.ts';
import { rid, now, parseJson } from '../util.ts';
import { getModelInfo } from '../model-catalog.ts';
import { err } from '../http.ts';
import { normalizeSkillBindings } from './skill-service.ts';

export function modelSpec(input: any): { key: string; effort: string | null; context_window: number | null } {
  let key: any, effort: any = null, cw: any = null;
  if (typeof input === 'string') key = input;
  else if (input && typeof input === 'object') { key = input.id; effort = input.effort ?? null; cw = input.context_window ?? null; }
  if (!key || typeof key !== 'string') throw err(400, 'model 必须是模型 ID 或包含 id 的模型对象。');
  const info = getModelInfo(key);
  if (!info) throw err(400, '未知模型：' + key + '。请从 /api/v1/cloud/models 中选择。');
  if (info.availability === 'policy_restricted') throw err(400, info.availability_detail || '该模型已被策略限制。', 'invalid_request_error', 'model_not_available');
  return { key, effort: effort ? String(effort) : null, context_window: cw ? Math.trunc(Number(cw)) || null : null };
}
/** A frozen, JSON-native Agent shape. SQLite JSON columns are decoded here so readers never have to guess whether a field is a string or an array. */
export function agentSnapshot(a: any): any {
  return { ...a, tools: parseJson(a.tools, []), skills: parseJson(a.skills, []), mcp_servers: parseJson(a.mcp_servers, []), metadata: parseJson(a.metadata, {}), multiagent: parseJson(a.multiagent, null) };
}

export function persistAgentSnapshot(a: any): void {
  if (!get('SELECT 1 AS x FROM agent_versions WHERE agent_id = ? AND version = ?', a.id, a.version))
    run('INSERT INTO agent_versions (id, agent_id, version, snapshot, created_at) VALUES (?, ?, ?, ?, ?)', rid('agv'), a.id, a.version, JSON.stringify(agentSnapshot(a)), now());
}

const RESTORE_JSON_DEFAULTS: Record<string, any> = { skills: [], tools: [], mcp_servers: [], metadata: {}, multiagent: null };
const RESTORE_FIELDS = ['name', 'description', 'model', 'system_prompt', 'temperature', 'color', 'icon', 'skills', 'tools', 'mcp_servers', 'metadata', 'multiagent', 'effort', 'context_window'];

/** Restore a stored configuration snapshot as a new immutable Agent version. Never rewrites history or sessions. */
export function restoreAgentVersion(agentId: string, workspaceId: string, sourceVersion: number, expectedVersion: number): any {
  return tx(() => {
    const a = get<any>('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', agentId, workspaceId);
    if (!a) throw err(404, 'Agent 不存在。', 'not_found_error');
    if (a.archived_at) throw err(409, '已归档的 Agent 不能恢复历史版本。', 'conflict_error', 'agent_archived');
    if (Number(a.version) !== expectedVersion) throw err(409, 'Agent 版本冲突，请先获取最新版本。', 'conflict_error', 'agent_version_conflict');
    const source = get<any>('SELECT snapshot FROM agent_versions WHERE agent_id = ? AND version = ?', a.id, sourceVersion);
    if (!source) throw err(404, '目标历史版本不存在。', 'not_found_error', 'agent_version_not_found');
    let snap: any;
    try { snap = JSON.parse(source.snapshot); } catch { snap = null; }
    if (!snap || typeof snap !== 'object' || Array.isArray(snap) || typeof snap.name !== 'string' || !snap.name.trim() || typeof snap.model !== 'string' || !snap.model) {
      throw err(409, '历史版本快照不完整，无法恢复。', 'conflict_error', 'agent_version_invalid');
    }
    const info = getModelInfo(snap.model);
    if (!info) throw err(400, '该历史版本使用的模型已不在目录中，无法恢复。', 'invalid_request_error', 'model_not_available');
    if (info.availability === 'policy_restricted') throw err(400, info.availability_detail || '该历史版本使用的模型已被策略限制，无法恢复。', 'invalid_request_error', 'model_not_available');
    const patch: Record<string, any> = { updated_at: now(), version: Number(a.version) + 1 };
    for (const field of RESTORE_FIELDS) {
      if (!Object.prototype.hasOwnProperty.call(snap, field)) continue;
      if (Object.prototype.hasOwnProperty.call(RESTORE_JSON_DEFAULTS, field)) {
        const value = snap[field] ?? RESTORE_JSON_DEFAULTS[field];
        patch[field] = field === 'multiagent' && value === null ? null : JSON.stringify(value);
      } else patch[field] = snap[field];
    }
    const keys = Object.keys(patch);
    run('UPDATE agents SET ' + keys.map(k => k + ' = ?').join(', ') + ' WHERE id = ? AND workspace_id = ?', ...keys.map(k => patch[k]), a.id, workspaceId);
    const next = get<any>('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', a.id, workspaceId);
    persistAgentSnapshot(next);
    return next;
  });
}

/** Copy one Agent's current configuration into an independent active Agent v1. Source versions, sessions and timestamps are untouched. */
export function duplicateAgent(sourceId: string, workspaceId: string, requestedName?: unknown): any {
  if (requestedName !== undefined && typeof requestedName !== 'string') throw err(400, 'name 必须是字符串。', 'invalid_request_error', 'invalid_agent_name');
  const explicitName = requestedName === undefined ? null : (requestedName as string).trim();
  if (explicitName !== null && (explicitName.length < 1 || explicitName.length > 256)) throw err(400, 'name 长度必须在 1 到 256 之间。', 'invalid_request_error', 'invalid_agent_name');
  return tx(() => {
    const source = get<any>('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', sourceId, workspaceId);
    if (!source) throw err(404, 'Agent 不存在。', 'not_found_error');
    const info = getModelInfo(source.model);
    if (!info) throw err(400, '原智能体使用的模型已不在目录中，无法复制。', 'invalid_request_error', 'model_not_available');
    if (info.availability === 'policy_restricted') throw err(400, info.availability_detail || '原智能体使用的模型已被策略限制，无法复制。', 'invalid_request_error', 'model_not_available');
    const snap = agentSnapshot(source);
    const skills = normalizeSkillBindings(workspaceId, snap.skills);
    const suffix = ' · 副本';
    const name = explicitName ?? ((String(source.name || '').trim() || '智能体').slice(0, 256 - suffix.length) + suffix);
    const id = rid('agent'); const ts = now();
    const a = { id, workspace_id: workspaceId, name, description: source.description || '', model: source.model, system_prompt: source.system_prompt || '',
      temperature: source.temperature, color: source.color || 'emerald', icon: source.icon || 'bot', skills: JSON.stringify(skills), version: 1, archived_at: null,
      created_at: ts, updated_at: ts, tools: JSON.stringify(snap.tools), mcp_servers: JSON.stringify(snap.mcp_servers), metadata: JSON.stringify(snap.metadata), multiagent: source.multiagent === null ? null : JSON.stringify(snap.multiagent),
      effort: source.effort ?? null, context_window: source.context_window ?? null };
    run('INSERT INTO agents (id,workspace_id,name,description,model,system_prompt,temperature,color,icon,skills,version,archived_at,created_at,updated_at,tools,mcp_servers,metadata,multiagent,effort,context_window) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      a.id, a.workspace_id, a.name, a.description, a.model, a.system_prompt, a.temperature, a.color, a.icon, a.skills, 1, null, ts, ts, a.tools, a.mcp_servers, a.metadata, a.multiagent, a.effort, a.context_window);
    persistAgentSnapshot(a);
    return get<any>('SELECT * FROM agents WHERE id = ? AND workspace_id = ?', id, workspaceId);
  });
}
