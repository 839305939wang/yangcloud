import express from 'express';
import path from 'node:path';
import { get } from '../../db.ts';
import { listSessionFiles, readSandboxFile, writeSandboxFile, deleteSandboxFile } from '../../sandbox.ts';
import { err, B, qs, consolePaging, pageInfo, searchTerm } from '../../http.ts';
import { findSession } from '../../services/session-service.ts';
import { hasActiveTerminal } from '../../terminal-service.ts';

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
router.post('/files/write', (req, res) => {
  const b = B(req); if (!b.session_id || !b.path) throw err(400, '缺少 session_id 或 path。'); findSession(b.session_id); assertWorkspaceMirrorIdle(b.session_id);
  const r = writeSandboxFile(b.session_id, b.path, String(b.content ?? '')); res.json({ ...r, session_id: b.session_id });
});
router.post('/files/delete', (req, res) => {
  const b = B(req); if (!b.session_id || !b.path) throw err(400, '缺少 session_id 或 path。'); findSession(b.session_id); assertWorkspaceMirrorIdle(b.session_id); deleteSandboxFile(b.session_id, b.path); res.json({ deleted: true, path: b.path });
});
}
