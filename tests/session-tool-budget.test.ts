import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { MAX_SESSION_TOOL_CALLS, normalizeSessionMaxToolCalls, serverDefaultMaxToolCalls, sessionMaxToolCalls, sessionMaxToolCallsSource, countBudgetedToolUses, normalizeRuntimeToolPermission } from '../server/src/session-tool-budget.ts';
import { answerRecoveryToolBudgetAdvice, parseToolBudgetInput, recommendedToolBudget } from '../web/src/features/session/toolBudgetModel.ts';
import { stopLabel } from '../web/src/features/session/sessionModel.ts';
import { findAnswerRecovery } from '../web/src/features/session/finalAnswer.ts';
import ToolCallCard from '../web/src/features/session/ToolCallCard.tsx';

// v4.97 per-session hard per-turn tool-call budget: pure contract, UI recovery helpers, isolated HTTP/SQLite.
// No provider calls, Docker turns or production data are used by these checks.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let passed = 0; let failed = 0;
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
async function check(name: string, fn: () => Promise<void> | void): Promise<void> { try { await fn(); passed++; console.log('  ok ' + name); } catch (e: any) { failed++; console.error('  FAIL ' + name + '\n' + String(e?.stack || e)); } }

const savedMaxToolCalls = process.env.YANGCLOUD_MAX_TOOL_CALLS; process.env.YANGCLOUD_MAX_TOOL_CALLS = '17';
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
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-session-tool-budget-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', YANGCLOUD_MAX_TOOL_CALLS: '17', OPENCODE_GO_API_KEY: 'invalid-tool-budget-test', DEEPSEEK_API_KEY: 'invalid-tool-budget-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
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
  console.log('YangCloud session tool-budget tests — pure rules, recovery accounting, isolated HTTP/SQLite');
  await check('pure strict validation, server default fallback and client parsing', () => {
    eq(MAX_SESSION_TOOL_CALLS, 100, 'max constant');
    for (const value of [1, 17, 24, 100]) { const r = normalizeSessionMaxToolCalls(value); expect(r.ok, 'valid ' + value); if (r.ok) eq(r.value, value, 'accepted value'); }
    const reset = normalizeSessionMaxToolCalls(null); expect(reset.ok, 'null clears'); if (reset.ok) eq(reset.value, null, 'reset value');
    for (const value of [0, 101, -1, 1.5, '24', true, false, '', {}, [], NaN]) { const r = normalizeSessionMaxToolCalls(value); expect(!r.ok, 'reject ' + String(value)); if (!r.ok) { eq(r.code, 'invalid_max_tool_calls', 'invalid code'); eq(r.message, '每轮工具调用上限必须是 1–100 的整数；传 null 可恢复服务器默认。', 'exact validation message'); } }
    eq(serverDefaultMaxToolCalls('17'), 17, 'configured default'); eq(serverDefaultMaxToolCalls('22.9'), 22, 'floor positive value'); eq(serverDefaultMaxToolCalls('0.5'), 1, 'tiny positive still at least one'); eq(serverDefaultMaxToolCalls('999'), 100, 'clamp above max');
    for (const raw of ['', 'abc', '0', '-3', 'Infinity']) eq(serverDefaultMaxToolCalls(raw), 24, 'fallback default for ' + JSON.stringify(raw));
    eq(sessionMaxToolCalls({ max_tool_calls: 40 }), 40, 'override wins'); eq(sessionMaxToolCalls({ max_tool_calls: null }), 17, 'null inherits env default'); eq(sessionMaxToolCalls({}), 17, 'absent inherits env default'); eq(sessionMaxToolCalls({ max_tool_calls: 999 }), 17, 'out-of-range stored value is not trusted');
    eq(sessionMaxToolCallsSource({ max_tool_calls: 40 }), 'session', 'override source'); eq(sessionMaxToolCallsSource({ max_tool_calls: null }), 'server', 'default source');
    for (const raw of ['1', ' 40 ', '0100']) { const p = parseToolBudgetInput(raw); expect(p.ok, 'client accepts ' + JSON.stringify(raw)); if (p.ok) eq(p.value, Number(raw.trim()), 'client parsed value'); }
    for (const raw of ['', '0', '101', '1.5', '1e2', '-1', 'abc']) { const p = parseToolBudgetInput(raw); expect(!p.ok, 'client rejects ' + JSON.stringify(raw)); if (!p.ok) expect(p.error.includes('1–100'), 'client error names valid range'); }
    eq(recommendedToolBudget(24), 48, '24 suggests 48'); eq(recommendedToolBudget(17), 34, '17 suggests 34'); eq(recommendedToolBudget(1), 9, 'small allowance gets at least eight more calls'); eq(recommendedToolBudget(96), 100, 'near-limit suggestion clamps to 100');
    for (const bad of [100, 101, 0, -1, 1.5, NaN, Infinity]) eq(recommendedToolBudget(bad), null, 'no suggestion for ' + String(bad));
  });

  await check('recovery accounting counts only dispatched or reused calls, not skipped or rejected proposals', () => {
    eq(countBudgetedToolUses([
      { payload: JSON.stringify({ evaluated_permission: 'allow' }) },
      { payload: JSON.stringify({ evaluated_permission: 'approved' }) },
      { payload: JSON.stringify({ evaluated_permission: 'budget_skipped' }) },
      { payload: JSON.stringify({ evaluated_permission: 'budget_skipped', budget_counted: false }) },
      { payload: JSON.stringify({ evaluated_permission: 'denied' }) },
      { payload: JSON.stringify({ evaluated_permission: 'cancelled' }) },
      { payload: JSON.stringify({ evaluated_permission: 'unavailable' }) },
      { payload: JSON.stringify({ evaluated_permission: 'allow', budget_counted: false }) },
      { payload: JSON.stringify({ budget_counted: true }) },
      { payload: JSON.stringify({ name: 'legacy-tool-use' }) },
      { payload: '{not json' },
      { payload: null },
      { payload: { evaluated_permission: 'allow' } },
    ]), 5, 'only dispatched/reused calls are counted');
    eq(countBudgetedToolUses([]), 0, 'empty events');
    eq(normalizeRuntimeToolPermission('budget_skipped'), 'budget_skipped', 'persisted skip label stays recognizable in the UI');
    eq(normalizeRuntimeToolPermission('approved'), 'approved', 'approved permission preserved');
    eq(normalizeRuntimeToolPermission('bogus'), 'allow', 'unknown permission falls back to allow');
  });

  await check('UI recovery advice, stop label and failed budget-closing classification', () => {
    const fresh = answerRecoveryToolBudgetAdvice({ stage: 'tool_budget', responseMode: 'execute', failedMaxToolCalls: 24, currentMaxToolCalls: 24 });
    eq(fresh.suggestion, 48, 'budget failure offers a concrete raised allowance'); expect(fresh.note.includes('建议的 48 次') && fresh.note.includes('不会自动发起调用') && fresh.note.includes('发送“继续”'), 'advice explains manual next-turn effect');
    const raised = answerRecoveryToolBudgetAdvice({ stage: 'tool_budget', responseMode: 'consult', failedMaxToolCalls: 24, currentMaxToolCalls: 40 });
    eq(raised.suggestion, null, 'already raised allowance does not nag again'); expect(raised.note.includes('工具调用上限是 24 次') && raised.note.includes('当前每轮上限已是 40 次'), 'raised allowance moves advice to continuing');
    eq(answerRecoveryToolBudgetAdvice({ stage: 'tool_budget', responseMode: 'execute', failedMaxToolCalls: 100, currentMaxToolCalls: 100 }).suggestion, null, 'max allowance has no suggestion');
    eq(answerRecoveryToolBudgetAdvice({ stage: 'tool_budget', responseMode: 'direct', failedMaxToolCalls: 24, currentMaxToolCalls: 24 }).suggestion, null, 'direct mode has no tool budget');
    eq(answerRecoveryToolBudgetAdvice({ stage: 'closing', responseMode: 'execute', failedMaxToolCalls: 24, currentMaxToolCalls: 24 }).suggestion, null, 'step-closing failure does not offer tool budget changes');
    eq(stopLabel('tool_budget_reached'), '工具调用次数已达上限', 'stop label');
    const failureEvents: any[] = [
      { seq: 1, type: 'session.status_running' },
      { seq: 2, type: 'span.model_request_start' },
      { seq: 3, type: 'agent.tool_use', evaluated_permission: 'allow' },
      { seq: 4, type: 'agent.tool_result', is_error: false },
      { seq: 5, type: 'span.model_request_end' },
      { seq: 6, type: 'session.error', error: { type: 'empty_final_answer', stage: 'tool_budget', message: '已达到本轮工具调用上限，自动收尾仍未形成答复。', max_tool_calls: 24, attempts: 2 } },
      { seq: 7, type: 'session.status_idle', stop_reason: { type: 'error' } },
    ];
    const rec = findAnswerRecovery(failureEvents); expect(!!rec, 'recovery detected');
    eq(rec!.kind, 'missing', 'missing answer'); eq(rec!.stage, 'tool_budget', 'recorded tool_budget stage'); eq(rec!.maxToolCalls, 24, 'failed allowance'); eq(rec!.attempts, 2, 'closing attempts'); eq(rec!.toolCalls, 1, 'tool calls');
    eq(findAnswerRecovery([...failureEvents.slice(0, 6), { seq: 7, type: 'session.status_idle', stop_reason: { type: 'tool_budget_reached' } } as any]), null, 'complete tool-budget closing answer needs no recovery');
    const skippedCall = { id: 'evt_use_skip', type: 'agent.tool_use', name: 'Bash', input: { command: 'ls' }, evaluated_permission: 'budget_skipped' } as any;
    const skippedResult = { id: 'evt_result_skip', type: 'agent.tool_result', content: '本轮最多执行 24 次工具调用，已达到上限，未执行这次调用。', is_error: true } as any;
    const card = renderToStaticMarkup(React.createElement(ToolCallCard, { ev: skippedCall, result: skippedResult }));
    expect(card.includes('未执行 · 超出上限') && card.includes('已达到上限，未执行这次调用'), 'skipped card explains the budget without claiming execution');
    const allowedCall = { ...skippedCall, evaluated_permission: 'allow' };
    const allowedCard = renderToStaticMarkup(React.createElement(ToolCallCard, { ev: allowedCall, result: skippedResult }));
    expect(!allowedCard.includes('未执行 · 超出上限'), 'ordinary failed call keeps the normal error status');
  });

  await startServer();
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'budget_owner', password: 'YangCloud-Budget-Owner-2026!', displayName: '工具预算测试所有者', workspaceName: '工具预算测试工作区' } }); expectStatus(setup, 200, 'isolated owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'budget_owner', password: 'YangCloud-Budget-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); const ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'budget_outsider', password: 'YangCloud-Budget-Outsider-2026!', displayName: '另一空间所有者', workspaceName: '工具预算隔离验证空间' } }); expectStatus(other, 200, 'outsider register'); const outsiderCookie = cookieFrom(other, 'outsider');
    const boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.agents) && boot.agents.length > 0, 'bootstrap agent fixture'); const env = boot.environments.find((e: any) => !e.archived_at); expect(!!env, 'bootstrap environment fixture');
    const make = async (title: string, extra: any = {}) => { const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title, ...extra } }); expectStatus(r, 200, 'create ' + title); return r.body; };
    let mainSession: any; let guard: any;

    await check('new and fetched sessions expose the server default; create cannot inject an override', async () => {
      mainSession = await make('工具预算主要夹具', { max_tool_calls: 40 });
      eq(mainSession.max_tool_calls, 17, 'create-time ignored, server default shown'); eq(mainSession.max_tool_calls_source, 'server', 'default source'); eq(mainSession.default_max_tool_calls, 17, 'default disclosed'); eq(row(mainSession.id).max_tool_calls, null, 'override column stays null');
      const got = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie); expectStatus(got, 200, 'GET session'); eq(got.body.max_tool_calls, 17, 'GET exposes effective default'); eq(got.body.max_tool_calls_source, 'server', 'GET exposes source'); eq(got.body.default_max_tool_calls, 17, 'GET exposes default');
      guard = await make('工具预算边界夹具'); eq(guard.max_tool_calls, 17, 'second session default');
    });

    await check('an explicit 1–100 value persists alongside other settings, bumps once, emits session.updated and preserves Agent/history', async () => {
      const before = row(mainSession.id); const snap = before.agent_snapshot; const beforeEvents = listEvents(mainSession.id); const beforeTitle = before.title; const beforeMode = before.response_mode; await sleep(8);
      const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_tool_calls: 40, max_steps: 18 } }); expectStatus(r, 200, 'set budget 40 and steps 18');
      eq(r.body.max_tool_calls, 40, 'response effective override'); eq(r.body.max_tool_calls_source, 'session', 'response source'); eq(r.body.default_max_tool_calls, 17, 'server default still shown'); eq(row(mainSession.id).max_tool_calls, 40, 'stored integer override');
      eq(r.body.max_steps, 18, 'combined step setting untouched'); eq(row(mainSession.id).max_steps, 18, 'stored step override');
      expect(r.body.updated_at !== before.updated_at, 'real change bumps updated_at'); eq(r.body.updated_at, row(mainSession.id).updated_at, 'response mirrors stored timestamp'); eq(r.body.title, beforeTitle, 'title untouched'); eq(r.body.response_mode, mainSession.response_mode, 'effective response mode untouched'); eq(row(mainSession.id).response_mode, beforeMode, 'stored response mode untouched'); eq(row(mainSession.id).agent_snapshot, snap, 'frozen Agent snapshot byte-identical');
      const events = listEvents(mainSession.id); eq(events.length, beforeEvents.length + 1, 'exactly one new event'); const last = events[events.length - 1]; eq(last.type, 'session.updated', 'event type'); eq(last.max_tool_calls, 40, 'event carries effective override'); eq(last.max_tool_calls_source, 'session', 'event carries source'); eq(last.default_max_tool_calls, 17, 'event carries default'); eq(last.max_steps, 18, 'event carries solved step change');
      const got = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie); expectStatus(got, 200, 'GET after set'); eq(got.body.max_tool_calls, 40, 'GET persisted override'); eq(got.body.max_tool_calls_source, 'session', 'GET source session');
    });

    await check('repeating the same value is an idempotent no-op with no timestamp bump or event', async () => {
      const before = row(mainSession.id); const events = listEvents(mainSession.id).length;
      const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_tool_calls: 40 } }); expectStatus(r, 200, 'repeat 40');
      eq(r.body.max_tool_calls, 40, 'effective remains 40'); eq(r.body.updated_at, before.updated_at, 'same timestamp'); eq(row(mainSession.id).updated_at, before.updated_at, 'stored timestamp untouched'); eq(listEvents(mainSession.id).length, events, 'no duplicate event');
    });

    await check('invalid values and busy states reject atomically with actionable errors', async () => {
      const before = row(mainSession.id); const events = listEvents(mainSession.id).length;
      for (const value of [0, 101, -1, 1.5, '24', true, {}, [], '']) { const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_tool_calls: value } }); expectCode(r, 400, 'invalid_max_tool_calls', 'invalid ' + JSON.stringify(value)); eq(r.body.error.message, '每轮工具调用上限必须是 1–100 的整数；传 null 可恢复服务器默认。', 'message'); }
      const mixed = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { title: 'SHOULD_NOT_SAVE', max_tool_calls: 0 } }); expectCode(mixed, 400, 'invalid_max_tool_calls', 'mixed invalid field'); eq(row(mainSession.id).title, before.title, 'mixed invalid leaves title untouched');
      eq(row(mainSession.id).max_tool_calls, 40, 'invalid attempts leave stored value'); eq(row(mainSession.id).updated_at, before.updated_at, 'invalid attempts leave timestamp'); eq(listEvents(mainSession.id).length, events, 'invalid attempts leave events');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('running', mainSession.id));
      const invalidBusy = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_tool_calls: 'bogus' } }); expectCode(invalidBusy, 400, 'invalid_max_tool_calls', 'validation precedes busy guard');
      const busy = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_tool_calls: 30 } }); expectCode(busy, 409, 'session_busy', 'running turn guard'); eq(busy.body.error.message, '本轮尚未结束，暂时不能调整每轮工具调用上限。请等待智能体完成后再试。', 'busy message');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('terminated', mainSession.id));
      expectCode(await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_tool_calls: 30 } }), 409, 'session_busy', 'terminated guard');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(before.status, mainSession.id)); eq(row(mainSession.id).max_tool_calls, 40, 'guards leave stored value'); eq(row(mainSession.id).updated_at, before.updated_at, 'guards leave timestamp'); eq(listEvents(mainSession.id).length, events, 'guards leave events');
    });

    await check('null clears the override back to the current server default and is idempotent afterwards', async () => { await sleep(8);
      const before = row(mainSession.id); const beforeCount = listEvents(mainSession.id).length;
      const reset = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_tool_calls: null } }); expectStatus(reset, 200, 'reset to default');
      eq(reset.body.max_tool_calls, 17, 'effective default after reset'); eq(reset.body.max_tool_calls_source, 'server', 'source after reset'); eq(reset.body.default_max_tool_calls, 17, 'default remains'); eq(reset.body.max_steps, 18, 'resetting tool budget preserves step override'); eq(row(mainSession.id).max_tool_calls, null, 'override column cleared'); expect(reset.body.updated_at !== before.updated_at, 'reset bumps updated_at');
      const events = listEvents(mainSession.id); eq(events.length, beforeCount + 1, 'reset emits one event'); eq(events[events.length - 1].type, 'session.updated', 'reset event type'); eq(events[events.length - 1].max_tool_calls, 17, 'reset event exposes effective default'); eq(events[events.length - 1].max_tool_calls_source, 'server', 'reset event exposes source');
      const again = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_tool_calls: null } }); expectStatus(again, 200, 'repeat reset'); eq(again.body.updated_at, reset.body.updated_at, 'repeat reset keeps timestamp'); eq(listEvents(mainSession.id).length, beforeCount + 1, 'repeat reset adds no event');
    });

    await check('anonymous, foreign workspace, archived and soft-deleted sessions cannot change the allowance', async () => {
      const before = row(mainSession.id); const events = listEvents(mainSession.id).length;
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, undefined, { method: 'POST', body: { max_tool_calls: 30 } }), 401, 'anonymous POST');
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, outsiderCookie, { method: 'POST', body: { max_tool_calls: 30 } }), 404, 'foreign POST');
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, outsiderCookie), 404, 'foreign GET');
      eq(row(mainSession.id).max_tool_calls, before.max_tool_calls, 'auth attempts leave stored value'); eq(listEvents(mainSession.id).length, events, 'auth attempts leave events');
      const guardBefore = row(guard.id); sql(db => db.prepare('UPDATE sessions SET archived_at = ? WHERE id = ?').run(new Date().toISOString(), guard.id)); const archivedCount = listEvents(guard.id).length;
      expectStatus(await req('/api/v1/cloud/sessions/' + guard.id, ownerCookie, { method: 'POST', body: { max_tool_calls: 30 } }), 404, 'archived update hidden'); eq(row(guard.id).max_tool_calls, guardBefore.max_tool_calls, 'archived value untouched'); eq(listEvents(guard.id).length, archivedCount, 'archived adds no event');
      sql(db => db.prepare('UPDATE sessions SET archived_at = NULL, deleted_at = ? WHERE id = ?').run(new Date().toISOString(), guard.id));
      expectStatus(await req('/api/v1/cloud/sessions/' + guard.id, ownerCookie, { method: 'POST', body: { max_tool_calls: 30 } }), 404, 'soft-deleted update hidden'); eq(row(guard.id).max_tool_calls, guardBefore.max_tool_calls, 'deleted value untouched');
    });
  } finally { await stopServer(); }
}

try { await main(); } catch (e: any) { failed++; console.error('FATAL ' + String(e?.stack || e)); }
if (savedMaxToolCalls === undefined) delete process.env.YANGCLOUD_MAX_TOOL_CALLS; else process.env.YANGCLOUD_MAX_TOOL_CALLS = savedMaxToolCalls;
console.log('session-tool-budget: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;