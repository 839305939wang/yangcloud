import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import yauzl from 'yauzl';

// v4.30 workspace ZIP archive: isolated real HTTP server + host fixture trees. No model or Docker call.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
let ownerCookie = ''; let outsiderCookie = ''; let boot: any = null; let dataDir = '';
type R = { status: number; body: any; text: string; headers: Headers; bytes: Buffer };
type OPTS = { method?: string; cookie?: string; body?: any };
type ZipEntry = { name: string; directory: boolean; bytes: Buffer | null; mode: number };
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
function cookieFrom(r: Response, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-workspace-archive-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-workspace-archive-test', DEEPSEEK_API_KEY: 'invalid-workspace-archive-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited early (' + serverProc.exitCode + '): ' + serverLog.slice(-2200)); try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} if (i === 199) throw new Error('server not ready'); await sleep(100); }
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); timer.unref(); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}
async function createSession(title: string): Promise<any> {
  const env = boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled'); expect(!!env, 'environment fixture');
  const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title } }); expectStatus(r, 200, 'create session'); return r.body;
}
function workspace(sid: string): string { return path.join(dataDir, 'workspaces', sid); }
function putFixture(sid: string, rel: string, content: string | Buffer): string { const abs = path.join(workspace(sid), rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, content); return abs; }
function archive(sid: string, cookie = ownerCookie): Promise<R> { return req('/api/console/files/archive?session_id=' + encodeURIComponent(sid), cookie); }
function extendedFilename(disposition: string): string { const m = /filename\*=UTF-8''([^;]+)$/.exec(disposition); expect(!!m, 'extended filename present in ' + disposition); return decodeURIComponent(m![1]); }

function readZip(bytes: Buffer): Promise<ZipEntry[]> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (cause, zip) => {
      if (cause || !zip) { reject(cause || new Error('no zip')); return; }
      const out: ZipEntry[] = []; let ended = false; let inflight = false; let settled = false;
      const fail = (error: unknown) => { if (settled) return; settled = true; try { zip.close(); } catch {} reject(error); };
      const maybeFinish = () => { if (ended && !inflight && !settled) { settled = true; zip.close(); resolve(out); } };
      zip.on('error', fail);
      zip.on('end', () => { ended = true; maybeFinish(); });
      zip.on('entry', (entry: any) => {
        inflight = true; const name = entry.fileName; const directory = /\/$/.test(name);
        const mode = (entry.externalFileAttributes >>> 16) & 0o7777;
        if (directory) { out.push({ name, directory: true, bytes: null, mode }); inflight = false; zip.readEntry(); maybeFinish(); return; }
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) { fail(streamError || new Error('no read stream for ' + name)); return; }
          const chunks: Buffer[] = [];
          stream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
          stream.on('error', fail);
          stream.on('end', () => { out.push({ name, directory: false, bytes: Buffer.concat(chunks), mode }); inflight = false; zip.readEntry(); maybeFinish(); });
        });
      });
      zip.readEntry();
    });
  });
}

const cases: Array<[string, () => Promise<void>]> = []; const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };

test('archive round-trips Unicode paths, empty directories, executable mode, zero bytes and binary with bounded metadata', async () => {
  const s = await createSession('季度 归档 / 验收');
  const text = '第一行\r\n第二行：你好 🌱 & <tag>\n';
  const binary = Buffer.from(Array.from({ length: 256 }, (_, i) => i)); const bin = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), binary]);
  putFixture(s.id, '文档/说明.txt', text); putFixture(s.id, 'assets/all-bytes.bin', bin); putFixture(s.id, 'assets/empty.bin', ''); putFixture(s.id, '.yangcloud/attachments/a.txt', 'attachment stays in this workspace\n');
  const executable = putFixture(s.id, '可执行/并 行.sh', '#!/bin/sh\necho ok\n'); fs.chmodSync(executable, 0o755);
  fs.mkdirSync(path.join(workspace(s.id), '空目录', '更深一层'), { recursive: true }); fs.mkdirSync(path.join(workspace(s.id), '只有目录'), { recursive: true });
  putFixture(s.id, '.DS_Store', 'ignored'); putFixture(s.id, '.yangcloud-upload-race.tmp', 'ignored'); putFixture(s.id, 'node_modules/pkg/index.js', 'ignored'); putFixture(s.id, 'cache/.cache/item', 'ignored'); putFixture(s.id, 'git-like/.git/HEAD', 'ignored');
  fs.symlinkSync('文档/说明.txt', path.join(workspace(s.id), 'alias-link')); fs.symlinkSync('/etc/passwd', path.join(workspace(s.id), 'outside-link'));
  const events = async () => (await req('/api/v1/cloud/sessions/' + s.id + '/events?limit=100', ownerCookie)).body; const before = JSON.stringify(await events());
  const r = await archive(s.id); expectStatus(r, 200, 'archive');
  eq(r.headers.get('content-type'), 'application/zip', 'ZIP content type'); eq(r.headers.get('cache-control'), 'private, no-store', 'not cached'); eq(r.headers.get('x-content-type-options'), 'nosniff', 'opaque ZIP not sniffed'); expect(!!r.headers.get('content-disposition')?.startsWith('attachment;'), 'attachment');
  const filename = extendedFilename(String(r.headers.get('content-disposition'))); expect(filename.startsWith('季度 归档 验收--') && filename.endsWith('.zip'), 'readable Unicode title plus suffix: ' + filename); expect(!filename.includes('/') && !filename.includes('\\'), 'title slashes removed');
  eq(r.bytes.subarray(0, 4).toString('hex'), '504b0304', 'local file header is present'); const entries = await readZip(r.bytes); const byName = new Map(entries.map(e => [e.name, e]));
  // Ignored descendants disappear, but ordinary parent directories remain visible as empty directories.
  const expected = ['cache/', 'git-like/', '空目录/', '空目录/更深一层/', '只有目录/', '可执行/', '可执行/并 行.sh', '文档/', '文档/说明.txt', 'assets/', 'assets/all-bytes.bin', 'assets/empty.bin', '.yangcloud/', '.yangcloud/attachments/', '.yangcloud/attachments/a.txt'].sort();
  eq(JSON.stringify([...byName.keys()].sort()), JSON.stringify(expected), 'only visible workspace entries are archived');
  eq(byName.get('文档/说明.txt')!.bytes!.toString('utf8'), text, 'Unicode text and CRLF exact'); expect(byName.get('assets/all-bytes.bin')!.bytes!.equals(bin), 'binary exact incl NUL'); eq(byName.get('assets/empty.bin')!.bytes!.length, 0, 'zero-byte file present');
  eq(byName.get('.yangcloud/attachments/a.txt')!.bytes!.toString('utf8'), 'attachment stays in this workspace\n', 'existing hidden attachment is part of the workspace');
  eq(byName.get('可执行/并 行.sh')!.mode & 0o777, 0o755, 'executable mode retained'); expect(byName.get('空目录/更深一层/')!.directory, 'empty nested directory represented explicitly');
  eq(Number(r.headers.get('x-yangcloud-archive-files')), 5, 'file count header'); eq(Number(r.headers.get('x-yangcloud-archive-directories')), 10, 'directory count header'); eq(Number(r.headers.get('x-yangcloud-archive-bytes')), Buffer.byteLength(text) + bin.length + Buffer.byteLength('attachment stays in this workspace\n') + Buffer.byteLength('#!/bin/sh\necho ok\n'), 'uncompressed byte count header');
  eq(r.headers.get('x-yangcloud-archive-max-entries'), '2000', 'entry budget header'); eq(r.headers.get('x-yangcloud-archive-max-bytes'), String(64 * 1024 * 1024), 'byte budget header');
  eq(JSON.stringify(await events()), before, 'archive is read-only: no events'); eq(fs.readFileSync(path.join(workspace(s.id), '文档/说明.txt'), 'utf8'), text, 'host bytes unchanged');
});

test('empty workspace is refused as JSON; a directory-only workspace produces a valid ZIP with zero file bytes', async () => {
  const s = await createSession('空工作区'); fs.rmSync(workspace(s.id), { recursive: true, force: true });
  let r = await archive(s.id); expectCode(r, 409, 'workspace_archive_empty', 'missing workspace empty'); expect(!String(r.headers.get('content-type')).includes('zip'), 'error is not a ZIP');
  fs.mkdirSync(workspace(s.id), { recursive: true }); putFixture(s.id, '.DS_Store', 'ignored only'); fs.mkdirSync(path.join(workspace(s.id), 'ignored-link-target'), { recursive: true });
  r = await archive(s.id); expectStatus(r, 200, 'directory-only archive'); eq(r.headers.get('x-yangcloud-archive-files'), '0', 'zero files'); eq(r.headers.get('x-yangcloud-archive-bytes'), '0', 'zero bytes');
  const entries = await readZip(r.bytes); eq(entries.filter(e => e.directory).length, Number(r.headers.get('x-yangcloud-archive-directories')), 'directory count matches ZIP'); expect(entries.some(e => e.name === 'ignored-link-target/'), 'empty directory is an entry even without files');
});

test('entry and uncompressed-byte budgets are inclusive, fail with 413 before a ZIP, and never silently truncate', async () => {
  const s = await createSession('归档预算条目'); const root = workspace(s.id); fs.mkdirSync(root, { recursive: true }); for (let i = 0; i < 2000; i++) fs.writeFileSync(path.join(root, 'f' + i), '');
  let r = await archive(s.id); expectStatus(r, 200, 'exactly 2000 entries accepted'); eq(r.headers.get('x-yangcloud-archive-files'), '2000', '2000 files'); eq(Number(r.headers.get('x-yangcloud-archive-directories')), 0, 'no directories');
  fs.writeFileSync(path.join(root, 'f2000'), ''); r = await archive(s.id); expectCode(r, 413, 'workspace_archive_too_large', '2001 entries refused'); eq(r.bytes.includes(Buffer.from('PK\x03\x04')), false, 'no ZIP body on over-budget error'); expect(!r.headers.get('content-disposition'), 'no attachment header on refused archive');
  const big = await createSession('归档预算字节'); const bigRoot = workspace(big.id); fs.mkdirSync(bigRoot, { recursive: true }); const sparse = path.join(bigRoot, 'just-over.bin'); const fd = fs.openSync(sparse, 'w'); try { fs.ftruncateSync(fd, 64 * 1024 * 1024 + 1); } finally { fs.closeSync(fd); }
  r = await archive(big.id); expectCode(r, 413, 'workspace_archive_too_large', '64 MiB + 1 byte refused'); expect(!r.headers.get('content-disposition'), 'byte overflow gives no download'); eq(fs.statSync(sparse).size, 64 * 1024 * 1024 + 1, 'refused archive does not touch source');
});

test('unsafe archive names, anonymous/foreign callers and missing parameters are rejected without following paths', async () => {
  const s = await createSession('归档拒绝路径'); putFixture(s.id, 'safe.txt', 'safe'); putFixture(s.id, 'unsafe\\name.txt', 'must not silently rename');
  let r = await archive(s.id); expectCode(r, 400, 'workspace_archive_invalid_name', 'backslash refused by fail-closed'); fs.rmSync(path.join(workspace(s.id), 'unsafe\\name.txt'));
  r = await archive(s.id, ''); expectStatus(r, 401, 'anonymous archive'); r = await archive(s.id, outsiderCookie); expectStatus(r, 404, 'foreign session hidden'); eq(r.body?.error?.type, 'not_found_error', 'foreign uses same not found');
  r = await req('/api/console/files/archive', ownerCookie); expectStatus(r, 400, 'missing session'); eq(r.body?.error?.type, 'invalid_request_error', 'plain missing query');
  r = await req('/api/console/files/archive?session_id=missing_session', outsiderCookie); expectStatus(r, 404, 'unknown session'); r = await archive(s.id); expectStatus(r, 200, 'safe fixture remains archivable'); eq((await readZip(r.bytes))[0].bytes!.toString('utf8'), 'safe', 'only safe file after removal');
});

test('a source changed after scanning fails the stream closed instead of returning mixed or stale content', async () => {
  const s = await createSession('归档变化'); putFixture(s.id, 'first.txt', 'before'); putFixture(s.id, 'second.txt', 'untouched');
  process.env.YANGCLOUD_DATA_DIR = dataDir; const mod = await import('../server/src/workspace-archive.ts'); const plan = mod.scanWorkspaceArchive(s.id); eq(plan.fileCount, 2, 'plan recorded both files');
  putFixture(s.id, 'first.txt', 'after-change-with-different-size'); const built = mod.createWorkspaceArchive(s.id, plan); const drain = (async () => { const chunks: Buffer[] = []; for await (const chunk of built.stream as any) chunks.push(Buffer.from(chunk)); return Buffer.concat(chunks); })(); built.start();
  let failure: any = null; try { await drain; } catch (error) { failure = error; } expect(failure instanceof Error, 'changed source rejects archive stream'); eq(failure.message, mod.WORKSPACE_ARCHIVE_CHANGED_MESSAGE, 'explicit changed-source message');
  fs.writeFileSync(path.join(workspace(s.id), 'first.txt'), 'after-change-with-different-size'); putFixture(s.id, 'second.txt', 'still here'); const refreshed = mod.createWorkspaceArchive(s.id, mod.scanWorkspaceArchive(s.id)); const chunks: Buffer[] = []; const consume = (async () => { for await (const chunk of refreshed.stream as any) chunks.push(Buffer.from(chunk)); })(); refreshed.start(); await consume; eq((await readZip(Buffer.concat(chunks))).length, 2, 'fresh scan yields a valid complete archive');
});

async function main(): Promise<void> {
  console.log('YangCloud workspace archive tests — isolated HTTP + host fixture trees'); await startServer(); let passed = 0; let failed = 0;
  try {
    const setup = await fetch(BASE + '/api/auth/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'archive_owner', password: 'YangCloud-Archive-Owner-2026!', displayName: '归档测试所有者', workspaceName: '归档测试工作区' }) }); expect(setup.ok, 'owner setup status'); ownerCookie = cookieFrom(setup, 'owner');
    const login = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'archive_owner', password: 'YangCloud-Archive-Owner-2026!' }) }); expect(login.ok, 'owner login status'); ownerCookie = cookieFrom(login, 'owner');
    const other = await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'archive_outsider', password: 'YangCloud-Archive-Outsider-2026!', displayName: '另一样本工作区', workspaceName: '隔离归档测试工作区' }) }); expect(other.ok, 'outsider register status'); outsiderCookie = cookieFrom(other, 'outsider');
    boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.models) && Array.isArray(boot.environments) && Array.isArray(boot.agents), 'bootstrap fixture available');
    for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n' + String(e?.stack || e)); } }
  } finally { await stopServer(); }
  console.log('Workspace archive tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-4000)); process.exitCode = 1; }
}
await main();
