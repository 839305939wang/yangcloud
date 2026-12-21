import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { get } from '../../db.ts';
import { listSessionFiles, readSandboxFile, writeSandboxFile, deleteSandboxFile, resolveWorkspacePath } from '../../sandbox.ts';
import { err, B, qs, consolePaging, pageInfo, searchTerm } from '../../http.ts';
import { findSession } from '../../services/session-service.ts';
import { hasActiveTerminal } from '../../terminal-service.ts';
import { isWorkspaceDownloadWithinLimit, workspaceDownloadContentDisposition, WORKSPACE_DOWNLOAD_MAX_BYTES } from '../../workspace-download.ts';

/** The Files console reads/writes the host mirror, which is only published at a turn/terminal boundary. */
function assertWorkspaceMirrorIdle(sessionId: string): void {
  if (hasActiveTerminal(sessionId)) throw err(409, '控制台终端占用此沙箱；工作区会在终端关闭后同步到文件视图。请先关闭终端。', 'conflict_error', 'terminal_active');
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
router.get('/files/read', (req, res) => {
  const sid = qs(req, 'session_id'); const fp = qs(req, 'path'); if (!sid || !fp) throw err(400, '缺少 session_id 或 path。'); findSession(sid); assertWorkspaceMirrorIdle(sid);
  const r = readSandboxFile(sid, fp); res.json({ ...r, session_id: sid });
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
  const b = B(req); if (!b.session_id || !b.path) throw err(400, '缺少 session_id 或 path。'); findSession(b.session_id); assertWorkspaceMirrorIdle(b.session_id);
  const r = writeSandboxFile(b.session_id, b.path, String(b.content ?? '')); res.json({ ...r, session_id: b.session_id });
});
router.post('/files/delete', (req, res) => {
  const b = B(req); if (!b.session_id || !b.path) throw err(400, '缺少 session_id 或 path。'); findSession(b.session_id); assertWorkspaceMirrorIdle(b.session_id); deleteSandboxFile(b.session_id, b.path); res.json({ deleted: true, path: b.path });
});
}
