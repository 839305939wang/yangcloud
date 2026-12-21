import fs from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import yazl from 'yazl';
import { AppError } from './util.ts';
import { isWorkspaceMirrorEntryIgnored, resolveWorkspacePath, workspaceDir } from './sandbox.ts';
import { workspaceDownloadContentDisposition } from './workspace-download.ts';

export const WORKSPACE_ARCHIVE_MAX_ENTRIES = 2000;
export const WORKSPACE_ARCHIVE_MAX_TOTAL_BYTES = 64 * 1024 * 1024;
export const WORKSPACE_ARCHIVE_CHANGED_MESSAGE = '工作区文件在打包期间发生变化，本次归档已停止。请重新点击打包下载。';

export type WorkspaceArchiveEntry = {
  /** POSIX path relative to the workspace root, without a leading or trailing slash. */
  rel: string; abs: string; kind: 'file' | 'directory'; size: number; mode: number;
  mtimeMs: number; ctimeMs: number; dev: number; ino: number;
};

export type WorkspaceArchivePlan = {
  entries: WorkspaceArchiveEntry[]; fileCount: number; directoryCount: number; totalBytes: number;
};

function emptyArchive(): AppError {
  return new AppError(409, '工作区里还没有可打包的文件，本次没有生成 ZIP。请先创建或上传文件。', { type: 'conflict_error', code: 'workspace_archive_empty' });
}
function archiveTooLarge(): AppError {
  return new AppError(413, '工作区超过 ZIP 归档上限（最多 2000 个条目、64 MiB 原始文件数据），本次没有生成归档。可删除不需要的文件，或改为逐个下载。', { type: 'invalid_request_error', code: 'workspace_archive_too_large' });
}
function invalidArchiveName(): AppError {
  return new AppError(400, '工作区中存在 ZIP 无法安全保存的路径名（含反斜杠或路径过长），本次没有生成归档。请重命名相关文件或目录后再试。', { type: 'invalid_request_error', code: 'workspace_archive_invalid_name' });
}
function unreadableArchive(): AppError {
  return new AppError(500, '读取工作区以生成 ZIP 归档失败，本次没有生成归档。请检查服务器文件存储后重试。', { type: 'api_error', code: 'workspace_archive_unreadable' });
}

/** Bound the complete ZIP before any response bytes are produced. Never return a partial archive. */
export function scanWorkspaceArchive(sessionId: string): WorkspaceArchivePlan {
  const root = path.resolve(workspaceDir(sessionId));
  let rootStat: fs.Stats;
  try { rootStat = fs.lstatSync(root); } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') throw emptyArchive();
    throw unreadableArchive();
  }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw unreadableArchive();
  const entries: WorkspaceArchiveEntry[] = [];
  let totalBytes = 0;
  const visited = new Set<string>([rootStat.dev + ':' + rootStat.ino]);
  const walk = (absDir: string, relDir: string): void => {
    let children: fs.Dirent[];
    try { children = fs.readdirSync(absDir, { withFileTypes: true }); } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw unreadableArchive();
    }
    children.sort((a, b) => {
      const ad = a.isDirectory() ? 0 : 1, bd = b.isDirectory() ? 0 : 1;
      return ad - bd || a.name.localeCompare(b.name);
    });
    for (const child of children) {
      if (isWorkspaceMirrorEntryIgnored(child.name)) continue;
      const rel = relDir ? relDir + '/' + child.name : child.name;
      const abs = path.join(absDir, child.name);
      let st: fs.Stats;
      try { st = fs.lstatSync(abs); } catch (cause) {
        if ((cause as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw unreadableArchive();
      }
      if (st.isSymbolicLink()) continue;
      const directory = st.isDirectory();
      if (!directory && !st.isFile()) continue;
      if (rel.includes('\\') || Buffer.byteLength(rel + (directory ? '/' : ''), 'utf8') > 0xffff) throw invalidArchiveName();
      if (entries.length >= WORKSPACE_ARCHIVE_MAX_ENTRIES) throw archiveTooLarge();
      if (st.isFile() && (totalBytes + st.size > WORKSPACE_ARCHIVE_MAX_TOTAL_BYTES)) throw archiveTooLarge();
      const key = st.dev + ':' + st.ino;
      if (directory && visited.has(key)) continue;
      if (directory) visited.add(key);
      entries.push({ rel, abs, kind: directory ? 'directory' : 'file', size: st.isFile() ? st.size : 0, mode: st.mode & 0xffff, mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs, dev: st.dev, ino: st.ino });
      if (st.isFile()) totalBytes += st.size;
      if (directory) walk(abs, rel);
    }
  };
  walk(root, '');
  if (entries.length === 0) throw emptyArchive();
  return { entries, fileCount: entries.filter((entry) => entry.kind === 'file').length, directoryCount: entries.filter((entry) => entry.kind === 'directory').length, totalBytes };
}

/** Build a ZIP with one authoritative scan; changed sources fail the stream instead of yielding mixed content. */
export function createWorkspaceArchive(sessionId: string, plan: WorkspaceArchivePlan): { stream: Readable; start: () => void } {
  const zip = new yazl.ZipFile();
  const stream = zip.outputStream as Readable;
  const active = new Set<fs.ReadStream>();
  const stop = (cause: unknown): void => {
    for (const source of active) source.destroy();
    const error = cause instanceof Error ? cause : new Error(String(cause));
    if (!stream.destroyed) stream.destroy(error);
  };
  zip.on('error', stop);
  stream.on('close', () => { for (const source of active) source.destroy(); });
  let started = false;
  const changed = (): Error => new Error(WORKSPACE_ARCHIVE_CHANGED_MESSAGE);
  return {
    stream,
    start() {
      if (started) return;
      started = true;
      try {
        for (const entry of plan.entries) {
          const mtime = new Date(entry.mtimeMs);
          if (entry.kind === 'directory') {
            zip.addEmptyDirectory(entry.rel + '/', { mtime, mode: entry.mode });
            continue;
          }
          zip.addReadStreamLazy(entry.rel, { mtime, mode: entry.mode, size: entry.size, compress: true }, (callback) => {
            let fd: number | undefined;
            try {
              const resolved = resolveWorkspacePath(sessionId, entry.rel, true);
              if (resolved.rel !== entry.rel || resolved.abs !== entry.abs) throw changed();
              fd = fs.openSync(resolved.abs, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
              const current = fs.fstatSync(fd);
              if (!current.isFile() || current.size !== entry.size || current.dev !== entry.dev || current.ino !== entry.ino || current.mtimeMs !== entry.mtimeMs || current.ctimeMs !== entry.ctimeMs) throw changed();
              const source = fs.createReadStream(resolved.abs, { fd, autoClose: true });
              fd = undefined;
              active.add(source);
              source.on('close', () => active.delete(source));
              callback(null, source);
            } catch (cause) {
              if (fd !== undefined) { try { fs.closeSync(fd); } catch (closeCause) { void closeCause; } }
              // yazl's callback type requires a stream even on the error path, where it ignores the second value.
              callback(cause instanceof Error ? cause : changed(), undefined as unknown as NodeJS.ReadableStream);
            }
          });
        }
        zip.end();
      } catch (cause) { stop(cause); }
    },
  };
}

/** Attachment filename for a bounded, whole-workspace ZIP. */
export function workspaceArchiveContentDisposition(sessionId: string, title?: string | null): string {
  const safeTitle = Array.from((title || 'workspace').replace(/[\\/\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 60).join('').trim() || 'workspace';
  return workspaceDownloadContentDisposition(`${safeTitle}--${sessionId.slice(-6)}.zip`);
}
