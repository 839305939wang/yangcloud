import { get, run } from '../db.ts';
import { rid, now, parseJson } from '../util.ts';
import { getModelInfo } from '../model-catalog.ts';
import { err } from '../http.ts';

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
