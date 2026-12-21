import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
type R = { status: number; body: any; text: string; headers: Headers };
type OPTS = { method?: string; body?: any; headers?: Record<string, string> };
function expect(cond: unknown, message: string): void { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 800)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.code, code, label + ' error code'); expect(typeof r.body?.error?.message === 'string' && r.body.error.message.length > 0, label + ' error message'); }
async function req(pathname: string, opts: OPTS & { cookie?: string } = {}): Promise<R> {
  const headers: Record<string, string> = { ...(opts.headers || {}) }; if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + pathname, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string {
  const values: string[] = r.headers.getSetCookie(); const hit = values.find((v: string) => v.startsWith('yc_session='));
  expect(!!hit, label + ': expected yc_session Set-Cookie'); return String(hit).split(';')[0];
}
async function freePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => { const srv = net.createServer(); srv.once('error', reject); srv.listen(0, '127.0.0.1', () => { const p = (srv.address() as net.AddressInfo).port; srv.close(() => resolve(p)); }); });
}
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-api-keys-'));
  const dataRoot = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  const tsx = path.join(ROOT, 'node_modules', '.bin', 'tsx');
  serverProc = spawn(tsx, ['server/src/index.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataRoot, YANGCLOUD_REGISTRATION: 'closed', OPENCODE_GO_API_KEY: 'invalid-api-key-test-key', DEEPSEEK_API_KEY: 'invalid-api-key-test-key' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) {
    if (serverProc.exitCode !== null) throw new Error('server exited before ready (' + serverProc.exitCode + '): ' + serverLog.slice(-2500));
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) return; } catch {}
    await sleep(100);
  }
  throw new Error('server did not become ready on ' + BASE);
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}

let ownerCookie = '';
const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };
const KEYS = '/api/console/api-keys';
const agents = (token?: string) => req('/api/v1/cloud/agents?limit=1', { headers: token ? { Authorization: 'Bearer ' + token } : {} });
function setExpiry(id: string, value: string | null): void {
  const db = new DatabaseSync(path.join(tempRoot, 'data', 'yangcloud.db'));
  try { db.exec('PRAGMA busy_timeout = 5000'); eq(Number(db.prepare('UPDATE api_keys SET expires_at = ? WHERE id = ?').run(value, id).changes), 1, 'test fixture updates one expiry'); } finally { db.close(); }
}
async function listed(id: string): Promise<any | null> {
  const r = await req(KEYS + '?page_size=100', { cookie: ownerCookie }); expectStatus(r, 200, 'list API keys'); return r.body.data.find((k: any) => k.id === id) || null;
}

test('owner setup succeeds; create defaults to never, accepts null, and validates day bounds without creating rows', async () => {
  let r = await req('/api/auth/setup', { method: 'POST', body: { username: 'apikey_owner', password: 'YangCloud-API-Key-Owner-2026', displayName: 'API Key 测试所有者', workspaceName: 'API Key 测试工作区' } }); expectStatus(r, 200, 'owner setup'); ownerCookie = cookieFrom(r, 'owner setup');
  r = await req(KEYS, { cookie: ownerCookie }); expectStatus(r, 200, 'initial API key list'); eq(r.body.pagination.total, 0, 'fresh workspace starts with no API keys');
  r = await req(KEYS, { cookie: ownerCookie, method: 'POST', body: { name: '默认永不过期' } }); expectStatus(r, 200, 'create without expiry'); eq(r.body.data.name, '默认永不过期', 'name echoed'); eq(r.body.data.expires_at, null, 'omitted expiry means never'); eq(r.body.data.last_used_at, null, 'new key has never been used'); expect(/^yc_live_[0-9a-f]{48}$/.test(r.body.token), 'create returns the formatted secret token'); eq(r.body.data.prefix, r.body.token.slice(0, 14), 'prefix matches token'); eq(r.body.data.last4, r.body.token.slice(-4), 'last4 matches token');
  let keyId = r.body.data.id; const neverToken = r.body.token; let row = await listed(keyId); expect(!!row, 'created key is listed'); eq(row.expires_at, null, 'listed row records no expiry'); expect(!('token' in row) && !('token_hash' in row), 'list omits secret and hash'); expect(!r.text.includes('token_hash'), 'create envelope does not expose storage hash');
  r = await req(KEYS, { cookie: ownerCookie, method: 'POST', body: { name: '显式 null', expires_in_days: null } }); expectStatus(r, 200, 'create explicit null expiry'); eq(r.body.data.expires_at, null, 'null explicitly means never');
  for (const days of [0, 366, 1.5, -2, '30', true, '', {}, []]) {
    r = await req(KEYS, { cookie: ownerCookie, method: 'POST', body: { name: '不应创建 ' + String(days), expires_in_days: days } });
    expectCode(r, 400, 'invalid_expires_in_days', 'invalid create expiry ' + JSON.stringify(days));
  }
  r = await req(KEYS, { cookie: ownerCookie }); eq(r.body.pagination.total, 2, 'invalid creates never leave rows behind');
  r = await req(KEYS, { method: 'POST', body: { name: '匿名不能创建' } }); expectStatus(r, 401, 'create still requires owner authentication');
  r = await agents(neverToken); expectStatus(r, 200, 'non-expiring API key authenticates as Bearer');
  row = await listed(keyId); expect(!!row?.last_used_at && Number.isFinite(Date.parse(row.last_used_at)), 'successful use records last_used_at');
});

test('created expiry is an absolute UTC deadline; authorization, rotation, and revocation use the same row', async () => {
  let before = Date.now(); let r = await req(KEYS, { cookie: ownerCookie, method: 'POST', body: { name: '日常集成', expires_in_days: 30 } }); let after = Date.now(); expectStatus(r, 200, 'create expiring key');
  const deadline = Date.parse(r.body.data.expires_at); expect(deadline >= before + 30 * 86400000 && deadline <= after + 30 * 86400000, 'expiry is 30 days after creation'); expect(/Z$/.test(r.body.data.expires_at), 'deadline is serialized as UTC');
  const oldId = r.body.data.id; const oldToken = r.body.token; eq((await listed(oldId)).expires_at, r.body.data.expires_at, 'list returns the same deadline'); expectStatus(await agents(oldToken), 200, 'unexpired key works before rotation');
  r = await req(KEYS + '/' + oldId + '/rotate', { cookie: ownerCookie, method: 'POST', body: {} }); expectStatus(r, 200, 'rotate with omitted expiry');
  const newId = r.body.data.id; const newToken = r.body.token; expect(newId !== oldId, 'rotation mints a new row id'); expect(newToken !== oldToken, 'rotation mints a new secret'); eq(r.body.rotated_from, oldId, 'rotated_from identifies the prior row'); eq(r.body.data.name, '日常集成', 'rotation keeps the name'); expect(typeof r.body.data.expires_at === 'string', 'rotated row carries a deadline'); eq(r.body.data.expires_at, (await listed(newId)).expires_at, 'rotated row is listed'); eq(Date.parse(r.body.data.expires_at), deadline, 'omitted rotation expiry preserves the absolute deadline'); eq(r.body.data.last_used_at, null, 'rotated key unused');
  expect(!(await listed(oldId)), 'old row is gone after rotation'); expectStatus(await agents(oldToken), 401, 'old token is rejected immediately after rotation'); expectStatus(await agents(newToken), 200, 'new token works immediately');
  r = await req(KEYS + '/' + newId + '/rotate', { cookie: ownerCookie, method: 'POST', body: { expires_in_days: 365 } }); expectStatus(r, 200, 'rotate with a new 365-day deadline'); const yearlyId = r.body.data.id; const yearlyToken = r.body.token; const deadline365 = Date.parse(r.body.data.expires_at); expect(deadline365 >= Date.now() + 365 * 86400000 - 5000 && deadline365 <= Date.now() + 365 * 86400000 + 5000, 'explicit rotation expiry restarts from now'); expect(deadline365 > deadline, 'new deadline is later than preserved one'); expectStatus(await agents(newToken), 401, 'second rotation also invalidates its predecessor'); expectStatus(await agents(yearlyToken), 200, 'second rotated token works');
  r = await req(KEYS + '/' + yearlyId + '/rotate', { cookie: ownerCookie, method: 'POST', body: { expires_in_days: 0 } }); expectCode(r, 400, 'invalid_expires_in_days', 'invalid rotation expiry rejected'); expectStatus(await agents(yearlyToken), 200, 'rejected rotation does not revoke current token'); expect(!!(await listed(yearlyId)), 'rejected rotation leaves the current row intact');
  let anonymous = await req(KEYS + '/missing-key/rotate', { cookie: ownerCookie, method: 'POST', body: {} }); expectCode(anonymous, 404, 'api_key_not_found', 'unknown rotation id');
  r = await req(KEYS + '/' + yearlyId + '/rotate', { cookie: ownerCookie, method: 'POST', body: { expires_in_days: null } }); expectStatus(r, 200, 'rotate setting never expiry'); eq(r.body.data.expires_at, null, 'null rotation clears expiry'); const clearId = r.body.data.id; const clearToken = r.body.token; expectStatus(await agents(clearToken), 200, 'cleared-expiry token works');
  r = await req(KEYS + '/' + clearId, { cookie: ownerCookie, method: 'DELETE' }); expectStatus(r, 200, 'revoke rotated key'); eq(r.body.deleted, true, 'revoke ack'); expectStatus(await agents(clearToken), 401, 'revoked rotated key cannot authenticate'); expectCode(await req(KEYS + '/' + clearId + '/rotate', { cookie: ownerCookie, method: 'POST', body: {} }), 404, 'api_key_not_found', 'cannot rotate a revoked row');
});

test('expired credentials stop authenticating and do not update last_used_at; owner can rotate the listed row into a usable key', async () => {
  let r = await req(KEYS, { cookie: ownerCookie, method: 'POST', body: { name: '到期验收', expires_in_days: 90 } }); expectStatus(r, 200, 'create future-expiring key'); const id = r.body.data.id; let token = r.body.token; expectStatus(await agents(token), 200, 'key works before expiry');
  const usedAt = (await listed(id)).last_used_at; expect(!!usedAt, 'fixture has one successful use timestamp');
  setExpiry(id, new Date(Date.now() - 60_000).toISOString());
  r = await agents(token); expectStatus(r, 401, 'expired API key is rejected'); eq(r.body?.type, 'error', 'expired use returns the standard error envelope'); expect(!r.text.includes(token), 'auth error never echoes bearer secret');
  const expiredRow = await listed(id); eq(expiredRow.last_used_at, usedAt, 'rejected expired request does not advance last_used_at'); expect(Date.parse(expiredRow.expires_at) < Date.now(), 'expired row remains listed for the owner to identify and rotate');
  r = await req(KEYS + '/' + id + '/rotate', { cookie: ownerCookie, method: 'POST', body: { expires_in_days: 7 } }); expectStatus(r, 200, 'rotate expired key using owner cookie'); const nextId = r.body.data.id; token = r.body.token; eq(r.body.data.name, '到期验收', 'rotated key retains its label'); expect(Date.parse(r.body.data.expires_at) > Date.now(), 'explicit days produces a future expiry'); expectStatus(await agents(token), 200, 'rotated key authenticates');
  setExpiry(nextId, '2000-01-01T00:00:00.000Z'); const expiredAgain = await listed(nextId); const stamp = expiredAgain.last_used_at; for (let i = 0; i < 2; i++) expectStatus(await req('/api/v1/cloud/agents', { headers: { Authorization: 'Bearer ' + token } }), 401, 'second expired key rejected'); eq((await listed(nextId)).last_used_at, stamp, 'repeated expired requests leave last_used_at unchanged');
  r = await req(KEYS + '/' + nextId + '/rotate', { cookie: ownerCookie, method: 'POST', body: {} }); expectStatus(r, 200, 'rotation still possible with omitted expiry on expired row'); eq(Date.parse(r.body.data.expires_at), Date.parse('2000-01-01T00:00:00.000Z'), 'omitted rotation expiry preserves the already-expired absolute deadline'); expectStatus(await agents(r.body.token), 401, 'preserved expired deadline keeps replacement unusable until deadline changes');
});

async function main(): Promise<void> {
  console.log('YangCloud API key lifecycle tests — optional expiry, rotation, revocation, secret handling');
  await startServer(); let passed = 0; let failed = 0;
  try { for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name); console.error(e); } } } finally { await stopServer(); }
  console.log('API key lifecycle tests: ' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-2500)); process.exitCode = 1; }
}
await main();
