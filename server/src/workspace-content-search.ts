import fs from 'node:fs';
import path from 'node:path';
import { AppError } from './util.ts';
import { isWorkspaceMirrorEntryIgnored, workspaceFileRevision, workspaceDir } from './sandbox.ts';

export const CONTENT_SEARCH_MAX_QUERY_CHARS = 80;
export const CONTENT_SEARCH_MAX_FILES = 600;
export const CONTENT_SEARCH_MAX_FILE_BYTES = 1024 * 1024;
export const CONTENT_SEARCH_MAX_TOTAL_BYTES = 8 * 1024 * 1024;
export const CONTENT_SEARCH_MAX_MATCHES_PER_FILE = 100;
export const CONTENT_SEARCH_CONTEXT_MATCHES = 3;
export type ContentSearchMatch = { line: number; text: string };
export type ContentSearchFileResult = { path: string; size: number; revision: string; match_count: number; matches: ContentSearchMatch[] };
export type ContentSearchScan = { files_scanned: number; bytes_scanned: number; skipped_large: number; skipped_binary: number; skipped_unreadable: number; truncated: boolean };
export type ContentSearchResult = { data: ContentSearchFileResult[]; total: number; scan: ContentSearchScan };

type Candidate = { rel: string; abs: string; size: number };
function queryParts(raw: unknown): { display: string; needle: string } {
  if (typeof raw !== 'string') throw new AppError(400, '请输入要搜索的非空文件内容关键词。', { type: 'invalid_request_error', code: 'invalid_content_query' });
  const display = raw.trim().normalize('NFKC');
  if (!display || Array.from(display).length > CONTENT_SEARCH_MAX_QUERY_CHARS || display.includes('\0')) throw new AppError(400, '内容搜索关键词须为 1–' + CONTENT_SEARCH_MAX_QUERY_CHARS + ' 个字符，且不能包含空字符。', { type: 'invalid_request_error', code: 'invalid_content_query' });
  return { display, needle: display.toLocaleLowerCase() };
}

function walk(root: string): { files: Candidate[]; truncated: boolean } {
  const files: Candidate[] = []; let truncated = false; const visited = new Set<string>();
  const visit = (absDir: string, relDir: string): void => {
    if (files.length >= CONTENT_SEARCH_MAX_FILES) { truncated = true; return; }
    let children: fs.Dirent[];
    try { children = fs.readdirSync(absDir, { withFileTypes: true }); } catch { truncated = true; return; }
    children.sort((a, b) => a.name.localeCompare(b.name));
    for (const child of children) {
      if (files.length >= CONTENT_SEARCH_MAX_FILES) { truncated = true; return; }
      if (isWorkspaceMirrorEntryIgnored(child.name)) continue;
      const abs = path.join(absDir, child.name); const rel = relDir ? relDir + '/' + child.name : child.name; let st: fs.Stats;
      try { st = fs.lstatSync(abs); } catch { truncated = true; continue; }
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        const key = st.dev + ':' + st.ino; if (visited.has(key)) continue; visited.add(key); visit(abs, rel);
      } else if (st.isFile()) files.push({ rel, abs, size: st.size });
    }
  };
  visit(root, '');
  return { files, truncated };
}

function contexts(content: string, needle: string): { count: number; matches: ContentSearchMatch[] } {
  const rows = content.split(/\r\n|\n|\r/); const matches: ContentSearchMatch[] = []; let count = 0;
  for (let index = 0; index < rows.length && count < CONTENT_SEARCH_MAX_MATCHES_PER_FILE; index++) {
    const row = rows[index]; const haystack = row.toLocaleLowerCase(); let from = 0; let hits = 0; let first = -1;
    while (count < CONTENT_SEARCH_MAX_MATCHES_PER_FILE) { const at = haystack.indexOf(needle, from); if (at < 0) break; if (first < 0) first = at; count++; hits++; from = at + Math.max(1, needle.length); }
    if (hits === 0) continue;
    if (matches.length < CONTENT_SEARCH_CONTEXT_MATCHES) {
      const radius = 100; const start = Math.max(0, first - radius); const end = Math.min(row.length, first + needle.length + radius);
      const text = (start > 0 ? '…' : '') + row.slice(start, end) + (end < row.length ? '…' : '');
      matches.push({ line: index + 1, text });
    }
  }
  return { count, matches };
}

/** Literal, case-insensitive UTF-8 text search over the host-canonical workspace. Bounded and deliberately not an index. */
export function searchWorkspaceContentsAt(root: string, rawQuery: unknown): ContentSearchResult {
  const { needle } = queryParts(rawQuery); const rootStat = fs.lstatSync(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new AppError(500, '当前会话工作区不可读取，无法搜索文件内容。', { type: 'api_error', code: 'workspace_search_unreadable' });
  const walked = walk(root); const scan: ContentSearchScan = { files_scanned: 0, bytes_scanned: 0, skipped_large: 0, skipped_binary: 0, skipped_unreadable: 0, truncated: walked.truncated }; const data: ContentSearchFileResult[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (const candidate of walked.files) {
    if (candidate.size > CONTENT_SEARCH_MAX_FILE_BYTES) { scan.skipped_large++; continue; }
    if (scan.files_scanned >= CONTENT_SEARCH_MAX_FILES || scan.bytes_scanned + candidate.size > CONTENT_SEARCH_MAX_TOTAL_BYTES) { scan.truncated = true; break; }
    let buffer: Buffer;
    try { buffer = fs.readFileSync(candidate.abs); } catch { scan.skipped_unreadable++; continue; }
    scan.files_scanned++; scan.bytes_scanned += buffer.length;
    if (buffer.subarray(0, Math.min(buffer.length, 8192)).includes(0)) { scan.skipped_binary++; continue; }
    let content: string;
    try { content = decoder.decode(buffer); } catch { scan.skipped_binary++; continue; }
    if (content.startsWith('\ufeff')) content = content.slice(1);
    const found = contexts(content, needle); if (found.count === 0) continue;
    data.push({ path: candidate.rel, size: candidate.size, revision: workspaceFileRevision(buffer), match_count: found.count, matches: found.matches });
  }
  return { data, total: data.length, scan };
}

export function searchWorkspaceContents(sessionId: string, rawQuery: unknown): ContentSearchResult {
  try { return searchWorkspaceContentsAt(workspaceDir(sessionId), rawQuery); }
  catch (cause) { if (cause instanceof AppError) throw cause; throw new AppError(500, '读取工作区以搜索文件内容失败，请检查服务器存储后重试。', { type: 'api_error', code: 'workspace_search_unreadable' }); }
}
