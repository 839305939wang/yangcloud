import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { WORKSPACE_DOWNLOAD_MAX_BYTES, isWorkspaceDownloadWithinLimit, workspaceDownloadContentDisposition } from '../server/src/workspace-download.ts';

// v4.23 workspace downloads: pure header/limit checks plus isolated real HTTP. No model or Docker call is required.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
let ownerCookie = ''; let outsiderCookie = ''; let boot: any = null; let dataDir = '';
type R = { status: number; body: any; text: string; headers: Headers; bytes: Buffer };
type OPTS = { method?: string; cookie?: string; body?: any };
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
async function req(p: string, cookie?: string, opts: OPTS = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (cookie) headers.Cookie = cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + p, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const bytes = Buffer.from(await response.arrayBuffer()); const text = bytes.toString('utf8'); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, text, body, headers: response.headers, bytes };
}
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' envelope'); eq(r.body?.error?.code, code, label + ' code'); }
function expectSessionMissing(r: R, label: string): void { expectStatus(r, 404, label); eq(r.body?.error?.type, 'not_found_error', label + ' type'); eq(r.body?.error?.code, undefined, label + ' does not distinguish unknown, foreign or deleted'); }
function expectBadQuery(r: R, label: string): void { expectStatus(r, 400, label); eq(r.body?.error?.type, 'invalid_request_error', label + ' type'); eq(r.body?.error?.code, undefined, label + ' is a plain validation error'); }
function cookieFrom(r: Response, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-workspace-download-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-workspace-download-test', DEEPSEEK_API_KEY: 'invalid-workspace-download-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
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
  const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title } }); expectStatus(r, 200, 'create session'); return r.body;
}
function workspace(sid: string): string { return path.join(dataDir, 'workspaces', sid); }
function putFixture(sid: string, rel: string, content: string | Buffer): string { const abs = path.join(workspace(sid), rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, content); return abs; }
function download(sid: string, fp: string, cookie = ownerCookie): Promise<R> { return req('/api/console/files/download?session_id=' + encodeURIComponent(sid) + '&path=' + encodeURIComponent(fp), cookie); }
function extendedFilename(disposition: string): string { const m = /filename\*=UTF-8''([^;]+)$/.exec(disposition); expect(!!m, 'extended filename present in ' + disposition); return decodeURIComponent(m![1]); }
const cases: Array<[string, () => Promise<void>]> = []; const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };

test('limits and attachment disposition are safe for Unicode, quotes, controls and path-like input', async () => {
  expect(WORKSPACE_DOWNLOAD_MAX_BYTES === 32 * 1024 * 1024, '32 MiB limit');
  expect(isWorkspaceDownloadWithinLimit(0) && isWorkspaceDownloadWithinLimit(WORKSPACE_DOWNLOAD_MAX_BYTES), 'zero and exact max allowed');
  expect(!isWorkspaceDownloadWithinLimit(WORKSPACE_DOWNLOAD_MAX_BYTES + 1) && !isWorkspaceDownloadWithinLimit(-1) && !isWorkspaceDownloadWithinLimit(1.5) && !isWorkspaceDownloadWithinLimit(Number.NaN) && !isWorkspaceDownloadWithinLimit(Number.POSITIVE_INFINITY), 'oversize and invalid sizes refused');
  const unicode = workspaceDownloadContentDisposition('reports/季度 复盘 (终版).PDF');
  expect(/^attachment; filename="[A-Za-z0-9._ -]+"; filename\*=UTF-8''[A-Za-z0-9%._~-]+$/.test(unicode), 'header grammar uses a restricted ASCII fallback: ' + unicode);
  eq(extendedFilename(unicode), '季度 复盘 (终版).PDF', 'extended UTF-8 name round-trips and drops directories');
  expect(unicode.endsWith('.PDF'), 'fallback keeps extension');
  eq(workspaceDownloadContentDisposition('notes/Q4 report.md'), 'attachment; filename="Q4 report.md"; filename*=UTF-8\'\'Q4%20report.md', 'plain ASCII name stays readable');
  const hostile = 'folder/x\r\nSet-Cookie: evil=1\u0000"();%.txt'; const h = workspaceDownloadContentDisposition(hostile);
  expect(!h.includes('\r') && !h.includes('\n') && !h.includes('\u0000') && !h.includes('();'), 'controls, quotes and separators are removed or percent-encoded');
  eq(h.split('; filename*=')[0], 'attachment; filename="x__Set-Cookie_ evil_1.txt"', 'unsafe characters cannot break quoted header parameters');
  eq(extendedFilename(workspaceDownloadContentDisposition('报表.发票.xlsx')), '报表.发票.xlsx', 'multiple Unicode dots stay in extended name');
  expect(workspaceDownloadContentDisposition('季度/复盘.xlsx').includes('filename="download.xlsx"'), 'non-Latin-only name gets a neutral ASCII fallback');
  expect(workspaceDownloadContentDisposition('..').startsWith('attachment; filename="download";'), 'dot-dot never used as a filename');
});

test('saved text and arbitrary binary bytes download exactly; headers, sizes, zero bytes and read-only state are explicit', async () => {
  const s = await createSession('下载工作区');
  const original = await req('/api/v1/cloud/sessions/' + s.id, ownerCookie); const eventCount = () => Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM events WHERE session_id = ?').get(s.id) as any).n)); const beforeEvents = eventCount();
  const text = '第一段：工作区下载\r\n第二行 & <tag>\n';
  const saved = await req('/api/console/files/write', ownerCookie, { method: 'POST', body: { session_id: s.id, path: 'reports/季度 复盘.txt', content: text } }); expectStatus(saved, 200, 'save text fixture through console');
  const txt = await download(s.id, 'reports/季度 复盘.txt'); expectStatus(txt, 200, 'text download');
  eq(txt.bytes.toString('utf8'), text, 'text bytes and line endings remain exact'); eq(txt.headers.get('content-type'), 'application/octet-stream', 'download type is opaque bytes'); eq(txt.headers.get('content-length'), String(txt.bytes.length), 'text length');
  eq(String(txt.headers.get('content-disposition')).startsWith('attachment; filename="download.txt"; filename*=UTF-8'), true, 'attachment forces download'); eq(extendedFilename(String(txt.headers.get('content-disposition'))), '季度 复盘.txt', 'decoded Unicode leaf filename');
  const bin = Buffer.alloc(256); for (let i = 0; i < 256; i++) bin[i] = i; bin.write('NUL-before-and-after\0\0\r\n', 257 - 24, 'binary'); const img = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), bin]);
  const absBin = putFixture(s.id, 'assets/图 <证据> 原始.bin', img); const beforeStat = fs.statSync(absBin);
  const asset = await download(s.id, 'assets/图 <证据> 原始.bin'); expectStatus(asset, 200, 'binary download');
  expect(asset.bytes.equals(img), 'all 256 byte values and NULs survive HTTP transport'); eq(asset.headers.get('content-length'), String(img.length), 'binary content-length'); eq(asset.headers.get('x-content-type-options'), 'nosniff', 'download cannot be sniffed as active content'); eq(asset.headers.get('cache-control'), 'private, no-store', 'download not cached');
  eq(extendedFilename(String(asset.headers.get('content-disposition'))), '图 <证据> 原始.bin', 'Unicode and HTML-looking filename stays a filename, not markup'); expect(!String(asset.headers.get('content-disposition')).includes('<证据>'), 'ASCII fallback omits active syntax');
  const preview = await req('/api/console/files/read?session_id=' + encodeURIComponent(s.id) + '&path=' + encodeURIComponent('assets/图 <证据> 原始.bin'), ownerCookie); expectStatus(preview, 200, 'normal preview comparison'); eq(preview.body.binary, true, 'preview classifies binary'); eq(preview.body.content, '', 'preview intentionally withholds binary content');
  const longText = 'A'.repeat(131072) + '\n末尾完整内容'; putFixture(s.id, 'long.txt', longText); const longPreview = await req('/api/console/files/read?session_id=' + encodeURIComponent(s.id) + '&path=long.txt', ownerCookie); eq(longPreview.body.truncated, true, 'text preview is truncated'); expect(!longPreview.body.content.includes('末尾完整内容'), 'preview excludes tail');
  const full = await download(s.id, 'long.txt'); expectStatus(full, 200, 'full long text download'); eq(full.bytes.toString('utf8'), longText, 'download is not truncated at the preview cap');
  putFixture(s.id, 'empty.txt', ''); const empty = await download(s.id, 'empty.txt'); expectStatus(empty, 200, 'zero-byte download'); eq(empty.bytes.length, 0, 'zero-byte body'); eq(empty.headers.get('content-length'), '0', 'zero-byte length');
  const afterStat = fs.statSync(absBin); eq(afterStat.size, beforeStat.size, 'host file size unchanged'); eq(afterStat.mtimeMs, beforeStat.mtimeMs, 'host file not rewritten'); eq(JSON.stringify(fs.readFileSync(absBin)), JSON.stringify(img), 'host file bytes unchanged'); eq(eventCount(), beforeEvents, 'downloads append no events'); eq((await req('/api/v1/cloud/sessions/' + s.id, ownerCookie)).body.updated_at, original.body.updated_at, 'session timestamp unchanged');
});

test('files over 32 MiB are refused before streaming with a compact JSON error and no attachment header', async () => {
  const s = await createSession('下载上限'); const oversized = 'oversized-sparse.bin'; const abs = path.join(workspace(s.id), oversized); fs.mkdirSync(workspace(s.id), { recursive: true }); const fd = fs.openSync(abs, 'w'); try { fs.ftruncateSync(fd, WORKSPACE_DOWNLOAD_MAX_BYTES + 1); } finally { fs.closeSync(fd); }
  const r = await download(s.id, oversized); expectCode(r, 413, 'file_too_large', 'oversized file rejected'); expect(r.body.error.message.includes('32 MiB'), 'error states limit'); eq(r.headers.get('content-disposition'), null, 'refusal cannot trigger a download'); eq(String(r.headers.get('content-type')).startsWith('application/json'), true, 'refusal remains JSON'); expect(r.bytes.length < 1024, 'refusal has no file bytes'); eq(fs.statSync(abs).size, WORKSPACE_DOWNLOAD_MAX_BYTES + 1, 'refusal preserves the oversized source file');
  const list = await req('/api/console/files?session_id=' + encodeURIComponent(s.id), ownerCookie); expectStatus(list, 200, 'files list still works'); expect(list.body.data.some((f: any) => f.path === oversized && f.size === WORKSPACE_DOWNLOAD_MAX_BYTES + 1), 'oversized file remains visible in workspace');
});

test('anonymous, foreign, missing and malformed requests leak nothing; traversal, symlinks and directories are refused', async () => {
  const s = await createSession('隐私下载工作区'); const secret = 'OWNER_DOWNLOAD_SENTINEL_X91'; putFixture(s.id, 'private/report.txt', secret); putFixture(s.id, '../../not-a-download.txt', 'OUTSIDE_WORKSPACE_SENTINEL');
  fs.symlinkSync('/etc/hostname', path.join(workspace(s.id), 'host-link.txt')); fs.symlinkSync('/etc', path.join(workspace(s.id), 'host-dir'));
  const base = '/api/console/files/download'; const anon = await download(s.id, 'private/report.txt', ''); expectStatus(anon, 401, 'anonymous denied'); eq(anon.body?.error?.type, 'authentication_error', 'anonymous authentication error type'); expect(!anon.text.includes(secret) && !anon.text.includes(s.id), 'anonymous error does not expose data or session');
  const foreign = await download(s.id, 'private/report.txt', outsiderCookie); expectSessionMissing(foreign, 'foreign tenant cannot download'); expect(!foreign.text.includes(secret) && !foreign.text.includes(s.id), 'cross-tenant error hides existence');
  expectSessionMissing(await req(base + '?session_id=sess_missing&path=x.txt', ownerCookie), 'unknown session');
  expectBadQuery(await req(base + '?path=x.txt', ownerCookie), 'missing download session'); expectBadQuery(await req(base + '?session_id=' + s.id, ownerCookie), 'missing download path');
  expectCode(await download(s.id, 'private/missing.txt'), 404, 'file_not_found', 'missing file'); expectCode(await download(s.id, 'private'), 400, 'not_a_file', 'directory cannot be downloaded'); expectCode(await download(s.id, '.'), 400, 'not_a_file', 'root directory cannot be downloaded');
  for (const escape of ['../not-a-download.txt', '../' + s.id + '/../../not-a-download.txt', '/etc/passwd', '/data/../not-a-download.txt', '../../../etc/passwd']) { const r = await download(s.id, escape); expectCode(r, 400, 'path_outside_workspace', 'outside path refused: ' + escape); expect(!r.text.includes('OUTSIDE_WORKSPACE_SENTINEL'), 'outside file never echoed or sent'); }
  for (const linked of ['host-link.txt', 'host-dir/hostname', 'host-dir']) { const r = await download(s.id, linked); expectCode(r, 400, 'path_contains_symlink', 'symlink refused: ' + linked); expect(!r.text.includes('localhost') && !r.text.includes('OUTSIDE'), 'symlink target contents never leak'); }
  expectCode(await download(s.id, 'private/report.txt\u0000.png'), 400, 'invalid_path', 'NUL in path rejected cleanly');
  const outsiderFile = await createSession('别人的下载文件'); putFixture(outsiderFile.id, 'other-secret.txt', 'OTHER_WORKSPACE_DOWNLOAD_SECRET'); expectStatus(await download(s.id, '../' + outsiderFile.id + '/other-secret.txt'), 400, 'other workspace sentinel test');
  const ok = await download(s.id, 'private/report.txt'); expectStatus(ok, 200, 'valid request remains functional'); eq(ok.bytes.toString('utf8'), secret, 'owner still receives own file after rejected probes');
});

test('archived workspaces remain downloadable while archived flags hide terminals only; soft-deleted sessions are unavailable', async () => {
  const s = await createSession('可下载的归档'); const body = '归档但仍可下载的原始文件\n'; await req('/api/console/files/write', ownerCookie, { method: 'POST', body: { session_id: s.id, path: 'archive.txt', content: body } }); expectStatus(await req('/api/v1/cloud/sessions/' + s.id + '/archive', ownerCookie, { method: 'POST', body: {} }), 200, 'archive fixture');
  const ok = await download(s.id, 'archive.txt'); expectStatus(ok, 200, 'archived download allowed'); eq(ok.bytes.toString('utf8'), body, 'archived content retained');
  sql(db => db.prepare('UPDATE sessions SET deleted_at = ?, status = ?, archived_at = NULL WHERE id = ?').run('2026-12-22T00:00:00.000Z', 'terminated', s.id)); const gone = await download(s.id, 'archive.txt'); expectSessionMissing(gone, 'soft-deleted session cannot download'); expect(!gone.text.includes(body), 'deleted session content not exposed');
});

async function main(): Promise<void> {
  console.log('YangCloud workspace download tests — isolated HTTP + host fixture files'); await startServer(); let passed = 0; let failed = 0;
  try {
    const setup = await fetch(BASE + '/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'download_owner', password: 'YangCloud-Download-Owner-2026!', displayName: '下载测试所有者', workspaceName: '下载测试工作区' }) }); expect(setup.ok, 'owner setup status'); ownerCookie = cookieFrom(setup, 'owner');
    const login = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'download_owner', password: 'YangCloud-Download-Owner-2026!' }) }); expect(login.ok, 'owner login status'); ownerCookie = cookieFrom(login, 'owner');
    const other = await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'download_outsider', password: 'YangCloud-Download-Outsider-2026!', displayName: '另一下载工作区', workspaceName: '隔离下载测试工作区' }) }); expect(other.ok, 'outsider register status'); outsiderCookie = cookieFrom(other, 'outsider');
    boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.models) && Array.isArray(boot.environments) && Array.isArray(boot.agents), 'bootstrap fixture available');
    for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n' + String(e?.stack || e)); } }
  } finally { await stopServer(); }
  console.log('Workspace download tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-4000)); process.exitCode = 1; }
}
await main();
