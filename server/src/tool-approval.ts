import crypto from 'node:crypto';
import { appendEvent } from './events.ts';

/** Effectful tools that can be paused behind an explicit per-session user decision. */
export const CONFIRMATION_TOOL_NAMES = ['Bash', 'Write', 'Edit'] as const;
export type ConfirmedToolName = typeof CONFIRMATION_TOOL_NAMES[number];
export type ApprovalDecision = 'approved' | 'denied';
export type ApprovalOutcome = ApprovalDecision | 'cancelled';
export const TOOL_APPROVAL_MAX_INPUT_BYTES = 1024 * 1024;

export class ToolApprovalInputError extends Error {
  status = 400;
  code: string;
  constructor(message: string, code = 'invalid_tool_approval') { super(message); this.name = 'ToolApprovalInputError'; this.code = code; }
}

type PendingApproval = {
  approvalId: string; workspaceId: string; sessionId: string; turnId: string;
  callId: string; name: ConfirmedToolName; input: Record<string, unknown>; createdAt: string;
  settled: boolean;
  resolve: (outcome: ApprovalOutcome) => void;
  cleanup: () => void;
};

const pending = new Map<string, PendingApproval>();

function plainInput(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ToolApprovalInputError('input 必须是工具参数对象。');
  let encoded = '';
  try { encoded = JSON.stringify(value); } catch { throw new ToolApprovalInputError('input 无法序列化。'); }
  if (Buffer.byteLength(encoded) > TOOL_APPROVAL_MAX_INPUT_BYTES) throw new ToolApprovalInputError('待确认的工具参数过大，未显示确认请求。', 'tool_approval_too_large');
  return value as Record<string, unknown>;
}

function finish(entry: PendingApproval, outcome: ApprovalOutcome): void {
  if (entry.settled) return;
  entry.settled = true;
  pending.delete(entry.approvalId);
  entry.cleanup();
  try { appendEvent(entry.sessionId, 'agent.tool_approval_resolved', { approval_id: entry.approvalId, call_id: entry.callId, name: entry.name, decision: outcome }, { turnId: entry.turnId }); }
  catch (error) { console.warn('[tool-approval] 无法写入审批结果事件：' + (error instanceof Error ? error.message : String(error))); }
  entry.resolve(outcome);
}

/**
 * Called only by the authenticated Model Gateway on behalf of the active Runtime turn.
 * The pending promise is deliberately NOT persisted: after a host restart the old turn is
 * recovered by the normal at-least-once runner and must obtain a fresh decision. Every
 * non-approved path (deny, cancel, disconnect, timeout) is fail-closed in the Runtime. */
export async function requestToolApproval(cap: { workspaceId: string; sessionId: string; turnId: string; confirmToolCalls: boolean },
  raw: unknown, signal?: AbortSignal): Promise<{ approvalId: string; decision: ApprovalOutcome }> {
  if (!cap.confirmToolCalls) throw new ToolApprovalInputError('本会话未开启执行前确认。', 'tool_approval_not_enabled');
  const body = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null) as Record<string, unknown> | null;
  if (!body) throw new ToolApprovalInputError('确认请求必须是 JSON 对象。');
  const callId = typeof body.call_id === 'string' ? body.call_id.trim() : '';
  if (!callId || callId.length > 500) throw new ToolApprovalInputError('call_id 必须是非空字符串。');
  if (typeof body.name !== 'string' || !(CONFIRMATION_TOOL_NAMES as readonly string[]).includes(body.name)) throw new ToolApprovalInputError('只有 Bash、Write 和 Edit 可以请求执行前确认。');
  const name = body.name as ConfirmedToolName;
  const input = plainInput(body.input);
  if (signal?.aborted) return { approvalId: '', decision: 'cancelled' };
  // Only one tool executes at a time in a turn. Defensively settle any stale promise from
  // an earlier gateway connection in this session before showing a new request.
  cancelSessionToolApprovals(cap.sessionId, undefined, 'cancelled');
  const approvalId = 'apr_' + crypto.randomBytes(12).toString('hex');
  const createdAt = new Date().toISOString();
  return await new Promise((resolve, reject) => {
    let stored: ReturnType<typeof appendEvent>;
    try { stored = appendEvent(cap.sessionId, 'agent.tool_approval_requested', { approval_id: approvalId, call_id: callId, name, input }, { turnId: cap.turnId }); }
    catch (error) { reject(error); return; }
    void stored;
    const onAbort = () => finish(entry, 'cancelled');
    const entry: PendingApproval = { approvalId, workspaceId: cap.workspaceId, sessionId: cap.sessionId, turnId: cap.turnId, callId, name, input, createdAt, settled: false, resolve: (decision) => resolve({ approvalId, decision }), cleanup: () => signal?.removeEventListener('abort', onAbort) };
    pending.set(approvalId, entry);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) finish(entry, 'cancelled');
  });
}

export type ApprovalResolveResult = { status: 'approved' | 'denied' | 'missing' | 'conflict'; approval_id: string };
export function resolveToolApproval(workspaceId: string, sessionId: string, approvalId: string, decision: ApprovalDecision): ApprovalResolveResult {
  const entry = pending.get(approvalId);
  if (!entry || entry.workspaceId !== workspaceId || entry.sessionId !== sessionId) return { status: 'missing', approval_id: approvalId };
  finish(entry, decision);
  return { status: decision, approval_id: approvalId };
}

export function cancelSessionToolApprovals(sessionId: string, turnId?: string, outcome: ApprovalOutcome = 'cancelled'): number {
  let count = 0;
  for (const entry of [...pending.values()]) {
    if (entry.sessionId !== sessionId || (turnId && entry.turnId !== turnId)) continue;
    finish(entry, outcome); count++;
  }
  return count;
}

export function pendingToolApprovalCount(sessionId?: string): number {
  if (!sessionId) return pending.size;
  let count = 0; for (const entry of pending.values()) if (entry.sessionId === sessionId) count++; return count;
}
