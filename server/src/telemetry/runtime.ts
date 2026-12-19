import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { get } from '../db.ts';
import { requestLogStorageInfo } from './request-log.ts';
import { APP_VERSION } from '../version.ts';

const STARTED_MS = Date.now();
const STARTED_CPU = process.cpuUsage();

export type CheckResult = { status: 'ok' | 'error'; latency_ms: number; detail: string };

function round(n: number, digits = 1): number { const f = 10 ** digits; return Math.round(n * f) / f; }
function bytes(n: number): number { return Math.max(0, Math.round(Number(n) || 0)); }

/** Cheap liveness/runtime facts. This never calls a model provider or reads secrets. */
export function processSnapshot() {
  const memory = process.memoryUsage();
  const cpu = process.cpuUsage(STARTED_CPU);
  let elu = 0; try { elu = performance.eventLoopUtilization().utilization; } catch { elu = 0; }
  const load = os.loadavg();
  return {
    started_at: new Date(STARTED_MS).toISOString(),
    uptime_s: Math.max(0, Math.floor((Date.now() - STARTED_MS) / 1000)),
    pid: process.pid,
    node_version: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu_count: Math.max(1, typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length),
    load_avg: load.slice(0, 3).map((n: number) => round(Number(n) || 0, 2)),
    event_loop_utilization_pct: round(Math.max(0, Math.min(1, elu)) * 100, 1),
    memory: {
      rss_bytes: bytes(memory.rss), heap_used_bytes: bytes(memory.heapUsed), heap_total_bytes: bytes(memory.heapTotal),
      external_bytes: bytes(memory.external), array_buffers_bytes: bytes(memory.arrayBuffers),
      system_total_bytes: bytes(os.totalmem()), system_free_bytes: bytes(os.freemem()),
    },
    cpu_ms: round((cpu.user + cpu.system) / 1000, 1),
  };
}

export function checkDatabase(): CheckResult {
  const started = process.hrtime.bigint();
  try {
    const row = get<{ ok: number }>('SELECT 1 AS ok');
    if (!row || Number(row.ok) !== 1) throw new Error('probe failed');
    return { status: 'ok', latency_ms: round(Number(process.hrtime.bigint() - started) / 1e6, 2), detail: 'SQLite SELECT 1' };
  } catch {
    return { status: 'error', latency_ms: round(Number(process.hrtime.bigint() - started) / 1e6, 2), detail: 'Database probe failed' };
  }
}

export function checkRequestLog(): CheckResult {
  const storage = requestLogStorageInfo();
  return storage.status === 'ok'
    ? { status: 'ok', latency_ms: 0, detail: 'Structured JSONL · ' + storage.retention_days + ' day retention' }
    : { status: 'error', latency_ms: 0, detail: 'Request log storage is unavailable' };
}

export function readinessSnapshot() {
  const database = checkDatabase();
  const request_log = checkRequestLog();
  const ok = database.status === 'ok' && request_log.status === 'ok';
  return { ok, status: ok ? 'ready' : 'not_ready', name: 'yangcloud', version: APP_VERSION, time: new Date().toISOString(), checks: { database, request_log } };
}
