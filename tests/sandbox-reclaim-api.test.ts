import { spawn, execFileSync, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';

// v4.13 isolated real-HTTP + real-Docker acceptance for immediate manual idle-sandbox reclaim.
// Temporary database/workspace and installation label; automatic TTL reclaim is disabled in the server.
const ROOT = path.resolve(import.meta.dirname, '..');
const IMAGE = 'yangcloud-sandbox:latest';
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = '';
let tempRoot = '';
let serverProc: ChildProcess | null = null;
let serverLog = '';
let lifecycle: any = null;
let dataDb: any = null;
let ownerCookie = '';
let outsiderCookie = '';

type R = { status: number; body: any; text: string; headers: Headers };
type OPTS = { method?: string; body?: any; headers?: Record<string, string> };
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void {
  if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}
function expectStatus(r: R, status: number, label: string): void {
  if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 800));
}
function expectCode(r: R, status: number, code: string, label: string): void {
  expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.code, code, label + ' error code');
  expect(typeof r.body?.error?.message === 'string' && r.body.error.message.length > 0, label + ' error message');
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
  return String(hit).split(';')[0];
}
async function freePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const srv = net.createServer(); srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => { const p = (srv.address() as net.AddressInfo).port; srv.close(() => resolve(p)); });
  });
}
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-manual-reclaim-'));
  const dataRoot = path.join(tempRoot, 'data');
  const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  const tsx = path.join(ROOT, 'node_modules', '.bin', 'tsx');
  serverProc = spawn(tsx, ['server/src/index.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataRoot, YANGCLOUD_REGISTRATION: 'open',
      YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-manual-reclaim-test-key', DEEPSEEK_API_KEY: 'invalid-manual-reclaim-test-key' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) {
    if (serverProc.exitCode !== null) throw new Error('server exited before ready (' + serverProc.exitCode + '): ' + serverLog.slice(-2500));
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) break; } catch {}
    if (i === 199) throw new Error('server did not become ready on ' + BASE);
    await sleep(100);
  }
  process.env.YANGCLOUD_DATA_DIR = dataRoot;
  process.env.YANGCLOUD_SANDBOX_IDLE_TTL_MS = '0';
  dataDb = await import('../server/src/db.ts');
  dataDb.initDb();
  lifecycle = await import('../server/src/sandbox.ts');
}
async function stopServer(): Promise<void> {
  try { dataDb?.db?.close(); } catch {}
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
    try {
      const dataRoot = path.join(tempRoot, 'data');
      const instanceId = crypto.createHash('sha256').update(path.resolve(dataRoot)).digest('hex').slice(0, 16);
      const ids = execFileSync('docker', ['ps', '-a', '-q', '--filter=label=yangcloud.instance=' + instanceId], { encoding: 'utf8' }).trim().split(/\s+/).filter(Boolean);
      for (const id of ids) {
        const names = execFileSync('docker', ['ps', '-a', '--filter=id=' + id, '--format', '{{.Names}}'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
        if (names.length) execFileSync('docker', ['rm', '-f', ...names], { stdio: 'ignore' });
        for (const name of names) { const m = /^yc-sbx-(sess_[A-Za-z0-9_]+)$/.exec(name); if (m) try { execFileSync('docker', ['volume', 'rm', '-f', 'yc-vol-' + m[1]], { stdio: 'ignore' }); } catch {} }
      }
    } catch (e: any) { console.warn('[manual-reclaim-test] sandbox cleanup warning: ' + String(e?.message || e)); }
    try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {}
    tempRoot = '';
  }
}
function row(sessionId: string): any { return dataDb.get('SELECT * FROM sessions WHERE id = ?', sessionId); }
function run(sql: string, ...args: any[]): any { return dataDb.run(sql, ...args); }
function eventRows(sessionId: string, type: string): any[] { return dataDb.all('SELECT * FROM events WHERE session_id = ? AND type = ? ORDER BY seq', sessionId, type); }
function containerRunning(sessionId: string): boolean {
  const p = spawnSync('docker', ['inspect', '--format', '{{.State.Running}}', lifecycle.sandboxName(sessionId)], { encoding: 'utf8' });
  return p.status === 0 && p.stdout.trim() === 'true';
}
function volumeExists(sessionId: string): boolean { return spawnSync('docker', ['volume', 'inspect', lifecycle.sandboxVolumeName(sessionId)], { encoding: 'utf8', stdio: 'ignore' }).status === 0; }
function readVolumeFile(sessionId: string, name: string): string {
  return execFileSync('docker', ['run', '--rm', '--entrypoint', 'cat', '--volume', lifecycle.sandboxVolumeName(sessionId) + ':/data', IMAGE, '/data/' + name], { encoding: 'utf8' });
}
let boot: any;
let agentId = '';
let environmentId = '';
async function createSession(title: string): Promise<any> {
  const created = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: agentId, environment_id: environmentId, title } });
  expectStatus(created, 200, 'create idle session ' + title);
  return created.body;
}
function startIdleSandbox(sessionId: string, fileContent = 'MANUAL_RECLAIM_PRESERVED\n'): void {
  fs.mkdirSync(lifecycle.workspaceDir(sessionId), { recursive: true });
  fs.writeFileSync(path.join(lifecycle.workspaceDir(sessionId), 'manual-probe.txt'), fileContent);
}
async function readyIdleSandbox(sessionId: string): Promise<void> {
  startIdleSandbox(sessionId);
  const info = await lifecycle.ensureSandbox(sessionId);
  expect(!!info && typeof info === 'object', 'ensureSandbox returned status');
  eq(lifecycle.markSandboxIdle(sessionId), true, 'manual test session has idle timer');
}
const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };

test('unauthenticated and cross-workspace callers cannot reclaim; a fresh session without a running sandbox is not_idle', async () => {
  expectStatus(await req('/api/v1/cloud/sessions/' + 'sess_missing' + '/sandbox/reclaim', undefined, { method: 'POST', body: {} }), 401, 'unauthenticated reclaim rejected');
  const s = await createSession('manual reclaim auth boundary');
  eq(s.sandbox.state, 'not_started', 'new session has no running sandbox');
  eq(s.sandbox.idle_ttl_ms, 0, 'server advertises automatic TTL disabled for this test');
  const outsider = await req('/api/v1/cloud/sessions/' + s.id + '/sandbox/reclaim', outsiderCookie, { method: 'POST', body: {} });
  expectStatus(outsider, 404, 'another workspace cannot see the session or reclaim it'); eq(outsider.body?.type, 'error', 'cross-workspace rejection uses the error envelope');
  expectCode(await req('/api/v1/cloud/sessions/' + s.id + '/sandbox/reclaim', ownerCookie, { method: 'POST', body: {} }), 409, 'sandbox_not_idle', 'owner cannot reclaim a never-started sandbox');
  eq(row(s.id).sandbox_state, null, 'rejected calls did not fabricate lifecycle state'); eq(eventRows(s.id, 'session.sandbox_recycled').length, 0, 'rejected calls emit no reclaim event');
});

test('TTL-disabled manual reclaim removes only the real container, preserves host and named-volume bytes, emits one manual event, repeats as no-op, and ensures revival', async () => {
  const s = await createSession('manual reclaim success and revival');
  await readyIdleSandbox(s.id);
  expect(containerRunning(s.id), 'real idle sandbox container is running before reclaim');
  eq(execFileSync('docker', ['exec', lifecycle.sandboxName(s.id), 'cat', '/data/manual-probe.txt'], { encoding: 'utf8' }), 'MANUAL_RECLAIM_PRESERVED\n', 'initial host file was synced into the sandbox /data volume');
  eq(row(s.id).sandbox_state, 'running', 'fresh timer is running'); eq(typeof row(s.id).sandbox_idle_since, 'string', 'idle_since set even with automatic TTL disabled');
  eq((await req('/api/v1/cloud/sessions/' + s.id, ownerCookie)).body.sandbox.idle_deadline, null, 'disabled TTL exposes no deadline');
  eq((await lifecycle.reclaimIdleSandboxes()).reclaimed, 0, 'automatic idle reclaim is disabled at TTL=0');
  expect(containerRunning(s.id), 'automatic TTL disabled leaves container running');
  const r = await req('/api/v1/cloud/sessions/' + s.id + '/sandbox/reclaim', ownerCookie, { method: 'POST', body: {} });
  expectStatus(r, 200, 'manual reclaim succeeds immediately even with automatic TTL disabled');
  eq(r.body.sandbox.state, 'recycled', 'response reflects recycled state'); eq(r.body.sandbox.recycle_count, 1, 'response reflects count one'); eq(r.body.sandbox.idle_since, null, 'recycled hides idle timer'); eq(r.body.sandbox.idle_deadline, null, 'recycled hides deadline'); expect(typeof r.body.sandbox.recycled_at === 'string', 'recycled_at exposed');
  expect(!containerRunning(s.id), 'container removed'); expect(volumeExists(s.id), 'named data volume retained');
  eq(fs.readFileSync(path.join(lifecycle.workspaceDir(s.id), 'manual-probe.txt'), 'utf8'), 'MANUAL_RECLAIM_PRESERVED\n', 'host workspace file preserved byte-for-byte');
  eq(readVolumeFile(s.id, 'manual-probe.txt'), 'MANUAL_RECLAIM_PRESERVED\n', 'named volume file preserved byte-for-byte after container removal');
  const events = eventRows(s.id, 'session.sandbox_recycled'); eq(events.length, 1, 'exactly one manual reclaim event emitted'); eq(JSON.parse(events[0].payload).trigger, 'manual', 'event distinguishes manual trigger'); eq(JSON.parse(events[0].payload).recycle_count, 1, 'event carries recycle count one');
  const again = await req('/api/v1/cloud/sessions/' + s.id + '/sandbox/reclaim', ownerCookie, { method: 'POST', body: {} });
  expectStatus(again, 200, 'second reclaim is an idempotent no-op'); eq(again.body.sandbox.state, 'recycled', 'remains recycled'); eq(again.body.sandbox.recycle_count, 1, 'repeat does not increment count'); eq(again.body.sandbox.recycled_at, r.body.sandbox.recycled_at, 'repeat does not change recycled_at'); eq(eventRows(s.id, 'session.sandbox_recycled').length, 1, 'repeat emits no duplicate event');
  const revived = await lifecycle.ensureSandbox(s.id); expect(!!revived, 'ensureSandbox returns runtime info'); expect(containerRunning(s.id), 'next ensure revives a fresh container'); eq(row(s.id).sandbox_state, 'running', 'ensure updates lifecycle to running'); eq(Number(row(s.id).sandbox_recycle_count), 1, 'revival retains historical recycle count'); eq(eventRows(s.id, 'session.sandbox_revived').length, 1, 'revival emits one event');
  eq(execFileSync('docker', ['exec', lifecycle.sandboxName(s.id), 'cat', '/data/manual-probe.txt'], { encoding: 'utf8' }), 'MANUAL_RECLAIM_PRESERVED\n', 'revived container reads the preserved volume data');
});

test('guards reject terminal, workspace synchronization, live turn, archive, and deleted states without removing the container', async () => {
  const s = await createSession('manual reclaim guards'); await readyIdleSandbox(s.id);
  const before = row(s.id); const now = new Date().toISOString();
  run("INSERT INTO terminal_sessions (id,workspace_id,session_id,user_id,auth_session_id,status,cols,rows,started_at) VALUES (?,?,?,?,?,?,?,?,?)", 'term_manual_fixture', 'ws_local', s.id, 'test', 'auth_fixture', 'active', 80, 24, now);
  try { expectCode(await req('/api/v1/cloud/sessions/' + s.id + '/sandbox/reclaim', ownerCookie, { method: 'POST', body: {} }), 409, 'terminal_active', 'active terminal blocks manual reclaim'); expect(containerRunning(s.id), 'terminal guard leaves container running'); }
  finally { run('DELETE FROM terminal_sessions WHERE id = ?', 'term_manual_fixture'); }
  run('UPDATE sessions SET workspace_authoritative_at = ? WHERE id = ?', now, s.id);
  try { expectCode(await req('/api/v1/cloud/sessions/' + s.id + '/sandbox/reclaim', ownerCookie, { method: 'POST', body: {} }), 409, 'workspace_unsyncing', 'authoritative workspace marker blocks manual reclaim'); expect(containerRunning(s.id), 'sync guard leaves container running'); }
  finally { run('UPDATE sessions SET workspace_authoritative_at = NULL WHERE id = ?', s.id); }
  run("UPDATE sessions SET status = 'running' WHERE id = ?", s.id);
  try { expectCode(await req('/api/v1/cloud/sessions/' + s.id + '/sandbox/reclaim', ownerCookie, { method: 'POST', body: {} }), 409, 'sandbox_busy', 'live turn blocks manual reclaim'); expect(containerRunning(s.id), 'turn guard leaves container running'); }
  finally { run("UPDATE sessions SET status = 'idle' WHERE id = ?", s.id); }
  run('UPDATE sessions SET archived_at = ? WHERE id = ?', now, s.id);
  try { expectCode(await req('/api/v1/cloud/sessions/' + s.id + '/sandbox/reclaim', ownerCookie, { method: 'POST', body: {} }), 409, 'session_archived', 'archived session blocks manual reclaim'); expect(containerRunning(s.id), 'archive guard leaves container running'); }
  finally { run('UPDATE sessions SET archived_at = NULL WHERE id = ?', s.id); }
  eq(row(s.id).sandbox_state, before.sandbox_state, 'failed guards never change lifecycle'); eq(Number(row(s.id).sandbox_recycle_count), Number(before.sandbox_recycle_count), 'failed guards never increment count'); eq(eventRows(s.id, 'session.sandbox_recycled').length, 0, 'failed guards emit no reclaim event');
  run("UPDATE sessions SET deleted_at = ?, status = 'terminated' WHERE id = ?", now, s.id);
  const deleted = await req('/api/v1/cloud/sessions/' + s.id + '/sandbox/reclaim', ownerCookie, { method: 'POST', body: {} }); expectStatus(deleted, 404, 'soft-deleted session is not reclaimable by id'); eq(deleted.body?.type, 'error', 'deleted session rejection uses the error envelope');
  expect(containerRunning(s.id), 'guard-only fixture is still removed by installation cleanup');
});

async function main(): Promise<void> {
  console.log('YangCloud manual idle sandbox reclaim tests — isolated HTTP + real Docker');
  await startServer(); let passed = 0; let failed = 0;
  try {
    expectStatus(await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'reclaim_owner', password: 'YangCloud-Reclaim-Owner-2026', displayName: '回收测试所有者', workspaceName: '手动回收工作区' } }), 200, 'owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'reclaim_owner', password: 'YangCloud-Reclaim-Owner-2026' } }); expectStatus(login, 200, 'owner login for cookie capture'); ownerCookie = cookieFrom(login, 'owner');
    const outsider = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'reclaim_outsider', password: 'YangCloud-Reclaim-Outsider-2026', displayName: '另一工作区用户', workspaceName: '隔离回收工作区' } }); expectStatus(outsider, 200, 'register second workspace owner'); outsiderCookie = cookieFrom(outsider, 'outsider');
    const bootstrap = await req('/api/console/bootstrap', ownerCookie); expectStatus(bootstrap, 200, 'owner bootstrap'); boot = bootstrap.body;
    agentId = boot.agents[0]?.id || ''; const env = boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled') || boot.environments[0]; environmentId = env?.id || '';
    expect(!!agentId && !!environmentId, 'bootstrap includes deterministic agent and environment fixtures');
    for (const [name, fn] of cases) {
      try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n' + String(e?.stack || e)); }
    }
  } finally { await stopServer(); }
  console.log('Manual reclaim tests: ' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-4000)); process.exitCode = 1; }
}
await main();
