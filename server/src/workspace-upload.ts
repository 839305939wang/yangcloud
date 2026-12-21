import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AppError } from './util.ts';
import { resolveWorkspacePath } from './sandbox.ts';
import { WORKSPACE_DOWNLOAD_MAX_BYTES } from './workspace-download.ts';
import { captureExistingWorkspaceFile } from './workspace-file-history.ts';

/** Console uploads use the same bound as complete downloads and land in the published host mirror. */
export const WORKSPACE_UPLOAD_MAX_BYTES = WORKSPACE_DOWNLOAD_MAX_BYTES;
export type WorkspaceUploadResult = { path: string; size: number; overwritten: boolean };

export function isWorkspaceUploadWithinLimit(size: number): boolean {
  return Number.isSafeInteger(size) && size >= 0 && size <= WORKSPACE_UPLOAD_MAX_BYTES;
}

export function uploadWorkspaceFile(sessionId: string, input: string, content: Uint8Array, opts: { overwrite?: boolean } = {}): WorkspaceUploadResult {
  if (!isWorkspaceUploadWithinLimit(content.byteLength)) throw new AppError(413, '文件超过控制台单文件上传上限（32 MiB），未写入工作区。', { code: 'file_too_large' });
  if (typeof input !== 'string' || !input.trim()) throw new AppError(400, '文件路径不能为空。', { code: 'invalid_path' });
  const slashNormalized = input.trim().replace(/\\/g, '/');
  if (slashNormalized.endsWith('/')) throw new AppError(400, '请填写完整的文件路径，不能以斜杠结尾。', { code: 'invalid_path' });
  let resolved: { abs: string; rel: string };
  try { resolved = resolveWorkspacePath(sessionId, input); }
  catch (cause: any) {
    // The shared resolver rejects a missing leaf as creatable, but lstat throws ENOTDIR when an existing ancestor is a file.
    if (cause?.code === 'ENOTDIR') throw new AppError(400, '目标目录无效：它的上级路径不是目录。', { code: 'invalid_path' });
    throw cause;
  }
  const { abs, rel } = resolved;
  if (rel === '.') throw new AppError(400, '请填写文件名，不能上传到工作区根目录。', { code: 'invalid_path' });
  let existing: fs.Stats | null = null;
  try { existing = fs.lstatSync(abs); } catch (cause: any) { if (cause?.code !== 'ENOENT') throw cause; }
  if (existing && !existing.isFile()) {
    // resolveWorkspacePath already refuses symlinks, including a final symlink. Keep this explicit at the mutation point.
    throw new AppError(400, existing.isSymbolicLink() ? '路径经过符号链接，已拒绝访问。' : '目标位置是目录或其他特殊文件，不能作为上传目标。', { code: existing.isSymbolicLink() ? 'path_contains_symlink' : 'not_a_file' });
  }
  if (existing && !opts.overwrite) throw new AppError(409, '目标位置已有同名文件：' + rel + '。请确认是否覆盖。', { type: 'conflict_error', code: 'file_exists' });
  try { fs.mkdirSync(path.dirname(abs), { recursive: true }); }
  catch (cause: any) { if (cause?.code === 'ENOTDIR' || cause?.code === 'EEXIST') throw new AppError(400, '目标目录无效：它的上级路径不是目录。', { code: 'invalid_path' }); throw cause; }
  // Keep the bytes that an explicit overwrite is about to replace. A failed capture refuses the upload.
  if (existing) captureExistingWorkspaceFile(sessionId, abs, rel, 'upload');
  const temporary = path.join(path.dirname(abs), '.yangcloud-upload-' + crypto.randomUUID() + '.tmp');
  let renamed = false;
  try {
    fs.writeFileSync(temporary, content, { flag: 'wx', mode: existing ? existing.mode & 0o777 : 0o666 });
    // A replacement must not silently strip executable bits from a script uploaded previously.
    if (existing) fs.chmodSync(temporary, existing.mode & 0o777);
    if (existing) { fs.renameSync(temporary, abs); renamed = true; }
    else {
      // A hard link publishes the complete temp file atomically and, unlike rename, never replaces a concurrent writer.
      fs.linkSync(temporary, abs); renamed = true;
      try { fs.unlinkSync(temporary); } catch { /* the hidden temp link is harmless; listing excludes it */ }
    }
  } catch (cause: any) {
    if (cause?.code === 'EEXIST') throw new AppError(409, '目标位置刚刚出现了同名文件，请确认是否覆盖。', { type: 'conflict_error', code: 'file_exists' });
    if (cause?.code === 'EISDIR' || cause?.code === 'ENOTDIR' || cause?.code === 'ENOENT') throw new AppError(400, '目标路径不是可写入的普通文件位置。', { code: 'invalid_path' });
    throw cause;
  } finally { if (!renamed) { try { fs.unlinkSync(temporary); } catch { /* the temporary file may not have been created */ } } }
  return { path: rel, size: content.byteLength, overwritten: !!existing };
}