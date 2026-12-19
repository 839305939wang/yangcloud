import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';

export function now(): string { return new Date().toISOString(); }
export function rid(prefix: string, bytes = 12): string { return prefix + '_' + crypto.randomBytes(bytes).toString('hex'); }
export function shortId(prefix: string): string { return rid(prefix, 5); }
export function sleep(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }
export function parseJson<T = any>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try { return JSON.parse(value) as T; } catch { return fallback; }
}
export function asInt(value: any, fallback: number): number {
  const n = Number(value); return Number.isFinite(n) ? Math.trunc(n) : fallback;
}
export function round2(n: number): number { return Math.round((n + Number.EPSILON) * 100) / 100; }
export function truncate(s: string, n: number): string { return s.length > n ? s.slice(0, n) + '\n…（已截断）' : s; }
export function normalizeWs(s: string | null): string | null { return s ? s.trim().replace(/\s+/g, ' ') : null; }

export class AppError extends Error {
  status: number; type: string; code?: string; details?: unknown;
  constructor(status: number, message: string, opts: { type?: string; code?: string; details?: unknown } = {}) {
    super(message); this.status = status; this.type = opts.type || 'invalid_request_error'; this.code = opts.code; this.details = opts.details;
  }
}

export function escapeLike(s: string): string { return s.replace(/[%_\\]/g, '\\$&'); }

export function providerCredential(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  try {
    const text = fs.readFileSync(os.homedir() + '/.dsh/.credentials.yaml', 'utf8');
    const m = text.match(new RegExp('^  ' + name + ':\\s*(.+)$', 'm'));
    return m ? m[1].trim().replace(/^['\"]|['\"]$/g, '') : undefined;
  } catch { return undefined; }
}
