import type { ApiEvent, Session } from '../../types';

export type PendingToolApprovalName = 'Bash' | 'Write' | 'Edit';
export type PendingToolApproval = { approvalId: string; callId: string; name: PendingToolApprovalName; input: Record<string, unknown>; requestedAt?: string };
export type ToolApprovalBlock = { label: string; text: string };
export type ToolApprovalPreview = { toolLabel: string; actionLabel: string; path: string; blocks: ToolApprovalBlock[]; description: string };

const NAMES = new Set(['Bash', 'Write', 'Edit']);

function text(value: unknown): string { return typeof value === 'string' ? value : ''; }

/**
 * The latest unresolved request is authoritative. A resolved event or its tool_use means
 * the Runtime has moved on; historical requests must never re-open after a reload.
 * The session must still be running: an interrupted process can leave an orphan request.
 */
export function pendingToolApproval(session: Session | null, events: ApiEvent[]): PendingToolApproval | null {
  if (!session || session.status !== 'running' || session.confirm_tool_calls !== true) return null;
  let at = -1;
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].type === 'agent.tool_approval_requested') { at = i; break; }
  }
  if (at < 0) return null;
  const ev = events[at];
  const approvalId = text(ev.approval_id); const callId = text(ev.call_id); const name = text(ev.name);
  if (!approvalId || !callId || !NAMES.has(name)) return null;
  if (!ev.input || typeof ev.input !== 'object' || Array.isArray(ev.input)) return null;
  for (let i = at + 1; i < events.length; i++) {
    const next = events[i];
    if (next.type === 'agent.tool_approval_resolved' && next.approval_id === approvalId) return null;
    if (next.type === 'agent.tool_use' && next.call_id === callId) return null;
  }
  return { approvalId, callId, name: name as PendingToolApprovalName, input: ev.input as Record<string, unknown>, requestedAt: text(ev.created_at) || undefined };
}

/** Full inputs are shown to make an explicit decision; never trim a command or edited text. */
export function previewToolApproval(name: PendingToolApprovalName, input: Record<string, unknown>): ToolApprovalPreview {
  if (name === 'Bash') return { toolLabel: 'Bash 命令', actionLabel: '运行这条命令', path: '', blocks: [{ label: '完整命令', text: text(input.command) }], description: text(input.description) };
  if (name === 'Write') return { toolLabel: 'Write 文件写入', actionLabel: '写入这个文件', path: text(input.file_path), blocks: [{ label: '将写入的完整内容', text: text(input.content) }], description: '' };
  if (name === 'Edit') {
    const description = input.replace_all === true ? '替换文件里所有匹配的文字。' : '';
    return { toolLabel: 'Edit 文件修改', actionLabel: '应用这次文件修改', path: text(input.file_path), blocks: [{ label: '将被替换的原文', text: text(input.old_string) }, { label: '替换为', text: text(input.new_string) }], description };
  }
  return { toolLabel: String(name), actionLabel: '运行这个工具', path: '', blocks: [{ label: '完整工具参数', text: JSON.stringify(input, null, 2) || '{}' }], description: '' };
}
