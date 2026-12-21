import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { WORKSPACE_UPLOAD_MAX_BYTES, isWorkspaceUploadWithinLimit } from '../server/src/workspace-upload.ts';
import { WORKSPACE_DOWNLOAD_MAX_BYTES } from '../server/src/workspace-download.ts';

// v4.24 workspace uploads: isolated HTTP, real host files, no model or Docker call.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
let ownerCookie = ''; let outsiderCookie = ''; let boot: any = null; let dataDir = '';
type R = { status: number; body: any; text: string; headers: Headers; bytes: Buffer };
type SendOpts = { method?: string; cookie?: string; body?: any; headers?: Record<string, string>; raw?: Uint8Array; stream?: ReadableStream; origin?: string };
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
async function send(url: string, opts: SendOpts = {}): Promise<R> {
  const headers: Record<string, string> = { ...(opts.headers || {}) }; if (opts.cookie) headers.Cookie = opts.cookie; if (opts.origin) headers.Origin = opts.origin;
  const init: any = { method: opts.method || 'GET', headers }; if (opts.body !== undefined) { headers['content-type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
  if (opts.raw !== undefined || opts.stream) { init.body = opts.stream || opts.raw; init.duplex = 'half'; }
  const response = await fetch(BASE + url, init); const bytes = Buffer.from(await response.arrayBuffer()); const text = bytes.toString('utf8'); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, text, body, headers: response.headers, bytes };
}
function upload(sid: string, fp: string, bytes: Uint8Array | undefined, opts: { cookie?: string; overwrite?: string; contentType?: string | null; origin?: string; stream?: ReadableStream } = {}): Promise<R> {
  const query = overrides(sid, fp, opts.overwrite); const headers: Record<string, string> = {};
  if (opts.contentType !== null) headers['content-type'] = opts.contentType ?? 'application/octet-stream';
  return send('/api/console/files/upload' + query, { method: 'PUT', cookie: opts.cookie === undefined ? ownerCookie : opts.cookie, raw: opts.stream ? undefined : (bytes || Buffer.alloc(0)), stream: opts.stream, headers, origin: opts.origin });
}
function overrides(sid: string, fp: string, overwrite?: string): string { return '?session_id=' + encodeURIComponent(sid) + '&path=' + encodeURIComponent(fp) + (overwrite === undefined ? '' : '&overwrite=' + encodeURIComponent(overwrite)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectCode(r: R, expectedStatus: number, code: string, label: string): void { expectStatus(r, expectedStatus, label); eq(r.body?.type, 'error', label + ' envelope'); eq(r.body?.error?.code, code, label + ' code'); }
function expectMissing(r: R, label: string): void { expectStatus(r, 404, label); eq(r.body?.error?.type, 'not_found_error', label + ' type'); eq(r.body?.error?.code, undefined, label + ' hides unknown/foreign/deleted session'); }
function cookieFrom(r: Response, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-workspace-upload-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-workspace-upload-test', DEEPSEEK_API_KEY: 'invalid-workspace-upload-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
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
function tempLeftovers(dir: string): string[] { return fs.readdirSync(dir).filter(n => n.startsWith('.yangcloud-upload-')); }
const cases: Array<[string, () => Promise<void>]> = []; const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };

test('limits share the exact byte bound and reject invalid integer sizes', async () => {
  eq(WORKSPACE_UPLOAD_MAX_BYTES, 32 * 1024 * 1024, 'upload limit is 32 MiB'); eq(WORKSPACE_UPLOAD_MAX_BYTES, WORKSPACE_DOWNLOAD_MAX_BYTES, 'upload and download limits agree');
  for (const n of [0, 1, WORKSPACE_UPLOAD_MAX_BYTES]) expect(isWorkspaceUploadWithinLimit(n), 'allowed size ' + n);
  for (const n of [-1, 1.5, WORKSPACE_UPLOAD_MAX_BYTES + 1, Number.NaN, Number.POSITIVE_INFINITY]) expect(!isWorkspaceUploadWithinLimit(n), 'refused size ' + n);
});

test('binary, zero-byte and exact maximum uploads persist and round-trip; Unicode nested directories work without events', async () => {
  const s = await createSession('上传工作区 · 原始字节'); const beforeSession = await send('/api/v1/cloud/sessions/' + s.id, { cookie: ownerCookie });
  const beforeEvents = Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM events WHERE session_id = ?').get(s.id) as any).n));
  const bin = Buffer.alloc(256); for (let i = 0; i < 256; i++) bin[i] = i; bin.write('NUL-before-and-after\0\0\r\n', 257 - 24, 'binary');
  const binaryName = 'assets/图 <证据> 原始.bin'; const r = await upload(s.id, binaryName, bin); expectStatus(r, 200, 'binary upload'); eq(r.body.path, binaryName, 'Unicode relative path returned'); eq(r.body.size, bin.length, 'size returned'); eq(r.body.overwritten, false, 'new file not overwritten'); eq(r.body.session_id, s.id, 'session id echoed');
  const absBin = path.join(workspace(s.id), binaryName); expect(fs.readFileSync(absBin).equals(bin), 'all 256 byte values, NULs and CRLF survive upload'); eq(fs.readFileSync(absBin).length, bin.length, 'host byte count');
  const back = await send('/api/console/files/download' + '?session_id=' + encodeURIComponent(s.id) + '&path=' + encodeURIComponent(binaryName), { cookie: ownerCookie }); expectStatus(back, 200, 'download round-trip'); expect(back.bytes.equals(bin), 'download returns identical bytes');
  const zero = await upload(s.id, 'empty/零字节.txt', Buffer.alloc(0)); expectStatus(zero, 200, 'zero byte upload'); eq(zero.body.size, 0, 'zero size response'); eq(zero.body.overwritten, false, 'zero file newly created'); eq(fs.statSync(path.join(workspace(s.id), 'empty/零字节.txt')).size, 0, 'zero-byte file exists');
  const max = Buffer.alloc(WORKSPACE_UPLOAD_MAX_BYTES, 0x5a); max[0] = 0; max[max.length - 1] = 255; const exact = await upload(s.id, 'limit/max.bin', max); expectStatus(exact, 200, 'exact limit upload'); eq(exact.body.size, WORKSPACE_UPLOAD_MAX_BYTES, 'exact limit response size'); expect(fs.readFileSync(path.join(workspace(s.id), 'limit/max.bin')).equals(max), 'exact maximum bytes persisted');
  const list = await send('/api/console/files?session_id=' + encodeURIComponent(s.id) + '&page_size=100', { cookie: ownerCookie }); expectStatus(list, 200, 'files list'); const listed = list.body.data.map((f: any) => f.path); for (const p of [binaryName, 'empty/零字节.txt', 'limit/max.bin']) expect(listed.includes(p), 'upload listed: ' + p); expect(!listed.some((p: string) => p.includes('.yangcloud-upload-')), 'temporary files never listed');
  expect(tempLeftovers(path.join(workspace(s.id), 'assets')).length === 0 && tempLeftovers(path.join(workspace(s.id), 'limit')).length === 0, 'no temporary files remain');
  eq(Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM events WHERE session_id = ?').get(s.id) as any).n)), beforeEvents, 'uploads append no events'); eq((await send('/api/v1/cloud/sessions/' + s.id, { cookie: ownerCookie })).body.updated_at, beforeSession.body.updated_at, 'upload does not fake a session activity timestamp');
});

test('existing targets require explicit overwrite; replacement is complete and preserves executable bits; concurrent new-file uploads have one winner', async () => {
  const s = await createSession('上传冲突与覆盖'); const rel = 'scripts/deploy.sh'; const abs = fixture(s.id, rel, 'ORIGINAL-UPLOAD-SENTINEL\n'); fs.chmodSync(abs, 0o755); const before = fs.statSync(abs); const next = Buffer.from('#!/bin/sh\r\nprintf \'overwritten\\n\'\r\n');
  const denied = await upload(s.id, rel, next); expectCode(denied, 409, 'file_exists', 'existing file needs confirmation'); expect(denied.body.error.message.includes(rel), 'conflict names the target'); const explicitFalse = await upload(s.id, rel, next, { overwrite: 'false' }); expectCode(explicitFalse, 409, 'file_exists', 'explicit false still conflicts');
  const still = fs.statSync(abs); eq(fs.readFileSync(abs, 'utf8'), 'ORIGINAL-UPLOAD-SENTINEL\n', 'refused overwrite preserves bytes'); eq(still.mode & 0o777, 0o755, 'refused overwrite preserves mode'); eq(still.mtimeMs, before.mtimeMs, 'refused overwrite does not touch file');
  const saved = await upload(s.id, rel, next, { overwrite: 'true' }); expectStatus(saved, 200, 'confirmed overwrite'); eq(saved.body.overwritten, true, 'overwritten flag'); eq(saved.body.size, next.length, 'overwrite size'); expect(fs.readFileSync(abs).equals(next), 'overwrite replaces every byte'); eq(fs.statSync(abs).mode & 0o777, 0o755, 'executable bit survives replacement'); eq(tempLeftovers(path.dirname(abs)).length, 0, 'overwrite cleans temporary file');
  const concurrentRel = 'race/one-winner.txt'; const first = Buffer.from('CONCURRENT_FIRST'); const second = Buffer.from('CONCURRENT_SECOND_LONGER'); const results = await Promise.all([upload(s.id, concurrentRel, first), upload(s.id, concurrentRel, second)]); const statuses = results.map(r => r.status).sort(); eq(statuses.join(','), '200,409', 'exactly one concurrent creator wins'); const winner = results.find(r => r.status === 200)!; const loser = results.find(r => r.status === 409)!; expectCode(loser, 409, 'file_exists', 'race loser must confirm overwrite'); const written = fs.readFileSync(path.join(workspace(s.id), concurrentRel)); expect(written.equals(winner.body.size === first.length ? first : second), 'stored bytes belong to winning upload only');
});

test('oversized and malformed uploads fail with structured errors and leave no files behind', async () => {
  const s = await createSession('上传校验'); const tooLarge = Buffer.alloc(WORKSPACE_UPLOAD_MAX_BYTES + 1); const declared = await upload(s.id, 'too-large/declared.bin', tooLarge); expectCode(declared, 413, 'file_too_large', 'declared oversize refused'); expect(!fs.existsSync(path.join(workspace(s.id), 'too-large/declared.bin')), 'oversize writes no file'); expect(String(declared.headers.get('content-type')).startsWith('application/json'), 'oversize error is JSON not a partial file');
  const chunks = (function* () { for (let i = 0; i < 33; i++) yield Buffer.alloc(1024 * 1024); })(); const streamed = await upload(s.id, 'too-large/streamed.bin', undefined, { stream: Readable.toWeb(Readable.from(chunks)) as ReadableStream }); expectCode(streamed, 413, 'file_too_large', 'chunked oversize refused'); expect(!fs.existsSync(path.join(workspace(s.id), 'too-large/streamed.bin')), 'chunked oversize writes no file'); expect(!fs.existsSync(path.join(workspace(s.id), 'too-large')), 'rejected oversize does not create target directory');
  const missing = await upload(s.id, 'ok.txt', Buffer.from('ok')); expectStatus(missing, 200, 'valid upload baseline');
  const noMediaType = await upload(s.id, 'bad.txt', Buffer.from('x'), { contentType: null }); expectCode(noMediaType, 415, 'unsupported_media_type', 'missing media type');
  expectCode(await upload(s.id, 'bad.txt', Buffer.from('x'), { contentType: 'text/plain' }), 415, 'unsupported_media_type', 'wrong media type');
  expectCode(await upload(s.id, 'bad.txt', Buffer.from('x'), { overwrite: 'maybe' }), 400, 'invalid_overwrite', 'invalid overwrite flag'); const nul = await upload(s.id, 'bad\u0000name.txt', Buffer.from('x')); expectCode(nul, 400, 'invalid_path', 'NUL in target path');
  const missingPath = await send('/api/console/files/upload?session_id=' + encodeURIComponent(s.id), { method: 'PUT', cookie: ownerCookie, raw: Buffer.from('x'), headers: { 'content-type': 'application/octet-stream' } }); expectStatus(missingPath, 400, 'missing path'); eq(missingPath.body?.error?.type, 'invalid_request_error', 'missing path type'); eq(missingPath.body?.error?.code, undefined, 'missing path plain validation');
  const missingSession = await send('/api/console/files/upload?path=x.txt', { method: 'PUT', cookie: ownerCookie, raw: Buffer.from('x'), headers: { 'content-type': 'application/octet-stream' } }); expectStatus(missingSession, 400, 'missing session id');
  const withParam = await upload(s.id, 'param.txt', Buffer.from('typed-bytes'), { contentType: 'application/octet-stream; charset=binary' }); expectStatus(withParam, 200, 'media type parameter accepted'); eq(fs.readFileSync(path.join(workspace(s.id), 'param.txt'), 'utf8'), 'typed-bytes', 'param upload saved');
  expect(!fs.existsSync(path.join(workspace(s.id), 'bad.txt')), 'rejected media type and flags never create bad.txt'); expect(!fs.existsSync(path.join(workspace(s.id), 'too-large')), 'oversize directory still absent');
});

test('anonymous, foreign and cross-origin writes are rejected; traversal, symlinks and directory targets cannot alter files', async () => {
  const s = await createSession('上传访问边界'); const rel = 'private/keep.txt'; const abs = fixture(s.id, rel, 'OWNER_UPLOAD_SENTINEL_K91'); const outside = path.join(tempRoot, 'outside-upload-sentinel.txt'); fs.writeFileSync(outside, 'OUTSIDE_UPLOAD_SENTINEL_7');
  const anon = await upload(s.id, rel, Buffer.from('ANON'), { cookie: '' }); expectStatus(anon, 401, 'anonymous upload'); eq(anon.body?.error?.type, 'authentication_error', 'anonymous error type'); expect(!anon.text.includes(s.id) && !anon.text.includes('OWNER_UPLOAD_SENTINEL'), 'anonymous error leaks nothing');
  const foreign = await upload(s.id, rel, Buffer.from('FOREIGN'), { cookie: outsiderCookie }); expectMissing(foreign, 'foreign tenant upload'); expect(!foreign.text.includes(s.id) && !foreign.text.includes('OWNER_UPLOAD_SENTINEL'), 'cross-tenant error hides existence');
  expectMissing(await upload('sess_missing', 'x.txt', Buffer.from('x')), 'unknown session'); expectCode(await upload(s.id, rel, Buffer.from('EVIL-ORIGIN'), { origin: 'https://evil.example' }), 403, 'cross_origin_forbidden', 'cross-origin write guard'); eq(fs.readFileSync(abs, 'utf8'), 'OWNER_UPLOAD_SENTINEL_K91', 'rejected calls leave protected bytes untouched');
  for (const bad of ['../../outside-upload-sentinel.txt', '/etc/passwd', '/data/../outside-upload-sentinel.txt', 'private/../../outside-upload-sentinel.txt']) { const r = await upload(s.id, bad, Buffer.from('PWNED')); expectCode(r, 400, 'path_outside_workspace', 'traversal rejected: ' + bad); }
  eq(fs.readFileSync(outside, 'utf8'), 'OUTSIDE_UPLOAD_SENTINEL_7', 'outside sentinel is untouched');
  fs.symlinkSync(outside, path.join(workspace(s.id), 'file-link.txt')); fs.symlinkSync(tempRoot, path.join(workspace(s.id), 'dir-link')); expectCode(await upload(s.id, 'file-link.txt', Buffer.from('SYMLINK-OVERWRITE'), { overwrite: 'true' }), 400, 'path_contains_symlink', 'file symlink rejected'); eq(fs.readFileSync(outside, 'utf8'), 'OUTSIDE_UPLOAD_SENTINEL_7', 'file symlink target untouched'); expectCode(await upload(s.id, 'dir-link/new-from-upload.txt', Buffer.from('SYMLINK-DIR')), 400, 'path_contains_symlink', 'directory symlink rejected'); expect(!fs.existsSync(path.join(tempRoot, 'new-from-upload.txt')), 'dir symlink target receives no file');
  fs.mkdirSync(path.join(workspace(s.id), 'existing-dir'), { recursive: true }); expectCode(await upload(s.id, 'existing-dir', Buffer.from('DIRECTORY'), { overwrite: 'true' }), 400, 'not_a_file', 'directory target rejected'); expect(fs.statSync(path.join(workspace(s.id), 'existing-dir')).isDirectory(), 'directory target stays a directory');
  fs.mkdirSync(path.join(workspace(s.id), 'file-parent'), { recursive: true }); fixture(s.id, 'file-parent/not-dir', 'PARENT-IS-FILE'); expectCode(await upload(s.id, 'file-parent/not-dir/child.txt', Buffer.from('CHILD')), 400, 'invalid_path', 'non-directory parent rejected'); eq(fs.readFileSync(path.join(workspace(s.id), 'file-parent/not-dir'), 'utf8'), 'PARENT-IS-FILE', 'parent file untouched');
  eq(fs.readFileSync(abs, 'utf8'), 'OWNER_UPLOAD_SENTINEL_K91', 'owner file survived every rejected call');
});

async function main(): Promise<void> {
  console.log('YangCloud workspace upload tests — isolated HTTP + real host files'); await startServer(); let passed = 0; let failed = 0;
  try {
    const setup = await fetch(BASE + '/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'upload_owner', password: 'YangCloud-Upload-Owner-2026!', displayName: '上传测试所有者', workspaceName: '上传测试工作区' }) }); expect(setup.ok, 'owner setup status');
    const login = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'upload_owner', password: 'YangCloud-Upload-Owner-2026!' }) }); expect(login.ok, 'owner login status'); ownerCookie = cookieFrom(login, 'owner');
    const other = await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'upload_outsider', password: 'YangCloud-Upload-Outsider-2026!', displayName: '另一上传工作区', workspaceName: '隔离上传测试工作区' }) }); expect(other.ok, 'outsider register status'); outsiderCookie = cookieFrom(other, 'outsider');
    boot = (await send('/api/console/bootstrap', { cookie: ownerCookie })).body; expect(Array.isArray(boot.models) && Array.isArray(boot.environments) && Array.isArray(boot.agents), 'bootstrap fixture available');
    for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n' + String(e?.stack || e)); } }
  } finally { await stopServer(); }
  console.log('Workspace upload tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-4000)); process.exitCode = 1; }
}
await main();
