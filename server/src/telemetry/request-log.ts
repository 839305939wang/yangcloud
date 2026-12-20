import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { observeArchitectureCall } from './architecture.ts';

/**
 * Structured HTTP request logs: one redacted JSON line per finished (or aborted)
 * request, filed by UTC day. No bodies, headers, query strings or tokens are written.
 * Query helpers read a bounded newest-first window and never trust stored JSON.
 */
export type RequestLogKind = 'api' | 'web';
export type RequestLogActor = 'session' | 'api_key' | 'anonymous';
export type RequestLogEntry = {
  ts: string; event: 'http_request'; level: 'info' | 'error'; kind: RequestLogKind;
  request_id: string; method: string; path: string; route: string; status: number;
  duration_ms: number; bytes: number; actor: RequestLogActor; workspace_id: string | null;
  error_code: string | null; error_type: string | null; aborted: boolean;
};

export type RequestLogFilter = {
  workspaceId: string; limit?: number; q?: string; method?: string;
  statusClass?: '2xx' | '3xx' | '4xx' | '5xx'; scope?: 'api' | 'all';
  page?: number; pageSize?: number;
};

export type RequestLogPage = {
  data: RequestLogEntry[]; limit: number; scanned: number;
  truncated: boolean; has_more: boolean; generated_at: string;
  total: number; page: number; page_size: number;
};

function intEnv(name: string, fallback: number, min: number, max: number): number {
  const n = Number(process.env[name]); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
}

export const LOG_DIR = process.env.YANGCLOUD_LOG_DIR
  ? path.resolve(process.env.YANGCLOUD_LOG_DIR)
  : path.join(process.env.YANGCLOUD_DATA_DIR || path.resolve(process.cwd(), 'data'), 'logs');
export const LOG_RETENTION_DAYS = intEnv('YANGCLOUD_LOG_RETENTION_DAYS', 14, 1, 90);
const MAX_SCAN_LINES = intEnv('YANGCLOUD_LOG_SCAN_LINES', 20000, 100, 200000);
const MAX_SCAN_BYTES = intEnv('YANGCLOUD_LOG_SCAN_BYTES', 16 * 1024 * 1024, 64 * 1024, 64 * 1024 * 1024);
const FILE_RE = /^requests-(\d{4}-\d{2}-\d{2})\.log$/;
const DAY_MS = 24 * 60 * 60 * 1000;

let initialized = false;
let writeQueue: Promise<void> = Promise.resolve();
let logWriteError: string | null = null;
let prunedDate = '';

function logFileName(day: string): string { return 'requests-' + day + '.log'; }
function errorText(e: unknown): string { return String((e as any)?.message || e).slice(0, 240); }
function appendLine(file: string, line: string): Promise<void> { return fs.promises.appendFile(file, line, { encoding: 'utf8', mode: 0o600 }); }

async function pruneOldLogs(today: string): Promise<void> {
  const [y, m, d] = today.split('-').map(Number);
  const cutoff = new Date(Date.UTC(y, m - 1, d) - (LOG_RETENTION_DAYS - 1) * DAY_MS).toISOString().slice(0, 10);
  try {
    const names = await fs.promises.readdir(LOG_DIR);
    await Promise.all(names.map(async name => {
      const match = FILE_RE.exec(name); if (!match || match[1] >= cutoff) return;
      await fs.promises.unlink(path.join(LOG_DIR, name)).catch(() => {});
    }));
  } catch (e) { logWriteError = 'retention: ' + errorText(e); }
}

/** Create the log directory and apply the retention policy once at process start. */
export function initRequestLogging(): void {
  if (initialized) return; initialized = true;
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true, mode: 0o700 });
    fs.accessSync(LOG_DIR, fs.constants.W_OK);
    logWriteError = null;
  } catch (e) { logWriteError = 'directory: ' + errorText(e); console.warn('[telemetry] request log directory is not writable:', logWriteError); return; }
  const today = new Date().toISOString().slice(0, 10); prunedDate = today;
  void pruneOldLogs(today);
}

function validInboundId(v: string | undefined): v is string {
  return !!v && /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(v);
}

function normalizeRoutePath(p: string): string {
  return p.replace(/\/(?:[a-z]+_)?[a-f0-9]{16,}(?=\/|$)/gi, '/:id').replace(/\/\d+(?=\/|$)/g, '/:id').slice(0, 300);
}

function enqueue(entry: RequestLogEntry): void {
  const day = entry.ts.slice(0, 10);
  const line = JSON.stringify(entry) + '\n';
  writeQueue = writeQueue.then(async () => {
    await fs.promises.mkdir(LOG_DIR, { recursive: true, mode: 0o700 });
    await appendLine(path.join(LOG_DIR, logFileName(day)), line);
    logWriteError = null;
    if (day !== prunedDate) { prunedDate = day; await pruneOldLogs(day); }
  }).catch(e => { logWriteError = errorText(e); console.error('[telemetry] request log write failed:', logWriteError); });
}

/** First middleware: correlation id for every response plus one structured log record. */
export function requestLoggingMiddleware(): express.RequestHandler {
  return (req, res, next) => {
    const started = process.hrtime.bigint();
    const originalPath = String(req.originalUrl || req.url || '/').split('?')[0].slice(0, 500);
    const inbound = req.header('x-request-id');
    const requestId = validInboundId(inbound) ? inbound : crypto.randomUUID();
    res.locals.requestId = requestId; res.setHeader('x-request-id', requestId);
    let recorded = false;
    const finalize = (aborted: boolean): void => {
      if (recorded) return; recorded = true;
      try {
        const locals = res.locals as any;
        // Router state (baseUrl/route) may already be restored when finish fires; use the immutable original path.
        const route = normalizeRoutePath(originalPath || '/');
        const status = aborted ? 499 : Number(res.statusCode) || 0;
        const duration = Number(process.hrtime.bigint() - started) / 1e6;
        const length = Number(res.getHeader('content-length') || 0);
        const actor: RequestLogActor = locals.telemetryActor === 'session' || locals.telemetryActor === 'api_key' ? locals.telemetryActor : 'anonymous';
        const entry: RequestLogEntry = {
          ts: new Date().toISOString(), event: 'http_request', level: status >= 500 ? 'error' : 'info',
          kind: originalPath.startsWith('/api/') ? 'api' : 'web',
          request_id: requestId, method: String(req.method || '').toUpperCase(), path: originalPath,
          route: route.slice(0, 300), status, duration_ms: Math.round(duration * 100) / 100,
          bytes: Number.isFinite(length) && length > 0 ? Math.floor(length) : 0, actor,
          workspace_id: typeof locals.telemetryWorkspaceId === 'string' ? locals.telemetryWorkspaceId : null,
          error_code: typeof locals.telemetryErrorCode === 'string' ? locals.telemetryErrorCode.slice(0, 80) : null,
          error_type: typeof locals.telemetryErrorType === 'string' ? locals.telemetryErrorType.slice(0, 80) : null,
          aborted: !!aborted,
        };
        enqueue(entry);
        // Architecture perspective reuses redacted route metadata only. Its own polling
        // and SSE streams are omitted so looking at the instrument does not become the signal.
        if (entry.kind === 'api' && entry.workspace_id && actor !== 'anonymous'
          && !entry.path.startsWith('/api/health') && !entry.path.startsWith('/api/console/architecture')
          && !entry.path.endsWith('/events/stream')) {
          const endedMs = Date.now();
          observeArchitectureCall({
            workspaceId: entry.workspace_id, category: 'http', source: actor === 'api_key' ? 'external_api' : 'console', target: 'api',
            operation: entry.method + ' ' + entry.route, startedMs: endedMs - duration, endedMs,
            durationMs: Math.round(duration), outcome: aborted ? 'cancelled' : entry.status >= 400 ? 'error' : 'ok',
            meta: { http_method: entry.method, http_status: entry.status, route: entry.route, request_id: entry.request_id },
          });
        }
      } catch (e) { console.error('[telemetry] could not record request:', errorText(e)); }
    };
    res.once('finish', () => finalize(false));
    res.once('close', () => { if (!res.writableFinished) finalize(true); });
    next();
  };
}

/** Wait for queued appends (tests and shutdown). Never throws. */
export async function flushRequestLogs(): Promise<void> { await writeQueue.catch(() => {}); }

export function requestLogStorageInfo(): { retention_days: number; status: 'ok' | 'error'; error: string | null; format: string } {
  return { retention_days: LOG_RETENTION_DAYS, status: logWriteError ? 'error' : 'ok', error: logWriteError, format: 'JSONL · UTC daily · metadata only' };
}

type LogFile = { name: string; day: string; full: string };
async function listLogFiles(): Promise<LogFile[]> {
  let names: string[];
  try { names = await fs.promises.readdir(LOG_DIR); } catch { return []; }
  const out: LogFile[] = [];
  for (const name of names) { const m = FILE_RE.exec(name); if (m) out.push({ name, day: m[1], full: path.join(LOG_DIR, name) }); }
  return out.sort((a, b) => b.day.localeCompare(a.day) || b.name.localeCompare(a.name));
}

/** Newest -> oldest bounded scan. The visitor returns false to stop immediately. */
async function scanNewest(workspaceId: string, sinceMs: number | null, visit: (entry: RequestLogEntry) => boolean): Promise<{ scanned: number; truncated: boolean }> {
  await flushRequestLogs();
  const files = await listLogFiles();
  let linesBudget = MAX_SCAN_LINES; let bytesBudget = MAX_SCAN_BYTES; let scanned = 0; let truncated = false; let stopped = false;
  for (const file of files) {
    if (stopped) break;
    if (sinceMs !== null) { const [y, m, d] = file.day.split('-').map(Number); if (Date.UTC(y, m - 1, d) + DAY_MS <= sinceMs) break; }
    let stat: fs.Stats; try { stat = await fs.promises.stat(file.full); } catch { continue; }
    if (!stat.isFile() || stat.size === 0) continue;
    const readLength = Math.min(stat.size, bytesBudget);
    if (readLength <= 0) { truncated = true; break; }
    bytesBudget -= readLength; const partialHead = readLength < stat.size;
    let text = ''; let handle: fs.promises.FileHandle | null = null;
    try {
      handle = await fs.promises.open(file.full, 'r');
      const buf = Buffer.alloc(readLength);
      await handle.read(buf, 0, readLength, stat.size - readLength);
      text = buf.toString('utf8');
    } catch { continue; } finally { await handle?.close().catch(() => {}); }
    if (partialHead) { const nl = text.indexOf('\n'); text = nl >= 0 ? text.slice(nl + 1) : ''; truncated = true; }
    const lines = text.split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (stopped) break;
      const raw = lines[i]; if (!raw) continue;
      if (linesBudget <= 0) { truncated = true; stopped = true; break; }
      linesBudget--;
      let entry: RequestLogEntry;
      try { entry = JSON.parse(raw); } catch { continue; }
      if (!entry || entry.event !== 'http_request' || typeof entry.ts !== 'string') continue;
      const at = Date.parse(entry.ts); if (!Number.isFinite(at)) continue;
      if (sinceMs !== null && at < sinceMs) { stopped = true; break; }
      if (entry.workspace_id !== workspaceId) continue;
      scanned++;
      if (visit(entry) === false) { stopped = true; break; }
    }
  }
  return { scanned, truncated };
}

/** Tenant-scoped newest-first log search. The caller supplies the already-authenticated workspace. */
export async function queryRequestLogs(filter: RequestLogFilter): Promise<RequestLogPage> {
  const limit = filter.limit ?? 100; const term = (filter.q || '').trim().toLowerCase();
  const scope = filter.scope || 'api'; const cls = filter.statusClass; const method = filter.method?.toUpperCase();
  const pagedMode = filter.page !== undefined || filter.pageSize !== undefined;
  const page = filter.page ?? 1; const pageSize = filter.pageSize ?? limit; const offset = (page - 1) * pageSize;
  const data: RequestLogEntry[] = []; let hasMore = false; let counted = 0;
  const scan = await scanNewest(filter.workspaceId, null, entry => {
    if (scope === 'api' && entry.kind !== 'api') return true;
    if (method && entry.method !== method) return true;
    if (cls) { const code = Math.floor(Number(entry.status) / 100); if (String(code) + 'xx' !== cls) return true; }
    if (term) { const hay = [entry.request_id, entry.request_id, entry.route, entry.path, entry.error_code || '', entry.error_type || '', entry.method, String(entry.status)].join(' ').toLowerCase(); if (!hay.includes(term)) return true; }
    counted++;
    if (pagedMode) {
      if (counted > offset && data.length < pageSize) data.push(entry);
      return true;
    }
    if (data.length >= limit) { hasMore = true; return false; }
    data.push(entry); return true;
  });
  if (pagedMode) hasMore = offset + data.length < counted || (scan.truncated && data.length >= pageSize);
  return {
    data, limit: pagedMode ? pageSize : limit, scanned: scan.scanned, truncated: scan.truncated,
    has_more: hasMore, generated_at: new Date().toISOString(), total: counted, page: pagedMode ? page : 1, page_size: pagedMode ? pageSize : limit,
  };
}

/** Read only API requests attributed to the current workspace and inside [sinceMs, now]. */
export async function requestLogsSince(workspaceId: string, sinceMs: number): Promise<{ data: RequestLogEntry[]; truncated: boolean }> {
  const data: RequestLogEntry[] = [];
  const scan = await scanNewest(workspaceId, sinceMs, entry => { if (entry.kind === 'api') data.push(entry); return true; });
  return { data, truncated: scan.truncated };
}
