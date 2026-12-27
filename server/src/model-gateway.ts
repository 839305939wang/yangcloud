import http from 'node:http';
import crypto from 'node:crypto';
import { streamChat, GatewayError } from './gateway.ts';
import { getModelInfo, estimateCredits } from './model-catalog.ts';
import { decodeStrictBase64, inspectImage, supportsImage, IMAGE_MIME_TYPES, MAX_IMAGES_PER_MESSAGE, MAX_IMAGE_BYTES, MAX_TOTAL_IMAGE_BYTES } from './attachments.ts';
import { beginArchitectureCall } from './telemetry/architecture.ts';
import { applyAgentMemoryAction } from './agent-memory.ts';
import { applyAgentSkillAction } from './agent-skill.ts';
import { supportedReasoningEfforts } from './reasoning-effort.ts';
import { requestToolApproval, ToolApprovalInputError } from './tool-approval.ts';

/**
 * Host-only Model Gateway for the sandbox Runtime.
 *
 * Real provider credentials stay in the host process. A container receives a random,
 * turn-scoped capability that can only call the one model bound to the session, is
 * call-limited, expires, and is revoked when the turn finalizes. Requests arrive as
 * NDJSON from the runtime; provider streaming is re-encoded as NDJSON to the sandbox.
 */
export type ModelCapability = { token: string; workspaceId: string; sessionId: string; turnId: string; modelKey: string; expiresAt: number; calls: number; maxCalls: number; memoryStoreIds: string[]; memoryWrites: number; maxMemoryWrites: number; boundSkillIds: string[]; skillWrites: number; maxSkillWrites: number; reasoningEffort?: string; confirmToolCalls: boolean; approvalRequests: number; turnSignal?: AbortSignal };
const capabilities = new Map<string, ModelCapability>();
let server: http.Server | null = null;
let boundPort = 0;
let boundHost = '';
let starting: Promise<void> | null = null;

// Base64 inflates 32 MiB of images by ~4/3, plus JSON and conversation history.
const MAX_BODY = 64 * 1024 * 1024;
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

export function issueModelCapability(input: { workspaceId: string; sessionId: string; turnId: string; modelKey: string; memoryStoreIds?: string[]; boundSkillIds?: string[]; maxSteps?: number; reasoningEffort?: string; confirmToolCalls?: boolean; signal?: AbortSignal }): { token: string; url: string; memoryUrl: string; skillUrl: string; approvalUrl: string } {
  if (!server) throw new Error('Model Gateway 尚未启动。');
  // A session may raise/lower its logical-step budget; the transport call ceiling must scale with the SAME value.
  const requestedSteps = Number.isFinite(input.maxSteps) ? Math.floor(Number(input.maxSteps)) : Math.max(1, Number(process.env.YANGCLOUD_MAX_STEPS || 12));
  const maxSteps = Number.isFinite(requestedSteps) ? Math.max(1, requestedSteps) : 12;
  const token = crypto.randomBytes(32).toString('hex');
  const memoryStoreIds = [...new Set((Array.isArray(input.memoryStoreIds) ? input.memoryStoreIds : []).filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 200))].slice(0, 32);
  const memoryWritesLimit = Math.trunc(Number(process.env.YANGCLOUD_MEMORY_WRITES_PER_TURN || 8));
  const maxMemoryWrites = Number.isFinite(memoryWritesLimit) ? Math.max(1, Math.min(32, memoryWritesLimit)) : 8;
  const boundSkillIds = [...new Set((Array.isArray(input.boundSkillIds) ? input.boundSkillIds : []).filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 200))].slice(0, 64);
  const skillWritesLimit = Math.trunc(Number(process.env.YANGCLOUD_SKILL_WRITES_PER_TURN || 2));
  const maxSkillWrites = Number.isFinite(skillWritesLimit) ? Math.max(1, Math.min(8, skillWritesLimit)) : 2;
  const requestedEffort = typeof input.reasoningEffort === 'string' ? input.reasoningEffort.trim() : '';
  const capInfo = getModelInfo(input.modelKey);
  const reasoningEffort = requestedEffort && supportedReasoningEfforts(capInfo).includes(requestedEffort) ? requestedEffort : undefined;
  capabilities.set(token, { token, workspaceId: input.workspaceId, sessionId: input.sessionId, turnId: input.turnId, modelKey: input.modelKey,
    expiresAt: Date.now() + Math.max(60_000, Number(process.env.YANGCLOUD_MODEL_CAPABILITY_TTL_MS || 3600_000)), calls: 0, maxCalls: Math.max(3, maxSteps * 3 + 2),
    memoryStoreIds, memoryWrites: 0, maxMemoryWrites, boundSkillIds, skillWrites: 0, maxSkillWrites, reasoningEffort,
    confirmToolCalls: input.confirmToolCalls === true, approvalRequests: 0, turnSignal: input.signal });
  const url = modelGatewayAnnounceUrl();
  return { token, url, memoryUrl: memoryUrlFor(url), skillUrl: auxiliaryUrlFor(url, 'skill'), approvalUrl: auxiliaryUrlFor(url, 'approval') };
}
function auxiliaryUrlFor(chatUrl: string, endpoint: 'memory' | 'skill' | 'approval'): string {
  try { const u = new URL(chatUrl); if (u.pathname.endsWith('/chat')) u.pathname = u.pathname.slice(0, -4) + endpoint; return u.toString(); }
  catch { return chatUrl.replace(/\/chat\/?$/, '/' + endpoint); }
}
function memoryUrlFor(chatUrl: string): string { return auxiliaryUrlFor(chatUrl, 'memory'); }
export function revokeModelCapability(token: string): void { capabilities.delete(token); }

function bearer(req: http.IncomingMessage): string {
  const raw = String(req.headers.authorization || ''); const m = raw.match(/^Bearer\s+([a-f0-9]{64})$/); return m ? m[1] : '';
}
async function readBody(req: http.IncomingMessage): Promise<any> {
  return await new Promise((resolve, reject) => {
    let size = 0; const chunks: Buffer[] = []; let failed = false;
    req.on('data', (c: Buffer) => { if (failed) return; size += c.length; if (size > MAX_BODY) { failed = true; reject(new GatewayError('模型请求超过 64MB 上限。', { status: 413, code: 'request_too_large' })); req.destroy(); return; } chunks.push(c); });
    req.on('error', (e) => { if (!failed) { failed = true; reject(e); } });
    req.on('end', () => { if (failed) return; try { const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(parsed); } catch { reject(new GatewayError('请求体不是合法 JSON。', { status: 400, code: 'invalid_json' })); } });
  });
}
function multimodalError(message: string, code = 'invalid_multimodal_content'): GatewayError {
  return new GatewayError(message, { status: 400, code });
}
// The public multimodal contract limits the WHOLE provider request to 60 images / 32 MiB,
// not each user message independently. Counters are shared across every user message.
type ImageBudget = { images: number; bytes: number };
function validateUserParts(content: any[], modelKey: string, budget: ImageBudget): void {
  const model = getModelInfo(modelKey);
  if (!content.length) throw multimodalError('user.content 数组不能为空。');
  let images = 0; let decodedBytes = 0;
  for (const p of content) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw multimodalError('user.content 包含无效内容块。');
    if (p.type === 'text') {
      if (typeof p.text !== 'string' || !p.text.trim()) throw multimodalError('text 内容块必须包含非空文本。');
      continue;
    }
    if (p.type !== 'image_url') throw multimodalError('仅支持 text 与 image_url 内容块；音频、文档和其他类型尚未实现。');
    if (!p.image_url || typeof p.image_url !== 'object' || Array.isArray(p.image_url) || typeof p.image_url.url !== 'string') throw multimodalError('image_url 格式无效。');
    const url = p.image_url.url;
    const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([\s\S]*)$/.exec(url);
    if (!m) throw multimodalError('image_url 仅支持 data:image 图片的 base64 数据 URL，不接受远程 URL。');
    const mime = m[1];
    if (!(IMAGE_MIME_TYPES as readonly string[]).includes(mime)) throw multimodalError('不支持的图片类型：' + mime);
    let bytes: Buffer; let detected: { mime: string; width: number; height: number };
    try { bytes = decodeStrictBase64(m[2]); detected = inspectImage(bytes); }
    catch (e: any) { throw multimodalError(String(e?.message || '图片内容无效。')); }
    if (detected.mime !== mime) throw multimodalError('image_url 声明的图片类型与实际内容不一致。');
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw multimodalError('单张图片解码后大小超出上限。', 'image_too_large');
    images++; decodedBytes += bytes.length;
    if (images > MAX_IMAGES_PER_MESSAGE || budget.images + images > MAX_IMAGES_PER_MESSAGE) throw multimodalError('单次模型请求最多包含 ' + MAX_IMAGES_PER_MESSAGE + ' 张图片。', 'too_many_images');
    if (decodedBytes > MAX_TOTAL_IMAGE_BYTES || budget.bytes + decodedBytes > MAX_TOTAL_IMAGE_BYTES) throw multimodalError('单次模型请求图片总大小不能超过 32 MiB。', 'images_total_too_large');
    if (!model || !supportsImage(model, mime)) throw multimodalError('当前模型不支持该图片输入类型。模型能力以模型目录为准。', 'model_does_not_support_image');
  }
  budget.images += images; budget.bytes += decodedBytes;
}
function sanitizeMessages(value: any, modelKey: string): any[] {
  if (!Array.isArray(value) || !value.length || value.length > 400) throw new GatewayError('messages 必须是非空数组且不超过 400 条。', { status: 400, code: 'invalid_messages' });
  const budget: ImageBudget = { images: 0, bytes: 0 };
  for (const m of value) {
    if (!m || typeof m !== 'object' || !['system', 'user', 'assistant', 'tool'].includes(m.role)) throw new GatewayError('messages 包含不支持的 role。', { status: 400, code: 'invalid_messages' });
    const c = m.content;
    if (Array.isArray(c)) {
      if (m.role !== 'user') throw new GatewayError('只有 user 消息可以使用多模态内容数组。', { status: 400, code: 'invalid_multimodal_content' });
      validateUserParts(c, modelKey, budget);
    } else if (!(typeof c === 'string' || c === null || c === undefined)) throw new GatewayError('message.content 必须是字符串、null 或多模态数组。', { status: 400, code: 'invalid_messages' });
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
  if (req.method !== 'POST' || (req.url !== '/v1/chat' && req.url !== '/v1/memory' && req.url !== '/v1/skill' && req.url !== '/v1/approval')) return ndjsonError(res, 404, 'not_found', 'Model Gateway endpoint not found.');
  const token = bearer(req); const cap = token ? capabilities.get(token) : undefined;
  if (!cap) return ndjsonError(res, 401, 'invalid_capability', 'Invalid or revoked model capability.');
  if (Date.now() > cap.expiresAt) { capabilities.delete(token); return ndjsonError(res, 401, 'capability_expired', 'Model capability expired.'); }
  if (req.url === '/v1/memory') {
    if (!cap.memoryStoreIds.length) return ndjsonError(res, 403, 'memory_not_bound', '当前会话没有绑定可写入的长期记忆库。', false);
    if (cap.memoryWrites >= cap.maxMemoryWrites) return ndjsonError(res, 429, 'memory_write_exhausted', '本轮可执行的记忆修改次数已用尽。', false);
    cap.memoryWrites++;
    let input: unknown;
    try { input = await readBody(req); return json(res, 200, applyAgentMemoryAction({ workspaceId: cap.workspaceId, sessionId: cap.sessionId, turnId: cap.turnId, memoryStoreIds: cap.memoryStoreIds }, input)); }
    catch (e: any) { return ndjsonError(res, Number(e?.status) || 400, e?.code || 'memory_write_failed', String(e?.message || e), false); }
  }
  if (req.url === '/v1/skill') {
    if (cap.skillWrites >= cap.maxSkillWrites) return ndjsonError(res, 429, 'skill_write_exhausted', '本轮可执行的技能修改次数已用尽。', false);
    cap.skillWrites++;
    let input: unknown;
    try { input = await readBody(req); return json(res, 200, await applyAgentSkillAction({ workspaceId: cap.workspaceId, sessionId: cap.sessionId, turnId: cap.turnId, boundSkillIds: cap.boundSkillIds }, input)); }
    catch (e: any) { return ndjsonError(res, Number(e?.status) || 400, e?.code || 'skill_write_failed', String(e?.message || e), false); }
  }
  if (req.url === '/v1/approval') {
    if (!cap.confirmToolCalls) return ndjsonError(res, 403, 'tool_approval_not_enabled', '本会话未开启执行前确认。', false);
    if (cap.approvalRequests >= Math.max(16, cap.maxCalls)) return ndjsonError(res, 429, 'tool_approval_exhausted', '本轮工具确认请求过多，已拒绝继续请求确认。', false);
    cap.approvalRequests++;
    const ac = new AbortController();
    const onTurnAbort = () => ac.abort();
    if (cap.turnSignal?.aborted) ac.abort(); else cap.turnSignal?.addEventListener('abort', onTurnAbort, { once: true });
    res.on('close', () => { if (!res.writableEnded) ac.abort(); });
    try {
      const input = await readBody(req);
      const result = await requestToolApproval(cap, input, ac.signal);
      cap.turnSignal?.removeEventListener('abort', onTurnAbort);
      if (ac.signal.aborted || result.decision === 'cancelled') { if (!res.writableEnded) res.end(); return; }
      return json(res, 200, { ok: true, approval_id: result.approvalId, decision: result.decision });
    } catch (e: any) {
      cap.turnSignal?.removeEventListener('abort', onTurnAbort);
      return ndjsonError(res, e instanceof ToolApprovalInputError ? e.status : Number(e?.status) || 400, e?.code || 'tool_approval_failed', String(e?.message || e), false);
    }
  }
  if (cap.calls >= cap.maxCalls) return ndjsonError(res, 429, 'capability_exhausted', '本次 turn 的模型调用额度已用尽。', false);
  cap.calls++;
  let body: any; let messages: any[]; let tools: any[] | undefined;
  try {
    body = await readBody(req); messages = sanitizeMessages(body?.messages, cap.modelKey); tools = sanitizeTools(body?.tools);
    if (body?.model !== undefined && body.model !== cap.modelKey) { return ndjsonError(res, 403, 'capability_model_mismatch', 'Model capability cannot call another model.'); }
  } catch (e: any) {
    return ndjsonError(res, Number(e?.status) || 400, e?.code || 'invalid_request', String(e?.message || e));
  }
  res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  const ac = new AbortController(); res.on('close', () => { if (!res.writableEnded) ac.abort(); });
  const write = (obj: any) => { if (!res.writableEnded && !res.destroyed) { try { res.write(JSON.stringify(obj) + '\n'); } catch {} } };
  const info = getModelInfo(cap.modelKey);
  const modelName = String(info?.name || info?.id || cap.modelKey);
  const providerName = String(info?.provider_name || info?.provider || '未知服务商');
  // Two spans for one provider call: Runtime→Gateway (capability boundary) and
  // Gateway→provider (actual upstream). No prompt, output, key or raw error is attached.
  const inbound = beginArchitectureCall({ workspaceId: cap.workspaceId, sessionId: cap.sessionId, turnId: cap.turnId, category: 'model', source: 'runtime', target: 'gateway', operation: '模型网关请求', meta: { leg: 'runtime_request', model: modelName, model_key: cap.modelKey } });
  const upstream = beginArchitectureCall({ workspaceId: cap.workspaceId, sessionId: cap.sessionId, turnId: cap.turnId, category: 'model', source: 'gateway', target: 'provider', operation: '调用模型服务商', meta: { leg: 'provider', provider: providerName, model: modelName, model_key: cap.modelKey } });
  try {
    const streamed = await streamChat({ modelKey: cap.modelKey, messages, tools, signal: ac.signal, reasoningEffort: cap.reasoningEffort,
      onDelta: (kind, text) => write({ type: 'delta', kind, text }) });
    // Mirror the host usage ledger exactly so the sandbox budget and DB agree.
    const listCost = Number(streamed.usage.list_cost_usd);
    let credits = 0;
    if (Number.isFinite(listCost) && listCost >= 0) credits = floor2(listCost * 100);
    else if (info) credits = floor2(estimateCredits(info, streamed.usage.input_tokens, streamed.usage.cached_input_tokens, streamed.usage.output_tokens).credits);
    upstream.finish('ok', {
      input_tokens: Number(streamed.usage.input_tokens || 0), output_tokens: Number(streamed.usage.output_tokens || 0),
      cached_tokens: Number(streamed.usage.cached_input_tokens || 0), credits,
      finish_reason: String(streamed.finish_reason || 'stop'),
    });
    inbound.finish('ok');
    write({ type: 'done', result: { content: streamed.content, reasoning: streamed.reasoning, tool_calls: streamed.toolCalls, finish_reason: streamed.finish_reason,
      usage: streamed.usage, credits, request_id: streamed.request_id, model: streamed.model } });
    res.end();
  } catch (e: any) {
    const ge = e instanceof GatewayError ? e : new GatewayError(String(e?.message || e), { code: 'model_request_failed_error' });
    const outcome = ac.signal.aborted ? 'cancelled' : 'error';
    const errorMeta = { error_code: String(ge.code || 'model_request_failed_error'), ...(ge.status ? { http_status: ge.status } : {}) };
    upstream.finish(outcome, errorMeta); inbound.finish(outcome, errorMeta);
    if (ac.signal.aborted) { try { res.end(); } catch {} return; }
    write({ type: 'error', error: { code: ge.code, message: ge.message, retryable: ge.retryable, ...(ge.status ? { status: ge.status } : {}) } });
    res.end();
  }
}
