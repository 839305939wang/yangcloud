import fs from 'node:fs';
import path from 'node:path';
import { AppError } from './util.ts';
import { readWorkspaceFileHistory, type WorkspaceFileHistoryEntry } from './workspace-file-history.ts';
import { resolveWorkspacePath, workspaceFileRevision } from './sandbox.ts';

export type WorkspaceFileHistoryRestoreResult = { path: string; size: number; revision: string; history_id: string };

function candidatePath(entry: WorkspaceFileHistoryEntry, directory: string, attempt: number): string {
  const parsed = path.posix.parse(entry.path); const suffix = entry.id.slice(-6);
  const name = parsed.name + '.recovered-' + suffix + (attempt > 1 ? '-' + attempt : '') + parsed.ext;
  if (directory) return directory + '/' + name;
  return name;
}

/**
 * Restore one snapshot as a new file. Existing files are never replaced: exclusive creation races are
 * retried with another name. Snapshots checked against their stored size and full SHA-256 first.
 */
export function restoreWorkspaceFileHistory(sessionId: string, historyId: unknown): WorkspaceFileHistoryRestoreResult {
  const { entry, content } = readWorkspaceFileHistory(sessionId, historyId);
  const originalDir = path.posix.dirname(entry.path) === '.' ? '' : path.posix.dirname(entry.path);
  const attempts: { dir: string; count: number }[] = [{ dir: originalDir, count: 50 }, { dir: 'recovered', count: 50 }];
  for (const group of attempts) {
    for (let attempt = 1; attempt <= group.count; attempt++) {
      const candidate = candidatePath(entry, group.dir, attempt);
      let target: { abs: string; rel: string };
      try { target = resolveWorkspacePath(sessionId, candidate); } catch { break; }
      try { fs.mkdirSync(path.dirname(target.abs), { recursive: true }); }
      catch { break; }
      try {
        fs.writeFileSync(target.abs, content, { flag: 'wx', mode: entry.mode & 0o777 });
        try { fs.chmodSync(target.abs, entry.mode & 0o777); } catch { /* content is already published */ }
        return { path: target.rel, size: content.byteLength, revision: workspaceFileRevision(content), history_id: entry.id };
      } catch (cause: any) {
        if (cause?.code === 'EEXIST') continue;
        if (cause?.code === 'ENOENT') { try { fs.mkdirSync(path.dirname(target.abs), { recursive: true }); } catch { break; } continue; }
        break;
      }
    }
  }
  throw new AppError(409, '无法在工作区找到安全的恢复位置，本次恢复没有写回任何文件。请检查原目录或 recovered 目录是否被同名文件或符号链接占用。', { type: 'conflict_error', code: 'recovery_destination_unavailable' });
}
