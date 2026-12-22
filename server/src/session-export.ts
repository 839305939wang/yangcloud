// Portable, read-only view of a session. This is a transcript export, not a backup.
import { sessionModelKey } from './session-model.ts';
// Only explicit, user-visible event kinds are copied; unknown/internal fields are never spread into the output.
export const SESSION_EXPORT_FORMAT = 'yangcloud.session-export';
export const SESSION_EXPORT_VERSION = 1;
export const SESSION_EXPORT_MAX_EVENTS = 10000;
export const SESSION_EXPORT_MAX_PAYLOAD_BYTES = 16 * 1024 * 1024;
export const SESSION_EXPORT_EVENT_TYPES = ['user.message', 'agent.message', 'agent.tool_use', 'agent.tool_result', 'session.error', 'session.status_idle'] as const;

export type SessionExportFormat = 'markdown' | 'json';
export type SessionExportImage = { file_id: string; filename: string; media_type: string; width: number | null; height: number | null; size_bytes: number | null };
export type SessionExportItem =
  | { kind: 'user_message'; event_id: string; created_at: string; text: string; images: SessionExportImage[] }
  | { kind: 'assistant_message'; event_id: string; created_at: string; text: string }
  | { kind: 'tool_call'; event_id: string; created_at: string; name: string; input: unknown }
  | { kind: 'tool_result'; event_id: string; created_at: string; tool_use_id: string; is_error: boolean; output: string }
  | { kind: 'error'; event_id: string; created_at: string; error_type: string; message: string; upstream_status_code?: string }
  | { kind: 'round_end'; event_id: string; created_at: string; reason: string };
export type SessionExportDocument = {
  format: typeof SESSION_EXPORT_FORMAT; version: typeof SESSION_EXPORT_VERSION; exported_at: string;
  session: {
    id: string; title: string; status: string; archived: boolean; created_at: string; updated_at: string;
    agent: { id: string; name: string; version: number };
    model: { id: string; name: string | null };
    usage: { total_credits: number; input_tokens: number; output_tokens: number };
  };
  items: SessionExportItem[];
};
export type SessionExportEventRow = { id: string; type: string; payload: string | null; created_at: string };

function record(value: unknown): Record<string, any> { return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {}; }
function textOnly(value: unknown): string { return typeof value === 'string' ? value : ''; }
function finiteNumber(value: unknown): number { const n = Number(value); return Number.isFinite(n) ? n : 0; }
function optionalMeasure(value: unknown): number | null { return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null; }
function parsePayload(row: SessionExportEventRow): Record<string, any> { try { return record(JSON.parse(String(row.payload || '{}'))); } catch { return {}; } }

function messageText(value: unknown, placeholders = false): string {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  const parts: string[] = [];
  for (const raw of value) {
    const block = record(raw);
    if (block.type === 'text') parts.push(typeof block.text === 'string' ? block.text : String(block.text ?? ''));
    else if (placeholders && typeof block.type === 'string') parts.push('[非文本内容块：' + block.type + ']');
  }
  return parts.join('\n');
}

function imageRefs(value: unknown): SessionExportImage[] {
  if (!Array.isArray(value)) return [];
  const images: SessionExportImage[] = [];
  for (const raw of value) {
    const block = record(raw); const source = record(block.source);
    if (block.type !== 'image' || source.type !== 'file' || typeof source.file_id !== 'string' || !source.file_id) continue;
    images.push({ file_id: source.file_id, filename: typeof block.filename === 'string' ? block.filename : '', media_type: typeof block.media_type === 'string' ? block.media_type : '', width: optionalMeasure(block.width), height: optionalMeasure(block.height), size_bytes: optionalMeasure(block.size_bytes) });
  }
  return images;
}

/** Build the public versioned document from already-ordered raw event rows. No environment, prompt, token or credential fields are selected. */
export function buildSessionExport(session: Record<string, any>, rows: SessionExportEventRow[], opts: { exportedAt?: string; modelName?: string | null } = {}): SessionExportDocument {
  let snapshot: Record<string, any> = {}; try { snapshot = record(JSON.parse(String(session.agent_snapshot || '{}'))); } catch {}
  const items: SessionExportItem[] = [];
  for (const row of rows) {
    const payload = parsePayload(row); const base = { event_id: String(row.id), created_at: String(row.created_at) };
    if (row.type === 'user.message') items.push({ kind: 'user_message', ...base, text: messageText(payload.content), images: imageRefs(payload.content) });
    else if (row.type === 'agent.message') items.push({ kind: 'assistant_message', ...base, text: messageText(payload.content) });
    else if (row.type === 'agent.tool_use') items.push({ kind: 'tool_call', ...base, name: textOnly(payload.name) || 'unknown', input: payload.input ?? null });
    else if (row.type === 'agent.tool_result') items.push({ kind: 'tool_result', ...base, tool_use_id: textOnly(payload.tool_use_id), is_error: payload.is_error === true, output: messageText(payload.content, true) });
    else if (row.type === 'session.error') {
      const e = record(payload.error); const status = e.upstream_status_code ?? e.status;
      const item: Extract<SessionExportItem, { kind: 'error' }> = { kind: 'error', ...base, error_type: textOnly(e.type ?? e.code ?? e.error_type) || 'unknown_error', message: textOnly(e.message) };
      if (typeof status === 'string' || typeof status === 'number') item.upstream_status_code = String(status);
      items.push(item);
    } else if (row.type === 'session.status_idle') {
      const stop = typeof payload.stop_reason === 'string' ? payload.stop_reason : record(payload.stop_reason).type;
      items.push({ kind: 'round_end', ...base, reason: textOnly(stop) || 'unknown' });
    }
  }
  return {
    format: SESSION_EXPORT_FORMAT, version: SESSION_EXPORT_VERSION, exported_at: opts.exportedAt || new Date().toISOString(),
    session: {
      id: String(session.id), title: String(session.title || ''), status: String(session.status || ''), archived: !!session.archived_at, created_at: String(session.created_at || ''), updated_at: String(session.updated_at || ''),
      agent: { id: String(snapshot.id || session.agent_id || ''), name: String(snapshot.name || ''), version: Number(snapshot.version || session.agent_version || 1) },
      model: { id: sessionModelKey(session.model || snapshot.model || '', session.model_override), name: opts.modelName || null },
      usage: { total_credits: finiteNumber(session.total_credits), input_tokens: finiteNumber(session.input_tokens), output_tokens: finiteNumber(session.output_tokens) },
    },
    items,
  };
}

export function isSessionExportFormat(value: unknown): value is SessionExportFormat { return value === 'markdown' || value === 'json'; }

function oneLine(value: string): string { return value.replace(/\r\n?|\n|\r/g, ' '); }
function escapeInline(value: string): string { return oneLine(value).replace(/[\\`*_{}\[\]<>()#+.!|~-]/g, '\\$&'); }
function codeSpan(value: string): string {
  const text = oneLine(value); if (!text) return '（空）';
  const longest = Math.max(0, ...(text.match(/`+/g) || []).map(run => run.length)); const fence = '`'.repeat(longest + 1);
  const pad = text.startsWith('`') || text.endsWith('`') || text.startsWith(' ') || text.endsWith(' ') ? ' ' : '';
  return fence + pad + text + pad + fence;
}
/** Dynamic fences keep arbitrary message/tool text literal, even when it contains HTML or Markdown fences. */
function fenced(value: string, info = ''): string {
  const text = String(value ?? ''); const longest = Math.max(0, ...(text.match(/`+/g) || []).map(run => run.length)); const fence = '`'.repeat(Math.max(3, longest + 1));
  const body = text && !text.endsWith('\n') ? text + '\n' : text;
  return fence + info + '\n' + body + fence;
}

export function renderSessionMarkdown(doc: SessionExportDocument): string {
  const s = doc.session; const lines: string[] = [];
  lines.push('# ' + escapeInline(s.title.trim() || '未命名会话'), '', '时间：' + codeSpan(doc.exported_at), '');
  lines.push('- 导出格式：' + codeSpan(SESSION_EXPORT_FORMAT) + ' v' + SESSION_EXPORT_VERSION);
  lines.push('- 会话 ID：' + codeSpan(s.id));
  lines.push('- 状态：' + codeSpan(s.status) + (s.archived ? '（已归档）' : ''));
  lines.push('- 智能体：' + escapeInline(s.agent.name || '未知') + ' · ' + codeSpan(s.agent.id) + ' · v' + s.agent.version);
  lines.push('- 模型：' + (s.model.name ? escapeInline(s.model.name) + ' · ' : '') + codeSpan(s.model.id || '未知'));
  lines.push('- 创建时间：' + codeSpan(s.created_at), '- 最后更新：' + codeSpan(s.updated_at));
  lines.push('- 累计用量：' + s.usage.total_credits.toLocaleString('en-US', { maximumFractionDigits: 4 }) + ' credits · 输入 ' + s.usage.input_tokens.toLocaleString('en-US') + ' tokens · 输出 ' + s.usage.output_tokens.toLocaleString('en-US') + ' tokens');
  lines.push('', '> 本文件是导出时的会话记录快照，不是可恢复的产品备份。它保留对话、工具调用与结果、可见错误和回合结束原因；不包含工作区文件、图片原图、模型思考、系统提示或环境变量。正文与工具输出可能含敏感信息，请妥善保管。', '', '## 对话记录', '');
  if (!doc.items.length) lines.push('此会话暂时没有可导出的消息或工具记录。', '');
  for (const item of doc.items) {
    const labels = { user_message: '用户消息', assistant_message: '智能体回复', tool_call: '工具调用', tool_result: '工具结果', error: '会话错误', round_end: '回合结束' } as const;
    lines.push('### ' + labels[item.kind], '', '记录时间：' + codeSpan(item.created_at), '');
    if (item.kind === 'user_message') { lines.push(fenced(item.text, 'text'), ''); for (const image of item.images) { const dimensions = image.width !== null && image.height !== null ? ' · ' + image.width + ' × ' + image.height : ''; const size = image.size_bytes !== null ? ' · ' + image.size_bytes + ' 字节' : ''; lines.push('图片附件：' + escapeInline(image.filename || '未命名图片') + ' · ' + escapeInline(image.media_type || '未知类型') + dimensions + size + ' · ' + codeSpan(image.file_id) + '（仅元数据，不含原图）', ''); } }
    else if (item.kind === 'assistant_message') lines.push(fenced(item.text, 'text'), '');
    else if (item.kind === 'tool_call') { lines.push('工具：' + escapeInline(item.name), ''); lines.push(fenced(JSON.stringify(item.input, null, 2) ?? 'null', 'json'), ''); }
    else if (item.kind === 'tool_result') { lines.push('调用事件：' + codeSpan(item.tool_use_id), '', '结果状态：' + (item.is_error ? '工具报告错误' : '成功'), ''); lines.push(fenced(item.output, 'text'), ''); }
    else if (item.kind === 'error') { lines.push('错误类型：' + codeSpan(item.error_type) + (item.upstream_status_code ? ' · 上游状态码 ' + codeSpan(item.upstream_status_code) : ''), ''); lines.push(fenced(item.message, 'text'), ''); }
    else lines.push('原因：' + codeSpan(item.reason), '');
  }
  return lines.join('\n');
}

export function sessionExportFilename(doc: SessionExportDocument, format: SessionExportFormat): string {
  const ext = format === 'json' ? 'json' : 'md'; const id = doc.session.id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) || 'session';
  const title = Array.from(doc.session.title.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, '_').replace(/^[-_.]+|[-_.]+$/g, '')).slice(0, 48).join('').replace(/[-_.]+$/g, '');
  return 'YangCloud-' + (title || 'session') + '-' + id + '.' + ext;
}
export function sessionExportContentDisposition(doc: SessionExportDocument, format: SessionExportFormat): string {
  const ext = format === 'json' ? 'json' : 'md'; const id = doc.session.id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) || 'session';
  const encoded = encodeURIComponent(sessionExportFilename(doc, format)).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return 'attachment; filename="yangcloud-session-' + id + '.' + ext + '"; filename*=UTF-8\'\'' + encoded;
}
