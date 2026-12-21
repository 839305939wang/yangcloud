import fs from 'node:fs';
import path from 'node:path';
import { AppError } from './util.ts';
import { deleteSandboxFile, resolveWorkspacePath, workspaceFileRevision, writeSandboxFile } from './sandbox.ts';
import { captureExistingWorkspaceFile, captureWorkspaceFileHistory } from './workspace-file-history.ts';

const REVISION_RE = /^sha256:[0-9a-f]{64}$/;
export type WorkspaceFileWriteResult = { path: string; size: number; revision: string };
export type WorkspaceFileWriteOptions = { createOnly?: boolean; expectedRevision?: string };

function conflict(message: string, code: string): AppError { return new AppError(409, message, { type: 'conflict_error', code }); }
function invalidPath(message: string): AppError { return new AppError(400, message, { code: 'invalid_path' }); }
function checkedRevision(value: unknown): string {
  if (typeof value !== 'string' || !REVISION_RE.test(value)) throw new AppError(400, 'expected_revision 必须是 sha256: 加 64 位小写十六进制摘要。', { code: 'invalid_revision' });
  return value;
}
function existing(abs: string): fs.Stats | null {
  try { return fs.lstatSync(abs); }
  catch (cause: any) { if (cause?.code === 'ENOENT') return null; throw cause; }
}
function resolveTarget(sessionId: string, input: string): { abs: string; rel: string } {
  if (typeof input !== 'string' || !input.trim()) throw invalidPath('文件路径不能为空。');
  if (input.includes('\0')) throw invalidPath('文件路径不能包含空字符。');
  // The Files editor addresses a single file, not a directory that a write might accidentally create or follow.
  if (input.trim().replace(/\\/g, '/').endsWith('/')) throw invalidPath('文件路径不能以斜杠结尾。');
  let target: { abs: string; rel: string };
  try { target = resolveWorkspacePath(sessionId, input); }
  catch (cause: any) {
    if (cause?.code === 'ENOTDIR') throw invalidPath('文件路径的上级不是目录。');
    throw cause;
  }
  if (target.rel === '.') throw invalidPath('工作区根目录不能作为文件。');
  return target;
}
function writeFresh(abs: string, rel: string, content: string): WorkspaceFileWriteResult {
  try { fs.mkdirSync(path.dirname(abs), { recursive: true }); }
  catch (cause: any) {
    if (cause?.code === 'ENOTDIR' || cause?.code === 'EEXIST') throw invalidPath('目标文件的上级路径不是目录。');
    throw cause;
  }
  try { fs.writeFileSync(abs, content, { encoding: 'utf8', flag: 'wx' }); }
  catch (cause: any) {
    if (cause?.code === 'EEXIST' || cause?.code === 'EISDIR') throw conflict('目标路径已存在，新建不会覆盖它：' + rel + '。请换一个路径。', 'file_exists');
    if (cause?.code === 'ENOTDIR' || cause?.code === 'ENOENT') throw invalidPath('目标文件的上级路径不是目录。');
    throw cause;
  }
  return { path: rel, size: fs.statSync(abs).size, revision: workspaceFileRevision(content) };
}

/**
 * Write one console file. Legacy callers without either guard retain unconditional write semantics. A
 * create-only write publishes with exclusive creation; a guarded edit checks the complete raw bytes
 * before writing within this synchronous host operation. This is optimistic UI coordination, not an
 * OS lock against an external process that writes the same host path concurrently.
 */
export function writeWorkspaceFile(sessionId: string, input: string, content: string, opts: WorkspaceFileWriteOptions = {}): WorkspaceFileWriteResult {
  const expected = opts.expectedRevision === undefined ? undefined : checkedRevision(opts.expectedRevision);
  if (opts.createOnly && expected !== undefined) throw new AppError(400, 'create_only 与 expected_revision 不能同时使用。', { code: 'invalid_write_options' });
  if (opts.createOnly) {
    const target = resolveTarget(sessionId, input);
    if (existing(target.abs)) throw conflict('目标路径已存在，新建不会覆盖它：' + target.rel + '。请换一个路径。', 'file_exists');
    return writeFresh(target.abs, target.rel, content);
  }
  if (expected === undefined) {
    const target = resolveTarget(sessionId, input);
    captureExistingWorkspaceFile(sessionId, target.abs, target.rel, 'write');
    const result = writeSandboxFile(sessionId, input, content);
    return { path: result.path, size: result.size, revision: workspaceFileRevision(content) };
  }
  const target = resolveTarget(sessionId, input);
  const before = existing(target.abs);
  if (!before || !before.isFile()) throw conflict('文件已被移动、删除或替换，本次保存未写入。请重新载入最新内容后再决定。', 'file_revision_conflict');
  let current: Buffer;
  try { current = fs.readFileSync(target.abs); }
  catch (cause: any) { if (cause?.code === 'ENOENT') throw conflict('文件已被移动、删除或替换，本次保存未写入。请重新载入最新内容后再决定。', 'file_revision_conflict'); throw cause; }
  if (workspaceFileRevision(current) !== expected) throw conflict('文件在你打开后已被其他操作修改，本次保存未写入。请重新载入最新内容后再决定。', 'file_revision_conflict');
  captureWorkspaceFileHistory(sessionId, target.rel, current, 'write', before.mode & 0o777);
  fs.writeFileSync(target.abs, content, 'utf8');
  return { path: target.rel, size: fs.statSync(target.abs).size, revision: workspaceFileRevision(content) };
}

/** Protect an editor delete with the revision it was viewing. No revision keeps the legacy recursive delete. */
export function deleteWorkspaceFile(sessionId: string, input: string, expectedRevision?: unknown): void {
  if (expectedRevision === undefined) {
    const target = resolveTarget(sessionId, input);
    captureExistingWorkspaceFile(sessionId, target.abs, target.rel, 'delete');
    deleteSandboxFile(sessionId, input); return;
  }
  const expected = checkedRevision(expectedRevision);
  const target = resolveTarget(sessionId, input);
  const before = existing(target.abs);
  if (!before || !before.isFile()) throw conflict('文件已被移动、删除或替换，本次删除未执行。请重新载入最新内容后再决定。', 'file_revision_conflict');
  let current: Buffer;
  try { current = fs.readFileSync(target.abs); }
  catch (cause: any) { if (cause?.code === 'ENOENT') throw conflict('文件已被移动、删除或替换，本次删除未执行。请重新载入最新内容后再决定。', 'file_revision_conflict'); throw cause; }
  if (workspaceFileRevision(current) !== expected) throw conflict('文件在你打开后已被其他操作修改，本次删除未执行。请重新载入最新内容后再决定。', 'file_revision_conflict');
  captureWorkspaceFileHistory(sessionId, target.rel, current, 'delete', before.mode & 0o777);
  try { fs.unlinkSync(target.abs); }
  catch (cause: any) { if (cause?.code === 'ENOENT') throw conflict('文件已被移动或删除，本次删除未执行。', 'file_revision_conflict'); throw cause; }
}
