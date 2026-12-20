/**
 * Architecture perspective: a bounded, in-memory, metadata-only observation ring.
 * It is NOT a distributed trace store, exporter or billing source. Calls vanish on
 * restart and old calls roll out; tenant reads only see their own workspace bucket.
 */
import crypto from 'node:crypto';

export const ARCH_CATEGORIES = ['http', 'control', 'runtime', 'model', 'tool', 'workspace', 'webhook'] as const;
export type ArchitectureCategory = typeof ARCH_CATEGORIES[number];
export type ArchitectureOutcome = 'ok' | 'error' | 'cancelled';
export const ARCH_MAX_CALLS_PER_WORKSPACE = 600;
export const ARCH_MAX_ACTIVE_PER_WORKSPACE = 96;
export const ARCH_MAX_WORKSPACES = 64;
export const ARCH_ACTIVE_TTL_MS = 30 * 60_000;
const META_LIMIT = 16;
const META_KEY_RE = /^[a-z][a-z0-9_]{0,31}$/;
export type ArchitectureMeta = Record<string, string | number | boolean | null>;
export type ArchitectureCall = {
  id: string; workspace_id: string; session_id: string | null; turn_id: string | null;
  category: ArchitectureCategory; source: string; target: string; operation: string;
  started_at: string; ended_at: string; duration_ms: number; outcome: ArchitectureOutcome; meta: ArchitectureMeta;
};
export type ArchitectureActive = Omit<ArchitectureCall, 'ended_at' | 'duration_ms' | 'outcome'>;
export type ArchitectureBegin = {
  workspaceId: string; sessionId?: string | null; turnId?: string | null; category: ArchitectureCategory;
  source: string; target: string; operation: string; meta?: ArchitectureMeta;
  /** Explicit start time for hooks replaying a completed observation. */ startedMs?: number;
};
export type ArchitectureObservation = ArchitectureBegin & { durationMs: number; outcome: ArchitectureOutcome; endedAt?: number; endedMs?: number };
export type ArchitectureHandle = { readonly id: string; finish(outcome?: ArchitectureOutcome, extra?: ArchitectureMeta): boolean };

const NOOP: ArchitectureHandle = Object.freeze({ id: '', finish: () => false });
const NODE_RE = /^[a-z][a-z0-9_]{0,31}$/;
function cleanNode(value: string, fallback: string): string { return NODE_RE.test(value) ? value : fallback; }
function cleanMeta(meta: ArchitectureMeta | undefined, max = META_LIMIT): ArchitectureMeta {
  const out: ArchitectureMeta = {}; if (!meta || typeof meta !== 'object') return out;
  let count = 0;
  for (const [key, raw] of Object.entries(meta)) {
    if (count >= max || !META_KEY_RE.test(key)) continue;
    let value: string | number | boolean | null;
    if (typeof raw === 'string') value = raw.slice(0, 160);
    else if (typeof raw === 'number') value = Number.isFinite(raw) ? Math.round(raw * 1000) / 1000 : null;
    else if (typeof raw === 'boolean' || raw === null) value = raw;
    else continue;
    out[key] = value; count++;
  }
  return out;
}
function iso(ms: number): string { return new Date(ms).toISOString(); }

type ActiveRecord = ArchitectureActive & { started_ms?: number };
type Bucket = { calls: ArchitectureCall[]; active: Map<string, ActiveRecord>; dropped: number; touched: number };
export type ArchitectureWindow = { calls: ArchitectureCall[]; active: ArchitectureActive[]; dropped: number; retained: number };

export class ArchitectureHub {
  private buckets = new Map<string, Bucket>();
  private max: number; private maxActive: number; private maxWorkspaces: number;
  constructor(opts: { maxCalls?: number; maxActive?: number; maxWorkspaces?: number } = {}) {
    this.max = Math.max(1, opts.maxCalls ?? ARCH_MAX_CALLS_PER_WORKSPACE);
    this.maxActive = Math.max(1, opts.maxActive ?? ARCH_MAX_ACTIVE_PER_WORKSPACE);
    this.maxWorkspaces = Math.max(1, opts.maxWorkspaces ?? ARCH_MAX_WORKSPACES);
  }
  reset(): void { this.buckets.clear(); }
  private bucket(workspaceId: string, create: boolean, nowMs: number): Bucket | undefined {
    if (typeof workspaceId !== 'string' || !workspaceId || workspaceId.length > 160) return undefined;
    let b = this.buckets.get(workspaceId);
    if (!b && create) {
      while (this.buckets.size >= this.maxWorkspaces) {
        let oldestKey = ''; let oldest = Infinity;
        for (const [key, value] of this.buckets) if (value.touched < oldest) { oldest = value.touched; oldestKey = key; }
        if (!oldestKey) break; this.buckets.delete(oldestKey);
      }
      b = { calls: [], active: new Map(), dropped: 0, touched: nowMs }; this.buckets.set(workspaceId, b);
    }
    if (b) { b.touched = Math.max(b.touched, nowMs); this.prune(b, nowMs); }
    return b;
  }
  private prune(bucket: Bucket, nowMs: number): void {
    for (const [id, active] of bucket.active) if (nowMs - (active.started_ms || 0) > ARCH_ACTIVE_TTL_MS) bucket.active.delete(id);
    // Expire active fields are attached only on live records; strip before returning from the hub.
  }
  begin(input: ArchitectureBegin, nowMs?: number): ArchitectureHandle {
    const clock = nowMs ?? Date.now();
    if (!ARCH_CATEGORIES.includes(input.category)) return NOOP;
    const bucket = this.bucket(input.workspaceId, true, clock); if (!bucket) return NOOP;
    if (bucket.active.size >= this.maxActive) return NOOP;
    const started = Number.isFinite(input.startedMs) ? Math.min(clock, Math.max(0, input.startedMs as number)) : clock;
    const id = 'arc_' + crypto.randomBytes(8).toString('hex');
    const base: ArchitectureCall = {
      id, workspace_id: input.workspaceId, session_id: input.sessionId ? String(input.sessionId).slice(0, 120) : null,
      turn_id: input.turnId ? String(input.turnId).slice(0, 120) : null, category: input.category,
      source: cleanNode(String(input.source || ''), 'unknown'), target: cleanNode(String(input.target || ''), 'unknown'),
      operation: String(input.operation || '调用').slice(0, 100), started_at: iso(started), ended_at: '', duration_ms: 0, outcome: 'ok',
      meta: cleanMeta(input.meta), started_ms: started,
    } as ArchitectureCall;
    bucket.active.set(id, base);
    let done = false;
    // Live handles measure until the caller actually finishes. observe() explicitly replays at its end clock.
    return { id, finish: (outcome = 'ok', extra) => { if (done) return false; done = true; return this.finish(input.workspaceId, id, outcome, extra, Date.now()); } };
  }
  finish(workspaceId: string, id: string, outcome: ArchitectureOutcome = 'ok', extra?: ArchitectureMeta, nowMs = Date.now()): boolean {
    const bucket = this.buckets.get(workspaceId); if (!bucket) return false;
    const active = bucket.active.get(id) as (ArchitectureActive & { started_ms?: number }) | undefined; if (!active) return false;
    bucket.active.delete(id); bucket.touched = Math.max(bucket.touched, nowMs);
    if (!['ok', 'error', 'cancelled'].includes(outcome)) outcome = 'error';
    const started = Number(active.started_ms || nowMs);
    const call: ArchitectureCall = {
      id: active.id, workspace_id: active.workspace_id, session_id: active.session_id, turn_id: active.turn_id,
      category: active.category, source: active.source, target: active.target, operation: active.operation,
      started_at: iso(started), ended_at: iso(nowMs), duration_ms: Math.max(0, nowMs - started), outcome,
      meta: extra && Object.keys(extra).length ? cleanMeta({ ...active.meta, ...extra }, 24) : active.meta,
    };
    bucket.calls.push(call);
    if (bucket.calls.length > this.max) { bucket.calls.splice(0, bucket.calls.length - this.max); bucket.dropped += 1; }
    return true;
  }
  /** Record a call that is already complete (for example an HTTP response or scheduled trigger). */
  observe(input: ArchitectureObservation, nowMs = Date.now()): boolean {
    if (!ARCH_CATEGORIES.includes(input.category) || typeof input.workspaceId !== 'string' || !input.workspaceId) return false;
    const ended = Number.isFinite(input.endedMs) ? Math.max(0, input.endedMs as number) : nowMs;
    const duration = Number.isFinite(input.durationMs) ? Math.max(0, input.durationMs) : 0;
    const handle = this.begin({ ...input, startedMs: ended - duration }, ended); if (!handle.id) return false;
    // begin() already sanitized input.meta; passing it again as extra would widen the initial key cap.
    return this.finish(input.workspaceId, handle.id, input.outcome, undefined, ended);
  }
  cancelTurn(workspaceId: string, turnId: string, nowMs = Date.now()): void {
    const bucket = this.buckets.get(workspaceId); if (!bucket) return;
    for (const [id, active] of [...bucket.active]) if (active.turn_id === turnId) this.finish(workspaceId, id, 'cancelled', { stale_turn: true }, nowMs);
  }
  /** Prune stale active handles and return raw calls/active only for ONE workspace. */
  window(workspaceId: string, opts: { nowMs?: number; windowMs?: number } = {}): ArchitectureWindow {
    const nowMs = opts.nowMs ?? Date.now(); const requested = Math.max(1000, Math.min(15 * 60_000, opts.windowMs ?? 120_000));
    const bucket = this.bucket(workspaceId, false, nowMs); if (!bucket) return { calls: [], active: [], dropped: 0, retained: 0 };
    const cutoff = nowMs - requested;
    const calls = bucket.calls.filter(call => Date.parse(call.ended_at) >= cutoff).map(call => ({ ...call, meta: { ...call.meta } }));
    const active = [...bucket.active.values()].map(item => { const { started_ms: _s, ...rest } = item as any; return { ...rest, meta: { ...rest.meta } }; });
    return { calls, active, dropped: bucket.dropped, retained: bucket.calls.length };
  }
}

const hub = new ArchitectureHub();
export function architectureHub(): ArchitectureHub { return hub; }
export function resetArchitectureTelemetry(): void { hub.reset(); }
export function beginArchitectureCall(input: ArchitectureBegin): ArchitectureHandle { return hub.begin(input); }
export function observeArchitectureCall(input: ArchitectureObservation): boolean { return hub.observe(input); }
export function cancelArchitectureTurn(workspaceId: string, turnId: string): void { hub.cancelTurn(workspaceId, turnId); }
