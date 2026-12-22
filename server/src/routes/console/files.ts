import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { get } from '../../db.ts';
import { listSessionFiles, readSandboxFile, resolveWorkspacePath } from '../../sandbox.ts';
import { deleteWorkspaceFile, writeWorkspaceFile } from '../../workspace-file-edit.ts';
import { err, B, qs, consolePaging, pageInfo, searchTerm } from '../../http.ts';
import { findSession } from '../../services/session-service.ts';
import { hasActiveTerminal } from '../../terminal-service.ts';
import { isWorkspaceDownloadWithinLimit, workspaceDownloadContentDisposition, WORKSPACE_DOWNLOAD_MAX_BYTES } from '../../workspace-download.ts';
import { WORKSPACE_UPLOAD_MAX_BYTES, isWorkspaceUploadWithinLimit, uploadWorkspaceFile } from '../../workspace-upload.ts';
import { moveWorkspaceFile } from '../../workspace-move.ts';
import { FILE_HISTORY_MAX_BYTES, FILE_HISTORY_MAX_ENTRIES, FILE_HISTORY_MAX_FILE_BYTES, countWorkspaceFileHistory, listWorkspaceFileHistory, deleteWorkspaceFileHistory, clearWorkspaceFileHistory, readWorkspaceFileHistory, readWorkspaceFileHistoryPreview } from '../../workspace-file-history.ts';
import { restoreWorkspaceFileHistory } from '../../workspace-file-recovery.ts';
import { createWorkspaceArchive, scanWorkspaceArchive, workspaceArchiveContentDisposition, WORKSPACE_ARCHIVE_MAX_ENTRIES, WORKSPACE_ARCHIVE_MAX_TOTAL_BYTES } from '../../workspace-archive.ts';
import { searchWorkspaceContents } from '../../workspace-content-search.ts';

/** The Files console reads/writes the host mirror, which is only published at a turn/terminal boundary. */
function assertWorkspaceMirrorIdle(sessionId: string): void {
  if (hasActiveTerminal(sessionId)) throw err(409, '控制台终端占用此沙箱；工作区会在终端关闭后同步到文件视图。请先关闭终端。', 'conflict_error', 'terminal_active');
}

const rawUpload = express.raw({ type: 'application/octet-stream', limit: WORKSPACE_UPLOAD_MAX_BYTES });
function rejectOversizeUpload(next: express.NextFunction): void { next(err(413, '文件超过控制台单文件上传上限（32 MiB），未写入工作区。', 'invalid_request_error', 'file_too_large')); }
function checkDeclaredUploadSize(req: express.Request, _res: express.Response, next: express.NextFunction): void {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > WORKSPACE_UPLOAD_MAX_BYTES) return rejectOversizeUpload(next);
  next();
}
function parseRawUpload(req: express.Request, res: express.Response, next: express.NextFunction): void {
  rawUpload(req, res, (cause: any) => { if (cause?.type === 'entity.too.large') { rejectOversizeUpload(next); return; } next(cause); });
}

function validateUploadRequest(req: express.Request, _res: express.Response, next: express.NextFunction): void {
  // Check ownership and destination availability before buffering up to 32 MiB of request bytes.
  const sid = qs(req, 'session_id'); const fp = qs(req, 'path');
  if (!sid || !fp) throw err(400, '缺少 session_id 或 path。');
  if (fp.includes('\0')) throw err(400, '文件路径不能包含空字符。', 'invalid_request_error', 'invalid_path');
  findSession(sid); assertWorkspaceMirrorIdle(sid);
  const overwriteRaw = qs(req, 'overwrite');
  next();
}

export function registerFileRoutes(router: express.Router): void {
// Files are read from the persisted per-session workspace directory; the same root is bind-mounted at /workspace inside the sandbox.
router.get('/files', (req, res) => {
  const sid = qs(req, 'session_id'); if (!sid) throw err(400, '缺少 session_id。');
  const s = findSession(sid); assertWorkspaceMirrorIdle(s.id); let files;
  try { files = listSessionFiles(sid); } catch (e: any) { throw err(500, '读取工作区文件失败：' + e.message, 'api_error'); }
  const p = consolePaging(req, 20, 100); const q = searchTerm(req).toLowerCase();
  const matched = files.filter(f => !q || f.path.toLowerCase().includes(q));
  res.json({ data: matched.slice(p.offset, p.offset + p.limit).map(f => ({ ...f, session_title: s.title || '' })), pagination: pageInfo(matched.length, p.page, p.pageSize) });
});
router.get('/files/search', (req, res) => {
  const sid = qs(req, 'session_id'); if (!sid) throw err(400, '缺少 session_id。'); const s = findSession(sid); assertWorkspaceMirrorIdle(s.id);
  const p = consolePaging(req, 10, 30); const scanned = searchWorkspaceContents(s.id, req.query.q);
  res.json({ data: scanned.data.slice(p.offset, p.offset + p.limit), pagination: pageInfo(scanned.total, p.page, p.pageSize), query: String(req.query.q).trim().normalize('NFKC'), total: scanned.total, scan: scanned.scan });
});
router.get('/files/history', (req, res) => {
  const sid = qs(req, 'session_id'); if (!sid) throw err(400, '缺少 session_id。'); findSession(sid);
  const p = consolePaging(req, 20, 100); const total = countWorkspaceFileHistory(sid);
  res.json({ data: listWorkspaceFileHistory(sid, p.offset, p.limit), pagination: pageInfo(total, p.page, p.pageSize), retention: { max_entries: FILE_HISTORY_MAX_ENTRIES, max_bytes: FILE_HISTORY_MAX_BYTES, max_file_bytes: FILE_HISTORY_MAX_FILE_BYTES } });
});
// Inspecting a stored snapshot is safe while the live workspace is busy and never calls the restore path.
router.get('/files/history/:history_id/preview', (req, res) => {
  const sid = qs(req, 'session_id'); if (!sid) throw err(400, '缺少 session_id。'); findSession(sid);
  res.json(readWorkspaceFileHistoryPreview(sid, req.params.history_id));
});
router.get('/files/history/:history_id/download', (req, res) => {
  const sid = qs(req, 'session_id'); if (!sid) throw err(400, '缺少 session_id。'); findSession(sid);
  // Verify the complete stored snapshot before sending any download headers or bytes.
  const { entry, content } = readWorkspaceFileHistory(sid, req.params.history_id);
  res.status(200);
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Length', String(content.length));
  res.setHeader('Content-Disposition', workspaceDownloadContentDisposition(entry.path));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-YangCloud-History-Id', entry.id);
  res.setHeader('X-YangCloud-History-Sha256', entry.sha256);
  res.end(content);
});
router.post('/files/history/restore', (req, res) => {
  const b = B(req); if (typeof b.session_id !== 'string' || !b.session_id || typeof b.history_id !== 'string' || !b.history_id) throw err(400, '缺少 session_id 或 history_id。');
  findSession(b.session_id); assertWorkspaceMirrorIdle(b.session_id);
  const r = restoreWorkspaceFileHistory(b.session_id, b.history_id); res.json({ ...r, session_id: b.session_id });
});
router.delete('/files/history/:history_id', (req, res) => {
  const sid = qs(req, 'session_id'); if (!sid) throw err(400, '缺少 session_id。'); findSession(sid);
  const r = deleteWorkspaceFileHistory(sid, req.params.history_id); res.json({ deleted: true, ...r, session_id: sid });
});
router.delete('/files/history', (req, res) => {
  const sid = qs(req, 'session_id'); if (!sid) throw err(400, '缺少 session_id。'); findSession(sid);
  const r = clearWorkspaceFileHistory(sid); res.json({ ...r, session_id: sid });
});
router.get('/files/read', (req, res) => {
  const sid = qs(req, 'session_id'); const fp = qs(req, 'path'); if (!sid || !fp) throw err(400, '缺少 session_id 或 path。'); findSession(sid); assertWorkspaceMirrorIdle(sid);
  const r = readSandboxFile(sid, fp); res.json({ ...r, session_id: sid });
});
router.get('/files/archive', async (req, res) => {
  const sid = qs(req, 'session_id'); if (!sid) throw err(400, '缺少 session_id。');
  const session = findSession(sid); assertWorkspaceMirrorIdle(sid);
  // Scan and enforce the complete archive budget before committing to an HTTP 200 or writing ZIP bytes.
  const plan = scanWorkspaceArchive(sid);
  res.status(200);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', workspaceArchiveContentDisposition(sid, session.title));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-YangCloud-Archive-Files', String(plan.fileCount));
  res.setHeader('X-YangCloud-Archive-Directories', String(plan.directoryCount));
  res.setHeader('X-YangCloud-Archive-Bytes', String(plan.totalBytes));
  res.setHeader('X-YangCloud-Archive-Max-Entries', String(WORKSPACE_ARCHIVE_MAX_ENTRIES));
  res.setHeader('X-YangCloud-Archive-Max-Bytes', String(WORKSPACE_ARCHIVE_MAX_TOTAL_BYTES));
  const archive = createWorkspaceArchive(sid, plan);
  const completed = pipeline(archive.stream, res);
  archive.start();
  try { await completed; }
  catch (cause) { if (!res.headersSent) throw err(500, '生成工作区 ZIP 归档失败，本次没有生成归档。', 'api_error', 'workspace_archive_unreadable'); res.destroy(); }
});
router.get('/files/download', async (req, res) => {
  const sid = qs(req, 'session_id'); const fp = qs(req, 'path');
  if (!sid || !fp) throw err(400, '缺少 session_id 或 path。');
  if (fp.includes('\0')) throw err(400, '文件路径不能包含空字符。', 'invalid_request_error', 'invalid_path');
  findSession(sid); assertWorkspaceMirrorIdle(sid);
  // Resolve inside this session's workspace; any symlink anywhere in the path is refused by this helper.
  const file = resolveWorkspacePath(sid, fp, true);
  const stat = await fs.promises.stat(file.abs);
  if (!stat.isFile()) throw err(400, '只能下载普通文件，不能下载目录或其他特殊文件。', 'invalid_request_error', 'not_a_file');
  if (!isWorkspaceDownloadWithinLimit(stat.size)) throw err(413, '文件超过控制台单文件下载上限（32 MiB），本次未传输文件。', 'invalid_request_error', 'file_too_large');
  res.status(200);
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Content-Disposition', workspaceDownloadContentDisposition(file.rel));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-YangCloud-Download-Max-Bytes', String(WORKSPACE_DOWNLOAD_MAX_BYTES));
  try { await pipeline(fs.createReadStream(file.abs), res); }
  catch (cause) { if (!res.headersSent) throw err(500, '读取工作区文件失败。', 'api_error'); res.destroy(); }
});
router.post('/files/write', (req, res) => {
  const b = B(req); if (!b.session_id || !b.path) throw err(400, '缺少 session_id 或 path。');
  if (typeof b.session_id !== 'string' || typeof b.path !== 'string') throw err(400, 'session_id 和 path 必须是字符串。', 'invalid_request_error', 'invalid_path');
  if (b.create_only !== undefined && typeof b.create_only !== 'boolean') throw err(400, 'create_only 只能为 true 或 false。', 'invalid_request_error', 'invalid_create_only');
  findSession(b.session_id); assertWorkspaceMirrorIdle(b.session_id);
  // Omitted guards preserve the original unconditional API. The editor always supplies a guard.
  const r = writeWorkspaceFile(b.session_id, b.path, String(b.content ?? ''), { createOnly: b.create_only === true, expectedRevision: b.expected_revision });
  res.json({ ...r, session_id: b.session_id });
});
router.put('/files/upload', validateUploadRequest, checkDeclaredUploadSize, parseRawUpload, (req, res) => {
  const sid = qs(req, 'session_id'); const fp = qs(req, 'path');
  if (!sid || !fp) throw err(400, '缺少 session_id 或 path。');
  if (fp.includes('\0')) throw err(400, '文件路径不能包含空字符。', 'invalid_request_error', 'invalid_path');
  findSession(sid); assertWorkspaceMirrorIdle(sid);
  const contentType = String(req.headers['content-type'] || '').split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/octet-stream') throw err(415, '上传文件必须使用 Content-Type: application/octet-stream。', 'invalid_request_error', 'unsupported_media_type');
  const overwriteRaw = qs(req, 'overwrite');
  if (overwriteRaw !== undefined && overwriteRaw !== 'true' && overwriteRaw !== 'false') throw err(400, 'overwrite 只能为 true 或 false。', 'invalid_request_error', 'invalid_overwrite');
  const body: unknown = req.body;
  if (body !== undefined && !Buffer.isBuffer(body)) throw err(400, '上传正文必须是原始字节。', 'invalid_request_error', 'invalid_upload_body');
  const bytes = body === undefined ? Buffer.alloc(0) : body;
  if (!isWorkspaceUploadWithinLimit(bytes.length)) throw err(413, '文件超过控制台单文件上传上限（32 MiB），未写入工作区。', 'invalid_request_error', 'file_too_large');
  const r = uploadWorkspaceFile(sid, fp, bytes, { overwrite: overwriteRaw === 'true' });
  res.json({ ...r, session_id: sid });
});
router.post('/files/move', (req, res) => {
  const b = B(req); if (!b.session_id || !b.from || !b.to) throw err(400, '缺少 session_id、from 或 to。');
  if (typeof b.from !== 'string' || typeof b.to !== 'string') throw err(400, 'from 和 to 必须是文件路径字符串。');
  if (b.overwrite !== undefined && typeof b.overwrite !== 'boolean') throw err(400, 'overwrite 只能为 true 或 false。', 'invalid_request_error', 'invalid_overwrite');
  findSession(b.session_id); assertWorkspaceMirrorIdle(b.session_id);
  const r = moveWorkspaceFile(b.session_id, b.from, b.to, { overwrite: b.overwrite === true });
  res.json({ ...r, session_id: b.session_id });
});
router.post('/files/delete', (req, res) => {
  const b = B(req); if (!b.session_id || !b.path) throw err(400, '缺少 session_id 或 path。');
  if (typeof b.session_id !== 'string' || typeof b.path !== 'string') throw err(400, 'session_id 和 path 必须是字符串。', 'invalid_request_error', 'invalid_path');
  findSession(b.session_id); assertWorkspaceMirrorIdle(b.session_id);
  deleteWorkspaceFile(b.session_id, b.path, b.expected_revision); res.json({ deleted: true, path: b.path });
});
}
