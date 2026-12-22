import type { PageResponse } from './types';

export class ApiError extends Error {
  status: number; type: string; code?: string; requestId?: string;
  constructor(message: string, status = 0, type = 'network_error', code?: string, requestId?: string) {
    super(message); this.name = 'ApiError'; this.status = status; this.type = type; this.code = code; this.requestId = requestId;
  }
}

export const AUTH_UNAUTHORIZED_EVENT = 'yangcloud:unauthorized';

type RequestOptions = { method?: string; body?: any; form?: FormData; raw?: Blob; signal?: AbortSignal };

async function request<T>(base: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const init: RequestInit = { method: opts.method || 'GET', credentials: 'include', signal: opts.signal, headers: { Accept: 'application/json' } };
  if (opts.form !== undefined) init.body = opts.form;
  else if (opts.raw !== undefined) { init.headers = { ...(init.headers as Record<string, string>), 'Content-Type': 'application/octet-stream' }; init.body = opts.raw; }
  else if (opts.body !== undefined) { init.headers = { ...(init.headers as Record<string, string>), 'Content-Type': 'application/json' }; init.body = JSON.stringify(opts.body); }
  let res: Response;
  try { res = await fetch(base + path, init); } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new ApiError('网络请求失败，请检查网络连接或服务是否可用。', 0, 'network_error');
  }
  const text = await res.text();
  let payload: any = null; try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
  if (!res.ok) {
    const er = payload?.error;
    if (res.status === 401 && base !== '/api/auth' && typeof window !== 'undefined') window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
    throw new ApiError(er?.message || ('请求失败（HTTP ' + res.status + '）'), res.status, er?.type || 'api_error', er?.code, payload?.request_id);
  }
  if (payload === null && text) return text as unknown as T;
  return payload as T;
}

export function consoleApi<T = any>(path: string, opts?: RequestOptions): Promise<T> { return request<T>('/api/console', path, opts); }
export function cloudApi<T = any>(path: string, opts?: RequestOptions): Promise<T> { return request<T>('/api/v1/cloud', path, opts); }
export function authApi<T = any>(path: string, opts?: RequestOptions): Promise<T> { return request<T>('/api/auth', path, opts); }
export function errorMessage(e: any): string { return e?.message || String(e) || '操作失败'; }
export type ConsoleFileWriteResult = { path: string; size: number; revision: string; session_id: string };
/** Without either guard this preserves the legacy unconditional file write. */
export function writeConsoleFile(sessionId: string, targetPath: string, content: string, guards: { expectedRevision?: string; createOnly?: boolean } = {}): Promise<ConsoleFileWriteResult> {
  const body: Record<string, unknown> = { session_id: sessionId, path: targetPath, content };
  if (guards.expectedRevision !== undefined) body.expected_revision = guards.expectedRevision;
  if (guards.createOnly) body.create_only = true;
  return consoleApi<ConsoleFileWriteResult>('/files/write', { method: 'POST', body });
}
export function deleteConsoleFile(sessionId: string, targetPath: string, expectedRevision?: string): Promise<{ deleted: boolean; path: string }> {
  const body: Record<string, unknown> = { session_id: sessionId, path: targetPath };
  if (expectedRevision !== undefined) body.expected_revision = expectedRevision;
  return consoleApi('/files/delete', { method: 'POST', body });
}

export type ConsoleUploadResult = { path: string; size: number; overwritten: boolean; session_id: string };
export function uploadConsoleFile(sessionId: string, targetPath: string, file: File, overwrite = false): Promise<ConsoleUploadResult> {
  return consoleApi<ConsoleUploadResult>('/files/upload?session_id=' + encodeURIComponent(sessionId) + '&path=' + encodeURIComponent(targetPath) + (overwrite ? '&overwrite=true' : ''), { method: 'PUT', raw: file });
}


export type ConsoleMoveResult = { from: string; to: string; size: number; overwritten: boolean; session_id: string };
export function moveConsoleFile(sessionId: string, from: string, to: string, overwrite = false): Promise<ConsoleMoveResult> {
  return consoleApi<ConsoleMoveResult>('/files/move', { method: 'POST', body: { session_id: sessionId, from, to, overwrite } });
}

export type ConsoleFileHistoryReason = 'write' | 'delete' | 'upload' | 'move' | 'sync';
export type ConsoleFileHistoryEntry = { id: string; session_id: string; path: string; size: number; sha256: string; reason: ConsoleFileHistoryReason; created_at: string; mode: number };
export type ConsoleFileHistoryResponse = PageResponse<ConsoleFileHistoryEntry> & { retention: { max_entries: number; max_bytes: number; max_file_bytes: number } };
export type ConsoleFileHistoryPreview = ConsoleFileHistoryEntry & { content: string; binary: boolean; truncated: boolean };
export type ConsoleFileHistoryRestoreResult = { path: string; size: number; revision: string; history_id: string; session_id: string };
/** Read-only view of a verified stored snapshot; binary previews intentionally omit content. */
export function getConsoleFileHistoryPreview(sessionId: string, historyId: string, signal?: AbortSignal): Promise<ConsoleFileHistoryPreview> {
  return consoleApi<ConsoleFileHistoryPreview>('/files/history/' + encodeURIComponent(historyId) + '/preview?session_id=' + encodeURIComponent(sessionId), { signal });
}
export function getConsoleFileHistory(sessionId: string, page: number, pageSize: number, signal?: AbortSignal): Promise<ConsoleFileHistoryResponse> {
  return consoleApi<ConsoleFileHistoryResponse>('/files/history?session_id=' + encodeURIComponent(sessionId) + '&page=' + page + '&page_size=' + pageSize, { signal });
}
export function restoreConsoleFileHistory(sessionId: string, historyId: string): Promise<ConsoleFileHistoryRestoreResult> {
  return consoleApi<ConsoleFileHistoryRestoreResult>('/files/history/restore', { method: 'POST', body: { session_id: sessionId, history_id: historyId } });
}
export type ConsoleFileHistoryDeleteResult = { deleted: true; history_id: string; removed_bytes: number; session_id: string };
export type ConsoleFileHistoryClearResult = { deleted_count: number; removed_bytes: number; session_id: string };
export function deleteConsoleFileHistory(sessionId: string, historyId: string): Promise<ConsoleFileHistoryDeleteResult> {
  return consoleApi<ConsoleFileHistoryDeleteResult>('/files/history/' + encodeURIComponent(historyId) + '?session_id=' + encodeURIComponent(sessionId), { method: 'DELETE' });
}
export function clearConsoleFileHistory(sessionId: string): Promise<ConsoleFileHistoryClearResult> {
  return consoleApi<ConsoleFileHistoryClearResult>('/files/history?session_id=' + encodeURIComponent(sessionId), { method: 'DELETE' });
}
export type ConsoleFileSearchResponse = PageResponse<{ path: string; size: number; revision: string; match_count: number; matches: { line: number; text: string }[] }> & { query: string; total: number; scan: { files_scanned: number; bytes_scanned: number; skipped_large: number; skipped_binary: number; skipped_unreadable: number; truncated: boolean } };
export function getConsoleFileContentSearch(sessionId: string, query: string, page: number, pageSize: number, signal?: AbortSignal): Promise<ConsoleFileSearchResponse> {
  return consoleApi<ConsoleFileSearchResponse>('/files/search?session_id=' + encodeURIComponent(sessionId) + '&q=' + encodeURIComponent(query) + '&page=' + page + '&page_size=' + pageSize, { signal });
}

export type ConsoleArchiveInfo = { files: number; directories: number; original_bytes: number };
export type ConsoleDownloadResult = { filename: string; bytes: number; items: number | null; archive?: ConsoleArchiveInfo };

function downloadFilename(disposition: string | null, fallback: string): string {
  if (disposition) {
    const extended = /filename\*\s*=\s*([^']*)''([^;]+)/i.exec(disposition);
    if (extended?.[2]) {
      try { return decodeURIComponent(extended[2].trim().replace(/^"|"$/g, '')); } catch { /* fall back to the ASCII name */ }
    }
    const quoted = /filename\s*=\s*"([^"]+)"/i.exec(disposition);
    if (quoted?.[1]) return quoted[1];
  }
  return fallback;
}

/** Fetch an authenticated console attachment, then hand it to the browser's download UI. */
export async function downloadConsoleFile(path: string, fallbackName: string): Promise<ConsoleDownloadResult> {
  let res: Response;
  try { res = await fetch('/api/console' + path, { credentials: 'include' }); }
  catch (e: any) { throw new ApiError('下载未完成，请检查网络连接后重试。', 0, 'network_error'); }
  if (!res.ok) {
    let text = ''; try { text = await res.text(); } catch { /* connection closed while reading the error */ }
    let payload: any = null; try { payload = text ? JSON.parse(text) : null; } catch { /* non-JSON proxy error */ }
    const er = payload?.error;
    if (res.status === 401 && typeof window !== 'undefined') window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
    throw new ApiError(er?.message || ('下载失败（HTTP ' + res.status + '）'), res.status, er?.type || 'api_error', er?.code, payload?.request_id);
  }
  let blob: Blob;
  try { blob = await res.blob(); }
  catch (e: any) { throw new ApiError('下载未完成，读取文件时连接中断，请重试。', 0, 'network_error'); }
  const filename = downloadFilename(res.headers.get('Content-Disposition'), fallbackName);
  const count = Number.parseInt(res.headers.get('X-YangCloud-Export-Items') || '', 10);
  const archiveCount = (name: string): number | null => { const n = Number(res.headers.get(name)); return Number.isSafeInteger(n) && n >= 0 ? n : null; };
  const files = archiveCount('X-YangCloud-Archive-Files'); const directories = archiveCount('X-YangCloud-Archive-Directories'); const originalBytes = archiveCount('X-YangCloud-Archive-Bytes');
  const archive = files !== null && directories !== null && originalBytes !== null ? { files, directories, original_bytes: originalBytes } : undefined;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = filename; link.style.display = 'none';
  document.body.appendChild(link);
  try { link.click(); } finally { link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
  return { filename, bytes: blob.size, items: Number.isFinite(count) ? count : null, ...(archive ? { archive } : {}) };
}
