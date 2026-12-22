import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AppError, now, rid } from './util.ts';
import { DATA_DIR, all, get, run } from './db.ts';

/** These are bounded recovery copies for console-visible files, not a backup system. */
export const FILE_HISTORY_MAX_FILE_BYTES = 32 * 1024 * 1024;
function envInt(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name]; if (!raw) return fallback;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= min && value <= max ? value : fallback;
}
export const FILE_HISTORY_MAX_ENTRIES = envInt('YANGCLOUD_FILE_HISTORY_MAX_ENTRIES', 20, 1, 100);
export const FILE_HISTORY_MAX_BYTES = envInt('YANGCLOUD_FILE_HISTORY_MAX_BYTES', 64 * 1024 * 1024, 1024, 1024 * 1024 * 1024);
const HISTORY_DIR = path.join(DATA_DIR, 'file-history');
const HISTORY_ID_RE = /^wfh_[0-9a-f]{16}$/;
const SKIPPED_DIRS = new Set(['.git', 'node_modules', '.next', '__pycache__', '.venv', 'venv', '.cache']);

export type WorkspaceFileHistoryReason = 'write' | 'delete' | 'upload' | 'move' | 'sync';
export type WorkspaceFileHistoryEntry = { id: string; session_id: string; path: string; size: number; sha256: string; reason: WorkspaceFileHistoryReason; created_at: string; mode: number };

function digest(content: Uint8Array): string { return crypto.createHash('sha256').update(content).digest('hex'); }
function historyError(): AppError { return new AppError(500, '未能保留修改前的恢复副本，本次操作没有执行。请检查服务器磁盘空间后重试。', { type: 'api_error', code: 'file_history_unavailable' }); }
function historyFile(sessionId: string, id: string): string { return path.join(HISTORY_DIR, sessionId, id + '.bin'); }

/** Remove entries outside the per-session count/byte budgets. The newest entry is always retained. */
function pruneHistory(sessionId: string): void {
  const rows = all<{ id: string; size: number }>("SELECT id,size FROM workspace_file_history WHERE session_id=? ORDER BY created_at DESC, rowid DESC", sessionId);
  let kept = 0; let bytes = 0; const remove: string[] = [];
  for (const row of rows) {
    const fits = kept < FILE_HISTORY_MAX_ENTRIES && (kept === 0 || bytes + row.size <= FILE_HISTORY_MAX_BYTES);
    if (fits) { kept++; bytes += row.size; } else remove.push(row.id);
  }
  for (const id of remove) {
    run('DELETE FROM workspace_file_history WHERE id=? AND session_id=?', id, sessionId);
    try { fs.unlinkSync(historyFile(sessionId, id)); } catch (cause: any) { if (cause?.code !== 'ENOENT') console.error('file history prune failed', cause?.code || cause); }
  }
}

/** Store the old bytes before a destructive change. Refuse the change when small recovery storage cannot be written. */
export function captureWorkspaceFileHistory(sessionId: string, relPath: string, content: string | Uint8Array, reason: WorkspaceFileHistoryReason, mode = 0o666): WorkspaceFileHistoryEntry | null {
  const bytes = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content.buffer, content.byteOffset, content.byteLength);
  if (bytes.byteLength > FILE_HISTORY_MAX_FILE_BYTES) return null;
  const session = get<{ workspace_id: string }>('SELECT workspace_id FROM sessions WHERE id=?', sessionId);
  if (!session) throw new AppError(404, '会话不存在。', { code: 'session_not_found' });
  const id = rid('wfh', 8); const dir = path.join(HISTORY_DIR, sessionId); const target = historyFile(sessionId, id); const temporary = target + '.tmp';
  const sha256 = digest(bytes); const createdAt = now(); const storedMode = mode & 0o777;
  let stored = false;
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 });
    fs.renameSync(temporary, target);
    run('INSERT INTO workspace_file_history (id,workspace_id,session_id,path,size,sha256,reason,created_at,mode) VALUES (?,?,?,?,?,?,?,?,?)', id, session.workspace_id, sessionId, relPath, bytes.byteLength, sha256, reason, createdAt, storedMode);
    stored = true;
  } catch (cause) {
    try { fs.unlinkSync(temporary); } catch { /* may not have been created */ }
    try { fs.unlinkSync(target); } catch { /* may not have been created */ }
    if (stored) throw cause;
    throw historyError();
  }
  try { pruneHistory(sessionId); } catch (cause) { console.error('file history prune failed', cause); }
  return { id, session_id: sessionId, path: relPath, size: bytes.byteLength, sha256, reason, created_at: createdAt, mode: storedMode };
}

/** Take an old-bytes snapshot directly from a published workspace path. Missing/non-regular files have nothing to preserve. */
export function captureExistingWorkspaceFile(sessionId: string, abs: string, relPath: string, reason: WorkspaceFileHistoryReason): WorkspaceFileHistoryEntry | null {
  let stat: fs.Stats;
  try { stat = fs.lstatSync(abs); } catch (cause: any) { if (cause?.code === 'ENOENT') return null; throw cause; }
  if (!stat.isFile() || stat.size > FILE_HISTORY_MAX_FILE_BYTES) return null;
  let content: Buffer;
  try { content = fs.readFileSync(abs); } catch (cause: any) { if (cause?.code === 'ENOENT') return null; throw cause; }
  return captureWorkspaceFileHistory(sessionId, relPath, content, reason, stat.mode & 0o777);
}

/** Snapshot changed/deleted old files just before a sandbox-to-host publish replaces the host mirror. */
export function captureWorkspaceChangesBeforeSync(sessionId: string, oldDir: string, newDir: string): number {
  const skippedFile = (name: string): boolean => name === '.DS_Store' || (name.startsWith('.yangcloud-upload-') && name.endsWith('.tmp'));
  const files: string[] = [];
  const walk = (absDir: string, relDir: string): void => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(absDir, { withFileTypes: true }); } catch (cause: any) { if (cause?.code === 'ENOENT') return; throw cause; }
    for (const entry of entries) {
      const rel = relDir ? relDir + '/' + entry.name : entry.name;
      if (entry.isDirectory()) { if (!SKIPPED_DIRS.has(entry.name)) walk(path.join(absDir, entry.name), rel); }
      else if (entry.isFile() && !skippedFile(entry.name)) files.push(rel);
    }
  };
  walk(oldDir, ''); files.sort();
  let captured = 0;
  for (const rel of files) {
    const oldAbs = path.join(oldDir, ...rel.split('/')); const newAbs = path.join(newDir, ...rel.split('/'));
    let oldStat: fs.Stats;
    try { oldStat = fs.lstatSync(oldAbs); } catch (cause: any) { if (cause?.code === 'ENOENT') continue; throw cause; }
    if (!oldStat.isFile() || oldStat.size > FILE_HISTORY_MAX_FILE_BYTES) continue;
    let oldBytes: Buffer;
    try { oldBytes = fs.readFileSync(oldAbs); } catch (cause: any) { if (cause?.code === 'ENOENT') continue; throw cause; }
    let changed = true;
    try {
      const next = fs.lstatSync(newAbs);
      if (next.isFile() && next.size === oldBytes.length) changed = digest(fs.readFileSync(newAbs)) !== digest(oldBytes);
    } catch (cause: any) { if (cause?.code !== 'ENOENT') throw cause; }
    if (!changed) continue;
    if (captureWorkspaceFileHistory(sessionId, rel, oldBytes, 'sync', oldStat.mode & 0o777)) captured++;
  }
  return captured;
}

export function countWorkspaceFileHistory(sessionId: string): number {
  return get<{ n: number }>('SELECT COUNT(*) AS n FROM workspace_file_history WHERE session_id=?', sessionId)?.n ?? 0;
}
export function listWorkspaceFileHistory(sessionId: string, offset: number, limit: number): WorkspaceFileHistoryEntry[] {
  return all<WorkspaceFileHistoryEntry>('SELECT id,session_id,path,size,sha256,reason,created_at,mode FROM workspace_file_history WHERE session_id=? ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?', sessionId, limit, offset);
}
export function readWorkspaceFileHistory(sessionId: string, id: unknown): { entry: WorkspaceFileHistoryEntry; content: Buffer } {
  if (typeof id !== 'string' || !HISTORY_ID_RE.test(id)) throw new AppError(404, '找不到这个恢复副本。', { type: 'not_found_error', code: 'file_history_not_found' });
  const entry = get<WorkspaceFileHistoryEntry>('SELECT id,session_id,path,size,sha256,reason,created_at,mode FROM workspace_file_history WHERE id=? AND session_id=?', id, sessionId);
  if (!entry) throw new AppError(404, '找不到这个恢复副本。', { type: 'not_found_error', code: 'file_history_not_found' });
  let content: Buffer;
  try { content = fs.readFileSync(historyFile(sessionId, id)); } catch { throw new AppError(500, '这个恢复副本的存储内容不可读取，未执行恢复。', { type: 'api_error', code: 'file_history_damaged' }); }
  if (content.length !== entry.size || digest(content) !== entry.sha256) throw new AppError(500, '这个恢复副本的校验失败，未执行恢复。', { type: 'api_error', code: 'file_history_damaged' });
  return { entry, content };
}

/** Read-only inspection of a verified snapshot. Never opens or changes the live workspace. */
export const FILE_HISTORY_PREVIEW_MAX_BYTES = 131072;
export type WorkspaceFileHistoryPreview = WorkspaceFileHistoryEntry & { content: string; binary: boolean; truncated: boolean };
export function readWorkspaceFileHistoryPreview(sessionId: string, id: unknown): WorkspaceFileHistoryPreview {
  const { entry, content } = readWorkspaceFileHistory(sessionId, id);
  const binary = content.subarray(0, Math.min(4096, content.length)).includes(0);
  return { ...entry, content: binary ? '' : content.subarray(0, FILE_HISTORY_PREVIEW_MAX_BYTES).toString('utf8'), binary, truncated: content.length > FILE_HISTORY_PREVIEW_MAX_BYTES };
}

function cleanupError(): AppError { return new AppError(500, '未能删除恢复点的存储内容，清理没有全部完成。请检查服务器存储后重新打开恢复点列表。', { type: 'api_error', code: 'file_history_cleanup_failed' }); }

/** Remove one stored snapshot before hiding its metadata. Missing bytes can be cleaned up too. */
function removeSnapshot(sessionId: string, row: { id: string; size: number }): void {
  const blob = historyFile(sessionId, row.id);
  try { fs.unlinkSync(blob); }
  catch (cause: any) { if (cause?.code !== 'ENOENT' && cause?.code !== 'ENOTDIR') throw cleanupError(); }
  try {
    const result = run('DELETE FROM workspace_file_history WHERE id=? AND session_id=?', row.id, sessionId);
    if (result.changes !== 1) throw cleanupError();
  } catch (cause) { if (cause instanceof AppError) throw cause; throw cleanupError(); }
  try { fs.rmdirSync(path.dirname(blob)); } catch { /* still has other snapshots or is already absent */ }
}

/** Manually discard one snapshot. Never touches workspace files or other sessions. */
export function deleteWorkspaceFileHistory(sessionId: string, id: unknown): { history_id: string; removed_bytes: number } {
  if (typeof id !== 'string' || !HISTORY_ID_RE.test(id)) throw new AppError(404, '找不到这个恢复副本。', { type: 'not_found_error', code: 'file_history_not_found' });
  const row = get<{ id: string; size: number }>('SELECT id,size FROM workspace_file_history WHERE id=? AND session_id=?', id, sessionId);
  if (!row) throw new AppError(404, '找不到这个恢复副本。', { type: 'not_found_error', code: 'file_history_not_found' });
  removeSnapshot(sessionId, row);
  return { history_id: row.id, removed_bytes: row.size };
}

/** Clear all of this session's snapshots in oldest-first order. Repeating an empty clear is a no-op. */
export function clearWorkspaceFileHistory(sessionId: string): { deleted_count: number; removed_bytes: number } {
  const rows = all<{ id: string; size: number }>('SELECT id,size FROM workspace_file_history WHERE session_id=? ORDER BY created_at ASC, rowid ASC', sessionId);
  let deletedCount = 0; let removedBytes = 0;
  for (const row of rows) {
    removeSnapshot(sessionId, row);
    deletedCount++; removedBytes += row.size;
  }
  return { deleted_count: deletedCount, removed_bytes: removedBytes };
}
