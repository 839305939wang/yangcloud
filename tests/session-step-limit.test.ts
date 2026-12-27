import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { MAX_SESSION_STEPS, normalizeSessionMaxSteps, serverDefaultMaxSteps, sessionMaxSteps, sessionMaxStepsSource } from '../server/src/session-step-limit.ts';
import { issueModelCapability, modelGatewayStatus, revokeModelCapability, startModelGateway, stopModelGateway } from '../server/src/model-gateway.ts';
import { answerRecoveryStepAdvice, parseStepLimitInput, recommendedStepLimit } from '../web/src/features/session/stepLimitModel.ts';

// v4.82 per-session logical step allowance: pure contract, isolated HTTP/SQLite, and capability ceiling.
// No provider calls, Docker turns or production data are used by these checks.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let passed = 0; let failed = 0;
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
async function check(name: string, fn: () => Promise<void> | void): Promise<void> { try { await fn(); passed++; console.log('  ok ' + name); } catch (e: any) { failed++; console.error('  FAIL ' + name + '\n' + String(e?.stack || e)); } }

const savedMaxSteps = process.env.YANGCLOUD_MAX_STEPS; process.env.YANGCLOUD_MAX_STEPS = '9';
let BASE = ''; let tempRoot = ''; let dataDir = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
type R = { status: number; body: any; text: string; headers: Headers };
async function req(p: string, cookie?: string, opts: { method?: string; body?: any } = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (cookie) headers.Cookie = cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + p, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, body, text, headers: response.headers };
}
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' envelope'); eq(r.body?.error?.code, code, label + ' code'); }
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-session-step-limit-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', YANGCLOUD_MAX_STEPS: '9', OPENCODE_GO_API_KEY: 'invalid-step-limit-test', DEEPSEEK_API_KEY: 'invalid-step-limit-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited early (' + serverProc.exitCode + '): ' + serverLog.slice(-2200)); try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} if (i === 199) throw new Error('server not ready'); await sleep(100); }
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); timer.unref(); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}
function sql<T = any>(fn: (db: DatabaseSync) => T): T { const db = new DatabaseSync(path.join(dataDir, 'yangcloud.db')); try { db.exec('PRAGMA busy_timeout = 5000'); return fn(db); } finally { db.close(); } }
function row(id: string): any { return sql(db => db.prepare('SELECT * FROM sessions WHERE id = ?').get(id)); }
function listEvents(id: string): any[] { return sql(db => db.prepare('SELECT type, payload FROM events WHERE session_id = ? ORDER BY seq ASC').all(id) as any[]).map(r => ({ ...JSON.parse(r.payload), type: r.type })); }

async function main(): Promise<void> {
  console.log('YangCloud session step-limit tests — pure rules, isolated HTTP/SQLite, capability ceiling');
  await check('pure strict validation, client parsing and server default fallback', () => {
    eq(MAX_SESSION_STEPS, 64, 'max constant');
    for (const value of [1, 9, 24, 64]) { const r = normalizeSessionMaxSteps(value); expect(r.ok, 'valid ' + value); if (r.ok) eq(r.value, value, 'accepted value'); }
    const reset = normalizeSessionMaxSteps(null); expect(reset.ok, 'null clears'); if (reset.ok) eq(reset.value, null, 'reset value');
    for (const value of [0, 65, -1, 1.5, '24', true, false, '', {}, [], null === undefined ? 1 : NaN]) { const r = normalizeSessionMaxSteps(value); expect(!r.ok, 'reject ' + String(value)); if (!r.ok) { eq(r.code, 'invalid_max_steps', 'invalid code'); eq(r.message, '每轮步骤上限必须是 1–64 的整数；传 null 可恢复服务器默认。', 'exact validation message'); } }
    eq(serverDefaultMaxSteps('9'), 9, 'configured default'); eq(serverDefaultMaxSteps('7.9'), 7, 'floor positive value'); eq(serverDefaultMaxSteps('0.5'), 1, 'tiny positive still at least one');
    for (const raw of ['', 'abc', '0', '-3', 'Infinity']) eq(serverDefaultMaxSteps(raw), 12, 'fallback default for ' + JSON.stringify(raw));
    eq(sessionMaxSteps({ max_steps: 24 }), 24, 'override wins'); eq(sessionMaxSteps({ max_steps: null }), 9, 'null inherits env default'); eq(sessionMaxSteps({}), 9, 'absent inherits env default'); eq(sessionMaxSteps({ max_steps: 999 }), 9, 'out-of-range stored value is not trusted');
    eq(sessionMaxStepsSource({ max_steps: 24 }), 'session', 'override source'); eq(sessionMaxStepsSource({ max_steps: null }), 'server', 'default source');
    for (const raw of ['24', ' 3 ', '064']) { const p = parseStepLimitInput(raw); expect(p.ok, 'client accepts ' + JSON.stringify(raw)); if (p.ok) eq(p.value, Number(raw.trim()), 'client parsed value'); }
    for (const raw of ['', '0', '65', '1.5', '1e2', '-1', 'abc']) { const p = parseStepLimitInput(raw); expect(!p.ok, 'client rejects ' + JSON.stringify(raw)); if (!p.ok) expect(p.error.includes('1–64'), 'client error names valid range'); }
    eq(recommendedStepLimit(12), 24, 'default 12 suggests 24'); eq(recommendedStepLimit(24), 48, '24 suggests 48'); eq(recommendedStepLimit(1), 9, 'small allowance gets at least eight more steps'); eq(recommendedStepLimit(60), 64, 'near-limit suggestion clamps to 64'); eq(recommendedStepLimit(63), 64, 'one below max clamps to 64');
    for (const bad of [64, 65, 0, -1, 1.5, NaN, Infinity]) eq(recommendedStepLimit(bad), null, 'no suggestion for ' + String(bad));
    const fresh = answerRecoveryStepAdvice({ stage: 'closing', responseMode: 'execute', failedMaxSteps: 12, currentMaxSteps: 12 }); eq(fresh.suggestion, 24, 'closing failure offers a concrete raised allowance'); expect(fresh.note.includes('建议的 24 步') && fresh.note.includes('不会自动发起调用') && fresh.note.includes('发送“继续”'), 'advice explains manual next-turn effect');
    const raised = answerRecoveryStepAdvice({ stage: 'closing', responseMode: 'execute', failedMaxSteps: 12, currentMaxSteps: 24 }); eq(raised.suggestion, null, 'already raised allowance does not nag again'); expect(raised.note.includes('失败时的步骤上限是 12 步') && raised.note.includes('当前每轮上限已是 24 步') && raised.note.includes('发送“继续”'), 'raised allowance moves advice to continuing');
    eq(answerRecoveryStepAdvice({ stage: 'closing', responseMode: 'execute', failedMaxSteps: 64, currentMaxSteps: 64 }).suggestion, null, 'max allowance has no suggestion');
    expect(answerRecoveryStepAdvice({ stage: 'closing', responseMode: 'execute', failedMaxSteps: 64, currentMaxSteps: 64 }).note.includes('已是 64 步'), 'max allowance explains the ceiling');
    expect(answerRecoveryStepAdvice({ stage: 'closing', responseMode: 'consult', failedMaxSteps: 5, currentMaxSteps: 5 }).note.includes('咨询答复每轮最多 5 个模型步骤'), 'consult explains its fixed ceiling');
    eq(answerRecoveryStepAdvice({ stage: 'ordinary', responseMode: 'execute', failedMaxSteps: 12, currentMaxSteps: 12 }).suggestion, null, 'ordinary failure does not offer step changes');
    eq(answerRecoveryStepAdvice({ stage: 'closing', responseMode: 'direct', failedMaxSteps: 1, currentMaxSteps: 12 }).suggestion, null, 'direct failure does not offer step changes');
  });

  await startServer();
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'step_owner', password: 'YangCloud-Step-Owner-2026!', displayName: '步骤上限测试所有者', workspaceName: '步骤上限测试工作区' } }); expectStatus(setup, 200, 'isolated owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'step_owner', password: 'YangCloud-Step-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); const ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'step_outsider', password: 'YangCloud-Step-Outsider-2026!', displayName: '另一空间所有者', workspaceName: '步骤上限隔离验证空间' } }); expectStatus(other, 200, 'outsider register'); const outsiderCookie = cookieFrom(other, 'outsider');
    const boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.agents) && boot.agents.length > 0, 'bootstrap agent fixture'); const env = boot.environments.find((e: any) => !e.archived_at); expect(!!env, 'bootstrap environment fixture');
    const make = async (title: string, extra: any = {}) => { const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title, ...extra } }); expectStatus(r, 200, 'create ' + title); return r.body; };
    let mainSession: any; let guard: any;

    await check('new and fetched sessions expose the server default; create cannot inject an override', async () => {
      mainSession = await make('步骤上限主要夹具', { max_steps: 24 });
      eq(mainSession.max_steps, 9, 'create-time ignored, server default shown'); eq(mainSession.max_steps_source, 'server', 'default source'); eq(mainSession.default_max_steps, 9, 'default disclosed'); eq(row(mainSession.id).max_steps, null, 'override column stays null');
      const got = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie); expectStatus(got, 200, 'GET session'); eq(got.body.max_steps, 9, 'GET exposes effective default'); eq(got.body.max_steps_source, 'server', 'GET exposes source'); eq(got.body.default_max_steps, 9, 'GET exposes default');
      guard = await make('步骤上限边界夹具'); eq(guard.max_steps, 9, 'second session default');
    });

    await check('an explicit 1–64 value persists, bumps once, emits session.updated and preserves Agent/history', async () => {
      const before = row(mainSession.id); const snap = before.agent_snapshot; const beforeEvents = listEvents(mainSession.id); const beforeTitle = before.title; const beforeMode = before.response_mode; await sleep(8);
      const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_steps: 24 } }); expectStatus(r, 200, 'set 24 steps');
      eq(r.body.max_steps, 24, 'response effective override'); eq(r.body.max_steps_source, 'session', 'response source'); eq(r.body.default_max_steps, 9, 'server default still shown'); eq(row(mainSession.id).max_steps, 24, 'stored integer override');
      expect(r.body.updated_at !== before.updated_at, 'real change bumps updated_at'); eq(r.body.updated_at, row(mainSession.id).updated_at, 'response mirrors stored timestamp'); eq(r.body.title, beforeTitle, 'title untouched'); eq(r.body.response_mode, mainSession.response_mode, 'effective response mode untouched'); eq(row(mainSession.id).response_mode, beforeMode, 'stored response mode untouched'); eq(row(mainSession.id).agent_snapshot, snap, 'frozen Agent snapshot byte-identical');
      const events = listEvents(mainSession.id); eq(events.length, beforeEvents.length + 1, 'exactly one new event'); const last = events[events.length - 1]; eq(last.type, 'session.updated', 'event type'); eq(last.max_steps, 24, 'event carries effective override'); eq(last.max_steps_source, 'session', 'event carries source'); eq(last.default_max_steps, 9, 'event carries default');
      const got = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie); expectStatus(got, 200, 'GET after set'); eq(got.body.max_steps, 24, 'GET persisted override'); eq(got.body.max_steps_source, 'session', 'GET source session');
    });

    await check('repeating the same value is an idempotent no-op with no timestamp bump or event', async () => {
      const before = row(mainSession.id); const events = listEvents(mainSession.id).length;
      const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_steps: 24 } }); expectStatus(r, 200, 'repeat 24');
      eq(r.body.max_steps, 24, 'effective remains 24'); eq(r.body.updated_at, before.updated_at, 'same timestamp'); eq(row(mainSession.id).updated_at, before.updated_at, 'stored timestamp untouched'); eq(listEvents(mainSession.id).length, events, 'no duplicate event');
    });

    await check('invalid values and busy states reject atomically with actionable errors', async () => {
      const before = row(mainSession.id); const events = listEvents(mainSession.id).length;
      for (const value of [0, 65, -1, 1.5, '24', true, {}, [], '']) { const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_steps: value } }); expectCode(r, 400, 'invalid_max_steps', 'invalid ' + JSON.stringify(value)); eq(r.body.error.message, '每轮步骤上限必须是 1–64 的整数；传 null 可恢复服务器默认。', 'message'); }
      const mixed = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { title: 'SHOULD_NOT_SAVE', max_steps: 0 } }); expectCode(mixed, 400, 'invalid_max_steps', 'mixed invalid field'); eq(row(mainSession.id).title, before.title, 'mixed invalid leaves title untouched');
      eq(row(mainSession.id).max_steps, 24, 'invalid attempts leave stored value'); eq(row(mainSession.id).updated_at, before.updated_at, 'invalid attempts leave timestamp'); eq(listEvents(mainSession.id).length, events, 'invalid attempts leave events');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('running', mainSession.id));
      const invalidBusy = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_steps: 'bogus' } }); expectCode(invalidBusy, 400, 'invalid_max_steps', 'validation precedes busy guard');
      const busy = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_steps: 20 } }); expectCode(busy, 409, 'session_busy', 'running turn guard'); eq(busy.body.error.type, 'conflict_error', 'conflict error type'); eq(busy.body.error.message, '本轮尚未结束，暂时不能调整每轮步骤上限。请等待智能体完成后再试。', 'busy message');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('terminated', mainSession.id));
      const terminated = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_steps: 20 } }); expectCode(terminated, 409, 'session_busy', 'terminated guard');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(before.status, mainSession.id)); eq(row(mainSession.id).max_steps, 24, 'guards leave stored value'); eq(row(mainSession.id).updated_at, before.updated_at, 'guards leave timestamp'); eq(listEvents(mainSession.id).length, events, 'guards leave events');
    });

    await check('null clears the override back to the current server default and is idempotent afterwards', async () => { await sleep(8);
      const before = row(mainSession.id); const beforeCount = listEvents(mainSession.id).length;
      const reset = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_steps: null } }); expectStatus(reset, 200, 'reset to default');
      eq(reset.body.max_steps, 9, 'effective default after reset'); eq(reset.body.max_steps_source, 'server', 'source after reset'); eq(reset.body.default_max_steps, 9, 'default remains'); eq(row(mainSession.id).max_steps, null, 'override column cleared'); expect(reset.body.updated_at !== before.updated_at, 'reset bumps updated_at');
      const events = listEvents(mainSession.id); eq(events.length, beforeCount + 1, 'reset emits one event'); eq(events[events.length - 1].type, 'session.updated', 'reset event type'); eq(events[events.length - 1].max_steps, 9, 'reset event exposes effective default'); eq(events[events.length - 1].max_steps_source, 'server', 'reset event exposes source');
      const again = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_steps: null } }); expectStatus(again, 200, 'repeat reset'); eq(again.body.updated_at, reset.body.updated_at, 'repeat reset keeps timestamp'); eq(listEvents(mainSession.id).length, beforeCount + 1, 'repeat reset adds no event');
    });

    await check('anonymous, foreign workspace, archived and soft-deleted sessions cannot change the allowance', async () => {
      const before = row(mainSession.id); const events = listEvents(mainSession.id).length;
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, undefined, { method: 'POST', body: { max_steps: 30 } }), 401, 'anonymous POST');
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, outsiderCookie, { method: 'POST', body: { max_steps: 30 } }), 404, 'foreign POST');
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, outsiderCookie), 404, 'foreign GET');
      eq(row(mainSession.id).max_steps, before.max_steps, 'auth attempts leave stored value'); eq(listEvents(mainSession.id).length, events, 'auth attempts leave events');
      const guardBefore = row(guard.id); sql(db => db.prepare('UPDATE sessions SET archived_at = ? WHERE id = ?').run(new Date().toISOString(), guard.id)); const archivedCount = listEvents(guard.id).length;
      expectStatus(await req('/api/v1/cloud/sessions/' + guard.id, ownerCookie, { method: 'POST', body: { max_steps: 30 } }), 404, 'archived update hidden'); eq(row(guard.id).max_steps, guardBefore.max_steps, 'archived value untouched'); eq(listEvents(guard.id).length, archivedCount, 'archived adds no event');
      sql(db => db.prepare('UPDATE sessions SET archived_at = NULL, deleted_at = ? WHERE id = ?').run(new Date().toISOString(), guard.id));
      expectStatus(await req('/api/v1/cloud/sessions/' + guard.id, ownerCookie, { method: 'POST', body: { max_steps: 30 } }), 404, 'soft-deleted update hidden'); eq(row(guard.id).max_steps, guardBefore.max_steps, 'deleted value untouched');
    });

    await check('Model Gateway transport ceiling scales with the requested step allowance (24 steps → 74 calls)', async () => {
      const oldBind = process.env.YANGCLOUD_MODEL_GATEWAY_BIND; const oldPort = process.env.YANGCLOUD_MODEL_GATEWAY_PORT; const oldUrl = process.env.YANGCLOUD_MODEL_GATEWAY_URL;
      process.env.YANGCLOUD_MODEL_GATEWAY_BIND = '127.0.0.1'; process.env.YANGCLOUD_MODEL_GATEWAY_PORT = '0'; delete process.env.YANGCLOUD_MODEL_GATEWAY_URL;
      let issued: { token: string } | null = null;
      try {
        await startModelGateway(); const st = modelGatewayStatus(); expect(st.running && st.port > 0, 'gateway started');
        const cap = issueModelCapability({ workspaceId: 'ws_step_test', sessionId: 'sess_step_test', turnId: 'turn_step_test', modelKey: 'opencode-go:deepseek-v4.1-flash', maxSteps: 24 }); issued = cap;
        let allowed = 0; let exhausted = 0;
        for (let i = 0; i < 100; i++) {
          const res = await fetch('http://127.0.0.1:' + st.port + '/v1/chat', { method: 'POST', headers: { authorization: 'Bearer ' + cap.token, 'content-type': 'application/json' }, body: '{}' });
          if (res.status === 400) { allowed++; continue; }
          if (res.status === 429) { const j: any = await res.json(); eq(j.error.code, 'capability_exhausted', 'exhaustion code'); exhausted++; break; }
          throw new Error('unexpected gateway status ' + res.status + ': ' + (await res.text()).slice(0, 300));
        }
        eq(allowed, 24 * 3 + 2, '24 logical steps allow the same scaled call ceiling as normal delivery'); eq(exhausted, 1, 'next call is refused as capability_exhausted');
      } finally {
        if (issued) revokeModelCapability(issued.token); await stopModelGateway();
        if (oldBind === undefined) delete process.env.YANGCLOUD_MODEL_GATEWAY_BIND; else process.env.YANGCLOUD_MODEL_GATEWAY_BIND = oldBind;
        if (oldPort === undefined) delete process.env.YANGCLOUD_MODEL_GATEWAY_PORT; else process.env.YANGCLOUD_MODEL_GATEWAY_PORT = oldPort;
        if (oldUrl === undefined) delete process.env.YANGCLOUD_MODEL_GATEWAY_URL; else process.env.YANGCLOUD_MODEL_GATEWAY_URL = oldUrl;
      }
    });
  } finally { await stopServer(); }
}

try { await main(); } catch (e: any) { failed++; console.error('FATAL ' + String(e?.stack || e)); }
process.env.YANGCLOUD_MAX_STEPS = savedMaxSteps === undefined ? '' : savedMaxSteps;
if (savedMaxSteps === undefined) delete process.env.YANGCLOUD_MAX_STEPS;
console.log('session-step-limit: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
