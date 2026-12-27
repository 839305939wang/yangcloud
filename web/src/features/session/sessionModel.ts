import type { ApiEvent } from '../../types';
import { extractText } from '../../util';

export const EVENT_TYPES = [
  'user.message', 'user.interrupt', 'user.tool_confirmation', 'user.tool_result', 'user.custom_tool_result', 'user.define_outcome', 'system.message',
  'agent.message', 'agent.thinking', 'agent.tool_use', 'agent.tool_result', 'agent.tool_approval_requested', 'agent.tool_approval_resolved', 'agent.mcp_tool_use', 'agent.mcp_tool_result', 'agent.custom_tool_use', 'agent.thread_context_compacted', 'agent.thread_message_sent', 'agent.thread_message_received', 'agent.artifact_delivered',
  'session.status_running', 'session.status_idle', 'session.status_rescheduled', 'session.status_terminated', 'session.error', 'session.usage', 'session.updated', 'session.deleted', 'session.sandbox_recycled', 'session.sandbox_revived',
  'session.thread_created', 'session.thread_status_running', 'session.thread_status_rescheduled', 'session.thread_status_idle', 'session.thread_status_terminated', 'session.thread_status_idle',
  'span.model_request_start', 'span.model_request_end', 'span.outcome_evaluation_start', 'span.outcome_evaluation_ongoing', 'span.outcome_evaluation_end'
];

export const STOP_LABELS: Record<string, string> = { end_turn: '任务完成', max_tokens: '达到输出上限', max_turns: '模型调用步数已达上限', tool_budget_reached: '工具调用次数已达上限', cancelled: '已停止', error: '执行出错', retries_exhausted: '重试次数用尽', budget_reached: '达到预算上限', requires_action: '需要你的操作' };
export const SUGGESTIONS = [
  '浏览当前工作区，帮我总结这个项目的情况，并给出三条改进建议。',
  '写一个 Python 脚本生成过去 12 个月的模拟销售数据，做趋势分析，把结果保存成 Markdown 报告。',
  '创建一个简洁的个人介绍页面，包含响应式样式，并写一段简短的使用说明。'
];

export type StreamEntry = { type: string; text: string };
export type EventsPage = { data: ApiEvent[]; has_more?: boolean };
// A durable lifecycle boundary means no older transient draft can still be live. Canonical
// agent.message / agent.thinking events normally clear by id; this is the fallback for a missed
// retract frame (for example a provider failing after partial text, then retrying).
const STREAM_BOUNDARY_EVENTS = new Set(['session.status_running', 'session.status_rescheduled', 'session.status_idle', 'session.status_terminated', 'session.error', 'user.message']);
export function dropTransientStreams(streams: Record<string, StreamEntry>, eventType: string): Record<string, StreamEntry> {
  if (!STREAM_BOUNDARY_EVENTS.has(eventType) || Object.keys(streams).length === 0) return streams;
  return {};
}

export function mergeEvents(prev: ApiEvent[], incoming: ApiEvent[]): ApiEvent[] {
  const seen = new Set(prev.map(e => e.id));
  const add = incoming.filter(e => e && e.id && !seen.has(e.id));
  return add.length ? [...prev, ...add] : prev;
}

export function stopLabel(reason: any): string {
  const t = typeof reason === 'string' ? reason : reason && reason.type;
  return t ? (STOP_LABELS[t] || String(t)) : '';
}

export function textOf(value: any): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return extractText(value);
  return value == null ? '' : String(value);
}

export function toolSummary(name: string, input: any): string {
  if (!input || typeof input !== 'object') return String(input ?? '');
  let s = '';
  if (name === 'Bash' && input.command) s = String(input.command).split(String.fromCharCode(10))[0];
  else if (name === 'WebSearch' && input.query) s = String(input.query);
  else if (name === 'WebFetch' && input.url) s = String(input.url);
  else if (name === 'TodoWrite' && Array.isArray(input.todos)) s = input.todos.map((t: any) => String(t?.content || '')).filter(Boolean).join(' · ');
  else if (input.file_path) s = String(input.file_path);
  else if (input.pattern) s = String(input.pattern) + (input.path ? ' · ' + input.path : '');
  else if (input.command) s = String(input.command);
  else s = JSON.stringify(input);
  return s.length > 150 ? s.slice(0, 150) + '…' : s;
}

export function eventsToText(events: ApiEvent[]): string {
  return events.map(e => {
    if (e.type === 'user.message') {
      const p = userMessageParts(e.content);
      return '用户：' + [p.text, ...p.images.map(i => '[' + i.alt + ']')].filter(Boolean).join(' ');
    }
    return '智能体：' + textOf(e.content);
  }).join(String.fromCharCode(10));
}

export type UserImage = { src: string; alt: string; width?: number; height?: number };

// User messages may mix text with file-backed images. Only the API content URL or a typed image data URL is rendered.
export function userMessageParts(value: any): { text: string; images: UserImage[] } {
  if (typeof value === 'string') return { text: value, images: [] };
  if (!Array.isArray(value)) return { text: '', images: [] };
  let text = '';
  const images: UserImage[] = [];
  for (const block of value) {
    if (!block || typeof block !== 'object') continue;
    if (block.type === 'text' && typeof block.text === 'string') { text += block.text; continue; }
    if (block.type !== 'image' || !block.source) continue;
    let src = '';
    if (block.source.type === 'file' && typeof block.source.file_id === 'string' && /^file_[A-Za-z0-9]+$/.test(block.source.file_id)) {
      src = '/api/v1/cloud/files/' + encodeURIComponent(block.source.file_id) + '/content';
    } else if (block.source.type === 'base64' && typeof block.source.data === 'string' && /^(image\/(png|jpeg|webp|gif))$/.test(block.media_type)) {
      src = 'data:' + block.media_type + ';base64,' + block.source.data;
    }
    if (src) {
      const width = typeof block.width === 'number' && Number.isFinite(block.width) && block.width > 0 ? block.width : undefined;
      const height = typeof block.height === 'number' && Number.isFinite(block.height) && block.height > 0 ? block.height : undefined;
      images.push({ src, alt: '用户上传图片：' + (typeof block.filename === 'string' && block.filename ? block.filename : '图片'), width, height });
    }
  }
  return { text, images };
}
