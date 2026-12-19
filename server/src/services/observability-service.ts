import { all, get } from '../db.ts';
import { providers } from '../model-catalog.ts';
import { checkDatabase, checkRequestLog, processSnapshot } from '../telemetry/runtime.ts';
import { requestLogsSince, requestLogStorageInfo, type RequestLogEntry } from '../telemetry/request-log.ts';

function round(n: number, digits = 1): number { const f = 10 ** digits; return Math.round((Number(n) || 0) * f) / f; }
function pct(part: number, total: number): number { return total > 0 ? round(part / total * 100, 2) : 0; }
function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return round(sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))], 1);
}
function latencySummary(entries: RequestLogEntry[]) {
  const values = entries.map(e => Number(e.duration_ms) || 0).sort((a, b) => a - b);
  return { avg_ms: values.length ? round(values.reduce((a, b) => a + b, 0) / values.length, 1) : 0, p50_ms: percentile(values, .5), p95_ms: percentile(values, .95), p99_ms: percentile(values, .99), max_ms: values.length ? round(values[values.length - 1], 1) : 0 };
}

type Bucket = { bucket: string; requests: number; server_errors: number; client_errors: number; avg_ms: number; p95_ms: number; _latencies: number[]; _sum: number };
function timeSeries(entries: RequestLogEntry[], fromMs: number, windowMs: number) {
  const bucketMs = (windowMs <= 2 * 3600_000 ? 60 : windowMs <= 8 * 3600_000 ? 300 : 1800) * 1000;
  const count = Math.max(1, Math.ceil(windowMs / bucketMs));
  const buckets: Bucket[] = Array.from({ length: count }, (_, i) => ({ bucket: new Date(fromMs + i * bucketMs).toISOString(), requests: 0, server_errors: 0, client_errors: 0, avg_ms: 0, p95_ms: 0, _latencies: [], _sum: 0 }));
  for (const e of entries) {
    const idx = Math.floor((Date.parse(e.ts) - fromMs) / bucketMs); if (idx < 0 || idx >= count) continue;
    const b = buckets[idx]; b.requests++; b._latencies.push(Number(e.duration_ms) || 0); b._sum += Number(e.duration_ms) || 0;
    if (e.status >= 500) b.server_errors++; else if (e.status >= 400) b.client_errors++;
  }
  return { bucket_seconds: bucketMs / 1000, buckets: buckets.map(b => ({ bucket: b.bucket, requests: b.requests, server_errors: b.server_errors, client_errors: b.client_errors, avg_ms: b.requests ? round(b._sum / b.requests, 1) : 0, p95_ms: percentile(b._latencies.sort((x, y) => x - y), .95) })) };
}

function routesSummary(entries: RequestLogEntry[], limit = 10) {
  const groups = new Map<string, { method: string; route: string; entries: RequestLogEntry[] }>();
  for (const e of entries) {
    const key = e.method + ' ' + (e.route || e.path);
    let g = groups.get(key); if (!g) { g = { method: e.method, route: e.route || e.path, entries: [] }; groups.set(key, g); }
    g.entries.push(e);
  }
  return [...groups.values()].map(g => {
    const server = g.entries.filter(e => e.status >= 500).length; const client = g.entries.filter(e => e.status >= 400 && e.status < 500).length;
    return { method: g.method, route: g.route, requests: g.entries.length, server_errors: server, client_errors: client, error_rate_pct: pct(server, g.entries.length), ...latencySummary(g.entries) };
  }).sort((a, b) => b.requests - a.requests || b.server_errors - a.server_errors || a.route.localeCompare(b.route)).slice(0, limit);
}

function runtimeSummary(workspaceId: string, since24hIso: string) {
  const sessions = { total: 0, idle: 0, running: 0, rescheduling: 0, terminated: 0 };
  for (const row of all<{ status: string; n: number }>('SELECT status, COUNT(*) AS n FROM sessions WHERE workspace_id = ? AND deleted_at IS NULL GROUP BY status', workspaceId)) {
    const n = Number(row.n) || 0; sessions.total += n; if (row.status in sessions) (sessions as any)[row.status] = n;
  }
  const turnRows = all<{ status: string; n: number }>("SELECT t.status AS status, COUNT(*) AS n FROM turns t JOIN sessions s ON s.id = t.session_id WHERE s.workspace_id = ? AND t.status IN ('queued','running') GROUP BY t.status", workspaceId);
  const turns = { queued: 0, running: 0 }; for (const r of turnRows) { if (r.status === 'queued' || r.status === 'running') turns[r.status] = Number(r.n) || 0; }
  const sessionErrors = Number(get<any>("SELECT COUNT(*) AS n FROM events e JOIN sessions s ON s.id = e.session_id WHERE s.workspace_id = ? AND e.type = 'session.error' AND e.created_at >= ?", workspaceId, since24hIso)?.n || 0);
  const usage = get<any>('SELECT COUNT(*) AS calls, COALESCE(SUM(credits),0) AS credits FROM usage_ledger WHERE workspace_id = ? AND created_at >= ?', workspaceId, since24hIso) || {};
  const outboxRows = all<{ status: string; n: number }>('SELECT status, COUNT(*) AS n FROM webhook_outbox WHERE workspace_id = ? GROUP BY status', workspaceId);
  const outbox = { pending: 0, failed: 0, delivered: 0 }; for (const r of outboxRows) { if (r.status in outbox) (outbox as any)[r.status] = Number(r.n) || 0; }
  const endpoints = get<any>('SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END),0) AS enabled FROM webhooks WHERE workspace_id = ?', workspaceId) || {};
  const deliveries = get<any>('SELECT COUNT(*) AS attempts, COALESCE(SUM(CASE WHEN d.ok = 1 THEN 1 ELSE 0 END),0) AS succeeded FROM webhook_deliveries d JOIN webhooks w ON w.id = d.webhook_id WHERE w.workspace_id = ? AND d.created_at >= ?', workspaceId, since24hIso) || {};
  return {
    sessions, turns,
    session_errors_24h: sessionErrors,
    usage_24h: { calls: Number(usage.calls || 0), credits: round(Number(usage.credits || 0), 2) },
    webhooks: { ...outbox, endpoints: Number(endpoints.total || 0), enabled: Number(endpoints.enabled || 0), delivery_attempts_24h: Number(deliveries.attempts || 0), delivery_success_24h: Number(deliveries.succeeded || 0) },
  };
}

/** Tenant-scoped traffic from the current request logs plus local process/runtime facts. */
export async function buildObservabilityOverview(workspaceId: string, windowMinutes: number) {
  const nowMs = Date.now(); const windowMs = windowMinutes * 60_000; const sinceMs = nowMs - windowMs; const since24hIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const { data: entries, truncated } = await requestLogsSince(workspaceId, sinceMs);
  const serverErrors = entries.filter(e => e.status >= 500).length;
  const clientErrors = entries.filter(e => e.status >= 400 && e.status < 500).length;
  const statusCounts = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
  for (const e of entries) { const key = Math.floor(e.status / 100) + 'xx'; if (key in statusCounts) statusCounts[key as keyof typeof statusCounts]++; }
  const database = checkDatabase(); const logs = checkRequestLog(); const logInfo = requestLogStorageInfo();
  return {
    generated_at: new Date(nowMs).toISOString(),
    window: { minutes: windowMinutes, from: new Date(sinceMs).toISOString(), to: new Date(nowMs).toISOString() },
    traffic: { requests: entries.length, server_errors: serverErrors, client_errors: clientErrors, error_rate_pct: pct(serverErrors, entries.length), status_counts: statusCounts, bytes: entries.reduce((sum, e) => sum + (Number(e.bytes) || 0), 0), ...latencySummary(entries) },
    series: { ...timeSeries(entries, sinceMs, windowMs), scan_truncated: truncated },
    routes: routesSummary(entries),
    recent_errors: entries.filter(e => e.status >= 500).slice(0, 8),
    runtime: runtimeSummary(workspaceId, since24hIso),
    health: { status: database.status === 'ok' && logs.status === 'ok' ? 'ok' : 'degraded', checks: { database, request_log: logs }, log_retention_days: logInfo.retention_days },
    providers: providers().map(p => ({ id: p.id, name: p.name, configured: p.configured, status: p.status })),
    process: processSnapshot(),
  };
}
