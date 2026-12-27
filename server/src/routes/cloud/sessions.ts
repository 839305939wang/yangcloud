import express from 'express';
import { all, get, run } from '../../db.ts';
import { now, rid } from '../../util.ts';
import { appendEvent, getEvent, subscribeEvents, subscribeFrames, latestEventSeq, eventsForCursor, publicEventFromRow } from '../../events.ts';
import { sessionPublic } from '../../serialize.ts';
import { activeTurn, requestCancel, dispatchQueuedFollowup } from '../../runner.ts';
import { contextCheckpointView, createContextCheckpoint, clearContextCheckpoint, resetContextCheckpoint, clearContextReset } from '../../context-checkpoint.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { stopSandbox, reclaimIdleSandboxNow, removeSandbox, withSandboxLifecycleLock } from '../../sandbox.ts';
import { emitWebhookEvent } from '../../webhooks.ts';
import { err, B, qs, qa, paging, paged } from '../../http.ts';
import { ALLOWED_EVENTS, SSE_DELTA_TYPES, newSessionFromBody, findSession, sessionForWrite, submitUserEvent, validBudgetLimit } from '../../services/session-service.ts';
import { hasActiveTerminal } from '../../terminal-service.ts';
import { getModelInfo } from '../../model-catalog.ts';
import { sessionModelKey, usableChatModel } from '../../session-model.ts';
import { normalizeSessionPinned } from '../../session-pin.ts';
import { normalizeSessionWebTools } from '../../session-web-tools.ts';
import { normalizeSessionMaxSteps } from '../../session-step-limit.ts';
import { normalizeSessionMaxToolCalls } from '../../session-tool-budget.ts';
import { normalizeSessionDisabledTools, sessionDisabledTools } from '../../session-tool-controls.ts';
import { normalizeSessionInstructions } from '../../session-instructions.ts';
import { normalizeReasoningEffort, sessionReasoningEffort, storedReasoningEffortOverride, supportedReasoningEfforts } from '../../reasoning-effort.ts';
import { normalizeSessionMemoryStore, resourcesWithoutMemoryStores, sessionMemoryStoreId } from '../../session-memory-store.ts';
import { normalizeAnswerOnly } from '../../answer-only.ts';
import { FOLLOWUP_QUEUE_MAX_ITEMS, normalizeFollowupText, queuedFollowupRow, queuedFollowupsFor, publicQueuedFollowup, addQueuedFollowup, deleteQueuedFollowup, updateQueuedFollowupText, reorderQueuedFollowup } from '../../session-followups.ts';

export function registerSessionRoutes(router: express.Router): void {
// ---- Sessions ----
router.get('/sessions', (req, res) => {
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
router.post('/sessions', (req, res) => {
  const s = newSessionFromBody(B(req));
  res.json(sessionPublic(s));
});
router.get('/sessions/:id', (req, res) => { res.json(sessionPublic(findSession(req.params.id))); });

// Manual context checkpoint (v4.81): model-generated summary of an older message prefix.
// Reading state is free; creation makes one metered model call and never rewrites the canonical history.
router.get('/sessions/:id/context-checkpoint', (req, res) => {
  const s = findSession(req.params.id);
  res.json(contextCheckpointView(s.id));
});
router.post('/sessions/:id/context-checkpoint', async (req, res) => {
  const s = sessionForWrite(req.params.id);
  try {
    const view = await createContextCheckpoint(s);
    res.json({ ...view, session: sessionPublic(findSession(s.id)) });
  } finally {
    // A queued follow-up waits until the auxiliary summary call settles, never interleaving with it.
    dispatchQueuedFollowup(s.id);
  }
});
router.delete('/sessions/:id/context-checkpoint', (req, res) => {
  const s = findSession(req.params.id);
  res.json(clearContextCheckpoint(s.id));
});
// v4.88: free context reset. Skip older messages in future model input without deleting or rewriting
// canonical history. Generating a new checkpoint later clears this boundary and summarizes after it.
router.post('/sessions/:id/context-reset', (req, res) => {
  const s = sessionForWrite(req.params.id);
  res.json(resetContextCheckpoint(s));
});
router.delete('/sessions/:id/context-reset', (req, res) => {
  const s = findSession(req.params.id);
  res.json(clearContextReset(s.id));
});
// v4.69: explicit next-turn queue. Sending while busy never deposits a canonical message;
// only the runner promotes the saved text after the current turn has durably settled.
router.post('/sessions/:id/followups', (req, res) => {
  const s = sessionForWrite(req.params.id); const b = B(req);
  const parsed = normalizeFollowupText(b.text);
  if (!parsed.ok) throw err(400, parsed.message, 'invalid_request_error', parsed.code);
  if (hasActiveTerminal(s.id)) throw err(409, '控制台终端正在连接这个沙箱。请先关闭终端并等待工作区同步，再排队消息。', 'conflict_error', 'terminal_active');
  const active = activeTurn(s.id);
  if (!active) {
    if (s.status !== 'idle') throw err(409, '当前会话状态暂时不能排队消息。请稍后重试。', 'conflict_error', 'session_not_ready');
    // The race landed after the prior turn settled: deliver normally now, never hold it.
    submitUserEvent(s.id, [{ type: 'text', text: parsed.text }]);
    return res.json({ data: { queued: false, followup: null, followups: queuedFollowupsFor(s.id) }, session: sessionPublic(findSession(s.id)) });
  }
  const queued = queuedFollowupsFor(s.id);
  if (queued.length >= FOLLOWUP_QUEUE_MAX_ITEMS) throw err(409, '最多可排队 ' + FOLLOWUP_QUEUE_MAX_ITEMS + ' 条消息；请先撤回一条，或等前面的消息发送后再保存。', 'conflict_error', 'followup_full');
  const id = rid('fup'); const ts = now();
  addQueuedFollowup(id, s.id, parsed.text, ts);
  const after = queuedFollowupsFor(s.id);
  const created = after.find(item => item.id === id) || null;
  res.json({ data: { queued: true, followup: created, followups: after }, session: sessionPublic(findSession(s.id)) });
});
// v4.94: edit one exact pending item in place. This never rewrites session history, sends an event or
// calls a model; only the queued text changes. Missing/promoted items are a conflict, not a new message.
router.patch('/sessions/:id/followups/:followupId', (req, res) => {
  const s = sessionForWrite(req.params.id); const b = B(req);
  const parsed = normalizeFollowupText(b.text);
  if (!parsed.ok) throw err(400, parsed.message, 'invalid_request_error', parsed.code);
  const updated = updateQueuedFollowupText(String(req.params.followupId || ''), s.id, parsed.text);
  if (!updated) throw err(409, '这条排队消息已发送、撤回或不再是待发状态；修改未保存，请刷新后重试。', 'conflict_error', 'followup_unavailable');
  res.json({ data: { updated: true, followup: publicQueuedFollowup(updated), followups: queuedFollowupsFor(s.id) }, session: sessionPublic(findSession(s.id)) });
});
// v4.94: step one pending item up or down by swapping it with its adjacent pending neighbor.
// A boundary step is a successful no-op; a missing/promoted row is a conflict. Repeats are stepping commands.
router.post('/sessions/:id/followups/:followupId/move', (req, res) => {
  const s = sessionForWrite(req.params.id); const b = B(req);
  const direction = b.direction;
  if (direction !== 'up' && direction !== 'down') throw err(400, '移动方向只能是 up（上移）或 down（下移）。', 'invalid_request_error', 'invalid_followup_direction');
  const result = reorderQueuedFollowup(s.id, String(req.params.followupId || ''), direction);
  if (!result) throw err(409, '这条排队消息已发送、撤回或不再是待发状态；无法调整顺序，请刷新后重试。', 'conflict_error', 'followup_unavailable');
  res.json({ data: { moved: result.moved, direction, followup: publicQueuedFollowup(result.followup), followups: queuedFollowupsFor(s.id) }, session: sessionPublic(findSession(s.id)) });
});
// v4.93: withdraw one exact pending item. A missing item is an idempotent no-op, never a history rewrite.
router.delete('/sessions/:id/followups/:followupId', (req, res) => {
  const s = sessionForWrite(req.params.id);
  const removed = deleteQueuedFollowup(String(req.params.followupId || ''), s.id);
  res.json({ data: { canceled: !!removed, followup: publicQueuedFollowup(removed), followups: queuedFollowupsFor(s.id) }, session: sessionPublic(findSession(s.id)) });
});
// Legacy collection withdrawal always removes the next FIFO item, never a later one.
router.delete('/sessions/:id/followups', (req, res) => {
  const s = sessionForWrite(req.params.id);
  const next = queuedFollowupRow(s.id);
  const removed = next ? deleteQueuedFollowup(next.id, s.id) : null;
  res.json({ data: { canceled: !!removed, followup: publicQueuedFollowup(removed), followups: queuedFollowupsFor(s.id) }, session: sessionPublic(findSession(s.id)) });
});
router.post('/sessions/:id/cancel', (req, res) => {
  const s = sessionForWrite(req.params.id);
  const active = !!activeTurn(s.id);
  if (active) requestCancel(s.id);
  else if (s.status !== 'idle') requestCancel(s.id);
  res.status(active ? 202 : 200).json({ id: s.id, type: 'session', status: 'canceling' });
});
router.post('/sessions/:id/sandbox/reclaim', async (req, res) => {
  const s = findSession(req.params.id);
  const outcome = await reclaimIdleSandboxNow(s.id);
  if (outcome.reason === 'not_found') throw err(404, 'Session 不存在。', 'invalid_request_error', 'session_not_found');
  if (outcome.reason === 'archived') throw err(409, '已归档的 Session 不能回收空闲沙箱。', 'conflict_error', 'session_archived');
  if (outcome.reason === 'busy') throw err(409, '会话正在执行或恢复回合，请等待它结束后再回收沙箱。', 'conflict_error', 'sandbox_busy');
  if (outcome.reason === 'terminal_active') throw err(409, '请先关闭控制台终端并等待工作区同步，再回收沙箱。', 'conflict_error', 'terminal_active');
  if (outcome.reason === 'workspace_unsyncing') throw err(409, '沙箱工作区正在同步，请等待同步完成后重试。', 'conflict_error', 'workspace_unsyncing');
  if (outcome.reason === 'not_idle') throw err(409, '当前没有正在运行且已空闲计时的沙箱可回收。', 'conflict_error', 'sandbox_not_idle');
  if (outcome.reason === 'state_changed') throw err(409, '会话状态已变化，请刷新会话后重试。', 'conflict_error', 'session_changed');
  // Repeating the request after an already-recycled result is a harmless no-op and reflects current state.
  res.json(sessionPublic(findSession(s.id)));
});
router.post('/sessions/:id/archive', (req, res) => {
  const s = sessionForWrite(req.params.id);
  if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '只有空闲（idle）的 Session 可以归档。请等待当前 turn 完成或取消后再试。');
  if (hasActiveTerminal(s.id)) throw err(409, '请先关闭控制台终端并等待工作区同步，再归档 Session。', 'conflict_error', 'terminal_active');
  run('UPDATE sessions SET archived_at = ?, updated_at = ? WHERE id = ?', now(), now(), s.id);
  appendEvent(s.id, 'session.updated', { archived_at: now() });
  emitWebhookEvent(currentWorkspaceId(), 'session.archived', s.id);
  stopSandbox(s.id).catch(() => {});
  res.json(sessionPublic(get<any>('SELECT * FROM sessions WHERE id = ?', s.id)));
});
router.post('/sessions/:id/unarchive', async (req, res) => {
  const s = findSession(req.params.id);
  await withSandboxLifecycleLock(s.id, async () => {
    const current = get<any>('SELECT * FROM sessions WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL', s.id, s.workspace_id);
    if (!current || !current.archived_at) return;
    if (current.status !== 'idle' || activeTurn(current.id)) throw err(409, '只有空闲（idle）的 Session 可以取消归档。请等待当前 turn 完成后重试。');
    const wasRunning = current.sandbox_state === 'running';
    // Archive stops the container; drop that retired container before making the session writable.
    // The canonical host workspace and named /data volume stay untouched, so the next use revives from them.
    if (wasRunning) await removeSandbox(current.id);
    const ts = now();
    const recycleCount = Number(current.sandbox_recycle_count || 0) + (wasRunning ? 1 : 0);
    const sandboxState = wasRunning ? 'recycled' : current.sandbox_state;
    const recycledAt = wasRunning ? ts : current.sandbox_recycled_at;
    const changed = run("UPDATE sessions SET archived_at = NULL, updated_at = ?, sandbox_state = ?, sandbox_idle_since = NULL, sandbox_recycled_at = ?, sandbox_recycle_count = ? WHERE id = ? AND workspace_id = ? AND archived_at IS NOT NULL AND deleted_at IS NULL AND status = 'idle'", ts, sandboxState, recycledAt, recycleCount, current.id, current.workspace_id).changes;
    if (changed !== 1) return;
    appendEvent(current.id, 'session.updated', { archived_at: null });
    if (wasRunning) appendEvent(current.id, 'session.sandbox_recycled', { recycled_at: ts, recycle_count: recycleCount, idle_since: current.sandbox_idle_since || null, trigger: 'archive_restore' });
    emitWebhookEvent(currentWorkspaceId(), 'session.updated', current.id);
  });
  res.json(sessionPublic(get<any>('SELECT * FROM sessions WHERE id = ?', s.id)));
});
router.delete('/sessions/:id', (req, res) => {
  const s = findSession(req.params.id);
  if (s.archived_at) throw err(409, '已归档的 Session 不能删除。');
  if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '只有空闲的 Session 可以删除。');
  if (hasActiveTerminal(s.id)) throw err(409, '请先关闭控制台终端并等待工作区同步，再删除 Session。', 'conflict_error', 'terminal_active');
  run('UPDATE sessions SET deleted_at = ?, status = ?, updated_at = ? WHERE id = ?', now(), 'terminated', now(), s.id);
  run('DELETE FROM session_followups WHERE session_id = ?', s.id);
  appendEvent(s.id, 'session.deleted', {});
  emitWebhookEvent(currentWorkspaceId(), 'session.deleted', s.id);
  // Release the stopped container promptly; cleanupOrphanSandboxes removes it after the
  // soft-deleted row is visible. The canonical host workspace is retained for the API.
  stopSandbox(s.id).catch(() => {});
  res.json({ id: s.id, type: 'session', deleted: true });
});
router.post('/sessions/:id', (req, res) => {
  const b = B(req);
  const pinOnly = Object.keys(b).length > 0 && Object.keys(b).every(k => k === 'pinned');
  const webOnly = Object.keys(b).length > 0 && Object.keys(b).every(k => k === 'web_tools_enabled');
  const stepOnly = Object.keys(b).length > 0 && Object.keys(b).every(k => k === 'max_steps');
  const toolOnly = Object.keys(b).length > 0 && Object.keys(b).every(k => k === 'max_tool_calls');
  const toolsOnly = Object.keys(b).length > 0 && Object.keys(b).every(k => k === 'disabled_tools');
  const instructionsOnly = Object.keys(b).length > 0 && Object.keys(b).every(k => k === 'user_instructions');
  const confirmOnly = Object.keys(b).length > 0 && Object.keys(b).every(k => k === 'confirm_tool_calls');
  const effortOnly = Object.keys(b).length > 0 && Object.keys(b).every(k => k === 'reasoning_effort');
  const memoryOnly = Object.keys(b).length > 0 && Object.keys(b).every(k => k === 'memory_store_id');
  // Pinning is conversation metadata: archived, busy and terminal-open sessions may be organized without resuming them.
  const s = pinOnly ? findSession(req.params.id) : sessionForWrite(req.params.id); const patch: any = { updated_at: now() };
  if (hasActiveTerminal(s.id) && b.budget !== undefined) throw err(409, '控制台终端正在使用这个沙箱；终端期间仅允许修改会话标题等元数据，不能修改预算。请先关闭终端。', 'conflict_error', 'terminal_active');
  if (b.response_mode !== undefined) {
    if (b.response_mode !== null && b.response_mode !== 'execute' && b.response_mode !== 'consult' && b.response_mode !== 'direct') throw err(400, 'response_mode 只能是 execute、consult、direct 或 null。', 'invalid_request_error', 'invalid_response_mode');
    if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '本轮尚未结束，暂时不能切换答复方式。请等待智能体完成后再试。', 'conflict_error', 'session_busy');
    patch.response_mode = b.response_mode;
  }
  if (b.model !== undefined) {
    if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '本轮尚未结束，暂时不能切换模型。请等待智能体完成后再试。', 'conflict_error', 'session_busy');
    if (b.model === null) {
      // null restores the frozen Agent copy only when it is still a usable chat model.
      const base = getModelInfo(sessionModelKey(s.model, null));
      if (!usableChatModel(base)) throw err(400, base?.availability_detail || 'Agent 快照中的默认模型当前不可用，无法恢复。', 'invalid_request_error', 'model_not_available');
      patch.model_override = null;
    } else if (typeof b.model === 'string') {
      const info = getModelInfo(b.model.trim());
      if (!info) throw err(400, '未知模型：' + b.model + '。请刷新模型目录后重试。', 'invalid_request_error', 'model_not_available');
      if (info.type !== 'chat') throw err(400, '该模型不是对话模型，不能用于会话。', 'invalid_request_error', 'model_not_available');
      if (!usableChatModel(info)) throw err(400, info.availability_detail || '该模型当前不可用，请选择可用的对话模型。', 'invalid_request_error', 'model_not_available');
      patch.model_override = info.model_key;
    } else throw err(400, 'model 必须是模型 ID 或 null。', 'invalid_request_error', 'invalid_model');
  }
  if (b.reasoning_effort !== undefined || patch.model_override !== undefined) {
    // Validate against the model that will be effective AFTER this request. An effort unsupported
    // by a newly chosen model is cleared to follow that model's Agent snapshot/default instead of lingering hidden.
    const targetKey = sessionModelKey(s.model || s.agent_snapshot?.model || '', patch.model_override !== undefined ? patch.model_override : s.model_override);
    const targetInfo = getModelInfo(targetKey);
    if (b.reasoning_effort !== undefined) {
      const effort = normalizeReasoningEffort(b.reasoning_effort, targetInfo);
      if (!effort.ok) throw err(400, effort.message, 'invalid_request_error', effort.code);
      if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '本轮尚未结束，暂时不能调整本会话推理强度。请等待智能体完成后再试。', 'conflict_error', 'session_busy');
      if (effort.value !== storedReasoningEffortOverride(s)) patch.effort_override = effort.value;
    }
    if (patch.model_override !== undefined) {
      const nextStored = patch.effort_override !== undefined ? patch.effort_override : storedReasoningEffortOverride(s);
      if (nextStored && !supportedReasoningEfforts(targetInfo).includes(nextStored)) patch.effort_override = null;
    }
  }
  if (b.memory_store_id !== undefined) {
    const memory = normalizeSessionMemoryStore(b.memory_store_id);
    if (!memory.ok) throw err(400, memory.message, 'invalid_request_error', memory.code);
    if (memory.memoryStoreId !== null && !get<any>('SELECT id FROM memory_stores WHERE id = ? AND workspace_id = ?', memory.memoryStoreId, currentWorkspaceId())) throw err(404, '记忆库不存在或不属于当前工作区。', 'not_found_error', 'memory_store_not_found');
    if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '本轮尚未结束，暂时不能调整本会话记忆库。请等待智能体完成后再试。', 'conflict_error', 'session_busy');
    // The binding is singular. Loading via legacy memory_store resources still allowed multiple
    // stores, so selecting a store (or clearing) always drops those old resource bindings.
    const cleaned = resourcesWithoutMemoryStores(s.resources);
    if (memory.memoryStoreId !== sessionMemoryStoreId(s) || cleaned !== null) {
      patch.memory_store_id = memory.memoryStoreId;
      if (cleaned !== null) patch.resources = cleaned;
    }
  }
  if (b.title !== undefined) { patch.title = String(b.title).slice(0, 200); }
  if (b.pinned !== undefined) {
    const pin = normalizeSessionPinned(b.pinned);
    if (!pin.ok) throw err(400, pin.message, 'invalid_request_error', pin.code);
    // Idempotent toggles keep the original pin timestamp; unpinning clears it without touching the conversation.
    if (pin.pinned !== !!s.pinned_at) patch.pinned_at = pin.pinned ? now() : null;
  }
  if (b.web_tools_enabled !== undefined) {
    const web = normalizeSessionWebTools(b.web_tools_enabled);
    if (!web.ok) throw err(400, web.message, 'invalid_request_error', web.code);
    if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '本轮尚未结束，暂时不能调整本会话联网工具。请等待智能体完成后再试。', 'conflict_error', 'session_busy');
    // Only a real change touches updated_at or emits session.updated; repeating the current choice is a no-op.
    if (web.enabled !== !!s.web_tools_enabled) patch.web_tools_enabled = web.enabled ? 1 : 0;
  }
  if (b.disabled_tools !== undefined) {
    const tools = normalizeSessionDisabledTools(b.disabled_tools);
    if (!tools.ok) throw err(400, tools.message, 'invalid_request_error', tools.code);
    if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '本轮尚未结束，暂时不能调整本会话的工具设置。请等待智能体完成后再试。', 'conflict_error', 'session_busy');
    // Omitting a tool affects only this session's next turns. Store canonical JSON so a reordered repeat is a no-op.
    const nextDisabled = JSON.stringify(tools.tools);
    if (nextDisabled !== JSON.stringify(sessionDisabledTools(s))) patch.disabled_tools = nextDisabled;
  }
  if (b.user_instructions !== undefined) {
    const instructions = normalizeSessionInstructions(b.user_instructions);
    if (!instructions.ok) throw err(400, instructions.message, 'invalid_request_error', instructions.code);
    if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '本轮尚未结束，暂时不能调整本会话补充要求。请等待智能体完成后再试。', 'conflict_error', 'session_busy');
    // Only the next model prompts change. The frozen Agent, history and other sessions are untouched.
    if (instructions.value !== String(s.user_instructions || '')) patch.user_instructions = instructions.value;
  }
  if (b.confirm_tool_calls !== undefined) {
    if (typeof b.confirm_tool_calls !== 'boolean') throw err(400, 'confirm_tool_calls 必须是布尔值。', 'invalid_request_error', 'invalid_confirm_tool_calls');
    if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '本轮尚未结束，暂时不能调整本会话的执行前确认。请等待智能体完成后再试。', 'conflict_error', 'session_busy');
    // Future ordinary turns only; no rewriting of the frozen Agent, earlier tool decisions or running turn.
    if (b.confirm_tool_calls !== !!s.confirm_tool_calls) patch.confirm_tool_calls = b.confirm_tool_calls ? 1 : 0;
  }
  if (b.max_steps !== undefined) {
    const limit = normalizeSessionMaxSteps(b.max_steps);
    if (!limit.ok) throw err(400, limit.message, 'invalid_request_error', limit.code);
    if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '本轮尚未结束，暂时不能调整每轮步骤上限。请等待智能体完成后再试。', 'conflict_error', 'session_busy');
    // Like a model switch, only a real change emits session.updated. A null override follows the server default.
    if (limit.value !== (s.max_steps == null ? null : Number(s.max_steps))) patch.max_steps = limit.value;
  }
  if (b.max_tool_calls !== undefined) {
    const limit = normalizeSessionMaxToolCalls(b.max_tool_calls);
    if (!limit.ok) throw err(400, limit.message, 'invalid_request_error', limit.code);
    if (s.status !== 'idle' || activeTurn(s.id)) throw err(409, '本轮尚未结束，暂时不能调整每轮工具调用上限。请等待智能体完成后再试。', 'conflict_error', 'session_busy');
    // Only a real change emits session.updated; null restores the server default for future turns.
    if (limit.value !== (s.max_tool_calls == null ? null : Number(s.max_tool_calls))) patch.max_tool_calls = limit.value;
  }
  if (b.metadata !== undefined) { patch.metadata = JSON.stringify(b.metadata); }
  if (b.budget !== undefined) { if (b.budget === null) patch.budget = null; else if (b.budget && b.budget.type === 'limit' && validBudgetLimit(b.budget.max_credit_cost)) patch.budget = JSON.stringify(b.budget); else throw err(400, 'budget 格式无效，应为 {type:"limit",max_credit_cost:"100.00"} 或 null。'); }
  if (pinOnly) delete patch.updated_at;
  if (webOnly && patch.web_tools_enabled === undefined) delete patch.updated_at;
  if (stepOnly && patch.max_steps === undefined) delete patch.updated_at;
  if (toolOnly && patch.max_tool_calls === undefined) delete patch.updated_at;
  if (toolsOnly && patch.disabled_tools === undefined) delete patch.updated_at;
  if (instructionsOnly && patch.user_instructions === undefined) delete patch.updated_at;
  if (confirmOnly && patch.confirm_tool_calls === undefined) delete patch.updated_at;
  if (effortOnly && patch.effort_override === undefined) delete patch.updated_at;
  if (memoryOnly && patch.memory_store_id === undefined) delete patch.updated_at;
  const keys = Object.keys(patch);
  if (keys.length) run('UPDATE sessions SET ' + keys.map(k => k + ' = ?').join(', ') + ' WHERE id = ?', ...keys.map(k => patch[k]), s.id);
  const next = get<any>('SELECT * FROM sessions WHERE id = ?', s.id);
  const pub = sessionPublic(next);
  const update: any = { title: next.title };
  if (b.response_mode !== undefined) update.response_mode = pub.response_mode;
  if (b.model !== undefined) { update.model = pub.model; update.model_source = pub.model_source; update.model_name = pub._ui.model_name; update.provider_name = pub._ui.provider_name; }
  if (b.model !== undefined || b.reasoning_effort !== undefined) { update.reasoning_effort = pub.reasoning_effort; update.reasoning_effort_source = pub.reasoning_effort_source; update.reasoning_efforts = pub.reasoning_efforts; }
  if (b.pinned !== undefined) update.pinned_at = pub.pinned_at;
  if (b.web_tools_enabled !== undefined) update.web_tools_enabled = pub.web_tools_enabled;
  if (b.disabled_tools !== undefined) update.disabled_tools = pub.disabled_tools;
  if (b.user_instructions !== undefined) update.user_instructions = pub.user_instructions;
  if (b.confirm_tool_calls !== undefined) update.confirm_tool_calls = pub.confirm_tool_calls;
  if (b.max_steps !== undefined) { update.max_steps = pub.max_steps; update.max_steps_source = pub.max_steps_source; update.default_max_steps = pub.default_max_steps; }
  if (b.max_tool_calls !== undefined) { update.max_tool_calls = pub.max_tool_calls; update.max_tool_calls_source = pub.max_tool_calls_source; update.default_max_tool_calls = pub.default_max_tool_calls; }
  if (b.memory_store_id !== undefined) update.memory_store_id = pub.memory_store_id;
  if (keys.length) {
    appendEvent(s.id, 'session.updated', update);
    emitWebhookEvent(currentWorkspaceId(), 'session.updated', s.id);
  }
  res.json(sessionPublic(next));
});

// ---- Events list / send / stream ----
router.get('/sessions/:id/events', (req, res) => {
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
      const mapped = rows.map(r => ({ seq: r.seq, event: publicEventFromRow(r) }));
      return res.json({ data: mapped.map(m => m.event), first_id: mapped[0]?.event.id || null, last_id: mapped[mapped.length - 1]?.event.id || null, has_more: rowsAll.length === limit, next_page: rowsAll.length === limit ? String(off + rowsAll.length) : null });
    } }
  const rows = all<any>('SELECT seq, id, type, payload, created_at FROM events WHERE ' + where.join(' AND ') + ' ORDER BY seq ' + order + ' LIMIT ?', ...args, limit + 1);
  const more = rows.length > limit; const cut = more ? rows.slice(0, limit) : rows;
  const data = cut.map(publicEventFromRow);
  res.json({ data, first_id: data[0]?.id || null, last_id: data[data.length - 1]?.id || null, has_more: more, next_page: more ? data[data.length - 1]?.id : null });
});

router.post('/sessions/:id/events', (req, res) => {
  const s = sessionForWrite(req.params.id); const b = B(req);
  if (!Array.isArray(b.events) || b.events.length === 0) throw err(400, 'events 必须是非空数组。');
  const parsedAnswerOnly = normalizeAnswerOnly(b.answer_only);
  if (!parsedAnswerOnly.ok) throw err(400, parsedAnswerOnly.message, 'invalid_request_error', parsedAnswerOnly.code);
  const answerOnly = parsedAnswerOnly.answerOnly;
  if (answerOnly) {
    if (b.busy_mode === 'steer') throw err(400, 'answer_only 只用于普通的新消息，不能与 busy_mode:"steer" 同时使用。', 'invalid_request_error', 'invalid_answer_only');
    if (b.events.filter((e: any) => e?.type === 'user.message').length !== 1 || b.events.some((e: any) => e?.type !== 'user.message')) throw err(400, 'answer_only 的批次只能包含一条 user.message，不能夹带其他事件。', 'invalid_request_error', 'invalid_answer_only');
    if (activeTurn(s.id)) throw err(409, '本轮尚未结束，不能整理已有结果。请等待智能体完成后再试。', 'conflict_error', 'session_busy');
  }
  const busyMode = b.busy_mode === undefined ? 'reject' : b.busy_mode;
  if (!['reject', 'steer'].includes(busyMode)) throw err(400, 'busy_mode 只能是 reject 或 steer。');
  if (activeTurn(s.id) && busyMode === 'reject') throw err(409, 'Session 当前正在运行一个 turn，请等待完成后再发送用户消息，或使用 busy_mode:"steer"。');
  if (hasActiveTerminal(s.id)) throw err(409, '控制台终端正在连接这个沙箱。请先关闭终端并等待工作区同步，再向 Agent 发送消息。', 'conflict_error', 'terminal_active');
  // Validate the whole batch first.
  for (const ev of b.events) {
    if (!ev || typeof ev !== 'object' || typeof ev.type !== 'string' || !ALLOWED_EVENTS.includes(ev.type)) throw err(400, '不支持的事件类型。');
    if (ev.type === 'user.message') {
      if (!Array.isArray(ev.content) || !ev.content.length) throw err(400, 'user.message.content 必须是非空内容块数组。');
      if (!ev.content.every((c: any) => c && typeof c === 'object')) throw err(400, 'content 块格式无效。');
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
      const r = submitUserEvent(s.id, ev.content, { answerOnly }); out.push(r.ev.event);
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

router.get('/sessions/:id/events/stream', (req, res, next) => {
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
}
