import http from 'node:http';
import crypto from 'node:crypto';
import { streamChat, GatewayError } from './gateway.ts';
import { getModelInfo, estimateCredits } from './model-catalog.ts';

/**
 * Host-only Model Gateway for the sandbox Runtime.
 *
 * Real provider credentials stay in the host process. A container receives a random,
 * turn-scoped capability that can only call the one model bound to the session, is
 * call-limited, expires, and is revoked when the turn finalizes. Requests arrive as
 * NDJSON from the runtime; provider streaming is re-encoded as NDJSON to the sandbox.
 */
export type ModelCapability = { token: string; workspaceId: string; sessionId: string; turnId: string; modelKey: string; expiresAt: number; calls: number; maxCalls: number };
const capabilities = new Map<string, ModelCapability>();
let server: http.Server | null = null;
let boundPort = 0;
let boundHost = '';
let starting: Promise<void> | null = null;

const MAX_BODY = 8 * 1024 * 1024;
function floor2(n: number): number { return Math.floor((Number.isFinite(n) ? n : 0) * 100 + 1e-7) / 100; }

function json(res: http.ServerResponse, status: number, obj: any): void {
  if (res.headersSent) return;
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' });
  res.end(body);
}
function ndjsonError(res: http.ServerResponse, status: number, code: string, message: string, retryable = false): void {
  if (res.headersSent) {
    try { res.write(JSON.stringify({ type: 'error', error: { code, message, retryable, status } }) + '\n'); res.end(); } catch {}
    return;
  }
  json(res, status, { type: 'error', error: { code, message, retryable, status }, request_id: crypto.randomUUID() });
}

export async function startModelGateway(): Promise<void> {
  if (server) return;
  if (starting) return starting;
  starting = new Promise<void>((resolve, reject) => {
    const host = process.env.YANGCLOUD_MODEL_GATEWAY_BIND || '0.0.0.0';
    const wanted = Number(process.env.YANGCLOUD_MODEL_GATEWAY_PORT || 0);
    const s = http.createServer((req, res) => { handle(req, res).catch((e: any) => { ndjsonError(res, 500, 'gateway_internal_error', String(e?.message || e)); }); });
    s.requestTimeout = 0; s.headersTimeout = 15000; s.keepAliveTimeout = 5000;
    s.on('error', (e) => { starting = null; reject(e); });
    s.listen(Number.isFinite(wanted) ? wanted : 0, host, () => {
      try {
        const addr = s.address(); if (!addr || typeof addr === 'string') throw new Error('model gateway has no TCP address');
        server = s; boundPort = addr.port; boundHost = host; starting = null;
        resolve();
      } catch (e) { try { s.close(); } catch {} starting = null; reject(e); }
    });
  });
  return starting;
}
export async function stopModelGateway(): Promise<void> {
  capabilities.clear();
  const s = server; server = null; starting = null;
  if (!s) return;
  await new Promise<void>((resolve) => { try { s.close(() => resolve()); s.closeAllConnections?.(); } catch { resolve(); } });
}
export function modelGatewayAnnounceUrl(): string {
  const custom = process.env.YANGCLOUD_MODEL_GATEWAY_URL;
  if (custom) return custom;
  if (!server) throw new Error('Model Gateway 尚未启动。');
  return 'http://host.docker.internal:' + boundPort + '/v1/chat';
}
export function modelGatewayStatus(): { running: boolean; host: string; port: number; announce_url: string } {
  return { running: !!server, host: boundHost, port: boundPort, announce_url: server ? modelGatewayAnnounceUrl() : '' };
}

export function issueModelCapability(input: { workspaceId: string; sessionId: string; turnId: string; modelKey: string }): { token: string; url: string } {
  if (!server) throw new Error('Model Gateway 尚未启动。');
  const maxSteps = Math.max(1, Number(process.env.YANGCLOUD_MAX_STEPS || 12));
  const token = crypto.randomBytes(32).toString('hex');
  capabilities.set(token, { token, workspaceId: input.workspaceId, sessionId: input.sessionId, turnId: input.turnId, modelKey: input.modelKey,
    expiresAt: Date.now() + Math.max(60_000, Number(process.env.YANGCLOUD_MODEL_CAPABILITY_TTL_MS || 3600_000)), calls: 0, maxCalls: Math.max(3, maxSteps * 3 + 2) });
  return { token, url: modelGatewayAnnounceUrl() };
}
export function revokeModelCapability(token: string): void { capabilities.delete(token); }

function bearer(req: http.IncomingMessage): string {
  const raw = String(req.headers.authorization || ''); const m = raw.match(/^Bearer\s+([a-f0-9]{64})$/); return m ? m[1] : '';
}
async function readBody(req: http.IncomingMessage): Promise<any> {
  return await new Promise((resolve, reject) => {
    let size = 0; const chunks: Buffer[] = []; let failed = false;
    req.on('data', (c: Buffer) => { if (failed) return; size += c.length; if (size > MAX_BODY) { failed = true; reject(new GatewayError('模型请求超过 8MB 上限。', { status: 413, code: 'request_too_large' })); req.destroy(); return; } chunks.push(c); });
    req.on('error', (e) => { if (!failed) { failed = true; reject(e); } });
    req.on('end', () => { if (failed) return; try { const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(parsed); } catch { reject(new GatewayError('请求体不是合法 JSON。', { status: 400, code: 'invalid_json' })); } });
  });
}
function sanitizeMessages(value: any): any[] {
  if (!Array.isArray(value) || !value.length || value.length > 400) throw new GatewayError('messages 必须是非空数组且不超过 400 条。', { status: 400, code: 'invalid_messages' });
  for (const m of value) {
    if (!m || typeof m !== 'object' || !['system', 'user', 'assistant', 'tool'].includes(m.role)) throw new GatewayError('messages 包含不支持的 role。', { status: 400, code: 'invalid_messages' });
    if (m.role === 'tool' && typeof m.tool_call_id !== 'string') throw new GatewayError('tool 消息缺少 tool_call_id。', { status: 400, code: 'invalid_messages' });
    if (m.tool_calls !== undefined && !Array.isArray(m.tool_calls)) throw new GatewayError('assistant.tool_calls 必须是数组。', { status: 400, code: 'invalid_messages' });
  }
  return value;
}
function sanitizeTools(value: any): any[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 32) throw new GatewayError('tools 必须是不超过 32 项的数组。', { status: 400, code: 'invalid_tools' });
  for (const t of value) {
    if (!t || typeof t.name !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(t.name) || typeof t.description !== 'string' || !t.parameters || typeof t.parameters !== 'object' || Array.isArray(t.parameters)) {
      throw new GatewayError('工具定义格式无效。', { status: 400, code: 'invalid_tools' });
    }
  }
  return value;
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  if (req.method !== 'POST' || req.url !== '/v1/chat') return ndjsonError(res, 404, 'not_found', 'Model Gateway endpoint not found.');
  const token = bearer(req); const cap = token ? capabilities.get(token) : undefined;
  if (!cap) return ndjsonError(res, 401, 'invalid_capability', 'Invalid or revoked model capability.');
  if (Date.now() > cap.expiresAt) { capabilities.delete(token); return ndjsonError(res, 401, 'capability_expired', 'Model capability expired.'); }
  if (cap.calls >= cap.maxCalls) return ndjsonError(res, 429, 'capability_exhausted', '本次 turn 的模型调用额度已用尽。', false);
  cap.calls++;
  let body: any; let messages: any[]; let tools: any[] | undefined;
  try {
    body = await readBody(req); messages = sanitizeMessages(body?.messages); tools = sanitizeTools(body?.tools);
    if (body?.model !== undefined && body.model !== cap.modelKey) { return ndjsonError(res, 403, 'capability_model_mismatch', 'Model capability cannot call another model.'); }
  } catch (e: any) {
    return ndjsonError(res, Number(e?.status) || 400, e?.code || 'invalid_request', String(e?.message || e));
  }
  res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  const ac = new AbortController(); res.on('close', () => { if (!res.writableEnded) ac.abort(); });
  const write = (obj: any) => { if (!res.writableEnded && !res.destroyed) { try { res.write(JSON.stringify(obj) + '\n'); } catch {} } };
  try {
    const streamed = await streamChat({ modelKey: cap.modelKey, messages, tools, signal: ac.signal,
      onDelta: (kind, text) => write({ type: 'delta', kind, text }) });
    // Mirror the host usage ledger exactly so the sandbox budget and DB agree.
    const info = getModelInfo(cap.modelKey);
    const listCost = Number(streamed.usage.list_cost_usd);
    let credits = 0;
    if (Number.isFinite(listCost) && listCost >= 0) credits = floor2(listCost * 100);
    else if (info) credits = floor2(estimateCredits(info, streamed.usage.input_tokens, streamed.usage.cached_input_tokens, streamed.usage.output_tokens).credits);
    write({ type: 'done', result: { content: streamed.content, reasoning: streamed.reasoning, tool_calls: streamed.toolCalls, finish_reason: streamed.finish_reason,
      usage: streamed.usage, credits, request_id: streamed.request_id, model: streamed.model } });
    res.end();
  } catch (e: any) {
    const ge = e instanceof GatewayError ? e : new GatewayError(String(e?.message || e), { code: 'model_request_failed_error' });
    if (ac.signal.aborted) { try { res.end(); } catch {} return; }
    write({ type: 'error', error: { code: ge.code, message: ge.message, retryable: ge.retryable, ...(ge.status ? { status: ge.status } : {}) } });
    res.end();
  }
}
