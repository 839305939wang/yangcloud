import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { remoteAccessPosture } from '../server/src/remote-access.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
function expect(cond: unknown, message: string): void { if (!cond) throw new Error(message); }

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const port = (s.address() as net.AddressInfo).port; s.close(() => resolve(port)); }); });
}

async function main(): Promise<void> {
  // Pure configuration boundary: default stays compatible, invalid values fail closed.
  expect(remoteAccessPosture({} as NodeJS.ProcessEnv).registrationEnabled, 'default registration remains compatible');
  const bad = remoteAccessPosture({ YANGCLOUD_REGISTRATION: 'typo' } as NodeJS.ProcessEnv);
  expect(!bad.registrationEnabled && !bad.valid && bad.registrationMode === 'invalid', 'invalid mode must fail closed and report invalid');
  expect(!remoteAccessPosture({ YANGCLOUD_REGISTRATION: 'closed', YANGCLOUD_PUBLIC_HTTPS: '1' } as NodeJS.ProcessEnv).secureCookies, 'HTTPS HSTS does not silently claim secure cookies');

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-remote-access-'));
  const port = await freePort(); const base = 'http://127.0.0.1:' + port; let log = '';
  const tsx = path.join(ROOT, 'node_modules', '.bin', 'tsx');
  const proc: ChildProcess = spawn(tsx, ['server/src/index.ts'], { cwd: ROOT, env: {
    ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: path.join(temp, 'data'),
    OPENCODE_GO_API_KEY: 'invalid-remote-access-test', DEEPSEEK_API_KEY: 'invalid-remote-access-test',
    YANGCLOUD_REGISTRATION: 'closed', YANGCLOUD_COOKIE_SECURE: '1', YANGCLOUD_PUBLIC_HTTPS: '1',
  }, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stdout?.on('data', d => { log += d.toString(); }); proc.stderr?.on('data', d => { log += d.toString(); });
  try {
    let up = false; for (let i = 0; i < 160; i++) { if (proc.exitCode !== null) break; try { const r = await fetch(base + '/api/health'); if (r.ok) { up = true; break; } } catch {} await sleep(100); }
    expect(up, 'hardened server did not start: ' + log.slice(-1200));
    const health: any = await (await fetch(base + '/api/health')).json();
    expect(health.ok && health.name === 'yangcloud', 'health identity');
    expect(JSON.stringify(health.remote_access) === JSON.stringify({ registration: 'closed', registration_enabled: false, secure_cookies: true, hsts: true, valid: true }), 'health reports the live hardening posture');
    const root = await fetch(base + '/');
    expect(root.headers.get('strict-transport-security') === 'max-age=15552000', 'HSTS configured when public HTTPS flag is on');
    expect(root.headers.get('x-frame-options') === 'DENY' && root.headers.get('x-content-type-options') === 'nosniff', 'baseline browser protections remain');
    expect((root.headers.get('content-security-policy') || '').includes("frame-ancestors 'none'"), 'CSP frame protection remains');
    const status: any = await (await fetch(base + '/api/auth/status')).json();
    expect(status.setupRequired === true && status.registrationEnabled === false, 'anonymous status advertises closed registration');
    const setup = await fetch(base + '/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'remote_owner', password: 'YangCloud-Remote-Test-2026', workspaceName: '远程入口测试' }) });
    expect(setup.status === 200, 'first-run local initialization remains possible while registration is closed');
    const setupCookie = setup.headers.get('set-cookie') || '';
    expect(/^yc_session=/.test(setupCookie) && /HttpOnly/i.test(setupCookie) && /Secure/i.test(setupCookie) && /SameSite=Lax/i.test(setupCookie), 'first-run session cookie is HttpOnly/Secure/SameSite=Lax');
    const cookie = setupCookie.split(';')[0];
    const setupBody: any = await setup.json(); expect(setupBody.registrationEnabled === false, 'authenticated payload carries the registration policy');
    const me: any = await (await fetch(base + '/api/auth/status', { headers: { Cookie: cookie } })).json();
    expect(me.authenticated === true && me.registrationEnabled === false, 'authenticated status reflects closed registration');
    const before = (await (await fetch(base + '/api/auth/status')).json()).setupRequired;
    const closed = await fetch(base + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'unexpected_member', password: 'YangCloud-Remote-Test-2026' }) });
    const closedBody: any = await closed.json();
    expect(closed.status === 403 && closedBody.error?.type === 'permission_error' && closedBody.error?.code === 'registration_disabled' && closedBody.type === 'error' && !!closedBody.request_id, 'disabled registration returns typed 403');
    const after = (await (await fetch(base + '/api/auth/status')).json()).setupRequired; expect(before === after && after === false, 'blocked registration creates no account');
    const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'remote_owner', password: 'YangCloud-Remote-Test-2026' }) });
    const loginCookie = login.headers.get('set-cookie') || '';
    expect(login.status === 200 && /^yc_session=/.test(loginCookie) && /HttpOnly/i.test(loginCookie) && /Secure/i.test(loginCookie) && /SameSite=Lax/i.test(loginCookie), 'login still works and issues hardened cookie');
    const cross = await fetch(base + '/api/auth/logout', { method: 'POST', headers: { Cookie: cookie, Origin: 'https://attacker.example', 'content-type': 'application/json' }, body: '{}' });
    const crossBody: any = await cross.json(); expect(cross.status === 403 && crossBody.error?.code === 'cross_origin_forbidden', 'same-origin write protection is unchanged');
    const still = await fetch(base + '/api/auth/status', { headers: { Cookie: cookie } }); expect((await still.json()).authenticated === true, 'rejected cross-origin write does not revoke the session');
    console.log('Remote-access hardening: passed (closed registration, Secure cookies, HSTS, initialization, login, same-origin)');
  } finally {
    if (proc.exitCode === null) { await new Promise<void>(resolve => { const t = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} resolve(); }, 3000); proc.once('exit', () => { clearTimeout(t); resolve(); }); try { proc.kill('SIGTERM'); } catch { resolve(); } }); }
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch {}
  }
}
await main();
