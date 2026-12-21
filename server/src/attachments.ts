import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, all, get, run } from './db.ts';
import { AppError, now, rid } from './util.ts';
import { getModelInfo } from './model-catalog.ts';

/** v2.8.0: image inputs are persisted per workspace, never trusted from a client path. */
export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export type ImageMime = typeof IMAGE_MIME_TYPES[number];
export const MAX_IMAGE_BYTES = 7_864_320; // decoded bytes; also bounds the strict base64 text to 10,485,760 chars
export const MAX_IMAGES_PER_MESSAGE = 60;
export const MAX_TOTAL_IMAGE_BYTES = 32 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 8000;
const ATTACHMENTS_DIR = path.join(DATA_DIR, 'attachments');

export type AttachmentRow = {
  id: string; workspace_id: string; filename: string; mime_type: ImageMime; size_bytes: number;
  width: number; height: number; sha256: string; created_at: string;
};
export type UserContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'file'; file_id: string }; media_type: ImageMime; filename: string; width: number; height: number; size_bytes: number };

function invalid(message: string, code = 'invalid_image'): AppError { return new AppError(400, message, { type: 'invalid_request_error', code }); }

export function publicAttachment(row: AttachmentRow): Record<string, any> {
  return { id: row.id, type: 'file', filename: row.filename, size_bytes: row.size_bytes, mime_type: row.mime_type,
    width: row.width, height: row.height, created_at: row.created_at, downloadable: true,
    content_url: '/api/v1/cloud/files/' + row.id + '/content' };
}

// Linux filesystems cap one path component at 255 bytes, while JS .slice counts UTF-16 units.
// Truncate only on code-point boundaries so CJK/emoji names stay valid UTF-8 and never overflow NAME_MAX.
const MAX_FILENAME_BYTES = 160;
export function safeFileName(input: unknown, ext: string): string {
  let name = String(input ?? '').replace(/\\/g, '/').split('/').pop() || '';
  name = name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/^[. ]+|[. ]+$/g, '');
  const suffix = '.' + ext.replace(/[^a-z0-9]/gi, '').slice(0, 16);
  let out = ''; let bytes = 0; let truncated = false;
  for (const ch of name) {
    const n = Buffer.byteLength(ch, 'utf8');
    if (bytes + n > MAX_FILENAME_BYTES) { truncated = true; break; }
    out += ch; bytes += n;
  }
  out = out.replace(/[. ]+$/g, '');
  if (!out) return 'image' + suffix;
  if (truncated && suffix.length > 1) {
    // Keep an extension derived from the validated MIME type when the original name is truncated.
    const room = MAX_FILENAME_BYTES - Buffer.byteLength(suffix, 'utf8'); let stem = ''; let used = 0;
    for (const ch of out) { const n = Buffer.byteLength(ch, 'utf8'); if (used + n > room) break; stem += ch; used += n; }
    stem = stem.replace(/[. ]+$/g, '');
    out = (stem || 'image') + suffix;
  }
  return out;
}

function extForMime(mime: ImageMime): string { return mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1]; }

/** Validate magic, MIME and dimensions from bytes. Do not trust filename or multipart Content-Type. */
export function inspectImage(bytes: Buffer): { mime: ImageMime; width: number; height: number } {
  if (!Buffer.isBuffer(bytes) || bytes.length < 16) throw invalid('图片文件为空或过短。');
  if (bytes.length > MAX_IMAGE_BYTES) throw invalid('单张图片不能超过 ' + MAX_IMAGE_BYTES + ' 字节。', 'image_too_large');
  let mime: ImageMime | null = null; let width = 0; let height = 0;
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    mime = 'image/png';
    if (bytes.length < 33 || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') throw invalid('PNG 缺少有效 IHDR。');
    width = bytes.readUInt32BE(16); height = bytes.readUInt32BE(20);
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    mime = 'image/jpeg'; let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) throw invalid('JPEG 段标记无效。');
      while (i < bytes.length && bytes[i] === 0xff) i++;
      if (i >= bytes.length) break;
      const marker = bytes[i++];
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (marker === 0xda) break;
      if (i + 1 >= bytes.length) break;
      const len = bytes.readUInt16BE(i);
      if (len < 2 || i + len > bytes.length) throw invalid('JPEG 段长度无效。');
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
        if (len < 7) throw invalid('JPEG SOF 过短。');
        height = bytes.readUInt16BE(i + 3); width = bytes.readUInt16BE(i + 5); break;
      }
      i += len;
    }
  } else if (bytes.toString('ascii', 0, 6) === 'GIF87a' || bytes.toString('ascii', 0, 6) === 'GIF89a') {
    mime = 'image/gif'; width = bytes.readUInt16LE(6); height = bytes.readUInt16LE(8);
  } else if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    mime = 'image/webp'; const fourcc = bytes.toString('ascii', 12, 16);
    if (fourcc === 'VP8X' && bytes.length >= 30 && bytes[16] === 0x0a) { width = 1 + bytes.readUIntLE(24, 3); height = 1 + bytes.readUIntLE(27, 3); }
    else if (fourcc === 'VP8 ' && bytes.length >= 30 && bytes.subarray(23, 26).equals(Buffer.from([0x9d, 0x01, 0x2a]))) { width = bytes.readUInt16LE(26) & 0x3fff; height = bytes.readUInt16LE(28) & 0x3fff; }
    else if (fourcc === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) { const b = bytes.readUInt32LE(21); width = (b & 0x3fff) + 1; height = ((b >>> 14) & 0x3fff) + 1; }
    else throw invalid('WebP 头不受支持或已损坏。');
  } else throw invalid('仅支持 PNG、JPEG、WebP、GIF 图片。', 'unsupported_image_type');
  if (!width || !height || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) throw invalid('图片宽高必须在 1–' + MAX_IMAGE_DIMENSION + ' 像素之间。', 'image_dimensions_invalid');
  return { mime, width, height };
}

export function decodeStrictBase64(input: unknown): Buffer {
  if (typeof input !== 'string' || !input.length || input.length > 10_485_760) throw invalid('图片 base64 数据必须是非空字符串，且转换为纯文本后不超过 10,485,760 字符。', 'invalid_image_base64');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(input)) throw invalid('图片 base64 数据格式无效（请勿使用 data URL、空白或 URL-safe 字符）。', 'invalid_image_base64');
  const pad = input.match(/=+$/)?.[0].length || 0;
  if (pad && input.length % 4 !== 0) throw invalid('图片 base64 填充长度无效。', 'invalid_image_base64');
  if ((input.length - pad) % 4 === 1) throw invalid('图片 base64 长度无效。', 'invalid_image_base64');
  const bytes = Buffer.from(input, 'base64');
  if (bytes.toString('base64').replace(/=+$/, '') !== input.replace(/=+$/, '')) throw invalid('图片 base64 不是规范编码。', 'invalid_image_base64');
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw invalid('单张图片解码后不能超过 ' + MAX_IMAGE_BYTES + ' 字节。', 'image_too_large');
  return bytes;
}

export function getAttachment(workspaceId: string, id: string): AttachmentRow | undefined {
  return get<AttachmentRow>('SELECT id, workspace_id, filename, mime_type, size_bytes, width, height, sha256, created_at FROM attachments WHERE id = ? AND workspace_id = ?', id, workspaceId);
}

export function attachmentBytes(row: AttachmentRow): Buffer {
  const file = path.join(ATTACHMENTS_DIR, row.workspace_id, row.id + '.bin');
  try { return fs.readFileSync(file); }
  catch { throw new AppError(404, '图片附件内容不存在。', { type: 'not_found_error', code: 'attachment_content_missing' }); }
}

export function createAttachment(workspaceId: string, filename: unknown, bytes: Buffer): AttachmentRow {
  const info = inspectImage(bytes);
  const id = rid('file'); const ext = extForMime(info.mime);
  const name = safeFileName(filename, ext); const dir = path.join(ATTACHMENTS_DIR, workspaceId);
  fs.mkdirSync(dir, { recursive: true, mode: 0o750 });
  const file = path.join(dir, id + '.bin'); fs.writeFileSync(file, bytes, { mode: 0o600, flag: 'wx' });
  const row: AttachmentRow = { id, workspace_id: workspaceId, filename: name, mime_type: info.mime, size_bytes: bytes.length,
    width: info.width, height: info.height, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), created_at: now() };
  try {
    run('INSERT INTO attachments (id, workspace_id, filename, mime_type, size_bytes, width, height, sha256, storage_key, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      row.id, row.workspace_id, row.filename, row.mime_type, row.size_bytes, row.width, row.height, row.sha256, workspaceId + '/' + row.id + '.bin', row.created_at);
  } catch (e) { try { fs.unlinkSync(file); } catch {} throw e; }
  return row;
}

export function supportsImage(info: any, mime?: string): boolean {
  const input: string[] = Array.isArray(info?.modalities?.input) ? info.modalities.input : [];
  if (mime) return input.includes(mime);
  return input.some(m => m === 'image' || m.startsWith('image/'));
}

/** Normalize and validate a user.message content array. Base64 images become persisted workspace attachments;
 * the persisted event only carries file references so SSE/event JSON never includes binary payloads. */
export function normalizeUserContent(workspaceId: string, blocks: any[], modelKey: string): UserContentBlock[] {
  if (!Array.isArray(blocks) || !blocks.length) throw inlineErr('user.message.content 必须是非空内容块数组。');
  type PendingImage = { action: 'new'; bytes: Buffer; declared: string; filename: string }
    | { action: 'file'; row: AttachmentRow };
  type Item = { type: 'text'; text: string } | { type: 'image'; pending: PendingImage };
  const items: Item[] = []; let count = 0; let totalBytes = 0;
  for (const b of blocks) {
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw inlineErr('content 块格式无效。');
    if (b.type === 'text') {
      if (typeof b.text !== 'string' || !b.text.trim()) throw inlineErr('text 块必须包含非空文本。');
      items.push({ type: 'text', text: b.text }); continue;
    }
    if (b.type !== 'image') throw inlineErr('暂仅支持 text 与 image 内容块；不支持 ' + String(b.type || '未知') + '。音频、视频和文档输入尚未实现。', 'unsupported_content_block');
    const src = b.source;
    if (!src || typeof src !== 'object' || Array.isArray(src)) throw invalid('image 块缺少 source。', 'invalid_image_source');
    count++;
    if (count > MAX_IMAGES_PER_MESSAGE) throw invalid('单条消息最多包含 ' + MAX_IMAGES_PER_MESSAGE + ' 张图片。', 'too_many_images');
    if (src.type === 'base64') {
      const declared = String(src.media_type || '');
      if (!(IMAGE_MIME_TYPES as readonly string[]).includes(declared)) throw invalid('不支持的图片 media_type：仅支持 PNG、JPEG、WebP、GIF。', 'unsupported_image_type');
      const bytes = decodeStrictBase64(src.data);
      const detected = inspectImage(bytes);
      if (detected.mime !== declared) throw invalid('声明的 media_type 与实际图片格式不一致。', 'image_mime_mismatch');
      totalBytes += bytes.length;
      if (totalBytes > MAX_TOTAL_IMAGE_BYTES) throw invalid('单轮图片总大小不能超过 32 MiB。', 'images_total_too_large');
      items.push({ type: 'image', pending: { action: 'new', bytes, declared, filename: typeof src.filename === 'string' ? src.filename : 'image.' + extForMime(detected.mime) } });
    } else if (src.type === 'file') {
      if (typeof src.file_id !== 'string' || !src.file_id) throw invalid('file source 缺少 file_id。', 'invalid_image_source');
      const row = getAttachment(workspaceId, src.file_id);
      if (!row) throw new AppError(404, '图片附件不存在或无权访问。', { type: 'not_found_error', code: 'attachment_not_found' });
      totalBytes += row.size_bytes;
      if (totalBytes > MAX_TOTAL_IMAGE_BYTES) throw invalid('单轮图片总大小不能超过 32 MiB。', 'images_total_too_large');
      items.push({ type: 'image', pending: { action: 'file', row } });
    } else throw invalid('本轮暂不支持 image.source.type=' + String(src.type || '未知') + '；请上传图片文件或使用 base64（不支持远程 URL）。', 'unsupported_image_source');
  }
  if (count) {
    const model = getModelInfo(modelKey);
    if (!model) throw new AppError(400, '未找到当前会话模型，无法发送图片。', { type: 'invalid_request_error', code: 'model_not_found' });
    const withMimes = items.filter((x): x is { type: 'image'; pending: PendingImage } => x.type === 'image').map(x => x.pending.action === 'new' ? x.pending.declared as ImageMime : x.pending.row.mime_type);
    for (const m of withMimes) if (!supportsImage(model, m)) throw new AppError(400, '当前模型不支持该图片类型（' + m + '）。请切换到支持图片输入/工具的视觉模型，或改用 PNG/JPEG。', { type: 'invalid_request_error', code: 'model_does_not_support_image' });
  }
  const out: UserContentBlock[] = [];
  for (const it of items) {
    if (it.type === 'text') { out.push(it); continue; }
    if (it.pending.action === 'file') { const r = it.pending.row; out.push({ type: 'image', source: { type: 'file', file_id: r.id }, media_type: r.mime_type, filename: r.filename, width: r.width, height: r.height, size_bytes: r.size_bytes }); }
    else { const r = createAttachment(workspaceId, it.pending.filename, it.pending.bytes); out.push({ type: 'image', source: { type: 'file', file_id: r.id }, media_type: r.mime_type, filename: r.filename, width: r.width, height: r.height, size_bytes: r.size_bytes }); }
  }
  return out;
}
function inlineErr(message: string, code = 'invalid_content'): AppError { return new AppError(400, message, { type: 'invalid_request_error', code }); }

export function userBlocksText(blocks: any): string {
  if (typeof blocks === 'string') return blocks;
  if (!Array.isArray(blocks)) return '';
  return blocks.map((b: any) => b?.type === 'text' ? String(b.text || '') : b?.type === 'image' ? '[图片附件]' : '').join('\n').trim();
}

export function attachmentManifestForHistory(workspaceId: string, partsRows: Array<{ id: number; content_parts: string }>): Array<{ file_id: string; filename: string; mime_type: string; size_bytes: number; path: string }> {
  const seen = new Set<string>(); const manifest: Array<{ file_id: string; filename: string; mime_type: string; size_bytes: number; path: string }> = [];
  for (const r of partsRows) {
    let parts: any; try { parts = JSON.parse(r.content_parts); } catch { continue; }
    for (const b of Array.isArray(parts) ? parts : []) if (b?.type === 'image' && b.source?.type === 'file') {
      const id = String(b.source.file_id); if (seen.has(id)) continue; seen.add(id);
      const row = getAttachment(workspaceId, id); if (!row) continue;
      manifest.push({ file_id: row.id, filename: row.filename, mime_type: row.mime_type, size_bytes: row.size_bytes, path: '/data/.yangcloud/attachments/' + row.id + '/' + row.filename });
    }
  }
  return manifest;
}

function ensureDirNoSymlink(dir: string): void {
  try { const st = fs.lstatSync(dir); if (!st.isDirectory() || st.isSymbolicLink()) fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
}
/** Host-side turn preparation: copy each referenced original image into the session workspace mirror,
 * under an ID-scoped directory, so the synced Docker sandbox can Read / inspect it at /data/.yangcloud/attachments/... */
export function materializeAttachments(workspaceId: string, hostWorkspaceDir: string, partsRows: Array<{ id: number; content_parts: string }>): Array<{ file_id: string; filename: string; mime_type: string; size_bytes: number; path: string }> {
  const base = path.join(hostWorkspaceDir, '.yangcloud'); const attachments = path.join(base, 'attachments');
  const manifest: Array<{ file_id: string; filename: string; mime_type: string; size_bytes: number; path: string }> = []; const seen = new Set<string>();
  for (const r of partsRows) {
    let parts: any; try { parts = JSON.parse(r.content_parts); } catch { continue; }
    for (const b of Array.isArray(parts) ? parts : []) {
      if (b?.type !== 'image' || b.source?.type !== 'file') continue;
      const id = String(b.source.file_id); if (seen.has(id)) continue; seen.add(id);
      const row = getAttachment(workspaceId, id); if (!row) continue;
      const bytes = attachmentBytes(row);
      if (crypto.createHash('sha256').update(bytes).digest('hex') !== row.sha256) throw new AppError(500, '图片附件完整性校验失败（' + row.id + '）。', { type: 'internal_error', code: 'attachment_corrupt' });
      const idDir = path.join(attachments, row.id);
      ensureDirNoSymlink(base); ensureDirNoSymlink(attachments); ensureDirNoSymlink(idDir);
      const file = path.join(idDir, row.filename);
      try { const st = fs.lstatSync(file); if (st.isSymbolicLink() || st.isDirectory()) fs.rmSync(file, { recursive: true, force: true }); } catch {}
      fs.writeFileSync(file, bytes, { mode: 0o644 });
      manifest.push({ file_id: row.id, filename: row.filename, mime_type: row.mime_type, size_bytes: row.size_bytes, path: '/data/.yangcloud/attachments/' + row.id + '/' + row.filename });
    }
  }
  return manifest;
}

// v4.15.0: uploaded originals are durable only while a user.message references them. The composer
// can explicitly release a removed preview; an old unreferenced upload is reclaimed by the janitor.
export const ATTACHMENT_ORPHAN_TTL_DEFAULT_MS = 7 * 24 * 60 * 60_000;
export const ATTACHMENT_ORPHAN_TTL_MIN_MS = 1000;
export const ATTACHMENT_ORPHAN_TTL_MAX_MS = 90 * 24 * 60 * 60_000;
export const ATTACHMENT_SWEEP_DEFAULT_MS = 60 * 60_000;
export const ATTACHMENT_SWEEP_MIN_MS = 250;
export const ATTACHMENT_SWEEP_MAX_MS = 24 * 60 * 60_000;

/** 0 disables orphan reclamation; positive values are clamped to one second…ninety days. */
export function attachmentOrphanTtlMs(): number {
  const raw = process.env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS;
  if (raw === undefined || raw.trim() === '') return ATTACHMENT_ORPHAN_TTL_DEFAULT_MS;
  const n = Number(raw); if (!Number.isFinite(n) || n < 0) return ATTACHMENT_ORPHAN_TTL_DEFAULT_MS;
  if (n === 0) return 0;
  return Math.max(ATTACHMENT_ORPHAN_TTL_MIN_MS, Math.min(ATTACHMENT_ORPHAN_TTL_MAX_MS, Math.floor(n)));
}
export function attachmentSweepIntervalMs(): number {
  const raw = process.env.YANGCLOUD_ATTACHMENT_SWEEP_MS;
  if (raw === undefined || raw.trim() === '') return ATTACHMENT_SWEEP_DEFAULT_MS;
  const n = Number(raw); if (!Number.isFinite(n) || n <= 0) return ATTACHMENT_SWEEP_DEFAULT_MS;
  return Math.max(ATTACHMENT_SWEEP_MIN_MS, Math.min(ATTACHMENT_SWEEP_MAX_MS, Math.floor(n)));
}

function referencedAttachmentIds(blocks: unknown): string[] {
  if (!Array.isArray(blocks)) return [];
  const ids: string[] = [];
  for (const b of blocks) if (b?.type === 'image' && b?.source?.type === 'file' && typeof b.source.file_id === 'string' && b.source.file_id) ids.push(b.source.file_id);
  return ids;
}

function parsedBlocksReferenceAttachment(raw: string | null | undefined, id: string): boolean {
  if (!raw) return false;
  try { return referencedAttachmentIds(JSON.parse(raw)).includes(id); } catch { return false; }
}

export type AttachmentReferenceSession = { session_id: string; title: string; state: 'active' | 'archived' | 'deleted' };

/** Read-only map of durable image references, deduplicated by session. The same rules as
 * attachmentIsReferenced apply: only parsed image/file blocks count, never plain text or a malformed payload. */
export function attachmentReferenceIndex(workspaceId: string): Map<string, AttachmentReferenceSession[]> {
  const sessions = all<{ id: string; title: string; archived_at: string | null; deleted_at: string | null }>(
    'SELECT id, title, archived_at, deleted_at FROM sessions WHERE workspace_id = ? ORDER BY updated_at DESC, rowid DESC', workspaceId);
  const bySession = new Map(sessions.map(s => [s.id, s]));
  const found = new Map<string, Map<string, AttachmentReferenceSession>>();
  const note = (sessionId: string, ids: string[]) => {
    const session = bySession.get(sessionId); if (!session) return;
    const reference: AttachmentReferenceSession = { session_id: session.id, title: session.title || '未命名会话', state: session.deleted_at ? 'deleted' : session.archived_at ? 'archived' : 'active' };
    for (const id of ids) { let refs = found.get(id); if (!refs) { refs = new Map(); found.set(id, refs); } refs.set(session.id, reference); }
  };
  for (const m of all<{ session_id: string; content_parts: string | null }>(
    'SELECT cm.session_id AS session_id, cm.content_parts AS content_parts FROM chat_messages cm JOIN sessions s ON s.id = cm.session_id WHERE s.workspace_id = ? AND cm.content_parts LIKE ?', workspaceId, '%file_id%')) {
    try { note(m.session_id, referencedAttachmentIds(JSON.parse(m.content_parts || 'null'))); } catch { /* malformed history does not prove a reference */ }
  }
  for (const ev of all<{ session_id: string; payload: string }>(
    "SELECT e.session_id AS session_id, e.payload AS payload FROM events e JOIN sessions s ON s.id = e.session_id WHERE s.workspace_id = ? AND e.type = 'user.message' AND e.payload LIKE ?", workspaceId, '%file_id%')) {
    try { const payload = JSON.parse(ev.payload); note(ev.session_id, referencedAttachmentIds(payload?.content)); } catch { /* same fail-closed display rule as delete protection */ }
  }
  const rank = { active: 0, archived: 1, deleted: 2 } as const;
  return new Map([...found].map(([id, refs]) => [id, [...refs.values()].sort((a, b) => rank[a.state] - rank[b.state])]));
}

/** True only for durable user.message image references in this workspace. A filename or text that
 * happens to contain the file id is not a reference; archived and soft-deleted sessions still retain theirs. */
export function attachmentIsReferenced(workspaceId: string, id: string): boolean {
  const prefilter = '%"file_id":"' + id + '"%';
  const messages = all<{ content_parts: string | null }>(
    'SELECT cm.content_parts AS content_parts FROM chat_messages cm JOIN sessions s ON s.id = cm.session_id WHERE s.workspace_id = ? AND cm.content_parts LIKE ?', workspaceId, prefilter);
  for (const m of messages) if (parsedBlocksReferenceAttachment(m.content_parts, id)) return true;
  const events = all<{ payload: string }>(
    "SELECT e.payload AS payload FROM events e JOIN sessions s ON s.id = e.session_id WHERE s.workspace_id = ? AND e.type = 'user.message' AND e.payload LIKE ?", workspaceId, prefilter);
  for (const ev of events) {
    try {
      const payload = JSON.parse(ev.payload);
      if (Array.isArray(payload?.content) && parsedBlocksReferenceAttachment(JSON.stringify(payload.content), id)) return true;
    } catch { /* malformed historical payload cannot prove a reference */ }
  }
  return false;
}

function removeAttachmentRow(row: AttachmentRow): boolean {
  const deleted = run('DELETE FROM attachments WHERE id = ? AND workspace_id = ?', row.id, row.workspace_id).changes === 1;
  if (!deleted) return false;
  const file = path.join(ATTACHMENTS_DIR, row.workspace_id, row.id + '.bin');
  try { fs.unlinkSync(file); }
  catch (e: any) { if (e?.code !== 'ENOENT') console.warn('[attachments] metadata removed but blob unlink failed for ' + row.workspace_id + '/' + row.id + ': ' + String(e?.message || e)); }
  return true;
}

/** Explicitly discard one workspace upload. Referenced originals are immutable history; unknown and
 * foreign-workspace ids are indistinguishable. Filesystem cleanup follows the committed row deletion,
 * so a crash can leave at most an unindexed blob, never a dangling referenced attachment. */
export function deleteAttachment(workspaceId: string, id: string): 'deleted' | 'not_found' | 'referenced' {
  const row = getAttachment(workspaceId, id);
  if (!row) return 'not_found';
  if (attachmentIsReferenced(workspaceId, id)) return 'referenced';
  return removeAttachmentRow(row) ? 'deleted' : 'not_found';
}

/** Delete only unreferenced uploads older than the TTL. Synchronous by design: no turn can attach a
 * candidate between the reference check and row deletion in this single-threaded process. */
export function sweepOrphanAttachments(nowMs = Date.now()): { candidates: number; deleted: number; referenced: number; failed: number } {
  const ttl = attachmentOrphanTtlMs();
  const summary = { candidates: 0, deleted: 0, referenced: 0, failed: 0 };
  if (ttl === 0) return summary;
  const cutoff = new Date(nowMs - ttl).toISOString();
  const rows = all<AttachmentRow>('SELECT id, workspace_id, filename, mime_type, size_bytes, width, height, sha256, created_at FROM attachments WHERE created_at < ? ORDER BY created_at ASC, id ASC', cutoff);
  summary.candidates = rows.length;
  for (const row of rows) {
    try {
      if (attachmentIsReferenced(row.workspace_id, row.id)) { summary.referenced++; continue; }
      const deleted = removeAttachmentRow(row);
      if (deleted) summary.deleted++; else summary.failed++;
    } catch (e: any) {
      summary.failed++;
      console.warn('[attachments] orphan sweep failed for ' + row.workspace_id + '/' + row.id + ': ' + String(e?.message || e));
    }
  }
  return summary;
}
