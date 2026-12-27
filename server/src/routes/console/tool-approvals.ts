import express from 'express';
import { get } from '../../db.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { err } from '../../http.ts';
import { resolveToolApproval } from '../../tool-approval.ts';

/** Console BFF decision point for a live, turn-scoped tool confirmation. */
export function registerToolApprovalRoutes(router: express.Router): void {
  router.post('/sessions/:id/tool-approvals/:approvalId/decision', (req: express.Request, res: express.Response) => {
    const ws = currentWorkspaceId();
    const session = get<any>('SELECT id FROM sessions WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL', req.params.id, ws);
    if (!session) throw err(404, '会话不存在。', 'not_found_error', 'session_not_found');
    const decision = (req.body || {}).decision;
    if (decision !== 'approved' && decision !== 'denied') throw err(400, 'decision 必须是 approved 或 denied。', 'invalid_request_error', 'invalid_tool_approval_decision');
    const result = resolveToolApproval(ws, String(req.params.id), String(req.params.approvalId), decision);
    if (result.status === 'missing') throw err(404, '这条工具确认已失效或不属于当前会话。仪表盘不会执行未获允许的操作。', 'not_found_error', 'tool_approval_not_found');
    if (result.status === 'conflict') throw err(409, '这条工具确认已经处理过，不能重复决定。', 'conflict_error', 'tool_approval_already_resolved');
    res.json({ ok: true, approval_id: result.approval_id, decision: result.status });
  });
}
