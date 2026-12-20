export type GateSnapshot = { limit: number; active: number; waiting: number; available: number; closed: boolean };

/**
 * Bounded runtime admission for one YangCloud process.
 * A released permit is handed directly to the oldest waiter (no barging), so a session with a long
 * backlog cannot starve sessions that queued behind it. The gate only counts admitted turns; heavyweight
 * work remains inside each per-session Docker sandbox.
 */
export class ConcurrencyGate {
  readonly limit: number;
  private activeCount = 0;
  private waiters: Array<(admitted: boolean) => void> = [];
  private closed = false;

  constructor(limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('ConcurrencyGate limit must be a positive integer');
    this.limit = limit;
  }

  acquire(): Promise<boolean> {
    if (this.closed) return Promise.resolve(false);
    if (this.activeCount < this.limit) { this.activeCount++; return Promise.resolve(true); }
    return new Promise<boolean>(resolve => { this.waiters.push(resolve); });
  }

  /** Release a permit. A queued waiter receives it atomically; otherwise the active count decreases. */
  release(): void {
    if (this.activeCount <= 0) throw new Error('ConcurrencyGate release without an active permit');
    const next = this.waiters.shift();
    if (next && !this.closed) { next(true); return; }
    this.activeCount--;
  }

  /** Stop admitting work immediately and reject every waiter so shutdown grace is bounded. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    const pending = this.waiters.splice(0);
    for (const resolve of pending) resolve(false);
  }

  snapshot(): GateSnapshot {
    return { limit: this.limit, active: this.activeCount, waiting: this.waiters.length, available: Math.max(0, this.limit - this.activeCount), closed: this.closed };
  }
}

export const DEFAULT_MAX_ACTIVE_TURNS = 4;
export const MAX_ACTIVE_TURNS_LIMIT = 64;

/** Parse YANGCLOUD_MAX_ACTIVE_TURNS. Invalid/non-positive input falls back; values are clamped to a finite bound. */
export function parseConcurrencyLimit(raw: string | undefined, fallback = DEFAULT_MAX_ACTIVE_TURNS): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.max(1, Math.min(MAX_ACTIVE_TURNS_LIMIT, Math.floor(n)));
}
