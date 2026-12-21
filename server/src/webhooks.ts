import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { all, get, run } from './db.ts';
import { now, rid } from './util.ts';
import { beginArchitectureCall } from './telemetry/architecture.ts';

/** YangCloud business-event names supported by this self-hosted build. */
export const WEBHOOK_EVENT_TYPES = [
  'session.created', 'session.updated', 'session.archived', 'session.deleted',
  'session.status_run_started', 'session.status_idled', 'session.status_rescheduled',
  'agent.created', 'agent.updated', 'agent.archived',
  'deployment.created', 'deployment.updated', 'deployment.paused', 'deployment.unpaused',
  'environment.created', 'environment.updated', 'environment.archived', 'environment.deleted',
  'memory_store.created', 'memory_store.deleted',
];
export const WEBHOOK_DEFAULT_EVENTS = ['session.status_idled'];
const RETRYABLE_NETWORK_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH']);

export function newWebhookSecret(): string { return 'whsec_' + crypto.randomBytes(24).toString('base64'); }

/** Standard Webhooks v1: HMAC-SHA256 over `${id}.${timestamp}.${rawBody}`. */
export function signWebhook(secret: string, id: string, timestamp: string, rawBody: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const digest = crypto.createHmac('sha256', key).update(id + '.' + timestamp + '.' + rawBody).digest('base64');
  return 'v1,' + digest;
}

export function isPublicAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number); if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;
    const [a, b] = p;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 0 && (p[2] === 0 || p[2] === 2)) return false;
    if (a === 192 && b === 168) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a === 198 && b === 51 && p[2] === 100) return false;
    if (a === 203 && b === 0 && p[2] === 113) return false;
    return true;
  }
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return false;
    const embedded = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (embedded) return isPublicAddress(embedded[1]);
    if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb') || ip.startsWith('ff')) return false;
    if (ip.startsWith('2001:db8:') || ip === '2001:db8::') return false;
    return true;
  }
  return false;
}

type WebhookConfig = { id: string; workspace_id: string; events: string; url: string; secret: string | null };

/** Queue one outbox row per enabled endpoint subscribed to this business event. */
export function emitWebhookEvent(workspaceId: string, eventType: string, resourceId: string): void {
  if (!WEBHOOK_EVENT_TYPES.includes(eventType)) return;
  try {
    const hooks = all<WebhookConfig>('SELECT id, workspace_id, events, url, secret FROM webhooks WHERE workspace_id = ? AND enabled = 1', workspaceId);
    for (const hook of hooks) {
      let subscribed: string[] = []; try { const parsed = JSON.parse(hook.events || '[]'); if (Array.isArray(parsed)) subscribed = parsed.map(String); } catch {}
      if (!subscribed.includes(eventType)) continue;
      const ts = now(); const id = rid('whe');
      run('INSERT INTO webhook_outbox (id, webhook_id, workspace_id, event_type, resource_id, created_at, attempts, max_attempts, next_attempt_at, status, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', id, hook.id, workspaceId, eventType, resourceId, ts, 0, 3, ts, 'pending', ts);
    }
  } catch (error: any) { console.error('[webhooks] enqueue failed:', error?.message || error); }
}

export function emitSessionStatusWebhook(sessionId: string, sseType: string): void {
  const map: Record<string, string> = { 'session.status_running': 'session.status_run_started', 'session.status_idle': 'session.status_idled', 'session.status_rescheduled': 'session.status_rescheduled', 'session.status_terminated': 'session.status_terminated' };
  const type = map[sseType]; if (!type) return;
  const s = get<{ workspace_id: string }>('SELECT workspace_id FROM sessions WHERE id = ?', sessionId);
  if (s) emitWebhookEvent(s.workspace_id, type, sessionId);
}

function scaleMs(lo: number, hi: number): number {
  const scale = Math.max(0, Number(process.env.YANGCLOUD_WEBHOOK_RETRY_SCALE || 1) || 1);
  return Math.round((lo + Math.random() * (hi - lo)) * scale);
}

function allowPrivateTargets(): boolean { return process.env.YANGCLOUD_WEBHOOK_ALLOW_PRIVATE === '1'; }

type ResolvedTarget = { address: string; family: number };
async function resolveTargets(hostname: string): Promise<ResolvedTarget[]> {
  const host = hostname.replace(/^\[|\]$/g, '');
  const literal = net.isIP(host);
  if (literal) return [{ address: host, family: literal }];
  const records = await dns.lookup(host, { all: true, verbatim: true });
  if (!records.length) throw new Error('接收地址无法解析。');
  return records.map(r => ({ address: r.address, family: r.family }));
}

/**
 * POSTs to the already-validated address. The custom lookup always returns the
 * pinned address, so a DNS answer cannot change between our SSRF check and the
 * actual socket connect (DNS rebinding). Redirects are never followed.
 */
function postJsonPinned(url: URL, target: ResolvedTarget, raw: string, headers: Record<string, string>, timeoutMs: number): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    let settled = false;
    let timer: NodeJS.Timeout | null = null;
    function done(error: any, value?: { status: number; text: string }): void {
      if (settled) return; settled = true; if (timer) clearTimeout(timer);
      if (error) reject(error); else resolve(value!);
    }
    const req = transport.request({
      protocol: url.protocol,
      hostname: url.hostname.replace(/^\[|\]$/g, ''),
      port: url.port ? Number(url.port) : undefined,
      path: url.pathname + url.search,
      method: 'POST',
      headers: { ...headers, host: url.host, 'content-length': Buffer.byteLength(raw) },
      lookup: ((_hostname: string, options: any, callback: any) => {
        if (options?.all) callback(null, [{ address: target.address, family: target.family }]);
        else callback(null, target.address, target.family);
      }) as any,
      agent: false,
    }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => { if (text.length < 4000) text += chunk.slice(0, 4000 - text.length); });
      res.on('end', () => done(null, { status: res.statusCode || 0, text }));
      res.on('error', (error) => done(error));
    });
    timer = setTimeout(() => { const error: any = new Error('webhook delivery timeout'); error.code = 'ETIMEDOUT'; req.destroy(error); }, timeoutMs);
    timer.unref();
    req.on('error', (error) => done(error));
    req.end(raw);
  });
}

export type WebhookReplayReason = 'webhook_not_found' | 'event_not_found' | 'webhook_disabled' | 'not_failed' | 'state_changed';
export type WebhookReplayResult = { replayed: true; row: any } | { replayed: false; reason: WebhookReplayReason };

/** Public outbox shape; never includes endpoint URLs, signing secrets or delivery bodies. */
export function webhookOutboxPublic(row: any): any {
  return { id: row.id, webhook_id: row.webhook_id, event_type: row.event_type, resource_id: row.resource_id, created_at: row.created_at, attempts: Number(row.attempts || 0), max_attempts: Number(row.max_attempts || 0), next_attempt_at: row.next_attempt_at ?? null, status: row.status, last_status: row.last_status ?? null, last_error: row.last_error ?? null, delivered_at: row.delivered_at ?? null, updated_at: row.updated_at, replay_count: Number(row.replay_count || 0), last_replayed_at: row.last_replayed_at ?? null };
}

/**
 * Manually requeue one terminally failed event. The conditional UPDATE is the claim: a concurrent
 * click or worker observation cannot queue it twice. Each manual requeue extends the total attempt
 * ceiling by exactly one, so a failed manual attempt returns to failed without resuming auto-retries.
 */
export function replayFailedWebhookEvent(workspaceId: string, webhookId: string, eventId: string): WebhookReplayResult {
  const hook = get<any>('SELECT id, enabled FROM webhooks WHERE id = ? AND workspace_id = ?', webhookId, workspaceId);
  if (!hook) return { replayed: false, reason: 'webhook_not_found' };
  const row = get<any>('SELECT id, status FROM webhook_outbox WHERE id = ? AND webhook_id = ? AND workspace_id = ?', eventId, webhookId, workspaceId);
  if (!row) return { replayed: false, reason: 'event_not_found' };
  if (row.status !== 'failed') return { replayed: false, reason: 'not_failed' };
  if (!hook.enabled) return { replayed: false, reason: 'webhook_disabled' };
  const ts = now();
  const result = run("UPDATE webhook_outbox SET status = 'pending', next_attempt_at = ?, max_attempts = attempts + 1, replay_count = replay_count + 1, last_replayed_at = ?, updated_at = ? WHERE id = ? AND webhook_id = ? AND workspace_id = ? AND status = 'failed' AND EXISTS (SELECT 1 FROM webhooks w WHERE w.id = webhook_outbox.webhook_id AND w.workspace_id = ? AND w.enabled = 1)", ts, ts, ts, eventId, webhookId, workspaceId, workspaceId);
  if (Number(result.changes || 0) !== 1) {
    const latestHook = get<any>('SELECT enabled FROM webhooks WHERE id = ? AND workspace_id = ?', webhookId, workspaceId);
    if (!latestHook) return { replayed: false, reason: 'webhook_not_found' };
    const latest = get<any>('SELECT status FROM webhook_outbox WHERE id = ? AND webhook_id = ? AND workspace_id = ?', eventId, webhookId, workspaceId);
    if (!latest) return { replayed: false, reason: 'event_not_found' };
    if (!latestHook.enabled) return { replayed: false, reason: 'webhook_disabled' };
    if (latest.status !== 'failed') return { replayed: false, reason: 'not_failed' };
    return { replayed: false, reason: 'state_changed' };
  }
  return { replayed: true, row: get<any>('SELECT * FROM webhook_outbox WHERE id = ?', eventId) };
}

function bodyFor(row: any): string { return JSON.stringify({ id: row.id, created_at: row.created_at, type: 'event', data: { id: row.resource_id, type: row.event_type } }); }

async function deliverOne(row: any): Promise<void> {
  const previousAttempts = Number(row.attempts || 0); const attempt = previousAttempts + 1; const startedMs = Date.now();
  const archCall = beginArchitectureCall({ workspaceId: String(row.workspace_id || ''), category: 'webhook', source: 'webhooks', target: 'webhook_receiver', operation: '投递 Webhook 事件', startedMs, meta: { event_type: String(row.event_type || ''), attempt } });
  const maxAttempts = Math.max(1, Number(row.max_attempts || 3));
  let statusCode: number | null = null; let ok = false; let errorText = ''; let retryable = true; let disableReason = ''; let permanentError = false;
  const raw = bodyFor(row);
  try {
    const url = new URL(String(row.url));
    if (!['http:', 'https:'].includes(url.protocol)) throw Object.assign(new Error('不支持的 Webhook 接收地址协议。'), { permanent: true });
    if (url.username || url.password) throw Object.assign(new Error('接收地址不能包含内嵌用户名或密码。'), { permanent: true });
    const targets = await resolveTargets(url.hostname);
    if (!allowPrivateTargets() && targets.some(target => !isPublicAddress(target.address))) {
      disableReason = '接收地址解析到非公网 IP，已自动暂停该 Webhook。'; permanentError = true; errorText = disableReason;
    } else {
      const pinned = targets.find(target => target.family === 4) || targets[0];
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = signWebhook(String(row.secret || ''), row.id, timestamp, raw);
      const timeoutMs = Math.max(100, Math.min(30000, Number(process.env.YANGCLOUD_WEBHOOK_TIMEOUT_MS || 30000) || 30000));
      try {
        const response = await postJsonPinned(url, pinned, raw, { 'content-type': 'application/json; charset=utf-8', 'user-agent': 'YangCloudAgents-Webhook/2.0', 'webhook-id': row.id, 'webhook-timestamp': timestamp, 'webhook-signature': signature, 'webhook-event-type': row.event_type }, timeoutMs);
        statusCode = response.status; ok = statusCode >= 200 && statusCode < 300;
        if (!ok) {
          errorText = 'HTTP ' + statusCode + (response.text ? ' · ' + response.text.slice(0, 300) : '');
          if (statusCode >= 300 && statusCode < 400) { retryable = false; disableReason = '接收端返回重定向（HTTP ' + statusCode + '），已自动暂停该 Webhook。'; }
        }
      } catch (error: any) {
        errorText = (error?.code === 'ETIMEDOUT' || error?.name === 'AbortError') ? '投递超时（' + timeoutMs + ' ms）' : '网络错误：' + (error?.cause?.code || error?.code || error?.message || String(error));
      }
    }
  } catch (error: any) {
    errorText = String(error?.message || error); retryable = !error?.permanent; permanentError = !!error?.permanent;
  }
  const ts = now(); const durationMs = Date.now() - startedMs; const finalOk = ok;
  const nextAttempts = attempt;
  let nextStatus: string; let nextAttemptAt: string | null = null;
  if (finalOk) nextStatus = 'delivered';
  else if (retryable && !permanentError && nextAttempts < maxAttempts) { nextStatus = 'pending'; nextAttemptAt = new Date(Date.now() + (nextAttempts === 1 ? scaleMs(5000, 10000) : scaleMs(10000, 20000))).toISOString(); }
  else nextStatus = 'failed';
  try {
    run('INSERT INTO webhook_deliveries (id, webhook_id, event_type, status_code, ok, created_at, event_id, attempt, duration_ms, error) VALUES (?,?,?,?,?,?,?,?,?,?)', rid('whd'), row.webhook_id, row.event_type, statusCode, finalOk ? 1 : 0, ts, row.id, attempt, durationMs, finalOk ? null : errorText.slice(0, 1000));
    run('UPDATE webhook_outbox SET attempts = ?, status = ?, next_attempt_at = ?, last_status = ?, last_error = ?, delivered_at = CASE WHEN ? = \'delivered\' THEN ? ELSE delivered_at END, updated_at = ? WHERE id = ?', attempt, nextStatus, nextAttemptAt, statusCode, finalOk ? null : errorText.slice(0, 1000), nextStatus, ts, ts, row.id);
    if (disableReason) run('UPDATE webhooks SET last_status = ?, last_delivery_at = ?, last_error = ?, enabled = 0, disabled_reason = ?, updated_at = ? WHERE id = ?', statusCode, ts, disableReason, disableReason, ts, row.webhook_id);
    else if (finalOk) run('UPDATE webhooks SET last_status = ?, last_delivery_at = ?, last_error = NULL, disabled_reason = NULL, updated_at = ? WHERE id = ?', statusCode, ts, ts, row.webhook_id);
    else run('UPDATE webhooks SET last_status = ?, last_delivery_at = ?, last_error = ?, updated_at = ? WHERE id = ?', statusCode, ts, errorText.slice(0, 1000), ts, row.webhook_id);
  } catch (error: any) { console.error('[webhooks] persist delivery failed:', error?.message || error); }
  archCall.finish(finalOk ? 'ok' : 'error', { http_status: statusCode ?? 0, attempt, final_status: nextStatus });
}

let ticking = false;
/** Deliver every currently due outbox item. Exported for deterministic tests. */
export async function processDueWebhooks(limit = 20): Promise<void> {
  if (ticking) return; ticking = true;
  try {
    const rows = all<any>("SELECT o.*, w.url, w.secret FROM webhook_outbox o JOIN webhooks w ON w.id = o.webhook_id WHERE o.status = 'pending' AND (o.next_attempt_at IS NULL OR o.next_attempt_at <= ?) ORDER BY o.created_at ASC, o.rowid ASC LIMIT ?", now(), limit);
    for (const row of rows) await deliverOne(row);
  } catch (error: any) { console.error('[webhooks] worker tick failed:', error?.message || error); } finally { ticking = false; }
}

let workerTimer: NodeJS.Timeout | null = null;
export function startWebhookWorker(): void {
  if (workerTimer) return;
  const pollMs = Math.max(20, Number(process.env.YANGCLOUD_WEBHOOK_POLL_MS || 1000) || 1000);
  workerTimer = setInterval(() => { void processDueWebhooks(); }, pollMs); workerTimer.unref();
  void processDueWebhooks();
}
export function stopWebhookWorker(): void { if (workerTimer) { clearInterval(workerTimer); workerTimer = null; } }