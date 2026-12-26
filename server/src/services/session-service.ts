import { all, get, run } from '../db.ts';
import { rid, now, parseJson } from '../util.ts';
import { appendEvent } from '../events.ts';
import { activeTurn, recordUserMessage, scheduleRunner } from '../runner.ts';
import { currentWorkspaceId } from '../tenant.ts';
import { currentContext } from '../tenant.ts';
import { existsOr404, err } from '../http.ts';
import { observeArchitectureCall } from '../telemetry/architecture.ts';
import { emitWebhookEvent } from '../webhooks.ts';
import { normalizeUserContent, userBlocksText } from '../attachments.ts';
import { hasActiveTerminal } from '../terminal-service.ts';
import { sessionModelKey } from '../session-model.ts';
import { isContextCheckpointRunning } from '../context-checkpoint.ts';

export const ALLOWED_EVENTS = ['user.message', 'user.interrupt', 'user.tool_confirmation', 'user.tool_result', 'user.custom_tool_result', 'user.define_outcome', 'system.message'];
export const SSE_DELTA_TYPES = ['agent.message', 'agent.thinking'];

// JSON numbers cannot carry Infinity/NaN, but strings and booleans can still reach Number().
// A budget is a finite positive amount; arbitrary coercible objects are not an amount.
export function validBudgetLimit(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0;
  if (typeof value === 'string' && value.trim() !== '') { const n = Number(value); return Number.isFinite(n) && n > 0; }
  return false;
}

export function newSessionFromBody(b: any): any {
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
  if (budget && (typeof budget !== 'object' || budget.type !== 'limit' || !validBudgetLimit(budget.max_credit_cost))) throw err(400, 'budget 格式无效，应为 {type:"limit",max_credit_cost:"100.00"} 或 null。');
  const responseMode = b.response_mode === undefined ? null : b.response_mode;
  if (responseMode !== null && responseMode !== 'execute' && responseMode !== 'consult' && responseMode !== 'direct') throw err(400, 'response_mode 只能是 execute、consult、direct 或 null。', 'invalid_request_error', 'invalid_response_mode');
  const id = rid('sess'); const ts = now();
  const memory = b.memory_store_id || (Array.isArray(b.resources) ? b.resources.find((r: any) => r?.type === 'memory_store')?.memory_store_id : null) || null;
  if (memory) existsOr404(get<any>('SELECT id FROM memory_stores WHERE id = ? AND workspace_id = ?', memory, currentWorkspaceId()), 'Memory Store');
  if (Array.isArray(b.resources)) for (const r of b.resources) if (r && r.type === 'memory_store' && r.memory_store_id) existsOr404(get<any>('SELECT id FROM memory_stores WHERE id = ? AND workspace_id = ?', r.memory_store_id, currentWorkspaceId()), 'Memory Store');
  run('INSERT INTO sessions (id,workspace_id,agent_id,environment_id,memory_store_id,title,status,model,metadata,archived_at,created_at,updated_at,budget,environment_variables,resources,vault_ids,agent_snapshot,agent_version,stop_reason,total_credits,input_tokens,output_tokens,active_seconds,model_credits,sandbox_runtime_credits,tool_credits,response_mode) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, currentWorkspaceId(), agId, envId, memory, title, 'idle', snapshot.model || agent.model, JSON.stringify(b.metadata || {}), null, ts, ts,
    budget ? JSON.stringify(budget) : null, JSON.stringify(b.environment_variables || {}), JSON.stringify(b.resources || []), JSON.stringify(b.vault_ids || []), JSON.stringify(snapshot), snapshot.version || 1, null, 0, 0, 0, 0, 0, 0, '{}', responseMode);
  const created = get<any>('SELECT * FROM sessions WHERE id = ?', id);
  emitWebhookEvent(currentWorkspaceId(), 'session.created', id);
  return created;
}
export function createSessionInternal(b: any): any { return newSessionFromBody(b); }

export function findSession(id: string, opts: { includeDeleted?: boolean } = {}): any {
  const s = get<any>('SELECT * FROM sessions WHERE id = ? AND workspace_id = ?', id, currentWorkspaceId());
  if (!s || (!opts.includeDeleted && s.deleted_at)) throw err(404, 'Session 不存在。');
  return s;
}
export function sessionForWrite(id: string): any {
  const s = get<any>('SELECT * FROM sessions WHERE id = ? AND workspace_id = ?', id, currentWorkspaceId());
  if (!s || s.deleted_at || s.archived_at) throw err(404, 'Session 不存在。');
  return s;
}
export function blockText(blocks: any): string {
  return userBlocksText(blocks);
}
const DEFAULT_NEW_TITLES = ['', '新会话', '新的会话', 'Untitled'];
export function submitUserEvent(sessionId: string, blocks: any[], options: { answerOnly?: boolean } = {}): { ev: any; turnId: string | null } {
  const acceptedMs = Date.now();
  const s = findSession(sessionId);
  if (s.archived_at) throw err(409, '已归档的 Session 不能接收用户消息。', 'conflict_error');
  if (hasActiveTerminal(sessionId)) throw err(409, '控制台终端正在连接这个沙箱。请先关闭终端并等待工作区同步，再向 Agent 发送消息。', 'conflict_error', 'terminal_active');
  if (isContextCheckpointRunning(sessionId)) throw err(409, '上下文检查点正在生成，请等待完成后再发送消息。', 'conflict_error', 'context_checkpoint_running');
  // Normalize before any durable write: base64 images become workspace attachments and events
  // contain only file references. This validates pure-image messages as well as text+image.
  const normalized = normalizeUserContent(s.workspace_id, blocks, sessionModelKey(s.model || (parseJson(s.agent_snapshot, {}) as any).model || '', s.model_override));
  const isFirst = !all<any>('SELECT id FROM chat_messages WHERE session_id = ? LIMIT 1', sessionId).length;
  const ev = appendEvent(sessionId, 'user.message', { content: normalized, processed_at: now() }, { processed: true });
  if (DEFAULT_NEW_TITLES.includes(s.title || '') && isFirst) {
    const t = (blockText(normalized) || '新会话').replace(/\s+/g, ' ').trim().slice(0, 48);
    run('UPDATE sessions SET title = ?, updated_at = ? WHERE id = ?', t, now(), sessionId);
    appendEvent(sessionId, 'session.updated', { title: t });
    emitWebhookEvent(currentWorkspaceId(), 'session.updated', sessionId);
  }
  let active = activeTurn(sessionId);
  if (active) {
    const ctx = currentContext();
    if (ctx && ctx.auth !== 'system') observeArchitectureCall({ workspaceId: s.workspace_id, sessionId, turnId: active.id, category: 'control', source: 'api', target: 'orchestrator', operation: '提交会话输入', startedMs: acceptedMs, endedMs: Date.now(), durationMs: Date.now() - acceptedMs, outcome: 'ok', meta: { queued_turn: false } });
    return { ev, turnId: active.id };
  }
  const turnId = rid('turn');
  run('INSERT INTO turns (id, session_id, user_event_id, status, answer_only, created_at) VALUES (?, ?, ?, ?, ?, ?)', turnId, sessionId, ev.event.id, 'queued', options.answerOnly === true ? 1 : 0, now());
  recordUserMessage(sessionId, turnId, ev.event.id, normalized);
  run('UPDATE sessions SET updated_at = ?, last_message_at = ? WHERE id = ?', now(), now(), sessionId);
  scheduleRunner(sessionId);
  const ctx = currentContext();
  if (ctx && ctx.auth !== 'system') observeArchitectureCall({ workspaceId: s.workspace_id, sessionId, turnId, category: 'control', source: 'api', target: 'orchestrator', operation: '提交会话输入并调度回合', startedMs: acceptedMs, endedMs: Date.now(), durationMs: Date.now() - acceptedMs, outcome: 'ok', meta: { queued_turn: true } });
  return { ev, turnId };
}
export function sendPromptToSession(sessionId: string, text: string): any {
  return submitUserEvent(sessionId, [{ type: 'text', text }]).ev.event;
}
