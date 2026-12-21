import fs from 'node:fs';
import path from 'node:path';
import { AppError } from './util.ts';
import { resolveWorkspacePath } from './sandbox.ts';
import { captureExistingWorkspaceFile } from './workspace-file-history.ts';

export type WorkspaceMoveResult = { from: string; to: string; size: number; overwritten: boolean };

function invalidPath(message: string): AppError { return new AppError(400, message, { code: 'invalid_path' }); }
function conflict(message: string, code: string): AppError { return new AppError(409, message, { type: 'conflict_error', code }); }
function validateEndpoint(input: unknown, label: string): string {
  if (typeof input !== 'string' || !input.trim()) throw invalidPath(label + '不能为空。');
  if (input.includes('\0')) throw invalidPath(label + '不能包含空字符。');
  if (input.trim().replace(/\\/g, '/').endsWith('/')) throw invalidPath(label + '必须是完整文件路径，不能以斜杠结尾。');
  return input;
}
function resolveEndpoint(sessionId: string, input: string, label: string, mustExist: boolean): { abs: string; rel: string } {
  try { return resolveWorkspacePath(sessionId, input, mustExist); }
  catch (cause: any) {
    // An existing ancestor may be a regular file; expose that as a path validation error, not a server error.
    if (cause?.code === 'ENOTDIR') throw invalidPath(label + '的上级路径不是目录。');
    throw cause;
  }
}
function existingEntry(abs: string): fs.Stats | null {
  try { return fs.lstatSync(abs); }
  catch (cause: any) { if (cause?.code === 'ENOENT') return null; throw cause; }
}
function ensureDestinationParent(abs: string): void {
  try { fs.mkdirSync(path.dirname(abs), { recursive: true }); }
  catch (cause: any) {
    if (cause?.code === 'ENOTDIR' || cause?.code === 'EEXIST') throw invalidPath('目标目录无效：它的上级路径不是目录。');
    throw cause;
  }
}
function refuseOccupiedDestination(rel: string, entry: fs.Stats | null): never {
  if (entry && !entry.isFile()) throw conflict('目标位置已被目录或其他特殊文件占用，不能覆盖：' + rel + '。', 'destination_not_file');
  throw conflict('目标位置已有同名文件：' + rel + '。请确认是否覆盖。', 'file_exists');
}

/**
 * Move or rename one regular file inside the published host mirror of a session workspace.
 * Absent destinations are published with an atomic no-clobber hard link before removing the old name.
 * Overwrite must be requested explicitly and uses one atomic rename; directories are never replaced.
 */
export function moveWorkspaceFile(sessionId: string, fromInput: string, toInput: string, opts: { overwrite?: boolean } = {}): WorkspaceMoveResult {
  const fromRaw = validateEndpoint(fromInput, '原路径');
  const toRaw = validateEndpoint(toInput, '新路径');
  const source = resolveEndpoint(sessionId, fromRaw, '原路径', true);
  if (source.rel === '.') throw new AppError(400, '不能移动工作区根目录。', { code: 'not_a_file' });
  let sourceStat: fs.Stats;
  try { sourceStat = fs.lstatSync(source.abs); }
  catch (cause: any) { if (cause?.code === 'ENOENT') throw new AppError(404, '文件不存在：' + fromRaw, { code: 'file_not_found' }); throw cause; }
  if (!sourceStat.isFile()) throw new AppError(400, '只能移动普通文件，不能移动目录或其他特殊文件。', { code: 'not_a_file' });
  const destination = resolveEndpoint(sessionId, toRaw, '新路径', false);
  if (destination.rel === '.') throw invalidPath('请填写新文件名或目录，不能移动到工作区根目录本身。');
  if (source.rel === destination.rel) throw new AppError(400, '新路径与当前文件相同，不需要移动。', { code: 'same_path' });
  const existing = existingEntry(destination.abs);
  if (existing && !existing.isFile()) refuseOccupiedDestination(destination.rel, existing);
  if (existing && !opts.overwrite) refuseOccupiedDestination(destination.rel, existing);
  ensureDestinationParent(destination.abs);
  if (existing && opts.overwrite) captureExistingWorkspaceFile(sessionId, destination.abs, destination.rel, 'move');
  if (opts.overwrite) {
    try { fs.renameSync(source.abs, destination.abs); }
    catch (cause: any) {
      if (cause?.code === 'ENOENT') throw new AppError(404, '文件已经不存在，可能被另一项操作移除：' + source.rel, { code: 'file_not_found' });
      if (cause?.code === 'EISDIR' || cause?.code === 'ENOTDIR' || cause?.code === 'EEXIST') {
        const now = existingEntry(destination.abs); if (now) refuseOccupiedDestination(destination.rel, now);
      }
      throw cause;
    }
    return { from: source.rel, to: destination.rel, size: sourceStat.size, overwritten: !!existing };
  }
  try { fs.linkSync(source.abs, destination.abs); }
  catch (cause: any) {
    if (cause?.code === 'EEXIST') refuseOccupiedDestination(destination.rel, existingEntry(destination.abs));
    if (cause?.code === 'ENOENT') throw new AppError(404, '文件已经不存在，可能被另一项操作移除：' + source.rel, { code: 'file_not_found' });
    throw cause;
  }
  try { fs.unlinkSync(source.abs); }
  catch (cause: any) {
    // Do not leave two names behind if the old name could not be removed.
    try { fs.unlinkSync(destination.abs); } catch { /* the original error is more useful */ }
    throw cause;
  }
  return { from: source.rel, to: destination.rel, size: sourceStat.size, overwritten: false };
}
