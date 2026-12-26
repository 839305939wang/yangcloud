import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';

// v4.85 per-session reasoning effort: pure precedence, actual gateway payloads and isolated HTTP/SQLite.
// Provider HTTP is stubbed below; no real calls, credentials or production data are used by the automated checks.
const ROOT = path.resolve(import.meta.dirname, '..');
const MODEL = 'opencode-go:deepseek-v4.1-flash';
const OFFICIAL = 'deepseek:deepseek-flash';
const GROK = 'opencode-go:grok-4.7';
const KIMI = 'opencode-go:kimi-k3';
const NO_EFFORT = 'opencode-go:mimo-v2.6-flash';
const originalFetch = globalThis.fetch.bind(globalThis);
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let passed = 0; let failed = 0;
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
async function check(name: string, fn: () => Promise<void> | void): Promise<void> { try { await fn(); passed++; console.log('  ok ' + name); } catch (e: any) { failed++; console.error('  FAIL ' + name + '\n' + String(e?.stack || e)); } }

const gatewayData = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-reasoning-gateway-'));
process.env.YANGCLOUD_DATA_DIR = gatewayData;
process.env.OPENCODE_GO_API_KEY = 'synthetic-reasoning-effort-opencode-key';
process.env.DEEPSEEK_API_KEY = 'synthetic-reasoning-effort-deepseek-key';
delete process.env.YANGCLOUD_MODEL_GATEWAY_URL;
const { initDb } = await import('../server/src/db.ts');
initDb();
const catalog = await import('../server/src/model-catalog.ts');
const effort = await import('../server/src/reasoning-effort.ts');
const { streamChat } = await import('../server/src/gateway.ts');
const modelGateway = await import('../server/src/model-gateway.ts');
const info = catalog.getModelInfo(MODEL); expect(!!info, 'fixture model exists');

type ProviderCapture = { url: string; body: any; headers: Record<string, string> };
let providerCaptures: ProviderCapture[] = [];
function sseReply(content: string): Response {
  const chunks = [
    { id: 'chatcmpl-effort-test', model: 'stub-upstream', choices: [{ index: 0, delta: { content } }] },
    { id: 'chatcmpl-effort-test', model: 'stub-upstream', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
    { id: 'chatcmpl-effort-test', model: 'stub-upstream', choices: [], usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15, prompt_tokens_details: { cached_tokens: 0 }, completion_tokens_details: { reasoning_tokens: 4 }, opencode: { list_cost: 0.0001 } } },
  ];
  return new Response(chunks.map(c => 'data: ' + JSON.stringify(c) + '\n\n').join('') + 'data: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
(globalThis as any).fetch = async (input: any, init?: any) => {
  const url = typeof input === 'string' ? input : input?.url || String(input);
  if (url.includes('opencode.ai') || url.includes('api.deepseek.com')) {
    providerCaptures.push({ url, body: JSON.parse(String(init?.body || '{}')), headers: init?.headers || {} });
    return sseReply('reasoning-effort-probe');
  }
  return originalFetch(input, init);
};

let BASE = ''; let tempRoot = ''; let dataDir = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
type R = { status: number; body: any; text: string; headers: Headers };
async function req(p: string, cookie?: string, opts: { method?: string; body?: any } = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (cookie) headers.Cookie = cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await originalFetch(BASE + p, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, body, text, headers: response.headers };
}
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectError(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' envelope'); eq(r.body?.error?.code, code, label + ' code'); }
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-reasoning-effort-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-reasoning-effort-test', DEEPSEEK_API_KEY: 'invalid-reasoning-effort-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited early (' + serverProc.exitCode + '): ' + serverLog.slice(-2200)); try { if ((await originalFetch(BASE + '/api/health')).ok) return; } catch {} if (i === 199) throw new Error('server not ready'); await sleep(100); }
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); timer.unref(); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}
function sql<T = any>(fn: (db: DatabaseSync) => T): T { const db = new DatabaseSync(path.join(dataDir, 'yangcloud.db')); try { db.exec('PRAGMA busy_timeout = 5000'); return fn(db); } finally { db.close(); } }
function row(id: string): any { return sql(db => db.prepare('SELECT * FROM sessions WHERE id = ?').get(id)); }
function agentRow(id: string): any { return sql(db => db.prepare('SELECT * FROM agents WHERE id = ?').get(id)); }
function listEvents(id: string): any[] { return sql(db => db.prepare('SELECT type, payload FROM events WHERE session_id = ? ORDER BY seq ASC').all(id) as any[]).map(r => ({ ...JSON.parse(r.payload), type: r.type })); }
function accepted(r: any): string | null { if (!r.ok) throw new Error('expected accepted effort, got ' + JSON.stringify(r)); return r.value; }
function errorText(r: any): string { if (r.ok) throw new Error('expected rejected effort'); return String(r.message); }

async function main(): Promise<void> {
  console.log('YangCloud reasoning effort tests — pure resolution, provider body, capability wiring, isolated HTTP');
  await check('pure effort list sanitization, strict user input and null/unsupported errors', () => {
    eq(JSON.stringify(effort.supportedReasoningEfforts({ effort: ['low', ' high ', 'max', 'low', '', 3] } as any)), JSON.stringify(['low', 'high', 'max']), 'trim, dedupe and discard nonstrings');
    eq(effort.supportedReasoningEfforts(undefined).length, 0, 'missing effort list');
    eq(accepted(effort.normalizeReasoningEffort(' high ', { effort: ['low', 'high'] } as any)), 'high', 'trimmed supported value');
    eq(accepted(effort.normalizeReasoningEffort(null, { effort: ['high'] } as any)), null, 'null restores Agent');
    for (const value of [2, true, {}, ['high']]) { const r = effort.normalizeReasoningEffort(value, { effort: ['high'] } as any); eq(r.ok, false, 'reject non-string ' + String(value)); if (!r.ok) { eq(r.code, 'invalid_reasoning_effort', 'code'); eq(r.message, 'reasoning_effort 必须是当前模型支持的推理强度字符串，或 null（恢复智能体设置）。', 'non-string message'); } }
    let bad = errorText(effort.normalizeReasoningEffort('  ', { effort: ['low', 'high', 'max'] } as any)); expect(bad.includes('low、high、max'), 'blank error lists choices');
    bad = errorText(effort.normalizeReasoningEffort('ultra', { effort: ['low', 'high', 'max'] } as any)); eq(bad, '当前模型不支持这个推理强度。可选值：low、high、max；请传 null 恢复智能体设置。', 'unsupported message');
    bad = errorText(effort.normalizeReasoningEffort('low', { effort: [] } as any)); eq(bad, '当前模型没有可调的推理强度档位；请传 null 恢复智能体设置。', 'no-options message');
  });
  await check('pure precedence uses valid session override, valid frozen Agent effort, otherwise default', () => {
    const opts = { effort: ['low', 'high', 'max'] } as any;
    const snap = { effort: 'low' };
    let got = effort.sessionReasoningEffort({ effort_override: 'max', agent_snapshot: JSON.stringify(snap) }, opts); eq(got.value, 'max', 'session override wins'); eq(got.source, 'session', 'override source');
    got = effort.sessionReasoningEffort({ effort_override: null, agent_snapshot: JSON.stringify(snap) }, opts); eq(got.value, 'low', 'inherits Agent winner'); eq(got.source, 'agent', 'agent source');
    got = effort.sessionReasoningEffort({ effort_override: 'ultra', agent_snapshot: JSON.stringify(snap) }, opts); eq(got.value, 'low', 'invalid stored override ignored'); eq(got.source, 'agent', 'fallback source');
    got = effort.sessionReasoningEffort({ effort_override: 'max', agent_snapshot: JSON.stringify({ effort: 'invalid' }) }, { effort: ['high', 'low'] } as any); eq(got.source, 'default', 'unsupported override and snapshot are inert'); eq(got.value, null, 'default has no provider field');
    got = effort.sessionReasoningEffort({ effort_override: ' low ' }, opts, snap); eq(got.value, 'low', 'trimmed override explicit snapshot');
    eq(effort.snapshotReasoningEffort({ effort: ' high ' }), 'high', 'snapshot trim'); eq(effort.snapshotReasoningEffort({}), null, 'snapshot missing'); eq(effort.storedReasoningEffortOverride({ effort_override: '   ' }), null, 'blank stored override');
  });
  await check('streamChat sends reasoning_effort only for a catalog-supported value and both providers receive it', async () => {
    providerCaptures = [];
    let r = await streamChat({ modelKey: MODEL, messages: [{ role: 'user', content: 'probe' }], allowWithoutTools: true, maxTokens: 64, reasoningEffort: 'high' });
    eq(r.finish_reason, 'stop', 'stub stream finished'); eq(r.content, 'reasoning-effort-probe', 'stub content'); eq(providerCaptures.at(-1)?.body.reasoning_effort, 'high', 'OpenCode Go supported value forwarded');
    r = await streamChat({ modelKey: MODEL, messages: [{ role: 'user', content: 'probe' }], allowWithoutTools: true, maxTokens: 64 });
    expect(!('reasoning_effort' in (providerCaptures.at(-1)?.body || {})), 'omitted option leaves provider on its default');
    await streamChat({ modelKey: MODEL, messages: [{ role: 'user', content: 'probe' }], allowWithoutTools: true, maxTokens: 64, reasoningEffort: 'ultra' });
    expect(!('reasoning_effort' in (providerCaptures.at(-1)?.body || {})), 'unsupported value is never sent');
    await streamChat({ modelKey: OFFICIAL, messages: [{ role: 'user', content: 'probe' }], maxTokens: 64, reasoningEffort: 'low' });
    eq(providerCaptures.at(-1)?.body.reasoning_effort, 'low', 'official DeepSeek accepts catalog value');
    eq(providerCaptures.at(-1)?.url, 'https://api.deepseek.com/chat/completions', 'official endpoint');
    await streamChat({ modelKey: NO_EFFORT, messages: [{ role: 'user', content: 'probe' }], maxTokens: 64, reasoningEffort: 'low' });
    expect(!('reasoning_effort' in (providerCaptures.at(-1)?.body || {})), 'model without levels never gets the field');
    expect(providerCaptures.at(-1)?.headers['x-opencode-session']?.startsWith('ses_'), 'OpenCode session header remains present');
  });
  await check('issued capability retains only supported effort and gateway forwards it to provider', async () => {
    await modelGateway.startModelGateway(); try {
      const cap = modelGateway.issueModelCapability({ workspaceId: 'ws_local', sessionId: 'sess_reasoning_effort_probe', turnId: 'turn_reasoning_effort_probe', modelKey: MODEL, reasoningEffort: ' low ', maxSteps: 2 });
      const status = modelGateway.modelGatewayStatus(); expect(status.running && status.port > 0, 'gateway listening');
      providerCaptures = [];
      const response = await originalFetch('http://127.0.0.1:' + status.port + '/v1/chat', { method: 'POST', headers: { authorization: 'Bearer ' + cap.token, 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'capability probe' }] }) });
      const text = await response.text(); if (response.status !== 200) throw new Error('gateway status ' + response.status + ' ' + text.slice(0, 500));
      const lines = text.split('\n').filter(Boolean).map(line => JSON.parse(line)); expect(lines.some(x => x.type === 'done'), 'gateway returned done'); expect(!lines.some(x => x.type === 'error'), 'gateway returned no error');
      eq(providerCaptures.length, 1, 'one upstream request through gateway'); eq(providerCaptures[0].body.reasoning_effort, 'low', 'capability forwarding to provider');
      modelGateway.revokeModelCapability(cap.token);
      const invalid = modelGateway.issueModelCapability({ workspaceId: 'ws_local', sessionId: 'sess_reasoning_effort_probe', turnId: 'turn_reasoning_effort_probe_2', modelKey: MODEL, reasoningEffort: 'ultra' });
      await originalFetch('http://127.0.0.1:' + status.port + '/v1/chat', { method: 'POST', headers: { authorization: 'Bearer ' + invalid.token, 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'invalid capability probe' }] }) }).then(r => r.text());
      expect(!('reasoning_effort' in providerCaptures.at(-1)!.body), 'invalid effort never stored on capability');
      modelGateway.revokeModelCapability(invalid.token);
    } finally { await modelGateway.stopModelGateway(); }
  });

  await startServer();
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'effort_owner', password: 'YangCloud-Effort-Owner-2026!', displayName: '推理强度测试所有者', workspaceName: '推理强度测试工作区' } }); expectStatus(setup, 200, 'isolated owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'effort_owner', password: 'YangCloud-Effort-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); const ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'effort_outsider', password: 'YangCloud-Effort-Outsider-2026!', displayName: '另一空间所有者', workspaceName: '推理强度隔离验证空间' } }); expectStatus(other, 200, 'outsider register'); const outsiderCookie = cookieFrom(other, 'outsider');
    const boot = (await req('/api/console/bootstrap', ownerCookie)).body; const env = boot.environments.find((e: any) => !e.archived_at); expect(!!env, 'usable environment fixture');
    const makeAgent = async (label: string, snapshotEffort: string | null): Promise<any> => { const modelObj: any = { id: MODEL }; if (snapshotEffort !== null) modelObj.effort = snapshotEffort; const r = await req('/api/v1/cloud/agents', ownerCookie, { method: 'POST', body: { name: '推理强度夹具 ' + label, description: 'isolated QA fixture', model: modelObj, system: '仅用于自动化测试。', tools: ['Bash'], metadata: { response_mode: 'execute' } } }); expectStatus(r, 200, 'create Agent ' + label); return r.body; };
    const makeSession = async (agentId: string, title: string, extra: any = {}): Promise<any> => { const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: agentId, environment_id: env.id, title, ...extra } }); expectStatus(r, 200, 'create session ' + title); return r.body; };
    const agentLow = await makeAgent('low', 'low'); const agentInvalid = await makeAgent('invalid-legacy', 'extreme'); const agentNone = await makeAgent('none', null);
    let main: any; let guard: any; let noEffortSession: any; let invalidAgentSession: any;

    await check('new session exposes frozen Agent effort, supported levels, and ignores create-time reasoning_effort', async () => {
      eq(agentRow(agentLow.id).effort, 'low', 'Agent fixture stores low'); main = await makeSession(agentLow.id, '推理强度主夹具', { reasoning_effort: 'max' });
      eq(main.reasoning_effort, 'low', 'new session inherits Agent snapshot, not injected create field'); eq(main.reasoning_effort_source, 'agent', 'inherited source'); eq(JSON.stringify(main.reasoning_efforts), JSON.stringify(['low', 'high', 'max']), 'supported levels exposed'); eq(row(main.id).effort_override, null, 'no override stored at creation');
      const got = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie); expectStatus(got, 200, 'GET inherited session'); eq(got.body.reasoning_effort, 'low', 'GET shows effective Agent effort'); eq(got.body.reasoning_effort_source, 'agent', 'GET source');
      guard = await makeSession(agentLow.id, '推理强度边界夹具'); invalidAgentSession = await makeSession(agentInvalid.id, '无效旧值夹具'); eq(invalidAgentSession.reasoning_effort, null, 'invalid Agent effort is inert'); eq(invalidAgentSession.reasoning_effort_source, 'default', 'invalid snapshot falls back');
      const noEffortAgentBody = await req('/api/v1/cloud/agents', ownerCookie, { method: 'POST', body: { name: '无可调档位夹具', model: NO_EFFORT, tools: ['Bash'], metadata: { response_mode: 'execute' } } }); expectStatus(noEffortAgentBody, 200, 'create no-effort Agent'); noEffortSession = await makeSession(noEffortAgentBody.body.id, '无可调档位夹具会话'); eq(noEffortSession.reasoning_effort, null, 'no levels shown as default'); eq(noEffortSession.reasoning_effort_source, 'default', 'no-level source default'); eq(noEffortSession.reasoning_efforts.length, 0, 'empty supported list');
    });

    await check('valid explicit effort persists, bumps once, emits session.updated, and preserves snapshot/history/other sessions', async () => {
      const before = row(main.id); const beforeEvents = listEvents(main.id); const beforeTitle = before.title; const beforeMode = before.response_mode; const beforeDisabled = before.disabled_tools; await sleep(12);
      const r = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { reasoning_effort: 'high' } }); expectStatus(r, 200, 'set high effort');
      eq(r.body.reasoning_effort, 'high', 'response effective high'); eq(r.body.reasoning_effort_source, 'session', 'response source session'); eq(r.body.updated_at !== before.updated_at, true, 'real change bumps updated_at'); eq(row(main.id).effort_override, 'high', 'stored nullable override'); eq(row(main.id).agent_snapshot, before.agent_snapshot, 'frozen Agent snapshot untouched'); eq(row(main.id).title, beforeTitle, 'title untouched'); eq(row(main.id).response_mode, beforeMode, 'mode untouched'); eq(row(main.id).disabled_tools, beforeDisabled, 'other controls untouched');
      const events = listEvents(main.id); eq(events.length, beforeEvents.length + 1, 'exactly one new event'); const last = events.at(-1); eq(last.type, 'session.updated', 'event type'); eq(last.reasoning_effort, 'high', 'event effort'); eq(last.reasoning_effort_source, 'session', 'event source'); eq(JSON.stringify(last.reasoning_efforts), JSON.stringify(['low', 'high', 'max']), 'event options');
      const got = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie); expectStatus(got, 200, 'GET override'); eq(got.body.reasoning_effort, 'high', 'GET effective override'); eq(got.body.reasoning_effort_source, 'session', 'GET source session');
      const otherGot = await req('/api/v1/cloud/sessions/' + guard.id, ownerCookie); expectStatus(otherGot, 200, 'GET other session'); eq(otherGot.body.reasoning_effort, 'low', 'other session unchanged'); eq(otherGot.body.reasoning_effort_source, 'agent', 'other source still agent');
    });

    await check('trimmed repeat is idempotent with no timestamp bump or event', async () => {
      const before = row(main.id); const events = listEvents(main.id).length;
      const r = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { reasoning_effort: ' high ' } }); expectStatus(r, 200, 'repeat high trimmed');
      eq(r.body.reasoning_effort, 'high', 'same effective'); eq(r.body.updated_at, before.updated_at, 'response timestamp unchanged'); eq(row(main.id).updated_at, before.updated_at, 'stored timestamp unchanged'); eq(listEvents(main.id).length, events, 'no duplicate session.updated');
    });

    await check('null clears to inherited Agent effort and repeating null is a no-op', async () => {
      const before = row(main.id); const events = listEvents(main.id).length; await sleep(12);
      const r = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { reasoning_effort: null } }); expectStatus(r, 200, 'clear effort override');
      eq(r.body.reasoning_effort, 'low', 'falls back to Agent snapshot low'); eq(r.body.reasoning_effort_source, 'agent', 'source agent'); eq(row(main.id).effort_override, null, 'override cleared'); eq(listEvents(main.id).length, events + 1, 'clear emits one update');
      const again = row(main.id); const ev2 = listEvents(main.id).length; const againR = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { reasoning_effort: null } }); expectStatus(againR, 200, 'repeat null'); eq(row(main.id).updated_at, again.updated_at, 'no-op timestamp preserved'); eq(listEvents(main.id).length, ev2, 'no-op event preserved');
    });

    await check('invalid reasoning_effort values are atomic 400 errors even while the session is busy', async () => {
      const before = row(main.id); const evBefore = listEvents(main.id).length; await sleep(5);
      for (const value of ['', '   ', 'ultra', 2, true, {}, ['high']]) { const r = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { reasoning_effort: value } }); expectError(r, 400, 'invalid_reasoning_effort', 'invalid effort ' + JSON.stringify(value)); }
      expect(row(main.id).updated_at === before.updated_at, 'invalid writes leave timestamp unchanged'); eq(row(main.id).effort_override, before.effort_override, 'invalid writes leave override unchanged'); eq(listEvents(main.id).length, evBefore, 'invalid writes add no event');
      const noEffort = await req('/api/v1/cloud/sessions/' + noEffortSession.id, ownerCookie, { method: 'POST', body: { reasoning_effort: 'low' } }); expectError(noEffort, 400, 'invalid_reasoning_effort', 'model with no levels rejects value'); eq(noEffort.body.error.message, '当前模型没有可调的推理强度档位；请传 null 恢复智能体设置。', 'no-level error explains');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('running', main.id)); try { const busyInvalid = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { reasoning_effort: 'ultra' } }); expectError(busyInvalid, 400, 'invalid_reasoning_effort', 'validation precedes busy guard'); const busyValid = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { reasoning_effort: 'high' } }); expectError(busyValid, 409, 'session_busy', 'valid effort on busy session'); eq(busyValid.body.error.message, '本轮尚未结束，暂时不能调整本会话推理强度。请等待智能体完成后再试。', 'busy message'); } finally { sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('idle', main.id)); }
      const unchanged = row(main.id); eq(unchanged.effort_override, before.effort_override, 'busy rejection left no override'); eq(unchanged.updated_at, before.updated_at, 'busy rejection left timestamp');
    });

    await check('model switch clears only unsupported override and preserves valid override; Agent snapshot returns when compatible', async () => {
      let r = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { reasoning_effort: 'high' } }); expectStatus(r, 200, 'set flash high first'); eq(r.body.reasoning_effort_source, 'session', 'setup source');
      r = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { model: GROK } }); expectStatus(r, 200, 'switch to grok'); eq(r.body.model, GROK, 'new model'); eq(r.body.reasoning_effort, 'high', 'compatible override survives switch'); eq(r.body.reasoning_effort_source, 'session', 'source stays session'); eq(row(main.id).effort_override, 'high', 'override retained'); eq(JSON.stringify(r.body.reasoning_efforts), JSON.stringify(['low','medium','high','xhigh']), 'new model options');
      r = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { model: KIMI } }); expectStatus(r, 200, 'switch to kimi with incompatible override'); eq(r.body.model, KIMI, 'kimi model'); eq(r.body.reasoning_effort, null, 'unsupported override cleared and Agent low also unsupported'); eq(r.body.reasoning_effort_source, 'default', 'falls to model default'); eq(row(main.id).effort_override, null, 'stored override cleared atomically'); eq(JSON.stringify(r.body.reasoning_efforts), JSON.stringify(['max']), 'only max for kimi'); const evAfterSwitch = listEvents(main.id).at(-1); eq(evAfterSwitch.reasoning_effort, null, 'update event exposes cleared effective'); eq(evAfterSwitch.reasoning_effort_source, 'default', 'update event source default');
      r = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { model: MODEL } }); expectStatus(r, 200, 'switch back to flash'); eq(r.body.reasoning_effort, 'low', 'agent snapshot low becomes effective again'); eq(r.body.reasoning_effort_source, 'agent', 'source agent'); eq(row(main.id).agent_snapshot, row(main.id).agent_snapshot, 'snapshot exists'); eq(JSON.parse(row(main.id).agent_snapshot).effort, 'low', 'snapshot effort stays low');
      r = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { reasoning_effort: 'max' } }); expectStatus(r, 200, 'set max'); r = await req('/api/v1/cloud/sessions/' + main.id, ownerCookie, { method: 'POST', body: { model: NO_EFFORT } }); expectStatus(r, 200, 'switch to no-effort model'); eq(r.body.reasoning_effort, null, 'no effort on no-options model'); eq(r.body.reasoning_effort_source, 'default', 'no-options source default'); eq(row(main.id).effort_override, null, 'unsupported max cleared on switch'); eq(JSON.stringify(r.body.reasoning_efforts), JSON.stringify([]), 'options empty');
    });

    await check('invalid legacy Agent effort is inert until user sets supported effort; clearing returns to model default', async () => {
      let r = await req('/api/v1/cloud/sessions/' + invalidAgentSession.id, ownerCookie, { method: 'POST', body: { reasoning_effort: 'high' } }); expectStatus(r, 200, 'valid override over invalid snapshot'); eq(r.body.reasoning_effort, 'high', 'override wins'); eq(r.body.reasoning_effort_source, 'session', 'source session');
      r = await req('/api/v1/cloud/sessions/' + invalidAgentSession.id, ownerCookie, { method: 'POST', body: { reasoning_effort: null } }); expectStatus(r, 200, 'clear returns invalid snapshot to default'); eq(r.body.reasoning_effort, null, 'default null'); eq(r.body.reasoning_effort_source, 'default', 'source default');
      sql(db => db.prepare('UPDATE sessions SET effort_override = ? WHERE id = ?').run('bogus', invalidAgentSession.id)); const got = await req('/api/v1/cloud/sessions/' + invalidAgentSession.id, ownerCookie); expectStatus(got, 200, 'GET defensively with corrupt stored override'); eq(got.body.reasoning_effort, null, 'corrupt stored override not presented'); eq(got.body.reasoning_effort_source, 'default', 'corrupt stored override ignored');
    });

    await check('authentication and tenant isolation cover the new field', async () => {
      const anon = await req('/api/v1/cloud/sessions/' + main.id); expectStatus(anon, 401, 'anonymous GET session'); const anonPost = await req('/api/v1/cloud/sessions/' + main.id, undefined, { method: 'POST', body: { reasoning_effort: 'high' } }); expectStatus(anonPost, 401, 'anonymous POST effort');
      const foreignGet = await req('/api/v1/cloud/sessions/' + main.id, outsiderCookie); expectStatus(foreignGet, 404, 'foreign GET session'); const foreignPost = await req('/api/v1/cloud/sessions/' + main.id, outsiderCookie, { method: 'POST', body: { reasoning_effort: 'high' } }); expectStatus(foreignPost, 404, 'foreign POST effort');
    });
  } finally { await stopServer(); }
  console.log('reasoning effort tests: ' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
