import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { normalizeSessionMemoryStore, resourcesWithoutMemoryStores, sessionMemoryStoreId } from '../server/src/session-memory-store.ts';


// v4.87 per-session memory store binding: isolated HTTP/SQLite and validation contracts only.
// No provider calls, Docker turns or production data are used by these checks.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let passed = 0; let failed = 0;
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
async function check(name: string, fn: () => Promise<void> | void): Promise<void> { try { await fn(); passed++; console.log('  ok ' + name); } catch (e: any) { failed++; console.error('  FAIL ' + name + '\n' + String(e?.stack || e)); } }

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
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-session-memory-store-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', YANGCLOUD_MAX_STEPS: '9', OPENCODE_GO_API_KEY: 'invalid-session-memory-test', DEEPSEEK_API_KEY: 'invalid-step-limit-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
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
  console.log('YangCloud session memory store tests — validation, isolated HTTP/SQLite, ownership and cleanup');
  await check('pure validation and legacy-resource helpers', () => {
    for (const value of ['memstore_a', '  memstore_b  ']) { const r = normalizeSessionMemoryStore(value); expect(r.ok, 'valid ' + value); if (r.ok) eq(r.memoryStoreId, value.trim(), 'trimmed store id'); }
    const clear = normalizeSessionMemoryStore(null); expect(clear.ok, 'null clears'); if (clear.ok) eq(clear.memoryStoreId, null, 'clear value');
    for (const value of ['', '   ', 0, false, true, {}, [], 42]) { const r = normalizeSessionMemoryStore(value); expect(!r.ok, 'reject ' + JSON.stringify(value)); if (!r.ok) { eq(r.code, 'invalid_memory_store_id', 'invalid code'); eq(r.message, 'memory_store_id 必须是非空的记忆库 ID，或 null（不使用记忆库）。', 'exact message'); } }
    eq(sessionMemoryStoreId({ memory_store_id: 'mem_column' }), 'mem_column', 'column first');
    eq(sessionMemoryStoreId({ memory_store_id: '  ', resources: JSON.stringify([{ type: 'memory_store', memory_store_id: 'mem_resource' }]) }), 'mem_resource', 'legacy resources fallback');
    eq(sessionMemoryStoreId({ memory_store_id: null, resources: '[]' }), null, 'no binding');
    eq(resourcesWithoutMemoryStores('[]'), null, 'no resource change');
    eq(resourcesWithoutMemoryStores(JSON.stringify([{ type: 'note', text: 'keep' }])), null, 'unrelated resources no change');
    eq(resourcesWithoutMemoryStores(JSON.stringify([{ type: 'memory_store', memory_store_id: 'a' }, { type: 'note', text: 'keep' }])), JSON.stringify([{ type: 'note', text: 'keep' }]), 'only memory resources removed');
  });

  await startServer();
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'memory_owner', password: 'YangCloud-Memory-Owner-2026!', displayName: '记忆库绑定测试所有者', workspaceName: '记忆库绑定测试工作区' } }); expectStatus(setup, 200, 'isolated owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'memory_owner', password: 'YangCloud-Memory-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); const ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'memory_outsider', password: 'YangCloud-Memory-Outsider-2026!', displayName: '另一空间所有者', workspaceName: '记忆库隔离验证空间' } }); expectStatus(other, 200, 'outsider register'); const outsiderCookie = cookieFrom(other, 'outsider');
    const boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.agents) && boot.agents.length > 0, 'bootstrap agent fixture'); const env = boot.environments.find((e: any) => !e.archived_at); expect(!!env, 'bootstrap environment fixture');
    const mkStore = async (cookie: string, name: string, entry: string) => { const r = await req('/api/v1/cloud/memory_stores', cookie, { method: 'POST', body: { name, description: name + ' 说明' } }); expectStatus(r, 200, 'create store ' + name); const a = await req('/api/v1/cloud/memory_stores/' + r.body.id + '/entries', cookie, { method: 'POST', body: { content: entry } }); expectStatus(a, 200, 'seed entry'); return r.body.id as string; };
    const storeA = await mkStore(ownerCookie, '绑定甲记忆库', '甲的专属长期偏好');
    const storeB = await mkStore(ownerCookie, '绑定乙记忆库', '乙的专属长期偏好');
    const foreign = await mkStore(outsiderCookie, '外部空间记忆库', '外部空间条目');
    const make = async (title: string, extra: any = {}) => { const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title, ...extra } }); expectStatus(r, 200, 'create ' + title); return r.body; };
    let mainSession: any; let guard: any; let unbound: any; let legacySession: any; let fallbackSession: any;

    await check('new session exposes its chosen store; create-time resources fallback is normalized to the singular field', async () => {
      mainSession = await make('记忆库绑定主要夹具', { memory_store_id: storeA }); eq(mainSession.memory_store_id, storeA, 'create binding');
      guard = await make('记忆库绑定隔离夹具', { memory_store_id: storeA }); eq(guard.memory_store_id, storeA, 'guard binding');
      unbound = await make('不使用记忆库夹具'); eq(unbound.memory_store_id, null, 'unbound session null');
      fallbackSession = await make('资源记忆库夹具', { resources: [{ type: 'memory_store', memory_store_id: storeA }, { type: 'note', text: 'keep' }] }); eq(fallbackSession.memory_store_id, storeA, 'resources fallback exposed as effective binding'); eq(row(fallbackSession.id).memory_store_id, storeA, 'create stores fallback in column');
      const got = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie); expectStatus(got, 200, 'GET bound session'); eq(got.body.memory_store_id, storeA, 'GET binding');
    });

    await check('switching stores persists, bumps once, emits session.updated and changes no other session or Agent snapshot', async () => {
      const before = row(mainSession.id); const guardBefore = row(guard.id); const events = listEvents(mainSession.id); await sleep(8);
      const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: storeB } }); expectStatus(r, 200, 'switch to B');
      eq(r.body.memory_store_id, storeB, 'response effective binding'); eq(row(mainSession.id).memory_store_id, storeB, 'stored binding'); expect(r.body.updated_at !== before.updated_at, 'timestamp bumped'); eq(row(mainSession.id).agent_snapshot, before.agent_snapshot, 'frozen snapshot byte-identical'); eq(row(mainSession.id).model, before.model, 'model unchanged');
      const afterEvents = listEvents(mainSession.id); eq(afterEvents.length, events.length + 1, 'one new event'); const last = afterEvents[afterEvents.length - 1]; eq(last.type, 'session.updated', 'event type'); eq(last.memory_store_id, storeB, 'event field'); eq(row(guard.id).memory_store_id, storeA, 'guard session untouched'); eq(row(guard.id).updated_at, guardBefore.updated_at, 'guard timestamp untouched');
      const got = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie); expectStatus(got, 200, 'GET after switch'); eq(got.body.memory_store_id, storeB, 'GET persists B');
      const a = await req('/api/v1/cloud/memory_stores/' + storeA, ownerCookie); expectStatus(a, 200, 'store A still exists'); eq(a.body.entries.length, 1, 'store A entries untouched');
    });

    await check('same selection is an idempotent no-op with no timestamp bump or event', async () => {
      const before = row(mainSession.id); const n = listEvents(mainSession.id).length;
      const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: storeB } }); expectStatus(r, 200, 'repeat B'); eq(r.body.updated_at, before.updated_at, 'same timestamp'); eq(row(mainSession.id).updated_at, before.updated_at, 'stored timestamp same'); eq(listEvents(mainSession.id).length, n, 'no duplicate event');
    });

    await check('invalid, missing, foreign and mixed-field input reject atomically', async () => {
      const before = row(mainSession.id); const n = listEvents(mainSession.id).length;
      for (const value of ['', '   ', 0, false, true, {}, [], 42]) { const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: value } }); expectCode(r, 400, 'invalid_memory_store_id', 'invalid ' + JSON.stringify(value)); eq(r.body.error.message, 'memory_store_id 必须是非空的记忆库 ID，或 null（不使用记忆库）。', 'validation message'); }
      for (const value of ['memstore_missing', foreign]) { const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: value } }); expectCode(r, 404, 'memory_store_not_found', 'unknown/foreign store'); }
      const mixed = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { title: 'SHOULD_NOT_SAVE', memory_store_id: 0 } }); expectCode(mixed, 400, 'invalid_memory_store_id', 'mixed invalid field'); eq(row(mainSession.id).title, before.title, 'mixed invalid leaves title untouched');
      eq(row(mainSession.id).memory_store_id, storeB, 'invalid attempts leave binding'); eq(row(mainSession.id).updated_at, before.updated_at, 'invalid attempts leave timestamp'); eq(listEvents(mainSession.id).length, n, 'invalid attempts leave events');
    });

    await check('busy, terminated, archived and deleted sessions reject with the right guards', async () => {
      const before = row(mainSession.id); const n = listEvents(mainSession.id).length;
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('running', mainSession.id));
      try {
        const bad = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: 0 } }); expectCode(bad, 400, 'invalid_memory_store_id', 'validation precedes busy guard');
        const busy = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: storeA } }); expectCode(busy, 409, 'session_busy', 'running guard'); eq(busy.body.error.type, 'conflict_error', 'conflict error type'); eq(busy.body.error.message, '本轮尚未结束，暂时不能调整本会话记忆库。请等待智能体完成后再试。', 'busy message');
      } finally { sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(before.status, mainSession.id)); }
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('terminated', mainSession.id));
      try { const terminated = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: storeA } }); expectCode(terminated, 409, 'session_busy', 'terminated guard'); }
      finally { sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(before.status, mainSession.id)); }
      sql(db => db.prepare('UPDATE sessions SET archived_at = ? WHERE id = ?').run('2026-12-26T00:00:00.000Z', mainSession.id));
      try { const archived = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: storeA } }); expectStatus(archived, 404, 'archived hidden'); }
      finally { sql(db => db.prepare('UPDATE sessions SET archived_at = NULL WHERE id = ?').run(mainSession.id)); }
      eq(row(mainSession.id).memory_store_id, storeB, 'guards leave stored binding'); eq(row(mainSession.id).updated_at, before.updated_at, 'guards leave timestamp'); eq(listEvents(mainSession.id).length, n, 'guards leave events');
    });

    await check('null clears the binding and stopping legacy memory_store resources restores the combined resources', async () => {
      legacySession = await make('旧资源绑定归一夹具', { resources: [{ type: 'memory_store', memory_store_id: storeA }, { type: 'note', text: 'keep me' }] }); eq(legacySession.memory_store_id, storeA, 'legacy initial binding');
      const first = await req('/api/v1/cloud/sessions/' + legacySession.id, ownerCookie, { method: 'POST', body: { memory_store_id: storeA } }); expectStatus(first, 200, 'normalize legacy resource binding'); eq(first.body.memory_store_id, storeA, 'same effective store'); let resources = JSON.parse(row(legacySession.id).resources); eq(resources.length, 1, 'one non-memory resource kept'); eq(resources[0].text, 'keep me', 'other resource preserved'); eq(row(legacySession.id).resources.includes('memory_store'), false, 'legacy memory_store removed');
      const stamp = row(legacySession.id).updated_at; const n = listEvents(legacySession.id).length; await sleep(8);
      const again = await req('/api/v1/cloud/sessions/' + legacySession.id, ownerCookie, { method: 'POST', body: { memory_store_id: storeA } }); expectStatus(again, 200, 'clean repeat'); eq(row(legacySession.id).updated_at, stamp, 'clean repeat no timestamp bump'); eq(listEvents(legacySession.id).length, n, 'clean repeat no event');
      const clear = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: null } }); expectStatus(clear, 200, 'clear main'); eq(clear.body.memory_store_id, null, 'response cleared'); eq(row(mainSession.id).memory_store_id, null, 'stored cleared'); eq(listEvents(mainSession.id)[listEvents(mainSession.id).length - 1].memory_store_id, null, 'event carries cleared binding');
      const stampClear = row(mainSession.id).updated_at; const nClear = listEvents(mainSession.id).length;
      const repeat = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: null } }); expectStatus(repeat, 200, 'repeat null'); eq(row(mainSession.id).updated_at, stampClear, 'repeat null no bump'); eq(listEvents(mainSession.id).length, nClear, 'repeat null no event');
    });

    await check('clearing a session releases the in-use store deletion guard', async () => {
      const inUse = await req('/api/v1/cloud/memory_stores/' + storeA, ownerCookie, { method: 'DELETE' }); expectStatus(inUse, 409, 'store still used by guard/legacy sessions');
      const clear = await req('/api/v1/cloud/sessions/' + guard.id, ownerCookie, { method: 'POST', body: { memory_store_id: null } }); expectStatus(clear, 200, 'clear guard'); eq(row(guard.id).memory_store_id, null, 'guard cleared');
      const repeatClear = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: null } }); expectStatus(repeatClear, 200, 'clearing already-clear is no-op');
      // main and guard cleared; no other sessions point at storeA after legacy normalization above.
      const clearLegacy = await req('/api/v1/cloud/sessions/' + legacySession.id, ownerCookie, { method: 'POST', body: { memory_store_id: null } }); expectStatus(clearLegacy, 200, 'clear legacy resource session'); eq(row(legacySession.id).memory_store_id, null, 'legacy session cleared');
      const clearFallback = await req('/api/v1/cloud/sessions/' + fallbackSession.id, ownerCookie, { method: 'POST', body: { memory_store_id: null } }); expectStatus(clearFallback, 200, 'clear resources-fallback session'); eq(row(fallbackSession.id).memory_store_id, null, 'fallback session cleared');
      const del = await req('/api/v1/cloud/memory_stores/' + storeA, ownerCookie, { method: 'DELETE' }); expectStatus(del, 200, 'unused store can be deleted'); eq(del.body.deleted, true, 'deleted flag'); const get = await req('/api/v1/cloud/memory_stores/' + storeA, ownerCookie); expectStatus(get, 404, 'deleted store gone');
    });

    await check('unauthenticated and cross-workspace mutations are rejected', async () => {
      const noAuth = await req('/api/v1/cloud/sessions/' + mainSession.id, undefined, { method: 'POST', body: { memory_store_id: storeB } }); expectStatus(noAuth, 401, 'anonymous rejected');
      const foreignSession = await req('/api/v1/cloud/sessions/' + mainSession.id, outsiderCookie, { method: 'POST', body: { memory_store_id: storeB } }); expectStatus(foreignSession, 404, 'foreign session hidden');
      const still = row(mainSession.id); eq(still.memory_store_id, null, 'unauthorized leaves binding unchanged');
    });
  } finally { await stopServer(); }
  console.log('session memory store tests: ' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}
void main();
