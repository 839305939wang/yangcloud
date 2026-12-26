import { all, get, run, tx } from './db.ts';
import { now, rid, AppError } from './util.ts';

/** Agent-facing memory changes are explicit metadata writes, never transcript rewrites. */
export const MEMORY_WRITE_MAX_CHARS = 2000;

export const MEMORY_WRITE_TOOL_DEFINITION = {
  name: 'MemoryWrite',
  description: '在用户明确要求记住、更新或忘记长期信息时，管理当前会话已绑定记忆库中的条目。action 为 add/update/delete；add 需要 content，update 需要 id 和 content，delete 需要 id。id 必须是本轮长期记忆列表中方括号里的编号，不要编造。只保存用户明确要求保留的长期偏好或事实；不要记录密码、API key、验证码、一次性任务细节或模型推测。添加前先查现有条目，同义内容优先 update；用户没有明确要求时不要 delete。此工具不会改动对话历史，也不会代替当前任务的其他操作。',
  parameters: { type: 'object', properties: {
    action: { type: 'string', enum: ['add', 'update', 'delete'], description: 'add 添加；update 更新一条已有记忆；delete 删除一条已有记忆。' },
    id: { type: 'string', description: 'update 或 delete 时的已有记忆 id，必须来自长期记忆列表的方括号。' },
    content: { type: 'string', description: 'add 或 update 时的完整记忆文本，最多 2000 字符。写成一个可独立理解的句子。' },
  }, required: ['action'] },
};

export type AgentMemoryCapability = { workspaceId: string; sessionId: string; turnId: string; memoryStoreIds: string[] };

function normalizeContent(value: unknown): string {
  if (typeof value !== 'string') throw new AppError(400, 'content 必须是一段文字。请提供要保存或更新的完整记忆内容。', { code: 'memory_invalid_content' });
  const text = value.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
  if (!text) throw new AppError(400, 'content 不能为空。请填写要记住的具体内容。', { code: 'memory_invalid_content' });
  if (Array.from(text).length > MEMORY_WRITE_MAX_CHARS) throw new AppError(400, 'content 最多 ' + MEMORY_WRITE_MAX_CHARS + ' 个字符；请拆分为独立、简短的长期事实。', { code: 'memory_content_too_long' });
  return text;
}
function normalizeId(value: unknown): string {
  if (typeof value !== 'string') throw new AppError(400, '这条操作需要 id。请使用长期记忆列表里方括号中的已有记忆编号。', { code: 'memory_invalid_id' });
  const id = value.trim();
  if (!id || id.length > 200) throw new AppError(400, 'id 无效。请使用长期记忆列表里方括号中的已有记忆编号。', { code: 'memory_invalid_id' });
  return id;
}

/** Validate and apply one MemoryWrite call within only the stores bound to this turn. */
export function applyAgentMemoryAction(cap: AgentMemoryCapability, raw: unknown): { ok: true; action: 'add' | 'update' | 'delete'; memory: { id: string; content: string }; duplicate?: true } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new AppError(400, 'MemoryWrite 参数必须是对象，并包含 action 与相应的 id 或 content。', { code: 'memory_invalid_arguments' });
  const input = raw as Record<string, unknown>;
  const action = input.action;
  if (action !== 'add' && action !== 'update' && action !== 'delete') throw new AppError(400, 'action 只能是 add、update 或 delete。', { code: 'memory_invalid_action' });
  const ids = [...new Set(cap.memoryStoreIds.filter((id): id is string => typeof id === 'string' && !!id))];
  if (!ids.length) throw new AppError(403, '当前会话没有绑定可写入的长期记忆库。', { code: 'memory_not_bound' });
  const placeholders = ids.map(() => '?').join(',');
  const stores = all<any>('SELECT id FROM memory_stores WHERE workspace_id = ? AND id IN (' + placeholders + ') ORDER BY rowid ASC', cap.workspaceId, ...ids);
  if (!stores.length) throw new AppError(409, '绑定到本次会话的长期记忆库已不可用，没有写入任何记忆。', { code: 'memory_store_missing' });
  const allowed = new Set(stores.map(s => String(s.id)));
  if (action === 'add') {
    const content = normalizeContent(input.content);
    const duplicate = get<any>('SELECT m.id, m.content FROM memories m JOIN memory_stores s ON s.id = m.store_id WHERE s.workspace_id = ? AND m.store_id IN (' + placeholders + ') AND m.content = ? LIMIT 1', cap.workspaceId, ...ids, content);
    if (duplicate) return { ok: true, action, memory: { id: duplicate.id, content: duplicate.content }, duplicate: true };
    const id = rid('mem'); const ts = now();
    tx(() => {
      run('INSERT INTO memories (id, store_id, content, created_at, updated_at, source, source_session_id, source_turn_id) VALUES (?,?,?,?,?,?,?,?)', id, stores[0].id, content, ts, ts, 'agent', cap.sessionId, cap.turnId);
      run('UPDATE memory_stores SET updated_at = ? WHERE id = ?', ts, stores[0].id);
    });
    return { ok: true, action, memory: { id, content } };
  }
  const id = normalizeId(input.id);
  if (action === 'update') {
    const content = normalizeContent(input.content);
    const found = get<any>('SELECT m.* FROM memories m WHERE m.id = ?', id);
    if (!found || !allowed.has(String(found.store_id))) throw new AppError(404, '没有找到这条绑定记忆库中的记忆。请查看长期记忆列表里的 id，不要编造或猜测。', { code: 'memory_not_found' });
    if (found.content === content) return { ok: true, action, memory: { id, content } };
    const ts = now();
    tx(() => {
      run('UPDATE memories SET content = ?, updated_at = ?, source = ?, source_session_id = ?, source_turn_id = ? WHERE id = ?', content, ts, 'agent', cap.sessionId, cap.turnId, id);
      run('UPDATE memory_stores SET updated_at = ? WHERE id = ?', ts, found.store_id);
    });
    return { ok: true, action, memory: { id, content } };
  }
  const found = get<any>('SELECT m.* FROM memories m WHERE m.id = ?', id);
  if (!found || !allowed.has(String(found.store_id))) throw new AppError(404, '没有找到这条绑定记忆库中的记忆。请查看长期记忆列表里的 id，不要编造或猜测。', { code: 'memory_not_found' });
  const ts = now();
  tx(() => {
    run('DELETE FROM memories WHERE id = ?', id);
    run('UPDATE memory_stores SET updated_at = ? WHERE id = ?', ts, found.store_id);
  });
  return { ok: true, action, memory: { id, content: String(found.content) } };
}
