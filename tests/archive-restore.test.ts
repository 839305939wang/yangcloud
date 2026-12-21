import { spawn, spawnSync, execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';

// v4.17 reversible archive: real HTTP, temporary SQLite, and a real Docker sandbox for Session restore.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
let dataDb: any = null; let lifecycle: any = null; let ownerCookie = ''; let outsiderCookie = ''; let boot: any = null;
const createdSessions: string[] = [];
type R = { status: number; body: any; text: string; headers: Headers };
type OPTS = { method?: string; cookie?: string; body?: any };
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 800)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' envelope'); eq(r.body?.error?.code, code, label + ' code'); expect(typeof r.body?.error?.message === 'string' && r.body.error.message.length > 0, label + ' message'); }
async function req(p: string, cookie?: string, opts: OPTS = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (cookie) headers.Cookie = cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + p, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string { const h: any = r.headers; const values = typeof h.getSetCookie === 'function' ? h.getSetCookie() : [String(h.get('set-cookie') || '')]; const hit = values.find((v: string) => v.startsWith('yc_session=')); expect(!!hit, label + ': missing yc_session'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
function row(sessionId: string): any { return dataDb.get('SELECT * FROM sessions WHERE id = ?', sessionId); }
function events(sessionId: string, type: string): any[] { return dataDb.all('SELECT * FROM events WHERE session_id = ? AND type = ? ORDER BY seq', sessionId, type); }
function inspect(sessionId: string): { exists: boolean; running: boolean; id: string } { const p = spawnSync('docker', ['inspect', '--format', '{{.Id}} {{.State.Running}}', lifecycle.sandboxName(sessionId)], { encoding: 'utf8' }); if (p.status !== 0) return { exists: false, running: false, id: '' }; const [id, running] = p.stdout.trim().split(/\s+/); return { exists: true, running: running === 'true', id }; }
function volumeFile(sessionId: string, file: string): string { return execFileSync('docker', ['run', '--rm', '--entrypoint', 'cat', '--volume', lifecycle.sandboxVolumeName(sessionId) + ':/data', 'yangcloud-sandbox:latest', '/data/' + file], { encoding: 'utf8' }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-archive-restore-')); const dataRoot = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataRoot, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-archive-restore-test', DEEPSEEK_API_KEY: 'invalid-archive-restore-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited early (' + serverProc.exitCode + '): ' + serverLog.slice(-2000)); try { if ((await fetch(BASE + '/api/health')).ok) break; } catch {} if (i === 199) throw new Error('server not ready'); await sleep(100); }
  process.env.YANGCLOUD_DATA_DIR = dataRoot; process.env.YANGCLOUD_SANDBOX_IDLE_TTL_MS = '0'; dataDb = await import('../server/src/db.ts'); dataDb.initDb(); lifecycle = await import('../server/src/sandbox.ts');
}
async function stopServer(): Promise<void> {
  try { dataDb?.db?.close(); } catch {} const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; resolve(); }; proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000).unref(); });
  if (tempRoot) {
    try { const instanceId = crypto.createHash('sha256').update(path.resolve(path.join(tempRoot, 'data'))).digest('hex').slice(0, 16); const ids = spawnSync('docker', ['ps', '-a', '-q', '--filter=label=yangcloud.instance=' + instanceId], { encoding: 'utf8' }).stdout.trim().split(/\s+/).filter(Boolean); if (ids.length) spawnSync('docker', ['rm', '-f', ...ids], { stdio: 'ignore' }); } catch (e: any) { console.warn('[archive-restore-test] cleanup warning: ' + String(e?.message || e)); }
    for (const id of createdSessions) try { spawnSync('docker', ['volume', 'rm', '-f', 'yc-vol-' + id], { stdio: 'ignore' }); } catch {}
    try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = '';
  }
}
const cases: Array<[string, () => Promise<void>]> = []; const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };
async function createSession(title: string): Promise<any> { const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled').id, title } }); expectStatus(r, 200, 'create session ' + title); createdSessions.push(r.body.id); return r.body; }
const AGENTS = '/api/v1/cloud/agents'; const ENVS = '/api/v1/cloud/environments';

test('Agent archive is reversible without creating a config version, while immutable history and tenant guards remain intact', async () => {
  const model = boot.models.find((m: any) => m.type === 'chat' && m.availability === 'available').model_key;
  const created = await req(AGENTS, ownerCookie, { method: 'POST', body: { name: '可恢复归档夹具', model, description: '保留配置', system: '保留系统提示词' } }); expectStatus(created, 200, 'create agent'); const id = created.body.id; eq(created.body.version, 1, 'initial version');
  const archived = await req(AGENTS + '/' + id + '/archive', ownerCookie, { method: 'POST', body: {} }); expectStatus(archived, 200, 'archive agent'); expect(typeof archived.body.archived_at === 'string', 'archived_at exposed'); eq(archived.body.archived_at, archived.body.updated_at, 'archive stamps same updated_at');
  const blocked = await req(AGENTS + '/' + id, ownerCookie, { method: 'POST', body: { system: '不允许更新' } }); expectStatus(blocked, 409, 'archived agent rejects updates');
  const defaultList = await req(AGENTS, ownerCookie); expectStatus(defaultList, 200, 'default agent list'); expect(!defaultList.body.data.some((a: any) => a.id === id), 'archived agent hidden from active list');
  const allList = await req(AGENTS + '?include_archived=true', ownerCookie); expectStatus(allList, 200, 'all agent list'); expect(allList.body.data.some((a: any) => a.id === id), 'archived agent available through include_archived');
  expectStatus(await req(AGENTS + '/' + id + '/unarchive', undefined, { method: 'POST', body: {} }), 401, 'anonymous cannot restore agent');
  expectStatus(await req(AGENTS + '/' + id + '/unarchive', outsiderCookie, { method: 'POST', body: {} }), 404, 'other workspace cannot restore agent');
  expectStatus(await req(AGENTS + '/agt_missing_archive/unarchive', ownerCookie, { method: 'POST', body: {} }), 404, 'unknown agent cannot be restored');
  const v1 = (await req(AGENTS + '/' + id + '/versions', ownerCookie)).body.data; eq(v1.length, 1, 'archive and restore do not invent a version');
  const restored = await req(AGENTS + '/' + id + '/unarchive', ownerCookie, { method: 'POST', body: {} }); expectStatus(restored, 200, 'restore agent'); eq(restored.body.archived_at, null, 'archived_at cleared'); eq(restored.body.version, 1, 'config version unchanged'); eq(restored.body.name, '可恢复归档夹具', 'name preserved'); eq(restored.body.system, '保留系统提示词', 'prompt preserved');
  const again = await req(AGENTS + '/' + id + '/unarchive', ownerCookie, { method: 'POST', body: {} }); expectStatus(again, 200, 'restoring active agent is idempotent'); eq(again.body.updated_at, restored.body.updated_at, 'active no-op does not touch updated_at');
  const edited = await req(AGENTS + '/' + id, ownerCookie, { method: 'POST', body: { system: '恢复后继续编辑', version: 1 } }); expectStatus(edited, 200, 'restored agent is editable'); eq(edited.body.version, 2, 'next update still increments version');
  const versions = (await req(AGENTS + '/' + id + '/versions', ownerCookie)).body.data; eq(versions.length, 2, 'one version per actual update'); eq(versions[0].version, 2, 'new version on update'); eq(versions[1].agent.system_prompt, '保留系统提示词', 'old snapshot unchanged');
  const session = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: id, environment_id: boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled').id, title: '恢复后可新建会话' } }); expectStatus(session, 200, 'restored agent creates a new session'); createdSessions.push(session.body.id); eq(session.body.agent.version, 2, 'new session pins editable config');
});

test('Environment archive is reversible, preserves configuration, and does not silently restore default status', async () => {
  const created = await req(ENVS, ownerCookie, { method: 'POST', body: { name: '可恢复默认环境', description: '配置保留', image: 'yangcloud-sandbox:latest', cpu: 1, memory_mb: 512, network: 'enabled', timeout_s: 30, is_default: true, config: { packages: { apt: ['jq'], pip: ['six==1.16.0'], npm: [] }, setup_script: 'echo archive-restore-setup', startup_script: 'echo archive-restore-startup' } } }); expectStatus(created, 200, 'create env fixture'); const id = created.body.id; eq(created.body.is_default, true, 'fixture was default');
  const archived = await req(ENVS + '/' + id + '/archive', ownerCookie, { method: 'POST', body: {} }); expectStatus(archived, 200, 'archive env'); expect(typeof archived.body.archived_at === 'string', 'env archived_at set'); eq(archived.body.is_default, false, 'archived env cannot remain default');
  expectStatus(await req(ENVS + '/' + id, ownerCookie, { method: 'POST', body: { description: 'blocked' } }), 409, 'archived environment is read-only');
  const activeList = await req(ENVS, ownerCookie); expect(!activeList.body.data.some((e: any) => e.id === id), 'archived environment omitted by default');
  const allList = await req(ENVS + '?include_archived=true', ownerCookie); expect(allList.body.data.some((e: any) => e.id === id), 'include_archived exposes archived environment');
  expectStatus(await req(ENVS + '/' + id + '/unarchive', undefined, { method: 'POST', body: {} }), 401, 'anonymous cannot restore environment');
  expectStatus(await req(ENVS + '/' + id + '/unarchive', outsiderCookie, { method: 'POST', body: {} }), 404, 'other workspace cannot restore environment');
  expectStatus(await req(ENVS + '/env_missing_archive/unarchive', ownerCookie, { method: 'POST', body: {} }), 404, 'unknown environment cannot be restored');
  const restored = await req(ENVS + '/' + id + '/unarchive', ownerCookie, { method: 'POST', body: {} }); expectStatus(restored, 200, 'restore environment'); eq(restored.body.archived_at, null, 'environment archived_at cleared'); eq(restored.body.is_default, false, 'restored environment is not implicitly default'); eq(restored.body.name, '可恢复默认环境', 'name preserved'); eq(restored.body.image, 'yangcloud-sandbox:latest', 'image preserved'); eq(restored.body.network, 'enabled', 'network preserved'); eq(restored.body.config.setup_script, 'echo archive-restore-setup', 'setup script preserved'); eq(restored.body.config.startup_script, 'echo archive-restore-startup', 'startup script preserved'); eq(JSON.stringify(restored.body.config.packages), JSON.stringify(created.body.config.packages), 'packages preserved');
  const again = await req(ENVS + '/' + id + '/unarchive', ownerCookie, { method: 'POST', body: {} }); expectStatus(again, 200, 'active environment restore is idempotent'); eq(again.body.updated_at, restored.body.updated_at, 'environment no-op keeps updated_at');
  const edited = await req(ENVS + '/' + id, ownerCookie, { method: 'POST', body: { description: '恢复后可编辑' } }); expectStatus(edited, 200, 'restored environment editable'); eq(edited.body.description, '恢复后可编辑', 'update applies after restore');
});

test('Session restore releases the stopped archived container, keeps durable workspace bytes, resumes on demand, and is idempotent', async () => {
  const s = await createSession('可恢复归档真实沙箱');
  try {
    const hostDir = lifecycle.workspaceDir(s.id); fs.mkdirSync(hostDir, { recursive: true }); fs.writeFileSync(path.join(hostDir, 'durable-proof.txt'), 'ARCHIVE_RESTORE_V417_PRESERVED\n');
    await lifecycle.ensureSandbox(s.id); eq(lifecycle.markSandboxIdle(s.id), true, 'fixture idle timer');
    const first = inspect(s.id); expect(first.exists && first.running, 'fixture container is running'); eq(volumeFile(s.id, 'durable-proof.txt'), 'ARCHIVE_RESTORE_V417_PRESERVED\n', 'named-volume copy exists');
    const archived = await req('/api/v1/cloud/sessions/' + s.id + '/archive', ownerCookie, { method: 'POST', body: {} }); expectStatus(archived, 200, 'archive live sandbox session'); expect(typeof archived.body.archived_at === 'string', 'session archived_at set');
    for (let i = 0; i < 100 && inspect(s.id).running; i++) await sleep(50); expect(!inspect(s.id).running, 'archive stop eventually stops fixture container');
    const restored = await req('/api/v1/cloud/sessions/' + s.id + '/unarchive', ownerCookie, { method: 'POST', body: {} }); expectStatus(restored, 200, 'owner restores archived session'); eq(restored.body.archived_at, null, 'session archived_at cleared'); eq(restored.body.status, 'idle', 'restored session idle'); eq(restored.body.sandbox.state, 'recycled', 'stopped archived container is represented as recycled, not running'); eq(restored.body.sandbox.recycle_count, 1, 'archive release counted as recycle'); eq(restored.body.sandbox.idle_since, null, 'no active idle timer after restore'); eq(restored.body.sandbox.idle_deadline, null, 'no deadline after restore'); expect(typeof restored.body.sandbox.recycled_at === 'string', 'recycled_at present'); expect(!inspect(s.id).exists, 'stopped archived container removed from Docker');
    eq(fs.readFileSync(path.join(hostDir, 'durable-proof.txt'), 'utf8'), 'ARCHIVE_RESTORE_V417_PRESERVED\n', 'canonical host workspace preserved byte-for-byte'); eq(volumeFile(s.id, 'durable-proof.txt'), 'ARCHIVE_RESTORE_V417_PRESERVED\n', 'named volume preserved for revival');
    const recycled = events(s.id, 'session.sandbox_recycled'); eq(recycled.length, 1, 'restore emits one recycle audit event'); const payload = JSON.parse(recycled[0].payload); eq(payload.trigger, 'archive_restore', 'distinct restore trigger'); eq(payload.recycle_count, 1, 'event count matches response'); eq(payload.recycled_at, restored.body.sandbox.recycled_at, 'event timestamp matches response');
    const updated = events(s.id, 'session.updated').map((e: any) => JSON.parse(e.payload)); expect(updated.some((p: any) => p.archived_at === null), 'restore appends archived_at null audit');
    const again = await req('/api/v1/cloud/sessions/' + s.id + '/unarchive', ownerCookie, { method: 'POST', body: {} }); expectStatus(again, 200, 'restoring active session is idempotent'); eq(again.body.updated_at, restored.body.updated_at, 'no-op does not touch session'); eq(again.body.sandbox.recycle_count, 1, 'no-op does not count again'); eq(again.body.sandbox.recycled_at, restored.body.sandbox.recycled_at, 'no-op preserves recycled_at'); eq(events(s.id, 'session.sandbox_recycled').length, 1, 'no duplicate recycle event');
    const revived = await lifecycle.ensureSandbox(s.id); expect(!!revived, 'next use revives sandbox from durable workspace'); const next = inspect(s.id); expect(next.exists && next.running, 'new container running after revive'); expect(next.id !== first.id, 'revival uses a replacement container'); eq(row(s.id).sandbox_state, 'running', 'lifecycle back to running'); eq(Number(row(s.id).sandbox_recycle_count), 1, 'historical recycle count retained'); eq(events(s.id, 'session.sandbox_revived').length, 1, 'revival emits existing sandbox_revived event'); eq(execFileSync('docker', ['exec', lifecycle.sandboxName(s.id), 'cat', '/data/durable-proof.txt'], { encoding: 'utf8' }), 'ARCHIVE_RESTORE_V417_PRESERVED\n', 'revived sandbox reads durable workspace bytes');
  } finally { /* cleanup removes fixture container and tracked volume */ }
});

test('Session restore guards anonymous, foreign, deleted, and non-idle rows; fresh idle no-op stays safe', async () => {
  const s = await createSession('归档恢复边界夹具');
  expectStatus(await req('/api/v1/cloud/sessions/' + s.id + '/unarchive', undefined, { method: 'POST', body: {} }), 401, 'anonymous cannot restore session');
  const foreign = await req('/api/v1/cloud/sessions/' + s.id + '/unarchive', outsiderCookie, { method: 'POST', body: {} }); expectStatus(foreign, 404, 'other workspace cannot restore session'); expect(!foreign.text.includes('归档恢复边界夹具'), 'cross-workspace response does not reveal session data');
  const fresh = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled').id, title: '尚未使用的新会话' } }); expectStatus(fresh, 200, 'create second fixture'); createdSessions.push(fresh.body.id);
  const noop = await req('/api/v1/cloud/sessions/' + fresh.body.id + '/unarchive', ownerCookie, { method: 'POST', body: {} }); expectStatus(noop, 200, 'active fresh session is an idempotent no-op'); eq(noop.body.updated_at, fresh.body.updated_at, 'no audit mutation on active no-op'); eq(noop.body.sandbox.state, 'not_started', 'no sandbox fabricated'); eq(events(fresh.body.id, 'session.sandbox_recycled').length, 0, 'no recycle event on fresh no-op');
  const archived = await req('/api/v1/cloud/sessions/' + s.id + '/archive', ownerCookie, { method: 'POST', body: {} }); expectStatus(archived, 200, 'archive session without sandbox'); eq(archived.body.sandbox.state, 'archived', 'serializer shows archived precedence');
  dataDb.run("UPDATE sessions SET status = 'running' WHERE id = ?", s.id);
  const busy = await req('/api/v1/cloud/sessions/' + s.id + '/unarchive', ownerCookie, { method: 'POST', body: {} }); expectStatus(busy, 409, 'non-idle archived session cannot be restored'); eq(busy.body?.error?.type, 'conflict_error', 'busy restore error type'); expect(String(busy.body?.error?.message).includes('空闲'), 'busy restore explains idle requirement'); expect(!!row(s.id).archived_at, 'failed restore keeps archived mark'); eq(events(s.id, 'session.sandbox_recycled').length, 0, 'failed restore emits no recycle');
  dataDb.run("UPDATE sessions SET status = 'idle' WHERE id = ?", s.id);
  const restored = await req('/api/v1/cloud/sessions/' + s.id + '/unarchive', ownerCookie, { method: 'POST', body: {} }); expectStatus(restored, 200, 'idle archived session restores without Docker'); eq(restored.body.sandbox.state, 'not_started', 'never-started sandbox stays not_started'); eq(Number(row(s.id).sandbox_recycle_count), 0, 'never-started sandbox is not counted as recycled'); eq(events(s.id, 'session.sandbox_recycled').length, 0, 'no recycle event when no sandbox was running');
  dataDb.run('UPDATE sessions SET archived_at = ?, deleted_at = ?, status = ? WHERE id = ?', new Date().toISOString(), new Date().toISOString(), 'terminated', s.id);
  const gone = await req('/api/v1/cloud/sessions/' + s.id + '/unarchive', ownerCookie, { method: 'POST', body: {} }); expectStatus(gone, 404, 'soft-deleted archived session cannot be restored'); expect(!gone.text.includes('归档恢复边界夹具'), 'deleted rejection does not leak title');
  const missing = await req('/api/v1/cloud/sessions/sess_missing_archive/unarchive', ownerCookie, { method: 'POST', body: {} }); expectStatus(missing, 404, 'unknown session cannot be restored');
});

async function main(): Promise<void> {
  console.log('YangCloud reversible archive tests — isolated HTTP + real Docker'); await startServer(); let passed = 0; let failed = 0;
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'archive_owner', password: 'YangCloud-Archive-Owner-2026!', displayName: '归档测试所有者', workspaceName: '可恢复归档工作区' } }); expectStatus(setup, 200, 'owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'archive_owner', password: 'YangCloud-Archive-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'archive_outsider', password: 'YangCloud-Archive-Outsider-2026!', displayName: '另一工作区所有者', workspaceName: '隔离归档工作区' } }); expectStatus(other, 200, 'register outsider'); outsiderCookie = cookieFrom(other, 'outsider');
    const b = await req('/api/console/bootstrap', ownerCookie); expectStatus(b, 200, 'bootstrap'); boot = b.body; expect(boot.agents.length > 0 && boot.environments.length > 0, 'fixture agent and env available');
    for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n' + String(e?.stack || e)); } }
  } finally { await stopServer(); }
  console.log('Reversible archive tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-4000)); process.exitCode = 1; }
}
await main();