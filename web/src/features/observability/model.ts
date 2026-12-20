import { formatDateTime } from '../../util';

export const OBS_WINDOWS = [
  { minutes: 15, label: '15 分钟' },
  { minutes: 60, label: '1 小时' },
  { minutes: 360, label: '6 小时' },
  { minutes: 1440, label: '24 小时' },
] as const;

export type ObservabilityCheck = { status: 'ok' | 'error'; latency_ms: number; detail: string };
export type RequestLogEntry = {
  ts: string; event: 'http_request'; level: 'info' | 'error'; kind: 'api' | 'web';
  request_id: string; method: string; path: string; route: string; status: number;
  duration_ms: number; bytes: number; actor: 'session' | 'api_key' | 'anonymous';
  workspace_id: string | null; error_code: string | null; error_type: string | null; aborted: boolean;
};
export type RequestLogPage = {
  data: RequestLogEntry[]; limit: number; scanned: number;
  truncated: boolean; has_more: boolean; generated_at: string; pagination?: import('../../types').PageInfo;
};
export type ObservabilityBucket = {
  bucket: string; requests: number; server_errors: number; client_errors: number; avg_ms: number; p95_ms: number;
};
export type ObservabilityRoute = {
  method: string; route: string; requests: number; server_errors: number; client_errors: number;
  error_rate_pct: number; avg_ms: number; p50_ms: number; p95_ms: number; p99_ms: number; max_ms: number;
};
export type ObservabilityRuntime = {
  sessions: { total: number; idle: number; running: number; rescheduling: number; terminated: number };
  turns: { queued: number; running: number };
  session_errors_24h: number;
  usage_24h: { calls: number; credits: number };
  webhooks: { pending: number; failed: number; delivered: number; endpoints: number; enabled: number; delivery_attempts_24h: number; delivery_success_24h: number };
};
export type ObservabilityProcess = {
  started_at: string; uptime_s: number; pid: number; node_version: string; platform: string; arch: string;
  cpu_count: number; load_avg: number[]; event_loop_utilization_pct: number; cpu_ms: number;
  memory: { rss_bytes: number; heap_used_bytes: number; heap_total_bytes: number; external_bytes: number; array_buffers_bytes: number; system_total_bytes: number; system_free_bytes: number };
};
export type ObservabilityProvider = { id: string; name: string; configured: boolean; status: string };
export type ObservabilityOverview = {
  generated_at: string;
  window: { minutes: number; from: string; to: string };
  traffic: {
    requests: number; server_errors: number; client_errors: number; error_rate_pct: number;
    status_counts: { '2xx': number; '3xx': number; '4xx': number; '5xx': number };
    bytes: number; avg_ms: number; p50_ms: number; p95_ms: number; p99_ms: number; max_ms: number;
  };
  series: { bucket_seconds: number; buckets: ObservabilityBucket[]; scan_truncated: boolean };
  routes: ObservabilityRoute[];
  recent_errors: RequestLogEntry[];
  runtime: ObservabilityRuntime;
  health: { status: 'ok' | 'degraded'; checks: { database: ObservabilityCheck; request_log: ObservabilityCheck }; log_retention_days: number };
  providers: ObservabilityProvider[];
  process: ObservabilityProcess;
};

export function msText(ms?: number | null): string {
  const v = Number(ms) || 0;
  if (v >= 1000) return (v / 1000).toFixed(2) + ' s';
  return v.toFixed(1) + ' ms';
}
export function pctText(v?: number | null): string { return (Number(v) || 0).toFixed(2) + '%'; }
export function bytesText(n?: number | null): string {
  const v = Number(n) || 0;
  if (v >= 1024 * 1024) return (v / 1024 / 1024).toFixed(1) + ' MB';
  if (v >= 1024) return (v / 1024).toFixed(1) + ' KB';
  return Math.round(v) + ' B';
}
export function bucketUnit(seconds: number): string {
  if (seconds >= 3600) return (seconds / 3600) + ' 小时';
  return Math.max(1, Math.round(seconds / 60)) + ' 分钟';
}
export function bucketTime(iso: string, windowMinutes: number): string {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '—';
  const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  return windowMinutes >= 360 ? (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hm : hm;
}
export function fullTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '—';
  return formatDateTime(iso) + ':' + String(d.getSeconds()).padStart(2, '0');
}
export function statusClass(status: number, aborted = false): 'ok' | 'warn' | 'error' | 'aborted' {
  if (aborted || status === 499) return 'aborted';
  if (status >= 500) return 'error';
  if (status >= 400) return 'warn';
  return 'ok';
}
export function actorLabel(actor: string): string {
  if (actor === 'session') return '控制台会话';
  if (actor === 'api_key') return 'API Key';
  return '匿名';
}
