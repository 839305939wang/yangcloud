import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';

// v4.25 workspace moves: isolated HTTP against real host files. No model or Docker call.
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
function move(sid: string, from: unknown, to: unknown, opts: { cookie?: string; overwrite?: unknown; origin?: string } = {}): Promise<R> {
  const body: any = { session_id: sid, from, to };
  if ('overwrite' in opts) body.overwrite = opts.overwrite;
  return send('/api/console/files/move', { method: 'POST', cookie: opts.cookie === undefined ? ownerCookie : opts.cookie, body, origin: opts.origin });
}
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' envelope'); eq(r.body?.error?.code, code, label + ' code'); }
function expectSessionMissing(r: R, label: string): void { expectStatus(r, 404, label); eq(r.body?.error?.type, 'not_found_error', label + ' type'); eq(r.body?.error?.code, undefined, label + ' hides session existence'); }
function cookieFrom(r: Response, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-workspace-move-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-workspace-move-test', DEEPSEEK_API_KEY: 'invalid-workspace-move-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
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
const cases: Array<[string, () => Promise<void>]> = []; const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };

test('nested Unicode rename/move preserves every byte, executable mode, zero-byte files, and records no fake session activity', async () => {
  const s = await createSession('移动与重命名 · 原字节'); const beforeSession = await send('/api/v1/cloud/sessions/' + s.id, { cookie: ownerCookie }); const beforeEvents = eventCount(s.id);
  const from = 'reports/季度 草稿.txt'; const to = 'archive/2026/季度 草稿 (终版).txt'; const bytes = Buffer.concat([Buffer.from('源文件第一行\r\n<tag>&'), Buffer.from([0, 1, 2, 255]), Buffer.from('\nEND\r\n')]);
  const sourceAbs = fixture(s.id, from, bytes); fs.chmodSync(sourceAbs, 0o755);
  const moved = await move(s.id, from, to); expectStatus(moved, 200, 'nested move'); eq(moved.body.from, from, 'normalized source'); eq(moved.body.to, to, 'normalized destination'); eq(moved.body.size, bytes.length, 'exact byte size returned'); eq(moved.body.overwritten, false, 'new destination is not marked overwritten'); eq(moved.body.session_id, s.id, 'session id echoed');
  expect(!fs.existsSync(sourceAbs), 'old name is removed'); const targetAbs = path.join(workspace(s.id), to); expect(fs.existsSync(targetAbs), 'nested destination parents created'); expect(fs.readFileSync(targetAbs).equals(bytes), 'all bytes are unchanged'); eq(fs.statSync(targetAbs).mode & 0o777, 0o755, 'source executable mode survives the move');
  const received = await download(s.id, to); expectStatus(received, 200, 'download moved file'); expect(received.bytes.equals(bytes), 'download returns original bytes');
  const list = await send('/api/console/files?session_id=' + encodeURIComponent(s.id) + '&page_size=100', { cookie: ownerCookie }); expectStatus(list, 200, 'list after move'); const listed = list.body.data.map((f: any) => f.path); expect(listed.includes(to), 'destination is listed'); expect(!listed.includes(from), 'source is no longer listed');
  fixture(s.id, 'scratch/windows.txt', 'WIN-SEPARATOR'); const normalized = await move(s.id, '/workspace/scratch/windows.txt', '/data/notes/./q1/../2026/windows.txt'); expectStatus(normalized, 200, 'normalized absolute workspace paths'); eq(normalized.body.from, 'scratch/windows.txt', 'source alias normalized'); eq(normalized.body.to, 'notes/2026/windows.txt', 'destination normalized'); eq(fs.readFileSync(path.join(workspace(s.id), 'notes/2026/windows.txt'), 'utf8'), 'WIN-SEPARATOR', 'normalized destination contents');
  fixture(s.id, 'empty/zero.txt', Buffer.alloc(0)); const zero = await move(s.id, 'empty/zero.txt', 'empty/moved-zero.txt'); expectStatus(zero, 200, 'zero-byte move'); eq(zero.body.size, 0, 'zero size'); eq(fs.statSync(path.join(workspace(s.id), 'empty/moved-zero.txt')).size, 0, 'zero-byte destination exists');
  eq(eventCount(s.id), beforeEvents, 'moves append no events'); eq((await send('/api/v1/cloud/sessions/' + s.id, { cookie: ownerCookie })).body.updated_at, beforeSession.body.updated_at, 'move does not fake session activity');
});

test('existing files require explicit boolean overwrite; replacement is atomic, directories cannot be replaced, and invalid paths fail cleanly', async () => {
  const s = await createSession('移动冲突与覆盖'); const from = 'src/plan.md'; const to = 'dest/plan.md'; const sourceAbs = fixture(s.id, from, 'NEW-SOURCE-CONTENT-4.25'); fs.chmodSync(sourceAbs, 0o755); const destAbs = fixture(s.id, to, 'OLD-DESTINATION-DATA'); fs.chmodSync(destAbs, 0o644); const beforeDest = fs.statSync(destAbs); const beforeSource = fs.statSync(sourceAbs);
  const denied = await move(s.id, from, to); expectCode(denied, 409, 'file_exists', 'collision requires confirmation'); expect(denied.body.error.message.includes(to), 'collision names destination'); expect(denied.body.error.message.includes('覆盖'), 'collision explains replacement');
  eq(fs.readFileSync(sourceAbs, 'utf8'), 'NEW-SOURCE-CONTENT-4.25', 'refused move keeps source'); eq(fs.readFileSync(destAbs, 'utf8'), 'OLD-DESTINATION-DATA', 'refused move keeps destination'); eq(fs.statSync(destAbs).mtimeMs, beforeDest.mtimeMs, 'refused move does not touch destination'); eq(fs.statSync(sourceAbs).ino, beforeSource.ino, 'refused move does not replace source inode');
  const explicitFalse = await move(s.id, from, to, { overwrite: false }); expectCode(explicitFalse, 409, 'file_exists', 'explicit false still collides'); expectCode(await move(s.id, from, to, { overwrite: 'true' }), 400, 'invalid_overwrite', 'string overwrite rejected'); eq(fs.readFileSync(sourceAbs, 'utf8'), 'NEW-SOURCE-CONTENT-4.25', 'invalid overwrite leaves source'); eq(fs.readFileSync(destAbs, 'utf8'), 'OLD-DESTINATION-DATA', 'invalid overwrite leaves destination');
  const replaced = await move(s.id, from, to, { overwrite: true }); expectStatus(replaced, 200, 'confirmed overwrite'); eq(replaced.body.overwritten, true, 'reports replaced destination'); eq(replaced.body.size, Buffer.byteLength('NEW-SOURCE-CONTENT-4.25'), 'reports moved size'); expect(!fs.existsSync(sourceAbs), 'confirmed move removes old name'); eq(fs.readFileSync(destAbs, 'utf8'), 'NEW-SOURCE-CONTENT-4.25', 'destination receives source bytes'); eq(fs.statSync(destAbs).mode & 0o777, 0o755, 'destination receives source executable mode'); eq(fs.statSync(destAbs).ino, beforeSource.ino, 'rename kept the source inode rather than copying or editing in place');
  const fresh = await move(s.id, to, 'moved/fresh.md', { overwrite: true }); expectStatus(fresh, 200, 'overwrite allowed when absent'); eq(fresh.body.overwritten, false, 'absent destination is not marked overwritten'); eq(fs.readFileSync(path.join(workspace(s.id), 'moved/fresh.md'), 'utf8'), 'NEW-SOURCE-CONTENT-4.25', 'fresh destination contents');
  fixture(s.id, 'keep.txt', 'KEEP-SOURCE'); fs.mkdirSync(path.join(workspace(s.id), 'occupied-dir'), { recursive: true }); fixture(s.id, 'occupied-dir/inside.txt', 'KEEP-DIR-CHILD');
  expectCode(await move(s.id, 'keep.txt', 'occupied-dir', { overwrite: true }), 409, 'destination_not_file', 'directory cannot be replaced'); expectCode(await move(s.id, 'keep.txt', 'occupied-dir', { overwrite: false }), 409, 'destination_not_file', 'directory collision cannot be silently overwritten'); eq(fs.readFileSync(path.join(workspace(s.id), 'keep.txt'), 'utf8'), 'KEEP-SOURCE', 'source intact after directory refusal'); eq(fs.readFileSync(path.join(workspace(s.id), 'occupied-dir/inside.txt'), 'utf8'), 'KEEP-DIR-CHILD', 'directory contents intact');
  expectCode(await move(s.id, 'keep.txt', 'keep.txt/child.txt'), 400, 'invalid_path', 'file ancestor is not a directory'); expectCode(await move(s.id, 'keep.txt', 'folder/'), 400, 'invalid_path', 'destination ending in slash refused'); expectCode(await move(s.id, 'keep.txt', '/data'), 400, 'invalid_path', 'workspace root not a destination'); eq(fs.readFileSync(path.join(workspace(s.id), 'keep.txt'), 'utf8'), 'KEEP-SOURCE', 'source survives invalid destinations'); expect(!fs.existsSync(path.join(workspace(s.id), 'folder')), 'refused slash target created nothing');
  expectCode(await move(s.id, 'no-such-file.txt', 'nowhere.txt'), 404, 'file_not_found', 'missing source is reported'); expectCode(await move(s.id, '.', 'root-moved'), 400, 'not_a_file', 'workspace root cannot move'); expectCode(await move(s.id, 'occupied-dir', 'renamed-dir'), 400, 'not_a_file', 'directory source is not supported'); expect(fs.existsSync(path.join(workspace(s.id), 'occupied-dir/inside.txt')), 'directory source remains intact'); expect(!fs.existsSync(path.join(workspace(s.id), 'renamed-dir')), 'directory was not moved');
});

test('anonymous, foreign, cross-origin and malformed requests are rejected; traversal, symlinks and identity cases never alter files', async () => {
  const s = await createSession('移动访问边界'); const srcRel = 'private/secret.txt'; const secret = 'OWNER_MOVE_SENTINEL_7H'; const srcAbs = fixture(s.id, srcRel, secret);
  const sibling = path.join(dataDir, 'workspaces', 'outside-move-sentinel.txt'); fs.writeFileSync(sibling, 'SIBLING_SENTINEL'); const outer = path.join(tempRoot, 'outside-move-sentinel.txt'); fs.writeFileSync(outer, 'OUTER_SENTINEL');
  const anon = await move(s.id, srcRel, 'public-out.txt', { cookie: '' }); expectStatus(anon, 401, 'anonymous move'); eq(anon.body?.error?.type, 'authentication_error', 'anonymous error type'); expect(!anon.text.includes(secret) && !anon.text.includes(s.id), 'anonymous error leaks nothing');
  const foreign = await move(s.id, srcRel, 'public-out.txt', { cookie: outsiderCookie }); expectSessionMissing(foreign, 'foreign tenant move'); expect(!foreign.text.includes(secret) && !foreign.text.includes(s.id), 'foreign error leaks nothing'); expectSessionMissing(await move('sess_missing', srcRel, 'public-out.txt'), 'unknown session');
  expectCode(await move(s.id, srcRel, 'public-out.txt', { origin: 'https://evil.example' }), 403, 'cross_origin_forbidden', 'cross-origin move blocked');
  for (const escape of ['../outside-move-sentinel.txt', '../../../outside-move-sentinel.txt', '/etc/passwd', '/data/../outside-move-sentinel.txt']) { const outbound = await move(s.id, srcRel, escape); expectCode(outbound, 400, 'path_outside_workspace', 'destination escape refused: ' + escape); const inbound = await move(s.id, escape, 'stolen.txt'); expectCode(inbound, 400, 'path_outside_workspace', 'source escape refused: ' + escape); }
  eq(fs.readFileSync(srcAbs, 'utf8'), secret, 'owner source untouched after escapes'); eq(fs.readFileSync(sibling, 'utf8'), 'SIBLING_SENTINEL', 'sibling sentinel untouched'); eq(fs.readFileSync(outer, 'utf8'), 'OUTER_SENTINEL', 'outside sentinel untouched'); expect(!fs.existsSync(path.join(workspace(s.id), 'stolen.txt')) && !fs.existsSync(path.join(workspace(s.id), 'public-out.txt')), 'no escape left files in workspace');
  const link = path.join(workspace(s.id), 'link-to-outside.txt'); fs.symlinkSync(sibling, link); expectCode(await move(s.id, 'link-to-outside.txt', 'stolen.txt'), 400, 'path_contains_symlink', 'symlink source refused'); expectCode(await move(s.id, srcRel, 'link-to-outside.txt', { overwrite: true }), 400, 'path_contains_symlink', 'symlink destination refused even with overwrite'); eq(fs.readFileSync(sibling, 'utf8'), 'SIBLING_SENTINEL', 'symlink target untouched'); expect(fs.lstatSync(link).isSymbolicLink(), 'symlink still in place'); eq(fs.readFileSync(srcAbs, 'utf8'), secret, 'source still present after symlink probes');
  expectCode(await move(s.id, srcRel, srcRel), 400, 'same_path', 'identical path is refused'); expectCode(await move(s.id, srcRel, '/data/private/secret.txt'), 400, 'same_path', 'alias of identical path is refused'); eq(fs.readFileSync(srcAbs, 'utf8'), secret, 'same-path refusal does not rewrite bytes');
  expectCode(await move(s.id, srcRel + '\u0000.txt', 'target.txt'), 400, 'invalid_path', 'NUL source refused'); expectCode(await move(s.id, srcRel, 'target\u0000.txt'), 400, 'invalid_path', 'NUL destination refused');
  const wrongTypes = await send('/api/console/files/move', { method: 'POST', cookie: ownerCookie, body: { session_id: s.id, from: 12, to: 'target.txt' } }); expectStatus(wrongTypes, 400, 'non-string path'); eq(wrongTypes.body?.error?.type, 'invalid_request_error', 'type validation envelope');
  const missingFields = await send('/api/console/files/move', { method: 'POST', cookie: ownerCookie, body: { session_id: s.id, from: srcRel } }); expectStatus(missingFields, 400, 'missing destination'); eq(missingFields.body?.error?.type, 'invalid_request_error', 'missing fields use plain validation'); eq(missingFields.body?.error?.code, undefined, 'missing fields have no misleading domain code');
  eq(fs.readFileSync(srcAbs, 'utf8'), secret, 'owner file survived every malformed or unauthorized request');
});

test('concurrent moves to the same absent name have exactly one winner and never overwrite each other', async () => {
  const s = await createSession('移动竞争'); const aBytes = Buffer.from('WINNER-A-4.25'); const bBytes = Buffer.from('WINNER-B-LONGER-4.25'); const a = fixture(s.id, 'race/a.txt', aBytes); const b = fixture(s.id, 'race/b.txt', bBytes); const target = 'race/one-winner.txt';
  const results = await Promise.all([move(s.id, 'race/a.txt', target), move(s.id, 'race/b.txt', target)]); const statuses = results.map(r => r.status).sort(); eq(statuses.join(','), '200,409', 'exactly one concurrent no-clobber mover wins'); const winner = results.find(r => r.status === 200)!; const loser = results.find(r => r.status === 409)!; expectCode(loser, 409, 'file_exists', 'loser must request an explicit overwrite'); expect(winner.body.from === 'race/a.txt' || winner.body.from === 'race/b.txt', 'winner reports the source it actually moved'); eq(winner.body.to, target, 'winner reports destination');
  const destAbs = path.join(workspace(s.id), target); expect(fs.existsSync(destAbs), 'winner destination exists'); const expectedWinner = winner.body.from === 'race/a.txt' ? aBytes : bBytes; expect(fs.readFileSync(destAbs).equals(expectedWinner), 'destination bytes belong only to the winner');
  const winningSource = winner.body.from === 'race/a.txt' ? a : b; const losingSource = winner.body.from === 'race/a.txt' ? b : a; expect(!fs.existsSync(winningSource), 'winning source name was removed'); expect(fs.existsSync(losingSource), 'losing source remains in place'); eq(fs.readFileSync(losingSource, 'utf8'), winner.body.from === 'race/a.txt' ? 'WINNER-B-LONGER-4.25' : 'WINNER-A-4.25', 'losing bytes are unchanged'); eq(fs.readFileSync(destAbs, 'utf8'), winner.body.from === 'race/a.txt' ? 'WINNER-A-4.25' : 'WINNER-B-LONGER-4.25', 'winner bytes are complete');
});

async function main(): Promise<void> {
  console.log('YangCloud workspace move tests — isolated HTTP + real host files'); await startServer(); let passed = 0; let failed = 0;
  try {
    const setup = await fetch(BASE + '/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'move_owner', password: 'YangCloud-Move-Owner-2026!', displayName: '移动测试所有者', workspaceName: '移动测试工作区' }) }); expect(setup.ok, 'owner setup status'); ownerCookie = cookieFrom(setup, 'owner');
    const login = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'move_owner', password: 'YangCloud-Move-Owner-2026!' }) }); expect(login.ok, 'owner login status'); ownerCookie = cookieFrom(login, 'owner');
    const other = await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'move_outsider', password: 'YangCloud-Move-Outsider-2026!', displayName: '另一移动工作区', workspaceName: '隔离移动测试工作区' }) }); expect(other.ok, 'outsider register status'); outsiderCookie = cookieFrom(other, 'outsider');
    boot = (await send('/api/console/bootstrap', { cookie: ownerCookie })).body; expect(Array.isArray(boot.models) && Array.isArray(boot.environments) && Array.isArray(boot.agents), 'bootstrap fixture available');
    for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n' + String(e?.stack || e)); } }
  } finally { await stopServer(); }
  console.log('Workspace move tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-4000)); process.exitCode = 1; }
}
await main();
