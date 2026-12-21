import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// v4.25 workspace file concurrency: isolated HTTP against real host files. No model or Docker call.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
let ownerCookie = ''; let outsiderCookie = ''; let boot: any = null; let dataDir = '';
type R = { status: number; body: any; text: string; headers: Headers; bytes: Buffer };
type SendOpts = { method?: string; cookie?: string; body?: any; origin?: string };
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
async function send(url: string, opts: SendOpts = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (opts.cookie) headers.Cookie = opts.cookie; if (opts.origin) headers.Origin = opts.origin; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + url, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const bytes = Buffer.from(await response.arrayBuffer()); const text = bytes.toString('utf8'); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, body, text, headers: response.headers, bytes };
}
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' envelope'); eq(r.body?.error?.code, code, label + ' code'); }
function expectSessionMissing(r: R, label: string): void { expectStatus(r, 404, label); eq(r.body?.error?.type, 'not_found_error', label + ' type'); eq(r.body?.error?.code, undefined, label + ' hides session existence'); }
function cookieFrom(r: Response, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-workspace-file-concurrency-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-workspace-concurrency-test', DEEPSEEK_API_KEY: 'invalid-workspace-concurrency-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited early (' + serverProc.exitCode + '): ' + serverLog.slice(-2200)); try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} if (i === 199) throw new Error('server not ready'); await sleep(100); }
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); timer.unref(); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}
function sql<T = any>(fn: (db: DatabaseSync) => T): T { const db = new DatabaseSync(path.join(dataDir, 'yangcloud.db')); try { db.exec('PRAGMA busy_timeout = 5000'); return fn(db); } finally { db.close(); } }
async function createSession(title: string): Promise<any> {
  const env = boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled'); expect(!!env, 'environment fixture');
  const r = await send('/api/v1/cloud/sessions', { method: 'POST', cookie: ownerCookie, body: { agent: boot.agents[0].id, environment_id: env.id, title } }); expectStatus(r, 200, 'create session'); return r.body;
}
function workspace(sid: string): string { return path.join(dataDir, 'workspaces', sid); }
function fixture(sid: string, rel: string, bytes: string | Buffer): string { const abs = path.join(workspace(sid), rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, bytes); return abs; }
function download(sid: string, fp: string): Promise<R> { return send('/api/console/files/download?session_id=' + encodeURIComponent(sid) + '&path=' + encodeURIComponent(fp), { cookie: ownerCookie }); }
function eventCount(sid: string): number { return Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM events WHERE session_id = ?').get(sid) as any).n)); }
type WriteOpts = { cookie?: string; create_only?: unknown; expected_revision?: unknown; origin?: string };
function revisionOf(value: string | Buffer): string { return 'sha256:' + createHash('sha256').update(value).digest('hex'); }
function writeFileApi(sid: string, fp: unknown, content: string, opts: WriteOpts = {}): Promise<R> {
  const body: any = { session_id: sid, path: fp, content };
  if ('create_only' in opts) body.create_only = opts.create_only;
  if ('expected_revision' in opts) body.expected_revision = opts.expected_revision;
  return send('/api/console/files/write', { method: 'POST', cookie: opts.cookie === undefined ? ownerCookie : opts.cookie, body, origin: opts.origin });
}
function deleteFileApi(sid: string, fp: unknown, opts: WriteOpts = {}): Promise<R> {
  const body: any = { session_id: sid, path: fp };
  if ('expected_revision' in opts) body.expected_revision = opts.expected_revision;
  return send('/api/console/files/delete', { method: 'POST', cookie: opts.cookie === undefined ? ownerCookie : opts.cookie, body, origin: opts.origin });
}
function readFileApi(sid: string, fp: string, cookie = ownerCookie): Promise<R> {
  return send('/api/console/files/read?session_id=' + encodeURIComponent(sid) + '&path=' + encodeURIComponent(fp), { cookie });
}
const cases: Array<[string, () => Promise<void>]> = []; const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };


test('create-only writes create nested files exclusively and never overwrite an existing path', async () => {
  const s = await createSession('新建独占保护'); const rel = 'guarded/初稿 一.txt'; const first = '第一稿\r\n'; const created = await writeFileApi(s.id, rel, first, { create_only: true });
  expectStatus(created, 200, 'create-only fresh file'); eq(created.body.path, rel, 'normalized new path'); eq(created.body.size, Buffer.byteLength(first), 'UTF-8 byte size'); eq(created.body.revision, revisionOf(first), 'revision covers raw bytes'); eq(created.body.session_id, s.id, 'session echoed');
  const abs = path.join(workspace(s.id), rel); eq(fs.readFileSync(abs, 'utf8'), first, 'exclusive write persisted content'); fs.chmodSync(abs, 0o755); const before = fs.statSync(abs);
  const denied = await writeFileApi(s.id, rel, 'SHOULD-NOT-REPLACE', { create_only: true }); expectCode(denied, 409, 'file_exists', 'existing path rejected by create-only'); expect(denied.body.error.message.includes(rel) && denied.body.error.message.includes('不会覆盖'), 'refusal identifies path and overwrite boundary'); eq(fs.readFileSync(abs, 'utf8'), first, 'existing bytes survive refused create'); eq(fs.statSync(abs).mode & 0o777, 0o755, 'existing executable mode survives'); eq(fs.statSync(abs).mtimeMs, before.mtimeMs, 'existing file is untouched');
  expectCode(await writeFileApi(s.id, 'guarded', 'NOT-A-DIRECTORY', { create_only: true }), 409, 'file_exists', 'existing directory is not replaced'); expect(fs.statSync(path.join(workspace(s.id), 'guarded')).isDirectory(), 'directory survives');
  expectCode(await writeFileApi(s.id, rel + '/child.txt', 'invalid', { create_only: true }), 400, 'invalid_path', 'file parent refused'); expectCode(await writeFileApi(s.id, rel + '/', 'invalid', { create_only: true }), 400, 'invalid_path', 'trailing slash refused'); expectCode(await writeFileApi(s.id, '/data', 'invalid', { create_only: true }), 400, 'invalid_path', 'workspace root refused');
  const legacy = await writeFileApi(s.id, rel, 'legacy-unconditional'); expectStatus(legacy, 200, 'legacy write remains unconditional'); eq(fs.readFileSync(abs, 'utf8'), 'legacy-unconditional', 'legacy API preserves old semantics'); eq(legacy.body.revision, revisionOf('legacy-unconditional'), 'legacy response includes revision');
});

test('guarded saves match the full raw-byte revision, preserve mode, and reject the same stale revision even after a successful save', async () => {
  const s = await createSession('保存版本校验'); const rel = 'draft/审批 记录.txt'; const initial = Buffer.from('第一版\r\n🚀\r\n'); const abs = fixture(s.id, rel, initial); fs.chmodSync(abs, 0o755);
  const view = await readFileApi(s.id, rel); expectStatus(view, 200, 'read revision'); eq(view.body.content, initial.toString('utf8'), 'read keeps original line endings'); eq(view.body.revision, revisionOf(initial), 'read revision hashes the complete bytes'); eq(view.body.size, initial.length, 'byte size');
  const changed = '第二版\n保留 & <mark>\n'; const saved = await writeFileApi(s.id, rel, changed, { expected_revision: view.body.revision }); expectStatus(saved, 200, 'save with current revision'); eq(saved.body.revision, revisionOf(changed), 'save returns new raw-byte revision'); eq(saved.body.size, Buffer.byteLength(changed), 'save returns UTF-8 byte size'); eq(fs.readFileSync(abs, 'utf8'), changed, 'host file updated'); eq(fs.statSync(abs).mode & 0o777, 0o755, 'guarded save keeps executable mode');
  const stale = await writeFileApi(s.id, rel, 'LOST-UPDATE-MUST-NOT-WRITE', { expected_revision: view.body.revision }); expectCode(stale, 409, 'file_revision_conflict', 'old revision cannot overwrite fresh save'); expect(stale.body.error.message.includes('未写入'), 'conflict explains save was not written'); eq(fs.readFileSync(abs, 'utf8'), changed, 'stale save preserves current bytes'); const next = await readFileApi(s.id, rel); eq(next.body.revision, saved.body.revision, 're-read returns saved revision');
  // Truncated preview is not the revision subject: the full file, including bytes beyond the editor preview, is hashed.
  const large = '甲'.repeat(50000) + '-TAIL-4.26'; const largeAbs = fixture(s.id, 'large.txt', large); fs.chmodSync(largeAbs, 0o750); const preview = await readFileApi(s.id, 'large.txt'); expect(preview.body.truncated === true && preview.body.content.length < Buffer.byteLength(large), 'large read is explicitly previewed'); eq(preview.body.revision, revisionOf(large), 'preview revision hashes beyond the preview'); const withoutTail = large.slice(0, -10) + '-TAIL-EDITED'; const updated = await writeFileApi(s.id, 'large.txt', withoutTail, { expected_revision: preview.body.revision }); expectStatus(updated, 200, 'large guarded save'); eq(updated.body.revision, revisionOf(withoutTail), 'new large revision is complete'); eq(fs.statSync(largeAbs).mode & 0o777, 0o750, 'large save retains its mode');
  expectCode(await writeFileApi(s.id, rel, 'x', { expected_revision: 'not-a-revision' }), 400, 'invalid_revision', 'malformed revision rejected'); expectCode(await writeFileApi(s.id, rel, 'x', { expected_revision: null }), 400, 'invalid_revision', 'null revision rejected'); expectCode(await writeFileApi(s.id, rel, 'x', { expected_revision: 42 }), 400, 'invalid_revision', 'numeric revision rejected');
});

test('external change, move, or deletion never gets silently overwritten or removed by stale edit/delete requests', async () => {
  const s = await createSession('外部变更冲突'); const rel = 'shared/合同 条款.txt'; const abs = fixture(s.id, rel, 'v1-original'); const first = await readFileApi(s.id, rel);
  fixture(s.id, rel, 'v2-external'); const staleSave = await writeFileApi(s.id, rel, 'local-draft', { expected_revision: first.body.revision }); expectCode(staleSave, 409, 'file_revision_conflict', 'external edit blocks stale save'); eq(fs.readFileSync(abs, 'utf8'), 'v2-external', 'external bytes survive stale save'); eq((await readFileApi(s.id, rel)).body.revision, revisionOf('v2-external'), 'explicit reload discovers new revision');
  const staleDelete = await deleteFileApi(s.id, rel, { expected_revision: first.body.revision }); expectCode(staleDelete, 409, 'file_revision_conflict', 'external edit blocks stale delete'); expect(staleDelete.body.error.message.includes('未执行'), 'delete conflict explains nothing was removed'); expect(fs.existsSync(abs), 'external file survives stale delete'); eq(fs.readFileSync(abs, 'utf8'), 'v2-external', 'delete conflict changes no bytes');
  const rel2 = 'shared/moved.txt'; const moved = await readFileApi(s.id, rel); expectStatus(moved, 200, 'read before external move'); fs.renameSync(abs, path.join(workspace(s.id), rel2));
  expectCode(await writeFileApi(s.id, rel, 'recreated-from-stale', { expected_revision: moved.body.revision }), 409, 'file_revision_conflict', 'moved source cannot be recreated by stale save'); expectCode(await deleteFileApi(s.id, rel, { expected_revision: moved.body.revision }), 409, 'file_revision_conflict', 'moved source cannot be silently treated as deleted'); expect(!fs.existsSync(abs), 'stale operations do not recreate old path'); eq(fs.readFileSync(path.join(workspace(s.id), rel2), 'utf8'), 'v2-external', 'externally moved file intact');
  const victimAbs = fixture(s.id, 'replace-me.txt', 'original-victim'); const victim = await readFileApi(s.id, 'replace-me.txt'); fs.rmSync(victimAbs); fs.mkdirSync(victimAbs); fixture(s.id, 'replace-me.txt/nested.txt', 'dir-now');
  expectCode(await writeFileApi(s.id, 'replace-me.txt', 'replace-dir', { expected_revision: victim.body.revision }), 409, 'file_revision_conflict', 'external directory replacement blocks stale save'); expect(fs.statSync(victimAbs).isDirectory(), 'directory replacement remains intact'); expectCode(await deleteFileApi(s.id, 'replace-me.txt', { expected_revision: victim.body.revision }), 409, 'file_revision_conflict', 'external directory replacement blocks stale delete'); eq(fs.readFileSync(path.join(victimAbs, 'nested.txt'), 'utf8'), 'dir-now', 'nested replacement contents survive');
  const current = await readFileApi(s.id, rel2); const removed = await deleteFileApi(s.id, rel2, { expected_revision: current.body.revision }); expectStatus(removed, 200, 'delete with current revision'); eq(removed.body.deleted, true, 'delete acknowledged'); expect(!fs.existsSync(path.join(workspace(s.id), rel2)), 'exact revision delete removes host file'); expectCode(await deleteFileApi(s.id, rel2, { expected_revision: current.body.revision }), 409, 'file_revision_conflict', 'already-deleted file is a conflict, not a no-op'); expectCode(await deleteFileApi(s.id, rel2, { expected_revision: 'bad' }), 400, 'invalid_revision', 'delete rejects malformed revision');
});

test('concurrent guarded editors and create-only requests have exactly one winner with no byte corruption', async () => {
  const s = await createSession('并发编辑竞争'); const abs = fixture(s.id, 'race/shared.txt', 'base-4.26'); const rev = revisionOf('base-4.26'); const results = await Promise.all([writeFileApi(s.id, 'race/shared.txt', 'draft-A', { expected_revision: rev }), writeFileApi(s.id, 'race/shared.txt', 'draft-B-longer', { expected_revision: rev })]); eq(results.map(r => r.status).sort((a, b) => a - b).join(','), '200,409', 'one optimistic save wins'); const winner = results.find(r => r.status === 200)!; const loser = results.find(r => r.status === 409)!; expectCode(loser, 409, 'file_revision_conflict', 'losing save must report conflict'); const expectedBytes = winner === results[0] ? 'draft-A' : 'draft-B-longer'; eq(fs.readFileSync(abs, 'utf8'), expectedBytes, 'host holds exactly the winning draft'); eq(winner.body.revision, revisionOf(expectedBytes), 'winner reports its complete revision');
  expectStatus(await writeFileApi(s.id, 'race/shared.txt', 'explicit-latest', { expected_revision: winner.body.revision }), 200, 'reload plus explicit save can advance revision'); eq(fs.readFileSync(abs, 'utf8'), 'explicit-latest', 'fresh revision permitted after conflict');
  const freshRel = 'race/新文件.txt'; const freshAbs = path.join(workspace(s.id), freshRel); const racers = await Promise.all([writeFileApi(s.id, freshRel, 'NEW-A', { create_only: true }), writeFileApi(s.id, freshRel, 'NEW-B-LONGER', { create_only: true })]); eq(racers.map(r => r.status).sort((a, b) => a - b).join(','), '200,409', 'one exclusive creator wins'); expectCode(racers.find(r => r.status === 409)!, 409, 'file_exists', 'concurrent duplicate creator rejected'); const freshExpected = racers[0].status === 200 ? 'NEW-A' : 'NEW-B-LONGER'; eq(fs.readFileSync(freshAbs, 'utf8'), freshExpected, 'new file exactly matches creator response'); eq(racers.find(r => r.status === 200)!.body.revision, revisionOf(freshExpected), 'creator receives matching revision');
});

test('guard authorization and path boundaries are enforced before any write or delete', async () => {
  const s = await createSession('并发保护访问边界'); const rel = 'private/guard.txt'; const abs = fixture(s.id, rel, 'GUARD-SENTINEL'); const rev = revisionOf('GUARD-SENTINEL'); const outerDir = path.join(tempRoot, 'outside-guard'); fs.mkdirSync(outerDir, { recursive: true }); const outer = path.join(outerDir, 'sentinel.txt'); fs.writeFileSync(outer, 'OUTSIDE-GUARD');
  const wrong: WriteOpts = {}; const body = { session_id: s.id, path: rel, content: 'BAD', expected_revision: rev };
  let r = await send('/api/console/files/write', { method: 'POST', body }); expectStatus(r, 401, 'anonymous guarded write'); eq(r.body?.error?.type, 'authentication_error', 'anonymous error type'); r = await send('/api/console/files/write', { method: 'POST', cookie: outsiderCookie, body }); expectSessionMissing(r, 'foreign guarded write'); expect(!r.text.includes('GUARD-SENTINEL') && !r.text.includes(s.id), 'foreign response leaks no file or session'); r = await send('/api/console/files/delete', { method: 'POST', cookie: outsiderCookie, body: { session_id: s.id, path: rel, expected_revision: rev } }); expectSessionMissing(r, 'foreign guarded delete'); expectCode(await writeFileApi(s.id, rel, 'BAD', { expected_revision: rev, origin: 'https://evil.example' }), 403, 'cross_origin_forbidden', 'cross-origin guarded write'); expectCode(await deleteFileApi(s.id, rel, { expected_revision: rev, origin: 'https://evil.example' }), 403, 'cross_origin_forbidden', 'cross-origin guarded delete'); eq(fs.readFileSync(abs, 'utf8'), 'GUARD-SENTINEL', 'unauthorized or cross-origin attempts leave bytes intact');
  expectCode(await writeFileApi(s.id, '../outside-guard/sentinel.txt', 'BAD', { create_only: true }), 400, 'path_outside_workspace', 'create-only traversal refused'); expectCode(await writeFileApi(s.id, '../outside-guard/sentinel.txt', 'BAD', { expected_revision: rev }), 400, 'path_outside_workspace', 'guarded write traversal refused'); expectCode(await deleteFileApi(s.id, '../outside-guard/sentinel.txt', { expected_revision: rev }), 400, 'path_outside_workspace', 'guarded delete traversal refused'); eq(fs.readFileSync(outer, 'utf8'), 'OUTSIDE-GUARD', 'outside sentinel unchanged');
  const link = path.join(workspace(s.id), 'link-out.txt'); fs.symlinkSync(outer, link); expectCode(await writeFileApi(s.id, 'link-out.txt', 'BAD', { create_only: true }), 400, 'path_contains_symlink', 'create-only cannot follow symlink'); expectCode(await writeFileApi(s.id, 'link-out.txt', 'BAD', { expected_revision: rev }), 400, 'path_contains_symlink', 'guarded save cannot follow symlink'); expectCode(await deleteFileApi(s.id, 'link-out.txt', { expected_revision: rev }), 400, 'path_contains_symlink', 'guarded delete cannot follow symlink'); eq(fs.readFileSync(outer, 'utf8'), 'OUTSIDE-GUARD', 'symlink target unchanged'); expect(fs.lstatSync(link).isSymbolicLink(), 'symlink itself not removed');
  // No guard means the legacy recursive delete is still available to older API clients.
  fixture(s.id, 'legacy-dir/nested.txt', 'legacy'); expectStatus(await deleteFileApi(s.id, 'legacy-dir'), 200, 'legacy recursive delete preserved'); expect(!fs.existsSync(path.join(workspace(s.id), 'legacy-dir')), 'legacy directory removed');
  expectCode(await writeFileApi(s.id, rel, 'x', { create_only: true, expected_revision: rev }), 400, 'invalid_write_options', 'both guards cannot be combined'); expectCode(await writeFileApi(s.id, rel, 'x', { create_only: 'yes' }), 400, 'invalid_create_only', 'create-only must be a boolean'); expectCode(await writeFileApi(s.id, 123, 'x', { create_only: true }), 400, 'invalid_path', 'path type validated'); eq(fs.readFileSync(abs, 'utf8'), 'GUARD-SENTINEL', 'invalid options never touch owner file');
});

async function main(): Promise<void> {
  console.log('YangCloud workspace file concurrency tests — isolated HTTP + real host files'); await startServer(); let passed = 0; let failed = 0;
  try {
    const setup = await fetch(BASE + '/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'guard_owner', password: 'YangCloud-Guard-Owner-2026!', displayName: '并发测试所有者', workspaceName: '并发测试工作区' }) }); expect(setup.ok, 'owner setup status'); cookieFrom(setup, 'owner');
    const login = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'guard_owner', password: 'YangCloud-Guard-Owner-2026!' }) }); expect(login.ok, 'owner login status'); ownerCookie = cookieFrom(login, 'owner');
    const other = await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'guard_outsider', password: 'YangCloud-Guard-Outsider-2026!', displayName: '另一并发工作区', workspaceName: '隔离并发测试工作区' }) }); expect(other.ok, 'outsider register status'); outsiderCookie = cookieFrom(other, 'outsider');
    boot = (await send('/api/console/bootstrap', { cookie: ownerCookie })).body; expect(Array.isArray(boot.models) && Array.isArray(boot.environments) && Array.isArray(boot.agents), 'bootstrap fixture available');
    for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n' + String(e?.stack || e)); } }
  } finally { await stopServer(); }
  console.log('Workspace file concurrency tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-4000)); process.exitCode = 1; }
}
await main();