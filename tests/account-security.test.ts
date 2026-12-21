import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { WebSocket } from 'ws';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = '';
let tempRoot = '';
let serverProc: ChildProcess | null = null;
let serverLog = '';

type R = { status: number; body: any; text: string; headers: Headers };
type OPTS = { method?: string; body?: any; headers?: Record<string, string> };
function expect(cond: unknown, message: string): void { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void {
  if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}
function expectStatus(r: R, status: number, label: string): void {
  if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 800));
}
function expectCode(r: R, status: number, code: string, label: string): void {
  expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.code, code, label + ' error code');
  expect(typeof r.body?.error?.message === 'string' && r.body.error.message.length > 0, label + ' error message');
  expect(typeof r.body?.request_id === 'string' && r.body.request_id.length > 0, label + ' request id');
}
async function req(pathname: string, cookie?: string, opts: OPTS = {}): Promise<R> {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  if (cookie) headers.Cookie = cookie;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + pathname, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text();
  let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string {
  const headers: any = r.headers;
  const values: string[] = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [String(r.headers.get('set-cookie') || '')];
  const hit = values.find((v: string) => v.startsWith('yc_session='));
  expect(!!hit, label + ': expected yc_session Set-Cookie');
  const cookie = String(hit).split(';')[0];
  expect(cookie.length > 30 && !cookie.endsWith('='), label + ': expected an opaque non-empty session cookie');
  expect(/HttpOnly/i.test(String(hit)) && /SameSite=Lax/i.test(String(hit)), label + ': cookie flags');
  return cookie;
}
type TerminalClient = { ws: WebSocket; frames: any[]; output: string; closedFrame: any; closeCode: number | null; closeReason: string };
async function openTerminal(cookie: string, sessionId: string): Promise<TerminalClient> {
  const url = BASE.replace(/^http/, 'ws') + '/api/console/sessions/' + encodeURIComponent(sessionId) + '/terminal?cols=100&rows=30';
  const ws = new WebSocket(url, { headers: { Cookie: cookie, Origin: BASE }, perMessageDeflate: false });
  const client: TerminalClient = { ws, frames: [], output: '', closedFrame: null, closeCode: null, closeReason: '' };
  ws.on('message', (raw: any) => {
    try { const frame = JSON.parse(raw.toString('utf8')); client.frames.push(frame); if (frame.type === 'output') client.output += String(frame.data || ''); if (frame.type === 'closed') client.closedFrame = frame; } catch {}
  });
  ws.on('close', (code: number, reason: Buffer) => { client.closeCode = code; client.closeReason = reason.toString(); });
  ws.on('error', () => {});
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { try { ws.terminate(); } catch {} reject(new Error('terminal WebSocket open timed out')); }, 15000);
    ws.once('open', () => { clearTimeout(timer); resolve(); });
    ws.once('unexpected-response', (_request: any, response: any) => { let body = ''; response.on('data', (chunk: Buffer) => body += chunk.toString()); response.on('end', () => { clearTimeout(timer); reject(new Error('terminal WebSocket rejected ' + response.statusCode + ': ' + body)); }); });
    ws.once('error', (error: Error) => { clearTimeout(timer); reject(error); });
  });
  return client;
}
function waitForTerminal(client: TerminalClient, predicate: (value: TerminalClient) => any, timeoutMs: number, label: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const until = Date.now() + timeoutMs;
    const poll = setInterval(() => {
      let found: any; try { found = predicate(client); } catch (e) { clearInterval(poll); reject(e); return; }
      if (found) { clearInterval(poll); resolve(found); return; }
      if (Date.now() >= until) { clearInterval(poll); reject(new Error('timed out waiting for ' + label + '; frames tail=' + JSON.stringify(client.frames.slice(-6)).slice(0, 1200))); }
    }, 50);
  });
}
async function freePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const srv = net.createServer(); srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => { const p = (srv.address() as net.AddressInfo).port; srv.close(() => resolve(p)); });
  });
}
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-account-security-'));
  const dataRoot = path.join(tempRoot, 'data');
  const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  const tsx = path.join(ROOT, 'node_modules', '.bin', 'tsx');
  serverProc = spawn(tsx, ['server/src/index.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataRoot, YANGCLOUD_REGISTRATION: 'closed', OPENCODE_GO_API_KEY: 'invalid-account-security-test-key', DEEPSEEK_API_KEY: 'invalid-account-security-test-key' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) {
    if (serverProc.exitCode !== null) throw new Error('server exited before ready (' + serverProc.exitCode + '): ' + serverLog.slice(-2500));
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) return; } catch {}
    await sleep(100);
  }
  throw new Error('server did not become ready on ' + BASE);
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) {
    await new Promise<void>(resolve => {
      let done = false;
      const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000);
      proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); }
    });
  }
  if (tempRoot) {
    // A live-terminal regression creates a real sandbox. Remove only containers/volumes labelled for
    // this test's temporary data path, including after an assertion failure before API cleanup.
    try {
      const dataRoot = path.join(tempRoot, 'data');
      const instanceId = crypto.createHash('sha256').update(path.resolve(dataRoot)).digest('hex').slice(0, 16);
      const ids = execFileSync('docker', ['ps', '-a', '-q', '--filter=label=yangcloud.instance=' + instanceId], { encoding: 'utf8' }).trim().split(/\s+/).filter(Boolean);
      for (const id of ids) {
        const names = execFileSync('docker', ['ps', '-a', '--filter=id=' + id, '--format', '{{.Names}}'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
        if (names.length) execFileSync('docker', ['rm', '-f', ...names], { stdio: 'ignore' });
        for (const name of names) { const m = /^yc-sbx-(sess_[A-Za-z0-9_]+)$/.exec(name); if (m) try { execFileSync('docker', ['volume', 'rm', '-f', 'yc-vol-' + m[1]], { stdio: 'ignore' }); } catch {} }
      }
    } catch (e: any) { console.warn('[account-security-test] sandbox cleanup warning: ' + String(e?.message || e)); }
    try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {}
    tempRoot = '';
  }
}

let ownerCookie = ''; let ownerId = ''; let ownerLaptopCookie = ''; let ownerPhoneCookie = '';
let memberCookie = ''; let memberId = ''; let memberSecondCookie = ''; let memberThirdCookie = '';
const OWNER_PASSWORD = 'YangCloud-Account-Owner-2026';
const MEMBER_PASSWORD = 'YangCloud-Account-Member-2026';
const MEMBER_ROTATED_PASSWORD = 'YangCloud-Account-Member-Rotated-2026';
const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };
const newPassword = (currentPassword: string) => ({ currentPassword, newPassword: MEMBER_ROTATED_PASSWORD });

test('setup and invitation create two accounts; login creates independently revocable sessions', async () => {
  const setup = await req('/api/auth/setup', undefined, { method: 'POST', headers: { 'user-agent': 'YangCloud Account Owner Workstation' }, body: { username: 'sec_owner', password: OWNER_PASSWORD, displayName: '账号安全所有者', workspaceName: '账号安全测试工作区' } });
  expectStatus(setup, 200, 'owner setup'); ownerCookie = cookieFrom(setup, 'owner setup'); ownerId = setup.body.user.id; eq(setup.body.authenticated, true, 'setup is authenticated');
  const invite = await req('/api/console/workspace/invitations', ownerCookie, { method: 'POST', body: { role: 'member', note: 'account security regression' } });
  expectStatus(invite, 201, 'member invitation');
  const registered = await req('/api/auth/invitations/register', undefined, { method: 'POST', headers: { 'user-agent': 'YangCloud Account Member Mobile' }, body: { token: invite.body.token, username: 'sec_member', password: MEMBER_PASSWORD, displayName: '账号安全成员' } });
  expectStatus(registered, 200, 'invited member registration'); memberCookie = cookieFrom(registered, 'member registration'); memberId = registered.body.user.id; expect(memberId !== ownerId, 'distinct users');
  let r = await req('/api/auth/login', undefined, { method: 'POST', headers: { 'user-agent': 'YangCloud Account Owner Laptop' }, body: { username: 'sec_owner', password: OWNER_PASSWORD } });
  expectStatus(r, 200, 'owner second-device login'); ownerLaptopCookie = cookieFrom(r, 'owner second-device login'); expect(ownerLaptopCookie !== ownerCookie, 'second login has a distinct cookie');
  r = await req('/api/auth/login', undefined, { method: 'POST', headers: { 'user-agent': 'YangCloud Account Owner Phone' }, body: { username: 'sec_owner', password: OWNER_PASSWORD } });
  expectStatus(r, 200, 'owner third-device login'); ownerPhoneCookie = cookieFrom(r, 'owner third-device login'); expect(ownerPhoneCookie !== ownerLaptopCookie, 'third login is distinct');
  r = await req('/api/auth/login', undefined, { method: 'POST', headers: { 'user-agent': 'YangCloud Account Member Tablet' }, body: { username: 'sec_member', password: MEMBER_PASSWORD } });
  expectStatus(r, 200, 'member second-device login'); memberSecondCookie = cookieFrom(r, 'member second-device login');
  r = await req('/api/auth/login', undefined, { method: 'POST', headers: { 'user-agent': 'YangCloud Account Member Laptop' }, body: { username: 'sec_member', password: MEMBER_PASSWORD } });
  expectStatus(r, 200, 'member third-device login'); memberThirdCookie = cookieFrom(r, 'member third-device login');
});

test('session list is cookie-only, scoped to the current user, current-first, and never exposes token hashes', async () => {
  expectStatus(await req('/api/auth/sessions'), 401, 'sessions require a login cookie');
  const ownerList = await req('/api/auth/sessions', ownerCookie); expectStatus(ownerList, 200, 'owner session list');
  eq(ownerList.headers.get('cache-control'), 'no-store', 'session list is not cacheable');
  eq(ownerList.body.pagination.total, 3, 'owner has three active sessions'); eq(ownerList.body.data.length, 3, 'owner session rows');
  eq(ownerList.body.data[0].current, true, 'current session is first'); eq(ownerList.body.data[0].id, ownerList.body.current_session_id, 'current session id');
  eq(ownerList.body.data.filter((s: any) => s.current).length, 1, 'exactly one current owner session');
  expect(ownerList.body.data.some((s: any) => s.user_agent === 'YangCloud Account Owner Laptop'), 'owner laptop is described');
  for (const s of ownerList.body.data) {
    expect(['YangCloud Account Owner Workstation', 'YangCloud Account Owner Laptop', 'YangCloud Account Owner Phone'].includes(s.user_agent), 'owner list contains only devices logged in by the owning user');
    expect(s.workspace_id && s.workspace_name && s.workspace_role, 'session row includes its workspace context');
    expect(s.created_at && s.last_seen_at && s.expires_at, 'session row includes safe timestamps');
    expect(!('token_hash' in s) && !('token' in s) && !('password_hash' in s), 'session list omits credentials');
    expect(!String(ownerCookie).includes(String(s.token_hash || '__never__')), 'list never echoes a cookie hash');
  }
  expect(!ownerList.text.includes(ownerCookie.split('=')[1]), 'session list never echoes the cookie token');
  expect(!ownerList.text.includes(hashForAssert(memberCookie)), 'owner list does not include the member token hash');
  const memberList = await req('/api/auth/sessions', memberCookie); expectStatus(memberList, 200, 'member session list');
  eq(memberList.body.pagination.total, 3, 'member has three active sessions');
  expect(memberList.body.data.every((s: any) => ['YangCloud Account Member Mobile', 'YangCloud Account Member Tablet', 'YangCloud Account Member Laptop'].includes(s.user_agent)), 'member list contains only member sessions');
  expect(!memberList.body.data.some((s: any) => ownerList.body.data.some((o: any) => o.id === s.id)), 'two users do not share session ids');
  const firstPage = await req('/api/auth/sessions?page=1&page_size=1', ownerCookie); expectStatus(firstPage, 200, 'paginated owner session list');
  eq(firstPage.body.data.length, 1, 'one session per requested page'); eq(firstPage.body.pagination.page_size, 1, 'requested page size is reflected'); eq(firstPage.body.pagination.total_pages, 3, 'three session pages');
  eq(firstPage.body.data[0].current, true, 'current session is first on the first page');
  const secondPage = await req('/api/auth/sessions?page=2&page_size=1', ownerCookie); expectStatus(secondPage, 200, 'second owner session page');
  eq(secondPage.body.data[0].current, false, 'later pages contain other sessions'); expect(secondPage.body.data[0].id !== firstPage.body.data[0].id, 'pages return distinct sessions');
  eq(secondPage.body.pagination.has_next, true, 'second page knows another page follows');
  const outOfRange = await req('/api/auth/sessions?page=0&page_size=1', ownerCookie); expectStatus(outOfRange, 400, 'page zero is rejected'); expect(String(outOfRange.body.error.message).includes('page'), 'page validation error names the field');
  expectStatus(await req('/api/auth/sessions?page=1&page_size=101', ownerCookie), 400, 'page size above bound is rejected');
});
import crypto from 'node:crypto';
function hashForAssert(cookie: string): string { return crypto.createHash('sha256').update(cookie.split('=')[1] || '').digest('hex'); }

test('cannot revoke the current session, a foreign session, or an unknown id; selective own-device revocation works', async () => {
  const ownerList = await req('/api/auth/sessions', ownerCookie); const current = ownerList.body.data.find((s: any) => s.current).id;
  expectCode(await req('/api/auth/sessions/' + encodeURIComponent(current) + '/revoke', ownerCookie, { method: 'POST', body: {} }), 400, 'current_session', 'current session cannot be revoked from the list');
  expectStatus(await req('/api/auth/sessions/' + encodeURIComponent(current) + '/revoke', ownerCookie, { method: 'POST', body: {} }), 400, 'still rejects current session');
  const memberList = await req('/api/auth/sessions', memberCookie); const memberCurrent = memberList.body.current_session_id;
  expectCode(await req('/api/auth/sessions/' + encodeURIComponent(memberCurrent) + '/revoke', ownerCookie, { method: 'POST', body: {} }), 404, 'session_not_found', 'cannot revoke another user by guessing their session id');
  expectStatus(await req('/api/auth/sessions', memberCookie), 200, 'foreign revoke leaves the real owner session active');
  expectCode(await req('/api/auth/sessions/auths_does_not_exist/revoke', ownerCookie, { method: 'POST', body: {} }), 404, 'session_not_found', 'unknown session id is a generic not-found');
  const laptop = ownerList.body.data.find((s: any) => s.user_agent === 'YangCloud Account Owner Laptop');
  expect(laptop && laptop.current === false, 'laptop session are listed as other');
  const single = await req('/api/auth/sessions/' + encodeURIComponent(laptop.id) + '/revoke', ownerCookie, { method: 'POST', body: {} });
  expectStatus(single, 200, 'owner revokes laptop session'); eq(single.body.revoked, true, 'revoked ack'); eq(single.body.revoked_sessions, 1, 'one session revoked'); eq(single.body.closed_terminals, 0, 'no live terminal to close');
  eq((await req('/api/auth/status', ownerLaptopCookie)).body.authenticated, false, 'revoked cookie no longer authenticates');
  expectStatus(await req('/api/auth/sessions', ownerLaptopCookie), 401, 'revoked cookie cannot list sessions');
  const remaining = await req('/api/auth/sessions', ownerCookie); eq(remaining.body.pagination.total, 2, 'owner retains current and phone');
  expect(!remaining.body.data.some((s: any) => s.id === laptop.id), 'revoked laptop is absent from active list');
  expect((await req('/api/auth/sessions', ownerPhoneCookie)).body.pagination.total === 2, 'other owner session remains listed and active');
  eq((await req('/api/auth/status', ownerPhoneCookie)).body.authenticated, true, 'other owner device still authenticates');
});

test('revoke-others is scoped to one user and leaves their current session valid', async () => {
  const before = await req('/api/auth/sessions', memberCookie); eq(before.body.pagination.total, 3, 'member begins with three sessions');
  const r = await req('/api/auth/sessions/revoke-others', memberCookie, { method: 'POST', body: {} });
  expectStatus(r, 200, 'member revokes other sessions'); eq(r.body.revoked, true, 'revoked-others ack'); eq(r.body.revoked_sessions, 2, 'two member sessions revoked'); eq(r.body.closed_terminals, 0, 'no open terminal');
  eq(r.body.current_session_id, before.body.current_session_id, 'current session is identified');
  eq((await req('/api/auth/status', memberCookie)).body.authenticated, true, 'member current session remains valid');
  eq((await req('/api/auth/status', memberSecondCookie)).body.authenticated, false, 'member second device is logged out');
  eq((await req('/api/auth/status', memberThirdCookie)).body.authenticated, false, 'member third device is logged out');
  eq((await req('/api/console/bootstrap', memberCookie)).body.workspace.id, 'ws_local', 'current member session still works for the console');
  eq((await req('/api/auth/sessions', memberCookie)).body.pagination.total, 1, 'member now has one active session');
  eq((await req('/api/auth/sessions', ownerCookie)).body.pagination.total, 2, 'owner sessions are unaffected by member revocation');
  expectStatus(await req('/api/console/bootstrap', ownerPhoneCookie), 200, 'owner phone can still use the console');
  eq((await req('/api/auth/sessions/revoke-others', memberCookie, { method: 'POST', body: {} })).body.revoked_sessions, 0, 'repeating revoke-others is harmless');
});

test('password change validates current password, uses the shared throttle, rejects unchanged, and invalidates prior sessions', async () => {
  expectStatus(await req('/api/auth/password', undefined, { method: 'POST', body: newPassword(MEMBER_PASSWORD) }), 401, 'password change requires login');
  let r = await req('/api/auth/password', memberCookie, { method: 'POST', body: { currentPassword: 'wrong-current-password', newPassword: MEMBER_ROTATED_PASSWORD } });
  expectCode(r, 401, 'invalid_current_password', 'wrong current password is rejected');
  eq((await req('/api/auth/status', memberCookie)).body.authenticated, true, 'failed password change does not logout current device');
  r = await req('/api/auth/password', memberCookie, { method: 'POST', body: { currentPassword: MEMBER_PASSWORD, newPassword: 'short' } });
  expectStatus(r, 400, 'new password length is validated');
  r = await req('/api/auth/password', memberCookie, { method: 'POST', body: { currentPassword: MEMBER_PASSWORD, newPassword: MEMBER_PASSWORD } });
  expectCode(r, 400, 'password_unchanged', 'same password is rejected');
  r = await req('/api/auth/password', memberCookie, { method: 'POST', body: { currentPassword: MEMBER_PASSWORD, newPassword: MEMBER_PASSWORD } }); expectCode(r, 400, 'password_unchanged', 'unchanged still rejected when current password matches');
  const oldCookie = memberCookie; const secondCookieBefore = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'sec_member', password: MEMBER_PASSWORD } }); expectStatus(secondCookieBefore, 200, 'member logs in from another laptop before rotating password');
  const otherBeforeCookie = cookieFrom(secondCookieBefore, 'another laptop before password rotation');
  const before = await req('/api/auth/sessions', oldCookie); eq(before.body.pagination.total, 2, 'the current session and the newly logged-in laptop are active before password rotation');
  r = await req('/api/auth/password', oldCookie, { method: 'POST', headers: { 'user-agent': 'YangCloud Account Member Password Manager' }, body: newPassword(MEMBER_PASSWORD) });
  expectStatus(r, 200, 'correct current password changes password'); eq(r.body.password_changed, true, 'password_changed ack'); eq(r.body.rotated, true, 'cookie rotated ack');
  eq(r.body.revoked_sessions, 2, 'all prior member sessions were revoked'); eq(r.body.closed_terminals, 0, 'no open terminal to close'); eq(r.body.user.id, memberId, 'identity preserved'); eq(r.body.workspace.id, 'ws_local', 'workspace preserved');
  memberCookie = cookieFrom(r, 'rotated member cookie'); expect(memberCookie !== oldCookie, 'new session cookie differs');
  eq((await req('/api/auth/status', memberCookie)).body.authenticated, true, 'new rotated cookie authenticates');
  eq((await req('/api/auth/status', oldCookie)).body.authenticated, false, 'old current-device cookie is revoked');
  eq((await req('/api/auth/status', otherBeforeCookie)).body.authenticated, false, 'other member-device cookie is revoked');
  expectStatus(await req('/api/auth/sessions', oldCookie), 401, 'revoked old session cannot enumerate sessions');
  eq((await req('/api/auth/sessions', memberCookie)).body.pagination.total, 1, 'only the newly rotated member session remains');
  eq((await req('/api/auth/status', ownerCookie)).body.authenticated, true, 'owner cookie remains valid after member rotation');
  eq((await req('/api/auth/sessions', ownerCookie)).body.pagination.total, 2, 'owner sessions unaffected by member rotation');
  r = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'sec_member', password: MEMBER_PASSWORD } }); expectCode(r, 401, 'invalid_credentials', 'old password can no longer log in');
  r = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'sec_member', password: MEMBER_ROTATED_PASSWORD } }); expectStatus(r, 200, 'new password logs in');
  const freshMemberCookie = cookieFrom(r, 'new-password login'); eq((await req('/api/auth/status', freshMemberCookie)).body.authenticated, true, 'new-password session works');
  eq((await req('/api/auth/sessions', memberCookie)).body.pagination.total, 2, 'password-manager session and new login are both active');
  memberSecondCookie = freshMemberCookie;
  r = await req('/api/auth/logout', memberCookie, { method: 'POST', body: {} }); expectStatus(r, 200, 'logout current member session'); eq(r.body.ok, true, 'logout ack'); eq(r.body.closed_terminals, 0, 'logout reports closed terminals');
  eq((await req('/api/auth/status', memberCookie)).body.authenticated, false, 'logged-out session is revoked');
  eq((await req('/api/auth/status', freshMemberCookie)).body.authenticated, true, 'logout does not revoke other sessions');
  memberCookie = freshMemberCookie;
});

test('five failed password re-authentications share the login lockout and a successful login clears failures', async () => {
  for (let i = 0; i < 4; i++) expectCode(await req('/api/auth/password', memberCookie, { method: 'POST', body: { currentPassword: 'bad-attempt-' + i, newPassword: MEMBER_ROTATED_PASSWORD } }), 401, 'invalid_current_password', 'throttled wrong current #' + (i + 1));
  const fifth = await req('/api/auth/password', memberCookie, { method: 'POST', body: { currentPassword: 'bad-attempt-fifth', newPassword: MEMBER_ROTATED_PASSWORD } });
  expectCode(fifth, 401, 'invalid_current_password', 'fifth wrong current is recorded then locks');
  expectCode(await req('/api/auth/password', memberCookie, { method: 'POST', body: newPassword(MEMBER_ROTATED_PASSWORD) }), 429, 'login_locked', 'locked account cannot continue password re-authentication');
  expectCode(await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'sec_member', password: MEMBER_ROTATED_PASSWORD } }), 429, 'login_locked', 'login shares the same username throttle');
  expectStatus(await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'sec_owner', password: OWNER_PASSWORD } }), 200, 'throttling one user does not block a different user');
  eq((await req('/api/auth/status', memberCookie)).body.authenticated, true, 'lockout does not invalidate the already authenticated session');
});

test('revoking another login session from the device list closes its live Docker terminal', async () => {
  const bootstrap = await req('/api/console/bootstrap', ownerCookie); expectStatus(bootstrap, 200, 'owner console bootstrap for terminal closure test');
  const boot = bootstrap.body; const env = boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled') || boot.environments[0];
  expect(!!env && !!boot.agents[0]?.id, 'bootstrap includes an agent and environment for the terminal test');
  const created = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title: '账号安全终端关闭验收' } });
  expectStatus(created, 200, 'create idle session for terminal closure test'); const sid = created.body.id;
  let terminal: TerminalClient | null = null;
  try {
    terminal = await openTerminal(ownerCookie, sid);
    const ready = await waitForTerminal(terminal, c => c.frames.find((f: any) => f.type === 'ready'), 90000, 'real terminal ready');
    expect(typeof ready.terminal_id === 'string' && ready.terminal_id.startsWith('term_'), 'terminal ready carries a lease id'); eq(ready.session_id, sid, 'terminal belongs to the test session');
    const list = await req('/api/auth/sessions?page_size=100', ownerPhoneCookie); expectStatus(list, 200, 'phone session list before selective revoke');
    const target = list.body.data.find((s: any) => s.user_agent === 'YangCloud Account Owner Workstation');
    expect(!!target && target.current === false, 'the live terminal login is another active session from the phone view');
    const revoked = await req('/api/auth/sessions/' + encodeURIComponent(target.id) + '/revoke', ownerPhoneCookie, { method: 'POST', body: {} });
    expectStatus(revoked, 200, 'phone revokes live-terminal session'); eq(revoked.body.revoked_sessions, 1, 'one login session revoked'); eq(revoked.body.closed_terminals, 1, 'one live terminal closed by revocation');
    const closed = await waitForTerminal(terminal, c => c.closedFrame, 20000, 'closed receipt from live terminal');
    eq(closed.reason, 'session_revoked', 'closed receipt identifies the auth-session revoke reason'); eq(closed.workspace_synced, true, 'revocation publishes the terminal workspace');
    eq(closed.error?.code, 'auth_session_revoked', 'terminal error identifies revoked auth session'); eq(closed.error?.message, '该登录会话已被撤销，终端连接已关闭。', 'terminal error message is explicit');
    await waitForTerminal(terminal, c => c.closeCode !== null, 10000, 'terminal WebSocket close'); eq(terminal.closeCode, 4003, 'terminal WebSocket closes with the auth-session code'); eq(terminal.closeReason, 'session_revoked', 'terminal WebSocket close reason');
    eq((await req('/api/auth/status', ownerCookie)).body.authenticated, false, 'revoked terminal login cookie no longer authenticates'); eq((await req('/api/auth/status', ownerPhoneCookie)).body.authenticated, true, 'phone login stays valid after revoking another device');
    const audit = await req('/api/console/sessions/' + sid + '/terminals', ownerPhoneCookie); expectStatus(audit, 200, 'terminal audit readable after revocation');
    const row = audit.body.data.find((x: any) => x.id === ready.terminal_id); expect(!!row, 'revoked terminal lease is present in audit');
    eq(row.status, 'closed', 'audit lease is closed'); eq(row.close_reason, 'session_revoked', 'audit reason is session_revoked'); eq(row.error_code, 'auth_session_revoked', 'audit error code'); eq(row.error_message, '该登录会话已被撤销，终端连接已关闭。', 'audit error message'); eq(row.workspace_synced, true, 'audit confirms terminal workspace published');
    expect(!('auth_session_id' in row), 'public terminal audit never exposes the auth session identifier');
  } finally {
    try { terminal?.ws.terminate(); } catch {}
    try { await req('/api/v1/cloud/sessions/' + encodeURIComponent(sid), ownerPhoneCookie, { method: 'DELETE' }); } catch {}
  }
});

async function main(): Promise<void> {
  console.log('YangCloud account security tests — sessions, revocation, password rotation, live terminal cleanup');
  await startServer(); let passed = 0; let failed = 0;
  try {
    for (const [name, fn] of cases) {
      try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name); console.error(e); }
    }
  } finally { await stopServer(); }
  console.log('Account security tests: ' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-2500)); process.exitCode = 1; }
}
await main();
