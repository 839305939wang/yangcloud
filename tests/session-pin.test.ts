import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { normalizeSessionPinned } from '../server/src/session-pin.ts';
import { sessionPinCopy } from '../web/src/features/session/sessionPin.ts';
import SessionHeader from '../web/src/features/session/SessionHeader.tsx';

// v4.62 explicit workspace-session pin: pure validation/copy, SSR header states, and an isolated real HTTP + SQLite server.
// Only own temp fixtures; no model call, Docker turn, or production data.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = ''; let ownerCookie = ''; let outsiderCookie = ''; let boot: any = null; let dataDir = '';
type R = { status: number; body: any; text: string; headers: Headers };
type OPTS = { method?: string; cookie?: string; body?: any };
let passed = 0; let failed = 0;
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.code, code, label + ' error code'); }
async function check(name: string, fn: () => void | Promise<void>): Promise<void> { try { await fn(); passed++; console.log('  ok ' + name); } catch (e: any) { failed++; console.error('  FAIL ' + name + '\n' + String(e?.stack || e)); } }
async function req(p: string, cookie?: string, opts: OPTS = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (cookie) headers.Cookie = cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + p, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-session-pin-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-session-pin-test', DEEPSEEK_API_KEY: 'invalid-session-pin-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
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
function countEvents(id: string): number { return Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM events WHERE session_id = ?').get(id) as any).n)); }
function setTimes(id: string, at: string): void { sql(db => db.prepare('UPDATE sessions SET created_at = ?, updated_at = ? WHERE id = ?').run(at, at, id)); }

function headerHtml(overrides: Record<string, unknown> = {}): string {
  const session = { id: 'sess_pin_unit', title: '置顶验证', status: 'idle', archived_at: null, pinned_at: null, created_at: '2026-12-22T10:00:00.000Z', updated_at: '2026-12-22T10:00:00.000Z', agent: { id: 'agt_unit', name: '验证智能体' }, model_source: 'agent', _ui: { model_name: '验证模型' } };
  const props = { session: { ...session, ...(typeof overrides.session === 'object' && overrides.session ? overrides.session : {}) }, connection: 'live', onCopyTranscript: () => {}, onOpenExport: () => {}, onOpenRename: () => {}, onOpenArchive: () => {}, onRestore: () => {}, restoring: false, terminalAvailable: false, terminalHint: '', onOpenTerminal: () => {}, onOpenModel: () => {}, modelEditable: true, modelHint: '', onTogglePin: () => {}, pinning: false, pinError: '', ...overrides } as any;
  return renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/sessions/sess_pin_unit'] }, React.createElement(SessionHeader, props)));
}

async function main(): Promise<void> {
  console.log('YangCloud session pin tests — validation, header, isolated HTTP + SQLite');
  await check('strict boolean validation rejects every non-boolean including null and truthy strings', () => {
    eq(JSON.stringify(normalizeSessionPinned(true)), JSON.stringify({ ok: true, pinned: true }), 'true');
    eq(JSON.stringify(normalizeSessionPinned(false)), JSON.stringify({ ok: true, pinned: false }), 'false');
    for (const v of [undefined, null, 0, 1, 'true', 'false', '', [], {}]) { const r = normalizeSessionPinned(v); eq(r.ok, false, 'rejects ' + JSON.stringify(v)); if (!r.ok) { eq(r.code, 'invalid_pinned', 'error code'); eq(r.message, 'pinned 必须是布尔值 true 或 false。', 'exact actionable message'); } }
  });
  await check('visible labels and truthful metadata-only effects for both pin states', () => {
    const off = sessionPinCopy(null); eq(off.pinned, false, 'null off'); eq(off.buttonLabel, '置顶', 'off label'); eq(off.actionLabel, '置顶会话', 'off accessible name'); eq(off.toggleSuccess, '会话已置顶', 'pinning from unpinned announces the pin, not unpin'); expect(off.title.includes('不改变聊天记录或最近更新时间'), 'off title is truthful');
    const on = sessionPinCopy('2026-12-22T20:00:00.000Z'); eq(on.pinned, true, 'timestamp on'); eq(on.buttonLabel, '取消置顶', 'on label'); eq(on.actionLabel, '取消置顶会话', 'on accessible name'); eq(on.toggleSuccess, '已取消置顶', 'unpinning from pinned announces the unpin, not pin'); eq(on.toggleSuccess !== off.toggleSuccess, true, 'destination state must not be used to select feedback'); expect(on.title.includes('回到列表'), 'on title explains undo');
    eq(sessionPinCopy('').pinned, false, 'empty not treated as a pin timestamp'); eq(sessionPinCopy(undefined).pinned, false, 'missing not treated as pinned');
  });
  await check('SSR header exposes native toggle states, pinned badge, busy state, and inline alert', () => {
    const off = headerHtml(); expect(off.includes('session-pin-button'), 'off has pin button'); expect(off.includes('aria-pressed="false"'), 'off aria-pressed'); expect(off.includes('aria-label="置顶会话"'), 'off accessible action'); expect(off.includes('>置顶</button>'), 'off visible label'); expect(!off.includes('已置顶'), 'off has no pinned badge'); expect(!off.includes('role="alert"'), 'off no error');
    const on = headerHtml({ session: { pinned_at: '2026-12-22T20:00:00.000Z' } }); expect(on.includes('aria-pressed="true"'), 'on aria-pressed'); expect(on.includes('aria-label="取消置顶会话"'), 'on accessible action'); expect(on.includes('>取消置顶</button>'), 'on visible label'); expect(on.includes('pill pill-pin'), 'pinned badge'); expect(on.includes('fill="currentColor"'), 'pressed pin is visually filled');
    const busy = headerHtml({ pinning: true }); expect(busy.includes('aria-busy="true"') && busy.includes('aria-pressed="false"'), 'busy states while request pending'); expect(busy.includes(' disabled=') || busy.includes(' disabled'), 'pending button cannot double-submit');
    const error = headerHtml({ pinError: '网络暂时不可用，请稍后再试。' }); expect(error.includes('role="alert"') && error.includes('session-pin-error'), 'inline alert'); expect(error.includes('网络暂时不可用，请稍后再试。'), 'error text shown');
  });

  await startServer();
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'pin_owner', password: 'YangCloud-Pin-Owner-2026!', displayName: '置顶测试所有者', workspaceName: '置顶测试工作区' } }); expectStatus(setup, 200, 'owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'pin_owner', password: 'YangCloud-Pin-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'pin_outsider', password: 'YangCloud-Pin-Outsider-2026!', displayName: '另一工作区所有者', workspaceName: '隔离置顶测试工作区' } }); expectStatus(other, 200, 'outsider register'); outsiderCookie = cookieFrom(other, 'outsider');
    boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.agents) && Array.isArray(boot.environments), 'bootstrap fixture available');
    const env = boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled'); expect(!!env, 'usable environment fixture');
    const createSession = async (title: string, at: string): Promise<any> => { const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title } }); expectStatus(r, 200, 'create ' + title); expect('pinned_at' in r.body && r.body.pinned_at === null, 'new session is explicitly unpinned'); setTimes(r.body.id, at); return row(r.body.id); };
    const a = await createSession('Pin Alpha', '2026-12-22T10:00:00.000Z'); const b = await createSession('Pin Beta', '2026-12-22T11:00:00.000Z'); const c = await createSession('Pin Gamma', '2026-12-22T12:00:00.000Z');
    const list = async (query = 'status=all') => { const p = new URLSearchParams({ page: '1', page_size: '10' }); for (const [k, v] of new URLSearchParams(query)) p.set(k, v); return (await req('/api/console/sessions?' + p.toString(), ownerCookie)).body; };
    const ids = (body: any): string[] => body.data.map((s: any) => s.id);
    const initial = await list(); eq(JSON.stringify(ids(initial)), JSON.stringify([c.id, b.id, a.id]), 'unpinned default latest first'); eq(initial.pagination.total, 3, 'total unchanged');
    const publicBefore = await req('/api/v1/cloud/sessions?limit=100&include_archived=true', ownerCookie); expectStatus(publicBefore, 200, 'public list before'); eq(JSON.stringify(publicBefore.body.data.map((s: any) => s.id)), JSON.stringify([c.id, b.id, a.id]), 'public list creation order fixture');
    let pinnedAtA = '';

    await check('pin A is metadata-only: persists timestamp/flag, appends one pinned_at update, leaves updated_at/title untouched', async () => {
      const eventsBefore = (await req('/api/v1/cloud/sessions/' + a.id + '/events?limit=100', ownerCookie)).body.data;
      const r = await req('/api/v1/cloud/sessions/' + a.id, ownerCookie, { method: 'POST', body: { pinned: true } }); expectStatus(r, 200, 'pin A');
      expect(typeof r.body.pinned_at === 'string' && r.body.pinned_at.length > 0, 'pin timestamp returned'); pinnedAtA = r.body.pinned_at; eq(r.body.updated_at, a.updated_at, 'pin does not bump updated_at'); eq(r.body.title, a.title, 'title untouched'); eq(r.body.status, 'idle', 'status untouched');
      const fetched = await req('/api/v1/cloud/sessions/' + a.id, ownerCookie); expectStatus(fetched, 200, 'fetch pinned'); eq(fetched.body.pinned_at, pinnedAtA, 'timestamp persisted on GET');
      const after = (await req('/api/v1/cloud/sessions/' + a.id + '/events?limit=100', ownerCookie)).body.data; eq(after.length, eventsBefore.length + 1, 'one canonical event'); eq(JSON.stringify(after.slice(0, eventsBefore.length)), JSON.stringify(eventsBefore), 'earlier events unchanged'); const last = after[after.length - 1]; eq(last.type, 'session.updated', 'event type'); eq(last.pinned_at, pinnedAtA, 'canonical event carries cleared/explicit pinned_at');
      eq(JSON.stringify(ids(await list())), JSON.stringify([a.id, c.id, b.id]), 'pinned conversation leads even with older updated_at');
      const pubAfter = await req('/api/v1/cloud/sessions?limit=100&include_archived=true', ownerCookie); eq(JSON.stringify(pubAfter.body.data.map((s: any) => s.id)), JSON.stringify([c.id, b.id, a.id]), 'public cloud list ordering unchanged'); eq(pubAfter.body.data[2].pinned_at, pinnedAtA, 'public session surfaces explicit metadata');
    });
    await check('idempotent pin true changes neither timestamp nor event count', async () => {
      const before = row(a.id); const count = countEvents(a.id); const r = await req('/api/v1/cloud/sessions/' + a.id, ownerCookie, { method: 'POST', body: { pinned: true } }); expectStatus(r, 200, 'idempotent pin'); eq(r.body.pinned_at, before.pinned_at, 'same timestamp'); eq(r.body.updated_at, before.updated_at, 'same updated_at'); eq(countEvents(a.id), count, 'no duplicate session.updated'); eq(JSON.stringify(r.body), JSON.stringify((await req('/api/v1/cloud/sessions/' + a.id, ownerCookie)).body), 'HTTP response mirrors persisted session');
    });
    await check('pinned ordering is pinned_at newest first, then unpinned updated_at newest first, including search', async () => {
      const pinB = await req('/api/v1/cloud/sessions/' + b.id, ownerCookie, { method: 'POST', body: { pinned: true } }); expectStatus(pinB, 200, 'pin B'); eq(pinB.body.updated_at, b.updated_at, 'B updated_at preserved');
      sql(db => { db.prepare('UPDATE sessions SET pinned_at = ? WHERE id = ?').run('2026-12-22T19:00:00.000Z', a.id); db.prepare('UPDATE sessions SET pinned_at = ? WHERE id = ?').run('2026-12-22T20:00:00.000Z', b.id); });
      eq(JSON.stringify(ids(await list())), JSON.stringify([b.id, a.id, c.id]), 'all tab'); eq(JSON.stringify(ids(await list('status=idle'))), JSON.stringify([b.id, a.id, c.id]), 'idle tab'); eq(JSON.stringify(ids(await list('status=all&q=Pin'))), JSON.stringify([b.id, a.id, c.id]), 'search results');
      const page1 = await list('status=all&page=1&page_size=2'); eq(JSON.stringify(ids(page1)), JSON.stringify([b.id, a.id]), 'first page keeps pins first'); eq(page1.pagination.total, 3, 'total includes unpinned'); expect(page1.pagination.has_next, 'second page remains');
      const page2 = await req('/api/console/sessions?page=2&page_size=2&status=all', ownerCookie); expectStatus(page2, 200, 'second page'); eq(JSON.stringify(ids(page2.body)), JSON.stringify([c.id]), 'second page unpinned remainder');
    });
    await check('invalid pinned values reject atomically without mutation, event, or accepted combined fields', async () => {
      sql(db => db.prepare('UPDATE sessions SET pinned_at = ? WHERE id = ?').run('2026-12-22T19:00:00.000Z', a.id)); pinnedAtA = '2026-12-22T19:00:00.000Z';
      const before = row(a.id); const count = countEvents(a.id);
      for (const value of [1, 0, 'true', 'false', '', null, [], {}, [true]]) { const r = await req('/api/v1/cloud/sessions/' + a.id, ownerCookie, { method: 'POST', body: { pinned: value } }); expectCode(r, 400, 'invalid_pinned', 'invalid pinned ' + JSON.stringify(value)); eq(r.body.error.message, 'pinned 必须是布尔值 true 或 false。', 'validation message'); }
      const mixed = await req('/api/v1/cloud/sessions/' + a.id, ownerCookie, { method: 'POST', body: { title: 'SHOULD_NOT_SAVE', pinned: 'true' } }); expectCode(mixed, 400, 'invalid_pinned', 'mixed invalid pinned'); eq(row(a.id).title, before.title, 'earlier title field not applied'); eq(row(a.id).pinned_at, '2026-12-22T19:00:00.000Z', 'pin timestamp unchanged'); eq(row(a.id).updated_at, before.updated_at, 'updated_at unchanged'); eq(countEvents(a.id), count, 'no error or partial event appended');
    });
    await check('anonymous, unknown, and foreign-workspace requests cannot pin or inspect owner sessions', async () => {
      const before = row(a.id); const count = countEvents(a.id);
      expectStatus(await req('/api/v1/cloud/sessions/' + a.id, undefined, { method: 'POST', body: { pinned: false } }), 401, 'anonymous');
      const foreign = await req('/api/v1/cloud/sessions/' + a.id, outsiderCookie, { method: 'POST', body: { pinned: false } }); expectStatus(foreign, 404, 'foreign workspace'); eq(foreign.body.error.type, 'not_found_error', 'foreign generic error envelope');
      const missing = await req('/api/v1/cloud/sessions/sess_missing_pin', ownerCookie, { method: 'POST', body: { pinned: true } }); expectStatus(missing, 404, 'missing session'); eq(missing.body.error.type, 'not_found_error', 'missing generic error envelope');
      eq(JSON.stringify(row(a.id)), JSON.stringify(before), 'owner row byte-for-byte unchanged'); eq(countEvents(a.id), count, 'no foreign event'); const outside = await req('/api/console/sessions?page=1&page_size=10&status=all', outsiderCookie); expectStatus(outside, 200, 'outsider list'); eq(outside.body.data.length, 0, 'other workspace sees none'); eq(outside.body.counts.all, 0, 'isolated counts');
    });
    await check('unpin A clears marker while preserving original updated_at and other metadata', async () => {
      const before = row(a.id); const count = countEvents(a.id); const r = await req('/api/v1/cloud/sessions/' + a.id, ownerCookie, { method: 'POST', body: { pinned: false } }); expectStatus(r, 200, 'unpin A'); eq(r.body.pinned_at, null, 'cleared'); eq(r.body.updated_at, '2026-12-22T10:00:00.000Z', 'original updated_at retained'); eq(r.body.title, before.title, 'title retained'); eq(countEvents(a.id), count + 1, 'one unpin event'); eq(row(a.id).pinned_at, null, 'persisted null'); eq(JSON.stringify(ids(await list())), JSON.stringify([b.id, c.id, a.id]), 'A returns by old updated_at, does not float to top');
      const again = await req('/api/v1/cloud/sessions/' + a.id, ownerCookie, { method: 'POST', body: { pinned: false } }); expectStatus(again, 200, 'idempotent unpin'); eq(again.body.updated_at, r.body.updated_at, 'repeat does not bump'); eq(countEvents(a.id), count + 1, 'repeat no event');
    });
    await check('ordinary combined title+pin update still bumps updated_at and still guards lookup', async () => {
      const before = row(a.id); const count = countEvents(a.id); const r = await req('/api/v1/cloud/sessions/' + a.id, ownerCookie, { method: 'POST', body: { title: 'Pin Alpha Renamed', pinned: true } }); expectStatus(r, 200, 'combined patch'); eq(r.body.title, 'Pin Alpha Renamed', 'title saved'); expect(typeof r.body.pinned_at === 'string', 'pin saved'); expect(Date.parse(r.body.updated_at) > Date.parse(before.updated_at), 'ordinary update bumps updated_at'); eq(countEvents(a.id), count + 1, 'combined patch appends one update'); eq(ids(await list())[0], a.id, 'newly pinned, bumped conversation leads');
      expectStatus(await req('/api/v1/cloud/sessions/' + a.id, outsiderCookie, { method: 'POST', body: { title: 'hijack', pinned: false } }), 404, 'foreign combined write stays forbidden'); eq(row(a.id).title, 'Pin Alpha Renamed', 'title not changed by foreign request'); eq(countEvents(a.id), count + 1, 'foreign combined attempt appends no event');
    });
    await check('busy/running metadata can be pinned without resuming, completion, or touching updated_at', async () => {
      sql(db => db.prepare("UPDATE sessions SET status = 'running' WHERE id = ?").run(c.id)); const count = countEvents(c.id);
      const r = await req('/api/v1/cloud/sessions/' + c.id, ownerCookie, { method: 'POST', body: { pinned: true } }); expectStatus(r, 200, 'pin running'); eq(r.body.status, 'running', 'status retained'); eq(r.body.updated_at, c.updated_at, 'updated_at retained'); expect(typeof r.body.pinned_at === 'string', 'pin timestamp set'); eq(countEvents(c.id), count + 1, 'only metadata event');
      sql(db => db.prepare("UPDATE sessions SET status = 'idle' WHERE id = ?").run(c.id));
    });
    await check('archived session remains pinnable/unpinnable from its own tab; mixed rename remains archived 404', async () => {
      const archived = await req('/api/v1/cloud/sessions/' + c.id + '/archive', ownerCookie, { method: 'POST' }); expectStatus(archived, 200, 'archive C'); expect(typeof archived.body.archived_at === 'string', 'archive timestamp');
      const edited = row(c.id); const count = countEvents(c.id);
      const off = await req('/api/v1/cloud/sessions/' + c.id, ownerCookie, { method: 'POST', body: { pinned: false } }); expectStatus(off, 200, 'unpin archived'); eq(off.body.pinned_at, null, 'archive unpin clears marker'); expect(typeof off.body.archived_at === 'string', 'archive marker retained'); eq(off.body.updated_at, edited.updated_at, 'archive updated_at retained'); eq(off.body.status, 'idle', 'archive does not resume'); eq(countEvents(c.id), count + 1, 'one archived metadata event');
      const on = await req('/api/v1/cloud/sessions/' + c.id, ownerCookie, { method: 'POST', body: { pinned: true } }); expectStatus(on, 200, 'pin archived'); expect(typeof on.body.pinned_at === 'string', 'archive pin saved'); expect(typeof on.body.archived_at === 'string', 'still archived'); eq(on.body.updated_at, edited.updated_at, 'still original archive update time');
      eq(JSON.stringify(ids(await list('status=archived'))), JSON.stringify([c.id]), 'archive tab lists pinned archived'); eq((await list('status=archived')).counts.archived, 1, 'counts accurate'); eq(JSON.stringify(ids(await list('status=all&q=Gamma'))), '[]', 'archived not mixed into active all');
      const countBeforeMixed = countEvents(c.id); const bad = await req('/api/v1/cloud/sessions/' + c.id, ownerCookie, { method: 'POST', body: { title: 'archive hijack', pinned: false } }); expectStatus(bad, 404, 'archived combined mutation'); eq(bad.body.error.type, 'not_found_error', 'archived generic error envelope'); eq(row(c.id).title, edited.title, 'archived title retained'); eq(row(c.id).pinned_at, on.body.pinned_at, 'archived pin retained'); eq(countEvents(c.id), countBeforeMixed, 'no partial archived mutation');
    });
  } finally { await stopServer(); }
  console.log('Session pin: ' + passed + ' checks passed, ' + failed + ' failed.'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-3000)); process.exitCode = 1; }
}
await main();
