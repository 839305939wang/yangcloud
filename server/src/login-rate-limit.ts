import net from 'node:net';

/** Failed-password budget for one client network prefix within a sliding window. */
export const LOGIN_CLIENT_FAILURE_LIMIT = 20;
export const LOGIN_CLIENT_FAILURE_WINDOW_MS = 5 * 60 * 1000;
const MAX_TRACKED_CLIENTS = 4096;

/**
 * Reduce an Express req.ip value to a stable network bucket. IPv4 is exact; IPv6 shares a /64
 * so rotating the host bits in a typical allocation does not buy a new password budget.
 * IPv4-mapped IPv6 addresses are bucketed as IPv4. Unknown values share one conservative bucket.
 */
export function clientRateLimitKey(address: string | undefined | null): string {
  let text = String(address || '').trim().toLowerCase();
  if (text.startsWith('[') && text.endsWith(']')) text = text.slice(1, -1);
  const zone = text.indexOf('%'); if (zone > 0) text = text.slice(0, zone);
  if (text.startsWith('::ffff:') && net.isIP(text.slice(7)) === 4) text = text.slice(7);
  const family = net.isIP(text);
  if (family === 4) return text;
  if (family !== 6) return 'unknown';
  let input = text;
  if (input.includes('.')) {
    const lastColon = input.lastIndexOf(':');
    const v4 = input.slice(lastColon + 1).split('.').map(Number);
    if (v4.length !== 4 || v4.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return 'unknown';
    input = input.slice(0, lastColon + 1) + ((v4[0] << 8) | v4[1]).toString(16) + ':' + ((v4[2] << 8) | v4[3]).toString(16);
  }
  const halves = input.split('::');
  if (halves.length > 2) return 'unknown';
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const words = halves.length === 2
    ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right]
    : left;
  if (words.length !== 8 || words.some(w => !/^[0-9a-f]{1,4}$/.test(w))) return 'unknown';
  const n = words.map(w => parseInt(w, 16));
  if (n.slice(0, 5).every(x => x === 0) && n[5] === 0xffff) {
    return [n[6] >> 8, n[6] & 255, n[7] >> 8, n[7] & 255].join('.');
  }
  return n.slice(0, 4).map(x => x.toString(16).padStart(4, '0')).join(':') + '/64';
}

export type ClientLoginLimit = { retryAfterSeconds: number };

/**
 * Volatile, bounded, in-process failure counters. No client address is persisted or logged.
 * A successful password check clears that client's bucket. Restart clears all buckets.
 */
export class LoginClientRateLimiter {
  private buckets = new Map<string, number[]>();
  constructor(
    private readonly clock: () => number = Date.now,
    private readonly limit = LOGIN_CLIENT_FAILURE_LIMIT,
    private readonly windowMs = LOGIN_CLIENT_FAILURE_WINDOW_MS,
    private readonly maxClients = MAX_TRACKED_CLIENTS,
  ) {}

  private recent(key: string, at: number): number[] {
    const cutoff = at - this.windowMs;
    let values = this.buckets.get(key);
    if (!values) return [];
    values = values.filter(t => t > cutoff);
    if (values.length) this.buckets.set(key, values); else this.buckets.delete(key);
    return values;
  }

  /** Return retry guidance when this client has spent its failure budget. */
  check(key: string): ClientLoginLimit | null {
    const at = this.clock(); const values = this.recent(key, at);
    if (values.length < this.limit) return null;
    return { retryAfterSeconds: Math.max(1, Math.ceil((values[0] + this.windowMs - at) / 1000)) };
  }

  /** Record one failed password check. Checks at a full budget never call this method. */
  recordFailure(key: string): void {
    const at = this.clock(); const values = this.recent(key, at);
    values.push(at);
    if (values.length > this.limit) values.splice(0, values.length - this.limit);
    if (!this.buckets.has(key) && this.buckets.size >= this.maxClients) {
      for (const [other, times] of this.buckets) if (!times.length || times[times.length - 1] <= at - this.windowMs) this.buckets.delete(other);
      if (this.buckets.size >= this.maxClients) { const oldest = this.buckets.keys().next().value; if (oldest !== undefined) this.buckets.delete(oldest); }
    }
    // Re-insert a touched key so memory pressure discards a genuinely older bucket, not this one.
    this.buckets.delete(key); this.buckets.set(key, values);
  }

  clear(key: string): void { this.buckets.delete(key); }
  get trackedClients(): number { return this.buckets.size; }
}

/** Process-local singleton used by login and password re-authentication. */
export const loginClientLimiter = new LoginClientRateLimiter();
