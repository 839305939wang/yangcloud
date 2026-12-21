import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { clientRateLimitKey, LoginClientRateLimiter, LOGIN_CLIENT_FAILURE_LIMIT, LOGIN_CLIENT_FAILURE_WINDOW_MS } from '../server/src/login-rate-limit.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
type R = { status: number; body: any; text: string; headers: Headers };
type OPTS = { method?: string; body?: any; headers?: Record<string, string> };
function expect(cond: unknown, message: string): void { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 800)); }
function expectCode(r: R, status: number, code: string, label: string): void {
  expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.code, code, label + ' error code');
  expect(typeof r.body?.error?.message === 'string' && r.body.error.message.length > 0, label + ' error message');
}
async function req(pathname: string, cookie?: string, opts: OPTS = {}): Promise<R> {
  const headers: Record<string, string> = { ...(opts.headers || {}) }; if (cookie) headers.Cookie = cookie;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + pathname, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string {
  const headers: any = r.headers; const values: string[] = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [String(r.headers.get('set-cookie') || '')];
  const hit = values.find((v: string) => v.startsWith('yc_session=')); expect(!!hit, label + ': expected session Set-Cookie');
  const cookie = String(hit).split(';')[0]; expect(cookie.length > 30 && !cookie.endsWith('='), label + ': expected token'); return cookie;
}
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-login-limit-')); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: path.join(tempRoot, 'data'), YANGCLOUD_REGISTRATION: 'closed', OPENCODE_GO_API_KEY: 'invalid-login-limit-test-key', DEEPSEEK_API_KEY: 'invalid-login-limit-test-key' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited before ready (' + serverProc.exitCode + '): ' + serverLog.slice(-2500)); try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} await sleep(100); }
  throw new Error('server did not become ready');
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null; if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}

const ownerPassword = 'YangCloud-Login-Limit-2026';
const rotatedPassword = 'YangCloud-Login-Limit-Rotated-2026';
let ownerCookie = '';
const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };
const xff = (address: string): Record<string, string> => ({ 'x-forwarded-for': address });
async function spray(ip: string, count: number, prefix: string): Promise<void> {
  for (let i = 0; i < count; i++) {
    const r = await req('/api/auth/login', undefined, { method: 'POST', headers: xff(ip), body: { username: prefix + '_' + i, password: 'not-the-password-' + i } });
    expectCode(r, 401, 'invalid_credentials', 'spray failure ' + i + ' from ' + ip);
  }
}

test('limiter: sliding window, clearing, success reset and bounded volatile memory', async () => {
  let at = 1000; const limiter = new LoginClientRateLimiter(() => at, 2, 1000, 2);
  eq(limiter.check('a'), null, 'fresh client allowed'); limiter.recordFailure('a'); at = 1100; limiter.recordFailure('a');
  let limited = limiter.check('a'); expect(!!limited && limited.retryAfterSeconds === 1, 'two recent failures within window block');
  at = 2000; eq(limiter.check('a'), null, 'window slides past only the first failure'); limiter.recordFailure('a'); eq(limiter.check('a')?.retryAfterSeconds, 1, 'new failure fills window again');
  at = 2101; eq(limiter.check('a'), null, 'all old failures expire'); limiter.recordFailure('a'); limiter.recordFailure('a'); limiter.clear('a'); eq(limiter.check('a'), null, 'success clears budget');
  limiter.recordFailure('b'); limiter.recordFailure('c'); eq(limiter.trackedClients, 2, 'memory cap reached'); limiter.recordFailure('b'); limiter.recordFailure('a');
  eq(limiter.trackedClients, 2, 'bounded at configured cap'); expect(limiter.check('b') !== null, 'recently touched client retained'); limiter.clear('b'); limiter.clear('a');
  eq(LOGIN_CLIENT_FAILURE_LIMIT, 20, 'production failure budget'); eq(LOGIN_CLIENT_FAILURE_WINDOW_MS, 300000, 'production five-minute window');
});

test('address buckets: IPv4 exact, mapped IPv4 normalized, IPv6 by /64, zone stripped', async () => {
  eq(clientRateLimitKey('203.0.113.9'), '203.0.113.9', 'IPv4'); eq(clientRateLimitKey('::ffff:203.0.113.9'), '203.0.113.9', 'mapped dotted IPv4'); eq(clientRateLimitKey('::ffff:cb00:710a'), '203.0.113.10', 'mapped hex IPv4');
  eq(clientRateLimitKey('2001:db8::1%en0'), '2001:0db8:0000:0000/64', 'IPv6 zone stripped and prefix normalized'); eq(clientRateLimitKey('2001:0DB8:0:0:ffff::9'), '2001:0db8:0000:0000/64', 'same IPv6 /64 shares bucket');
  expect(clientRateLimitKey('2001:db8:0:1::1') !== clientRateLimitKey('2001:db8::1'), 'different IPv6 /64 separated'); eq(clientRateLimitKey('not-an-ip'), 'unknown', 'unparseable fallback');
});

test('setup stores the actual proxy-forwarded client address on its login session', async () => {
  const setup = await req('/api/auth/setup', undefined, { method: 'POST', headers: { ...xff('203.0.113.50'), 'user-agent': 'YangCloud Login Limit Owner' }, body: { username: 'rate_owner', password: ownerPassword, displayName: '登录限速测试所有者', workspaceName: '登录限速测试工作区' } });
  expectStatus(setup, 200, 'owner setup'); ownerCookie = cookieFrom(setup, 'owner setup');
  const login = await req('/api/auth/login', undefined, { method: 'POST', headers: { ...xff('203.0.113.51'), 'user-agent': 'YangCloud Login Limit Laptop' }, body: { username: 'rate_owner', password: ownerPassword } }); expectStatus(login, 200, 'proxied login'); const c = cookieFrom(login, 'proxied login');
  const sessions = await req('/api/auth/sessions', c); expectStatus(sessions, 200, 'session list'); eq(sessions.body.data[0].current, true, 'new session current'); eq(sessions.body.data[0].ip, '203.0.113.51', 'loopback proxy XFF becomes session client IP'); eq(sessions.body.data[0].user_agent, 'YangCloud Login Limit Laptop', 'other session metadata intact');
});

test('twenty failures across distinct usernames exhaust one client and block a correct login with Retry-After', async () => {
  const ip = '198.51.100.11'; await spray(ip, LOGIN_CLIENT_FAILURE_LIMIT, 'rl_probe');
  const blocked = await req('/api/auth/login', undefined, { method: 'POST', headers: xff(ip), body: { username: 'rate_owner', password: ownerPassword } });
  expectCode(blocked, 429, 'login_rate_limited', 'client blocked after failure budget'); eq(blocked.body.error.type, 'rate_limit_error', 'rate limit error type'); expect(!String(blocked.headers.get('set-cookie') || '').includes('yc_session='), 'blocked login sets no session cookie');
  const retry = Number(blocked.headers.get('retry-after')); expect(Number.isInteger(retry) && retry >= 1 && retry <= 300, 'Retry-After is a bounded positive integer'); expect(blocked.body.error.message.includes('网络地址') && blocked.body.error.message.includes(String(retry)), 'message identifies client address budget and wait');
  const other = await req('/api/auth/login', undefined, { method: 'POST', headers: xff('198.51.100.12'), body: { username: 'rate_owner', password: ownerPassword } }); expectStatus(other, 200, 'another client is unaffected'); cookieFrom(other, 'other client login');
});

test('proxy-appended rightmost client addresses cannot be bypassed by spoofing left entries', async () => {
  const actual = '198.51.100.22';
  for (let i = 0; i < LOGIN_CLIENT_FAILURE_LIMIT; i++) {
    const r = await req('/api/auth/login', undefined, { method: 'POST', headers: xff('203.0.113.' + (i + 1) + ', ' + actual), body: { username: 'rl_spoof_' + i, password: 'wrong-value' } }); expectCode(r, 401, 'invalid_credentials', 'first spoofed prefix failure ' + i);
  }
  const blocked = await req('/api/auth/login', undefined, { method: 'POST', headers: xff('192.0.2.77, ' + actual), body: { username: 'rate_owner', password: ownerPassword } }); expectCode(blocked, 429, 'login_rate_limited', 'changing untrusted left address does not reset the real client bucket');
  const neighbor = await req('/api/auth/login', undefined, { method: 'POST', headers: xff('198.51.100.23'), body: { username: 'rate_owner', password: ownerPassword } }); expectStatus(neighbor, 200, 'neighbor IPv4 allowed');
});

test('IPv6 host rotation within one /64 shares the budget; another /64 stays independent', async () => {
  for (let i = 0; i < LOGIN_CLIENT_FAILURE_LIMIT; i++) {
    const r = await req('/api/auth/login', undefined, { method: 'POST', headers: xff('2001:db8:aaaa:12::' + (i + 1).toString(16)), body: { username: 'rl_v6_' + i, password: 'wrong-value' } }); expectCode(r, 401, 'invalid_credentials', 'IPv6 prefix failure ' + i);
  }
  expectCode(await req('/api/auth/login', undefined, { method: 'POST', headers: xff('2001:db8:aaaa:12:ffff::99'), body: { username: 'rate_owner', password: ownerPassword } }), 429, 'login_rate_limited', 'different host bits share /64 budget');
  expectStatus(await req('/api/auth/login', undefined, { method: 'POST', headers: xff('2001:db8:aaaa:13::1'), body: { username: 'rate_owner', password: ownerPassword } }), 200, 'other IPv6 /64 is independent');
});

test('wrong current password consumes the same client budget; a fresh client can rotate the password and clears its own failures', async () => {
  const ip = '198.51.100.33'; await spray(ip, 17, 'rl_reauth');
  for (let i = 0; i < 3; i++) {
    const r = await req('/api/auth/password', ownerCookie, { method: 'POST', headers: xff(ip), body: { currentPassword: 'wrong-current-' + i, newPassword: rotatedPassword } }); expectCode(r, 401, 'invalid_current_password', 'wrong current password ' + i + ' consumes client budget');
  }
  expectCode(await req('/api/auth/password', ownerCookie, { method: 'POST', headers: xff(ip), body: { currentPassword: ownerPassword, newPassword: rotatedPassword } }), 429, 'login_rate_limited', 'blocked before verifying an otherwise correct current password');
  const freshIp = '198.51.100.34'; for (let i = 0; i < 19; i++) { const r = await req('/api/auth/login', undefined, { method: 'POST', headers: xff(freshIp), body: { username: 'rl_reset_' + i, password: 'wrong-value' } }); expectCode(r, 401, 'invalid_credentials', 'fresh client has separate budget ' + i); }
  const changed = await req('/api/auth/password', ownerCookie, { method: 'POST', headers: xff(freshIp), body: { currentPassword: ownerPassword, newPassword: rotatedPassword } }); expectStatus(changed, 200, 'fresh client may rotate password'); eq(changed.body.rotated, true, 'rotation revokes previous sessions'); const nextCookie = cookieFrom(changed, 'rotated login');
  const refreshed = await req('/api/auth/login', undefined, { method: 'POST', headers: xff(freshIp), body: { username: 'rate_owner', password: rotatedPassword } }); expectStatus(refreshed, 200, 'successful password verification cleared its client failure budget');
  expectCode(await req('/api/auth/login', undefined, { method: 'POST', headers: xff(ip), body: { username: 'rate_owner', password: rotatedPassword } }), 429, 'login_rate_limited', 'blocked old client remains throttled until expiry');
});

async function main(): Promise<void> {
  console.log('YangCloud login rate limit tests — per-client failures, proxy trust and password re-auth'); await startServer(); let passed = 0; let failed = 0;
  try { for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name); console.error(e); } } } finally { await stopServer(); }
  console.log('Login rate limit tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-2500)); process.exitCode = 1; }
}
await main();
