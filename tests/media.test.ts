import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

// v2.8 multimodal acceptance: isolated data dir, deterministic upstream stub, real Docker Runtime.
// No external provider is called. Image fixtures are tiny real PNG bytes or minimal header fixtures.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-media-'));
process.env.YANGCLOUD_DATA_DIR = temp;
process.env.OPENCODE_GO_API_KEY = 'host-provider-secret-v28-opencode';
process.env.DEEPSEEK_API_KEY = 'host-provider-secret-v28-deepseek';
process.env.YANGCLOUD_MODEL_GATEWAY_BIND = '0.0.0.0';
process.env.YANGCLOUD_MODEL_GATEWAY_PORT = '0';
delete process.env.YANGCLOUD_MODEL_GATEWAY_URL;
const { initDb, db, get, all, run } = await import('../server/src/db.ts');
const { runWithContext } = await import('../server/src/tenant.ts');
const { newSessionFromBody, submitUserEvent } = await import('../server/src/services/session-service.ts');
const { normalizeUserContent, inspectImage, decodeStrictBase64, materializeAttachments, createAttachment, getAttachment, publicAttachment, attachmentBytes, IMAGE_MIME_TYPES, MAX_IMAGES_PER_MESSAGE, MAX_IMAGE_BYTES } = await import('../server/src/attachments.ts');
const { startModelGateway, stopModelGateway, issueModelCapability, revokeModelCapability, modelGatewayStatus } = await import('../server/src/model-gateway.ts');
const { removeSandbox, workspaceDir } = await import('../server/src/sandbox.ts');
const { shutdownRunners, addChatMessage, loadChat } = await import('../server/src/runner.ts');
initDb();

const MODEL_KEY = 'opencode-go:deepseek-v4.1-flash';
const DEEPSEEK_KEY = 'deepseek:deepseek-flash';
const NO_VISION_KEY = 'deepseek:deepseek-v4-pro';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const PNG_B64 = PNG.toString('base64');
const PNG_URL = 'data:image/png;base64,' + PNG_B64;
const originalFetch = globalThis.fetch.bind(globalThis);
let passed = 0; let failed = 0; const createdSessions: string[] = [];
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
async function check(name: string, fn: () => Promise<void>): Promise<void> {
  try { await fn(); passed++; console.log('  ✓ ' + name); }
  catch (e: any) { failed++; console.error('  ✗ ' + name + '\n    ' + String(e?.stack || e).split('\n').slice(0, 9).join('\n    ')); }
}
function appError(fn: () => unknown): any { try { fn(); } catch (e: any) { return e; } throw new Error('expected AppError'); }
function expectCode(fn: () => unknown, code: string, label: string): void { const e = appError(fn); eq(e?.constructor?.name, 'AppError', label + ' AppError'); eq(e?.code, code, label + ' code'); }
const headerJPEG = Buffer.from([0xff,0xd8,0xff,0xc0,0x00,0x11,0x08,0x00,0x02,0x00,0x03,0x03,0x01,0x22,0x00,0x02,0x11,0x01,0x03,0x11,0x01,0xff,0xd9,0,0]);
const headerGIF = Buffer.alloc(16); headerGIF.write('GIF89a', 0, 'ascii'); headerGIF.writeUInt16LE(2, 6); headerGIF.writeUInt16LE(3, 8);
const headerWebP = Buffer.alloc(30); headerWebP.write('RIFF', 0, 'ascii'); headerWebP.writeUInt32LE(22, 4); headerWebP.write('WEBP', 8, 'ascii'); headerWebP.write('VP8X', 12, 'ascii'); headerWebP.writeUInt32LE(10, 16); headerWebP[20] = 0x0a; headerWebP.writeUIntLE(4 - 1, 24, 3); headerWebP.writeUIntLE(6 - 1, 27, 3);

type UpstreamRequest = { url: string; headers: Record<string, string>; body: any };
const upstream: UpstreamRequest[] = [];
type ProviderReply = { content?: string; toolCall?: { id: string; name: string; args: any }; finish?: string; cost?: number };
let providerReply: (body: any, index: number) => ProviderReply = () => ({ content: 'HOST_GATEWAY_STUB' });
let providerFailure: { status: number; body: string } | null = null;
function sse(reply: ProviderReply): Response {
  const chunks: any[] = [{ id: 'chatcmpl-v28-stub', model: 'stub-model', choices: [{ index: 0, delta: {} }] }];
  if (reply.toolCall) chunks.push({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: reply.toolCall.id, type: 'function', function: { name: reply.toolCall.name, arguments: JSON.stringify(reply.toolCall.args) } }] }, finish_reason: null }] });
  if (reply.content) chunks.push({ choices: [{ index: 0, delta: { content: reply.content.slice(0, Math.ceil(reply.content.length / 2)) } }] }, { choices: [{ index: 0, delta: { content: reply.content.slice(Math.ceil(reply.content.length / 2)) } }] });
  chunks.push({ choices: [{ index: 0, delta: {}, finish_reason: reply.finish || (reply.toolCall ? 'tool_calls' : 'stop') }] });
  chunks.push({ choices: [], usage: { prompt_tokens: 31, completion_tokens: 12, total_tokens: 43, prompt_tokens_details: { cached_tokens: 0 }, completion_tokens_details: { reasoning_tokens: 0 }, opencode: { list_cost: reply.cost ?? 0.0123 } } });
  return new Response(chunks.map(c => 'data: ' + JSON.stringify(c) + '\n\n').join('') + 'data: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
(globalThis as any).fetch = async (input: any, init: any = {}) => {
  const url = typeof input === 'string' ? input : String(input?.url || input);
  if (url.startsWith('https://opencode.ai/') || url.startsWith('https://api.deepseek.com/')) {
    const headers: Record<string, string> = {}; for (const [k, v] of Object.entries(init?.headers || {})) headers[k.toLowerCase()] = String(v);
    const body = JSON.parse(String(init?.body || '{}')); upstream.push({ url, headers, body });
    if (providerFailure) return new Response(providerFailure.body, { status: providerFailure.status, headers: { 'content-type': 'application/json' } });
    return sse(providerReply(body, upstream.length - 1));
  }
  return originalFetch(input, init);
};
const userText = (content: any): string => typeof content === 'string' ? content : Array.isArray(content) ? content.filter((p: any) => p.type === 'text').map((p: any) => p.text).join('\n') : '';
const userImageURLs = (content: any): string[] => Array.isArray(content) ? content.filter((p: any) => p.type === 'image_url').map((p: any) => p.image_url?.url) : [];

try {
  console.log('YangCloud multimodal acceptance — isolated DB, strict gateway stubs and real Docker');
  await check('image headers, canonical strict base64 and content-block boundaries reject invalid inputs', async () => {
    eq(JSON.stringify(inspectImage(PNG)), JSON.stringify({ mime: 'image/png', width: 1, height: 1 }), 'PNG inspect');
    eq(JSON.stringify(inspectImage(headerJPEG)), JSON.stringify({ mime: 'image/jpeg', width: 3, height: 2 }), 'JPEG SOF inspect');
    eq(JSON.stringify(inspectImage(headerGIF)), JSON.stringify({ mime: 'image/gif', width: 2, height: 3 }), 'GIF inspect');
    eq(JSON.stringify(inspectImage(headerWebP)), JSON.stringify({ mime: 'image/webp', width: 4, height: 6 }), 'WebP VP8X inspect');
    eq(IMAGE_MIME_TYPES.length, 4, 'four supported image MIME types'); eq(MAX_IMAGES_PER_MESSAGE, 60, '60 images per message'); eq(MAX_IMAGE_BYTES, 7_864_320, 'per-image limit');
    expect(decodeStrictBase64(PNG_B64).equals(PNG), 'canonical base64 round-trip');
    for (const bad of ['data:image/png;base64,' + PNG_B64, PNG_B64 + ' ', 'A A==', 'A-_==', 'abcde']) expectCode(() => decodeStrictBase64(bad), 'invalid_image_base64', 'bad base64 ' + bad.slice(0, 12));
    expectCode(() => inspectImage(Buffer.from('plain text is not an image')), 'unsupported_image_type', 'non-image');
    const huge = Buffer.from(PNG); huge.writeUInt32BE(8001, 16); expectCode(() => inspectImage(huge), 'image_dimensions_invalid', 'over 8000 px');
    const zero = Buffer.from(headerGIF); zero.writeUInt16LE(0, 6); expectCode(() => inspectImage(zero), 'image_dimensions_invalid', 'zero dimension');
    expectCode(() => normalizeUserContent('ws_local', [], MODEL_KEY), 'invalid_content', 'empty content');
    expectCode(() => normalizeUserContent('ws_local', [{ type: 'text', text: '   ' }], MODEL_KEY), 'invalid_content', 'blank text');
    expectCode(() => normalizeUserContent('ws_local', [{ type: 'audio', source: {} }], MODEL_KEY), 'unsupported_content_block', 'audio not implemented');
    expectCode(() => normalizeUserContent('ws_local', [{ type: 'image', source: { type: 'url', url: 'https://example.com/a.png' } }], MODEL_KEY), 'unsupported_image_source', 'remote image URL not fetched');
    expectCode(() => normalizeUserContent('ws_local', [{ type: 'image', source: { type: 'base64', media_type: 'image/gif', data: PNG_B64 } }], MODEL_KEY), 'image_mime_mismatch', 'declared MIME mismatch');
    expectCode(() => normalizeUserContent('ws_local', [{ type: 'image', source: { type: 'base64', media_type: 'image/svg+xml', data: PNG_B64 } }], MODEL_KEY), 'unsupported_image_type', 'SVG rejected');
    expectCode(() => normalizeUserContent('ws_local', Array.from({ length: 61 }, () => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64 } })), MODEL_KEY), 'too_many_images', '61 images rejected before persistence');
    expectCode(() => normalizeUserContent('ws_local', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64 } }], NO_VISION_KEY), 'model_does_not_support_image', 'text-only model rejected');
    // UTF-8 filenames must stay within NAME_MAX bytes after sanitization/truncation (no split surrogate, no traversal).
    const longBlocks = normalizeUserContent('ws_local', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64, filename: '研究截图_😀'.repeat(40) + '.png' } }], MODEL_KEY) as any[];
    const safeName = String(longBlocks[0].filename); expect(Buffer.byteLength(safeName, 'utf8') <= 160 && safeName.endsWith('.png') && !safeName.includes('\uFFFD') && !safeName.includes('/'), 'long UTF-8 filename truncated safely at code-point boundary');
    const ctrlBlocks = normalizeUserContent('ws_local', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64, filename: '../../evil\r\nName.. ' } }], MODEL_KEY) as any[]; eq(ctrlBlocks[0].filename, 'evilName', 'controls and traversal stripped');
  });

  await check('attachments are workspace-scoped, persisted as canonical file refs, mirrored with integrity checks and symlinks removed', async () => {
    expectCode(() => normalizeUserContent('ws_local', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64.slice(0, 7) + '!' + PNG_B64.slice(8) } }], MODEL_KEY), 'invalid_image_base64', 'malformed base64 rejected before persistence');
    expectCode(() => normalizeUserContent('ws_local', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64.slice(0, 8) } }], MODEL_KEY), 'invalid_image', 'truncated image rejected before persistence');
    const beforeCount = (get<any>('SELECT COUNT(*) AS n FROM attachments') as any).n;
    const blocks = normalizeUserContent('ws_local', [{ type: 'text', text: '请检查图片里的小方块。' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64, filename: '../../pixel,name.png' } }], MODEL_KEY);
    const first = blocks[1] as any; eq(blocks.length, 2, 'text and image blocks normalized'); eq(first.source.type, 'file', 'persisted as a file reference'); expect(/^file_[A-Za-z0-9]+$/.test(first.source.file_id), 'generated file id'); eq(first.filename, 'pixel,name.png', 'filename basename sanitized'); eq(first.width, 1, 'persisted width'); eq(first.height, 1, 'persisted height'); eq(first.media_type, 'image/png', 'persisted media type');
    expect(!JSON.stringify(blocks).includes(PNG_B64), 'normalized content contains no base64');
    const row = getAttachment('ws_local', first.source.file_id)!; expect(!!row, 'row persisted'); expect(attachmentBytes(row).equals(PNG), 'binary persisted exactly'); eq(publicAttachment(row).content_url, '/api/v1/cloud/files/' + row.id + '/content', 'content URL');
    const again = normalizeUserContent('ws_local', blocks.map((b: any) => b.type === 'image' ? { type: 'image', source: b.source } : b), MODEL_KEY) as any[]; eq(again[1].source.file_id, first.source.file_id, 'existing file reference reused'); eq((get<any>('SELECT COUNT(*) AS n FROM attachments') as any).n, beforeCount + 1, 'only one stored file created');
    eq(attachmentBytes(row).subarray(0, 8).equals(PNG.subarray(0, 8)), true, 'PNG signature preserved');
    expectCode(() => normalizeUserContent('ws_other_tenant', blocks, MODEL_KEY), 'attachment_not_found', 'cross-workspace file reference refused');
    const mirror = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-mirror-'));
    const manifest = materializeAttachments('ws_local', mirror, [{ id: 1, content_parts: JSON.stringify(blocks) }]);
    eq(manifest.length, 1, 'one attachment in manifest'); eq(manifest[0].path, '/data/.yangcloud/attachments/' + row.id + '/' + row.filename, 'sandbox path from manifest'); eq(manifest[0].size_bytes, PNG.length, 'manifest byte size');
    const disk = path.join(mirror, '.yangcloud', 'attachments', row.id, row.filename); expect(fs.readFileSync(disk).equals(PNG), 'mirrored file matches original');
    const outside = path.join(mirror, 'outside-marker'); fs.writeFileSync(outside, 'DO_NOT_TOUCH'); fs.rmSync(disk); fs.symlinkSync(outside, disk);
    materializeAttachments('ws_local', mirror, [{ id: 1, content_parts: JSON.stringify(blocks) }]);
    expect(!fs.lstatSync(disk).isSymbolicLink() && fs.readFileSync(disk).equals(PNG), 'planted symlink replaced by regular image copy'); eq(fs.readFileSync(outside, 'utf8'), 'DO_NOT_TOUCH', 'symlink target untouched');
    const blob = path.join(temp, 'attachments', 'ws_local', row.id + '.bin'); const original = fs.readFileSync(blob); fs.appendFileSync(blob, Buffer.from([0]));
    expectCode(() => materializeAttachments('ws_local', mirror, [{ id: 1, content_parts: JSON.stringify(blocks) }]), 'attachment_corrupt', 'tampered original rejected by SHA-256');
    fs.writeFileSync(blob, original); fs.rmSync(mirror, { recursive: true, force: true });
  });

  await check('host Model Gateway forwards only strict data-URL images, preserves provider credentials, and rejects shape/model/capability misuse', async () => {
    await startModelGateway(); const localURL = 'http://127.0.0.1:' + modelGatewayStatus().port + '/v1/chat';
    const call = async (token: string, body: any) => { const r = await originalFetch(localURL, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(body) }); const text = await r.text(); return { status: r.status, lines: text.trim().split('\n').map(l => JSON.parse(l)) }; };
    const baseMessages = (): any[] => [{ role: 'system', content: 'test system' }, { role: 'user', content: [{ type: 'text', text: '看图' }, { type: 'image_url', image_url: { url: PNG_URL } }] }];
    upstream.length = 0; providerReply = () => ({ content: 'HOST_GATEWAY_STUB', cost: 0.0123 });
    const cap = issueModelCapability({ workspaceId: 'ws_local', sessionId: 's', turnId: 't', modelKey: MODEL_KEY });
    let res = await call(cap.token, { messages: baseMessages(), tools: [] }); eq(res.status, 200, 'valid gateway call');
    eq(res.lines.filter(l => l.type === 'delta').map(l => l.text).join(''), 'HOST_GATEWAY_STUB', 'streamed content deltas');
    const done = res.lines.find(l => l.type === 'done'); eq(done?.result?.content, 'HOST_GATEWAY_STUB', 'done content'); eq(done?.result?.credits, 1.23, 'gateway credits from list cost'); eq(done?.result?.usage?.list_cost_usd, 0.0123, 'usage preserved');
    const up = upstream.at(-1)!; expect(up.url.startsWith('https://opencode.ai/inference/go/openai/v1/chat/completions'), 'OpenCode upstream URL'); eq(up.headers.authorization, 'Bearer host-provider-secret-v28-opencode', 'host credential injected'); expect(/^ses_[a-f0-9-]{36}$/.test(up.headers['x-opencode-session'] || ''), 'random OpenCode session header'); eq(userImageURLs(up.body.messages[1].content)[0], PNG_URL, 'exact canonical image data URL forwarded to upstream');
    const rejected = async (code: string, label: string, body: any, token = cap.token, status = 400) => { const r = await call(token, body); eq(r.status, status, label + ' HTTP'); eq(r.lines[0]?.error?.code, code, label + ' code'); };
    const msgs = baseMessages(); msgs[1].content[1].image_url.url = 'https://example.com/secret.png'; await rejected('invalid_multimodal_content', 'remote image URL', { messages: msgs });
    const fix = baseMessages(); (fix[1].content[1] as any).image_url.url = 'data:image/png;base64,' + PNG_B64.slice(0, 12) + ' ' + PNG_B64.slice(12); await rejected('invalid_multimodal_content', 'whitespace in base64', { messages: fix });
    const wrong = baseMessages(); (wrong[1].content[1] as any).image_url.url = 'data:image/gif;base64,' + PNG_B64; await rejected('invalid_multimodal_content', 'MIME/content mismatch', { messages: wrong });
    const audio = baseMessages(); audio[1].content.push({ type: 'input_audio', text: 'x' } as any); await rejected('invalid_multimodal_content', 'audio part', { messages: audio });
    const sysArray = [{ role: 'system', content: [{ type: 'text', text: 'bad' }] }]; await rejected('invalid_multimodal_content', 'array on non-user role', { messages: sysArray });
    await rejected('capability_model_mismatch', 'another model', { model: NO_VISION_KEY, messages: baseMessages() }, cap.token, 403);
    const noVision = issueModelCapability({ workspaceId: 'ws_local', sessionId: 's', turnId: 't2', modelKey: NO_VISION_KEY });
    await rejected('model_does_not_support_image', 'text-only model capability', { messages: baseMessages() }, noVision.token); revokeModelCapability(noVision.token);
    upstream.length = 0; const ds = issueModelCapability({ workspaceId: 'ws_local', sessionId: 's', turnId: 't3', modelKey: DEEPSEEK_KEY });
    res = await call(ds.token, { messages: baseMessages() }); eq(res.status, 200, 'DeepSeek official capability call'); eq(res.lines.at(-1)?.type, 'done', 'DeepSeek done frame');
    const dsUp = upstream.at(-1)!; eq(dsUp.url, 'https://api.deepseek.com/chat/completions', 'DeepSeek official upstream URL'); eq(dsUp.headers.authorization, 'Bearer host-provider-secret-v28-deepseek', 'DeepSeek host credential injected'); expect(!('x-opencode-session' in dsUp.headers), 'no OpenCode session header on DeepSeek'); eq(userImageURLs(dsUp.body.messages[1].content)[0], PNG_URL, 'DeepSeek image content forwarded');
    revokeModelCapability(ds.token); const revoked = await call(ds.token, { messages: baseMessages() }); eq(revoked.status, 401, 'revoked capability status'); eq(revoked.lines[0].error.code, 'invalid_capability', 'revoked capability code');
    providerFailure = { status: 500, body: JSON.stringify({ error: { message: 'scripted upstream unavailable' } }) }; res = await call(cap.token, { messages: baseMessages() }); eq(res.status, 200, 'streaming error frame'); eq(res.lines.at(-1)?.type, 'error', 'gateway error frame type'); eq(res.lines.at(-1)?.error?.code, 'gateway_http_500', 'retryable upstream failure preserved'); eq(res.lines.at(-1)?.error?.retryable, true, 'retryable flag'); providerFailure = null;
    // Request-wide accounting: separate user messages share the same 60-image / 32-MiB budget.
    const manyA = [{ role: 'system', content: 'system' }, { role: 'user', content: Array.from({ length: 31 }, () => ({ type: 'image_url', image_url: { url: PNG_URL } })) }, { role: 'user', content: Array.from({ length: 30 }, () => ({ type: 'image_url', image_url: { url: PNG_URL } })) }];
    await rejected('too_many_images', '61 images across user messages', { messages: manyA });
    const almost = Array.from({ length: 60 }, () => ({ type: 'image_url', image_url: { url: PNG_URL } }));
    res = await call(cap.token, { messages: [{ role: 'system', content: 'system' }, { role: 'user', content: almost }] }); eq(res.status, 200, '60 total images accepted across request');
    const big = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024 - PNG.length)]); const bigURL = 'data:image/png;base64,' + big.toString('base64');
    const overA = [{ role: 'system', content: 'system' }, { role: 'user', content: Array.from({ length: 3 }, () => ({ type: 'image_url', image_url: { url: bigURL } })) }, { role: 'user', content: Array.from({ length: 3 }, () => ({ type: 'image_url', image_url: { url: bigURL } })) }];
    await rejected('images_total_too_large', '36 MiB images across user messages', { messages: overA });
    revokeModelCapability(cap.token);
    expect(!JSON.stringify(upstream.map(u => u.body)).includes('host-provider-secret-v28'), 'provider secrets never appear in upstream request bodies');
    expect(upstream.every(u => u.headers.authorization === (u.url.startsWith('https://opencode.ai/') ? 'Bearer host-provider-secret-v28-opencode' : u.url === 'https://api.deepseek.com/chat/completions' ? 'Bearer host-provider-secret-v28-deepseek' : 'unexpected')), 'each provider request receives only its own host-side credential');
  });

  await check('history loader enforces the provider request budget newest-first while durable chat rows and files keep every image', async () => {
    const picsOf = (ms: any[]) => ms.flatMap((m: any) => Array.isArray(m.content) ? m.content.filter((p: any) => p.type === 'image_url') : []);
    // 61 image block occurrences across two turns: newest 30 win, older keeps the first 30 of 31 in order.
    const sa = runWithContext({ workspaceId: 'ws_local', userId: 'test', role: 'owner', auth: 'system' }, () => newSessionFromBody({ agent: 'agt_fullstack', title: 'v2.8 history count budget', model: MODEL_KEY }));
    createdSessions.push(sa.id);
    const tiny = normalizeUserContent('ws_local', [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64, filename: 'tiny.png' } }], MODEL_KEY);
    const repeat = (n: number) => Array.from({ length: n }, () => tiny[0]);
    addChatMessage(sa.id, 'turn_hist_old', { role: 'user', content: 'older' }, 'evt_v28_hist_old', repeat(31));
    addChatMessage(sa.id, 'turn_hist_new', { role: 'user', content: 'newer' }, 'evt_v28_hist_new', repeat(30));
    const ha = loadChat(sa.id, 'ws_local'); eq(picsOf(ha).length, 60, 'at most 60 image blocks reach one provider request'); eq(ha.length, 2, 'both turns retained in history');
    const older = ha[0].content as any[]; eq(older.length, 31, 'older message keeps every block (30 images plus placeholder)'); eq(older.slice(0, 30).every((p: any) => p.type === 'image_url'), true, 'older message keeps earliest occurrences up to remaining count'); eq(older[30].type, 'text', 'oldest over-budget image becomes text placeholder'); expect(String(older[30].text).includes('tiny.png') && String(older[30].text).includes('工作区'), 'placeholder names the file and explains retention'); eq((ha[1].content as any[]).filter((p: any) => p.type === 'image_url').length, 30, 'newest turn uses its full share first');
    eq((get<any>('SELECT content_parts FROM chat_messages WHERE session_id = ? AND turn_id = ?', sa.id, 'turn_hist_old').content_parts.match(/"type":"image"/g) || []).length, 31, 'durable older row still stores all 31 file references');
    // 36 MiB across turns: newest 12 MiB, then older keeps 18 MiB (3 images); its 4th becomes a placeholder.
    const sb = runWithContext({ workspaceId: 'ws_local', userId: 'test', role: 'owner', auth: 'system' }, () => newSessionFromBody({ agent: 'agt_fullstack', title: 'v2.8 history byte budget', model: MODEL_KEY }));
    createdSessions.push(sb.id);
    const big = Array.from({ length: 6 }, (_, i) => { const b = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024 - PNG.length, i + 1)]); return createAttachment('ws_local', 'big' + i + '.png', b); });
    const refs = (ids: any[]) => normalizeUserContent('ws_local', ids.map(row => ({ type: 'image', source: { type: 'file', file_id: row.id } })), MODEL_KEY);
    addChatMessage(sb.id, 'turn_bytes_old', { role: 'user', content: 'older' }, 'evt_v28_bytes_old', refs(big.slice(0, 4)));
    addChatMessage(sb.id, 'turn_bytes_new', { role: 'user', content: 'newer' }, 'evt_v28_bytes_new', refs(big.slice(4, 6)));
    const hb = loadChat(sb.id, 'ws_local'); const urls = picsOf(hb).map((p: any) => p.image_url.url);
    eq(urls.length, 5, '32 MiB request budget allows five 6 MiB images, not six');
    const expectedUrl = (i: number) => 'data:image/png;base64,' + attachmentBytes(big[i]).toString('base64');
    eq(JSON.stringify(urls.slice(0, 3)), JSON.stringify([0, 1, 2].map(expectedUrl)), 'older images kept in original order within remaining byte budget');
    eq(JSON.stringify(urls.slice(3)), JSON.stringify([4, 5].map(expectedUrl)), 'newest turn images prioritized over older ones');
    const oldContent = hb[0].content as any[]; eq(oldContent.length, 4, 'older blocks retained with one placeholder'); eq(oldContent[3].type, 'text', 'over-budget older image replaced by text'); expect(String(oldContent[3].text).includes('big3.png') && String(oldContent[3].text).includes('原始文件仍保存在工作区'), 'byte-budget placeholder explains retention');
    eq(big.length, 6, 'all six original attachments still exist'); for (let i = 0; i < 6; i++) eq(attachmentBytes(big[i])[attachmentBytes(big[i]).length - 1], i + 1, 'original attachment ' + i + ' bytes unchanged');
    const rawParts = all<any>('SELECT content_parts FROM chat_messages WHERE session_id = ? ORDER BY id', sb.id).map(r => r.content_parts).join(''); eq((rawParts.match(/"type":"image"/g) || []).length, 6, 'durable byte-budget history retains all six references');
  });

  await check('real Docker Runtime completes text+image turns through the host Model Gateway and retains image history for follow-ups', async () => {
    const session = runWithContext({ workspaceId: 'ws_local', userId: 'test', role: 'owner', auth: 'system' }, () => newSessionFromBody({ agent: 'agt_fullstack', title: 'v2.8 multimodal real Docker', model: MODEL_KEY }));
    createdSessions.push(session.id); eq(session.model, MODEL_KEY, 'session bound to the vision model');
    upstream.length = 0; const seen: { paths: string[] } = { paths: [] };
    providerReply = (body, index) => {
      if (index === 0) {
        const system = String(body.messages?.find((m: any) => m.role === 'system')?.content || '');
        const found = system.match(/\/data\/\.yangcloud\/attachments\/(file_[A-Za-z0-9]+)\/pixel\.png/g) || []; seen.paths = found; expect(found.length === 1, 'Runtime system prompt lists the mounted image path');
        return { cost: 0.0005, toolCall: { id: 'call_v28_inspect_image', name: 'Bash', args: { command: 'set -eu\nsha256sum ' + found[0] + ' | cut -d\' \' -f1\nid -u\npwd\nsha256sum ' + found[0] + ' | cut -c1-8', description: '核对沙箱内图片原件' } } };
      }
      if (index === 1) return { content: 'MULTIMODAL_TURN_ONE_DONE_V28', cost: 0.0005 };
      return { content: 'MULTIMODAL_FOLLOWUP_DONE_V28', cost: 0.0005 };
    };
    const first = runWithContext({ workspaceId: 'ws_local', userId: 'test', role: 'owner', auth: 'system' }, () => submitUserEvent(session.id, [{ type: 'text', text: '请确认我在沙箱中的 PNG 原件。' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_B64, filename: 'pixel.png' } }]));
    expect(!!first.turnId, 'turn created');
    const waitTurn = async (turnId: string, doneIndex: number) => { for (let i = 0; i < 500; i++) { const t = get<any>('SELECT status, error FROM turns WHERE id = ?', turnId); if (t && ['completed', 'failed', 'cancelled'].includes(t.status)) { eq(t.status, 'completed', 'turn completed'); eq(t.error, null, 'turn has no error'); eq(upstream.length, doneIndex, 'expected provider call count at completion'); const evs = all<any>('SELECT seq, type, payload FROM events WHERE session_id = ? ORDER BY seq', session.id).map(e => ({ ...e, data: JSON.parse(e.payload) })); return { t, evs }; } await new Promise(r => setTimeout(r, 100)); } throw new Error('turn did not complete: ' + turnId); };
    const r1 = await waitTurn(first.turnId!, 2);
    eq(seen.paths.length, 1, 'one attachment path discovered'); const fileId = seen.paths[0].split('/')[4]; const row = getAttachment('ws_local', fileId)!; expect(!!row, 'event references a real workspace attachment');
    eq(upstream[0].url, 'https://opencode.ai/inference/go/openai/v1/chat/completions', 'Runtime reached host gateway then OpenCode'); eq(upstream[0].headers.authorization, 'Bearer host-provider-secret-v28-opencode', 'provider credential only injected host-side');
    const user0 = upstream[0].body.messages.find((m: any) => m.role === 'user'); eq(userText(user0.content), '请确认我在沙箱中的 PNG 原件。', 'user text forwarded'); eq(userImageURLs(user0.content).length, 1, 'one image forwarded'); eq(userImageURLs(user0.content)[0], PNG_URL, 'original PNG base64 image forwarded');
    expect(upstream[0].body.messages[0].content.includes('/data/.yangcloud/attachments/' + fileId + '/pixel.png'), 'system prompt includes sandbox copy path');
    expect(!JSON.stringify(upstream.map(u => u.body)).includes('host-provider-secret-v28'), 'provider key never placed in a model prompt');
    const userEv = r1.evs.find(e => e.type === 'user.message')!; eq(userEv.data.content[1].source.file_id, fileId, 'durable event stores file ref'); expect(!JSON.stringify(r1.evs).includes(PNG_B64), 'no base64 image in durable events');
    const toolUse = r1.evs.find(e => e.type === 'agent.tool_use')!; eq(toolUse.data.name, 'Bash', 'Runtime executed Bash inside sandbox'); expect(String(toolUse.data.input.command).includes('/data/.yangcloud/attachments/' + fileId + '/pixel.png'), 'tool read the exact manifest path');
    const toolResult = r1.evs.find(e => e.type === 'agent.tool_result')!; eq(toolResult.data.is_error, false, 'Bash exit success'); const out = toolResult.data.content[0].text;
    expect(out.includes(row.sha256), 'sandbox sha256sum matches host attachment integrity hash'); expect(/(^|\n)1000(\n|$)/.test(out), 'tool runs as uid 1000'); expect(/(^|\n)\/data(\n|$)/.test(out), 'tool cwd is /data');
    eq(upstream.length, 2, 'tool round then final model call'); const secondUser = upstream[1].body.messages.find((m: any) => m.role === 'user'); eq(userImageURLs(secondUser.content)[0], PNG_URL, 'tool follow-up request carries image context'); expect(upstream[1].body.messages.some((m: any) => m.role === 'tool' && String(m.content).includes(row.sha256)), 'model receives verified tool result');
    const chatRows = all<any>('SELECT role, content, content_parts FROM chat_messages WHERE session_id = ? ORDER BY id', session.id); expect(chatRows.some(c => c.role === 'assistant' && String(c.content).includes('MULTIMODAL_TURN_ONE_DONE_V28')), 'final assistant answer persisted'); expect(!JSON.stringify(chatRows).includes(PNG_B64), 'no raw base64 in chat history rows'); const userRow = chatRows.find(c => c.role === 'user')!; expect(JSON.parse(userRow.content_parts)[1].source.file_id === fileId, 'chat user row keeps canonical file ref');
    const second = runWithContext({ workspaceId: 'ws_local', userId: 'test', role: 'owner', auth: 'system' }, () => submitUserEvent(session.id, [{ type: 'text', text: '继续检查上一轮图片。' }])); const r2 = await waitTurn(second.turnId!, 3);
    const third = upstream[2]; const historyUser = third.body.messages.find((m: any) => m.role === 'user'); eq(userImageURLs(historyUser.content)[0], PNG_URL, 'second turn resends first-turn image to the provider'); expect(third.body.messages.some((m: any) => m.role === 'user' && userText(m.content) === '继续检查上一轮图片。'), 'follow-up text forwarded'); expect(third.body.messages[0].content.includes('/data/.yangcloud/attachments/' + fileId + '/pixel.png'), 'follow-up Runtime also mounts the attachment copy');
    const sess = get<any>('SELECT status, model_credits, sandbox_runtime_credits, tool_credits FROM sessions WHERE id = ?', session.id); eq(sess.status, 'idle', 'session idle after both turns'); eq(Number(sess.model_credits.toFixed(2)), 0.15, 'three gateway calls billed on host (0.05 each)'); eq(sess.sandbox_runtime_credits, 0, 'runtime credits remain zero'); eq(JSON.stringify(JSON.parse(String(sess.tool_credits || '{}'))), '{}', 'tool usage credits remain empty');
    const ledger = all<any>('SELECT credits, cost_usd FROM usage_ledger WHERE workspace_id = ? ORDER BY created_at', 'ws_local'); expect(ledger.length >= 3, 'host usage ledger populated');
    const containerName = 'yc-sbx-' + session.id; const rawEnv = execFileSync('docker', ['inspect', '--format', '{{json .Config.Env}}', containerName], { encoding: 'utf8' }); expect(!rawEnv.includes('host-provider-secret-v28') && !rawEnv.includes(PNG_B64), 'container env contains neither provider key nor image payload');
    const mirrorFile = path.join(workspaceDir(session.id), '.yangcloud', 'attachments', fileId, 'pixel.png'); expect(fs.readFileSync(mirrorFile).equals(PNG), 'host workspace projection includes the materialized image');
  });
} finally {
  (globalThis as any).fetch = originalFetch;
  try { await shutdownRunners(); } catch {}
  try { await stopModelGateway(); } catch {}
  for (const sid of createdSessions) { try { removeSandbox(sid); } catch {} try { execFileSync('docker', ['volume', 'rm', '-f', 'yc-vol-' + sid], { stdio: 'ignore' }); } catch {} }
  try { db.close(); } catch {}
  await new Promise(r => setTimeout(r, 100));
  try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
}
console.log('\nMultimodal acceptance: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
