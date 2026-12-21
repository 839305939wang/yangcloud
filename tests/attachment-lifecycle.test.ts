import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';

// v4.15.0 isolated HTTP + real SQLite acceptance for image attachment lifecycle. No model is called.
const ROOT = path.resolve(import.meta.dirname, '..');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let tempRoot = '';
let dataRoot = '';
let BASE = '';
let serverProc: ChildProcess | null = null;
let serverLog = '';
let sql: DatabaseSync;
let attachments: typeof import('../server/src/attachments.ts');
let database: typeof import('../server/src/db.ts');
let ownerCookie = '';
let outsiderCookie = '';
let workspaceId = '';
let agentId = '';
let environmentId = '';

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
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-attachments-'));
  dataRoot = path.join(tempRoot, 'data');
  const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  const tsx = path.join(ROOT, 'node_modules', '.bin', 'tsx');
  serverProc = spawn(tsx, ['server/src/index.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataRoot,
      YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', YANGCLOUD_ATTACHMENT_SWEEP_MS: '86400000',
      OPENCODE_GO_API_KEY: 'invalid-attachment-test-key', DEEPSEEK_API_KEY: 'invalid-attachment-test-key' },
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
  database = await import('../server/src/db.ts');
  attachments = await import('../server/src/attachments.ts');
  sql = new DatabaseSync(path.join(dataRoot, 'yangcloud.db'));
  sql.exec('PRAGMA busy_timeout = 5000');
}
async function stopServer(): Promise<void> {
  try { sql?.close(); } catch {}
  try { database?.db?.close(); } catch {}
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) {
    await new Promise<void>(resolve => {
      let done = false;
      const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000);
      proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); }
    });
  }
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}
function blobPath(id: string, ws = workspaceId): string { return path.join(dataRoot, 'attachments', ws, id + '.bin'); }
function attachmentRow(id: string): any { return sql.prepare('SELECT * FROM attachments WHERE id = ?').get(id); }
async function upload(cookie = ownerCookie, name = 'pixel.png'): Promise<any> {
  const form = new FormData();
  form.append('file', new Blob([PNG], { type: 'image/png' }), name);
  const response = await fetch(BASE + '/api/v1/cloud/files', { method: 'POST', headers: { Cookie: cookie }, body: form });
  const text = await response.text(); let body: any = null; try { body = JSON.parse(text); } catch {}
  if (response.status !== 201) throw new Error('upload expected 201, got ' + response.status + ': ' + text.slice(0, 600));
  return body;
}
function remove(id: string, cookie = ownerCookie): Promise<R> { return req('/api/v1/cloud/files/' + id, cookie, { method: 'DELETE' }); }
async function createSession(title: string): Promise<any> {
  const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: agentId, environment_id: environmentId, title } });
  expectStatus(r, 200, 'create session ' + title); return r.body;
}
let fixtureSeq = 0;
function insertChatFixture(sessionId: string, contentParts: string, at: string): void {
  fixtureSeq++;
  sql.prepare('INSERT INTO chat_messages (session_id, role, content, content_parts, source_event_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(sessionId, 'user', 'fixture', contentParts, 'evt_fixture_chat_' + fixtureSeq, at);
}
function insertEventFixture(sessionId: string, payload: string, at: string, type = 'user.message'): void {
  fixtureSeq++;
  sql.prepare('INSERT INTO events (id, workspace_id, session_id, turn_id, type, payload, created_at) VALUES (?, ?, ?, NULL, ?, ?, ?)')
    .run('evt_fixture_reference_' + fixtureSeq, workspaceId, sessionId, type, payload, at);
}
function imageParts(id: string): string { return JSON.stringify([{ type: 'text', text: 'fixture' }, { type: 'image', source: { type: 'file', file_id: id } }]); }
function backdate(id: string, at: string): void { sql.prepare('UPDATE attachments SET created_at = ? WHERE id = ?').run(at, id); }

const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };

test('real upload and content read; unreferenced delete is workspace scoped and removes the original blob', async () => {
  const att = await upload(ownerCookie, '独立像素.png');
  expect(typeof att.id === 'string' && att.id.startsWith('file_'), 'attachment id returned');
  eq(att.filename, '独立像素.png', 'filename'); eq(att.mime_type, 'image/png', 'mime'); eq(att.width, 1, 'width'); eq(att.height, 1, 'height'); eq(att.size_bytes, PNG.length, 'size');
  eq(att.downloadable, true, 'downloadable'); eq(att.content_url, '/api/v1/cloud/files/' + att.id + '/content', 'content URL');
  expect(!JSON.stringify(att).includes('storage_key') && !('workspace_id' in att), 'public DTO omits storage key and tenant id');
  expect(fs.existsSync(blobPath(att.id)) && fs.readFileSync(blobPath(att.id)).equals(PNG), 'original bytes persisted exactly');
  const content = await fetch(BASE + att.content_url, { headers: { Cookie: ownerCookie } });
  expect(content.status === 200 && Buffer.from(await content.arrayBuffer()).equals(PNG), 'owner reads original bytes through Cloud content URL');
  eq(content.headers.get('content-type'), 'image/png', 'content type');

  expectStatus(await req('/api/v1/cloud/files/' + att.id, undefined, { method: 'DELETE' }), 401, 'anonymous delete rejected');
  expectCode(await remove(att.id, outsiderCookie), 404, 'attachment_not_found', 'foreign workspace cannot identify attachment');
  expect(fs.existsSync(blobPath(att.id)) && !!attachmentRow(att.id), 'foreign attempt leaves metadata and blob untouched');
  const removed = await remove(att.id);
  expectStatus(removed, 200, 'owner deletes unreferenced upload'); eq(JSON.stringify(removed.body), JSON.stringify({ id: att.id, deleted: true }), 'delete receipt');
  expect(!fs.existsSync(blobPath(att.id)) && !attachmentRow(att.id), 'original blob and metadata removed');
  expectCode(await req('/api/v1/cloud/files/' + att.id + '/content', ownerCookie), 404, 'attachment_not_found', 'deleted content unavailable');
  expectCode(await remove(att.id), 404, 'attachment_not_found', 'repeat delete does not succeed');
});

test('durable image references protect originals across archived and soft-deleted sessions; textual mentions do not', async () => {
  const session = await createSession('attachment references fixture');
  const at = new Date().toISOString();
  const chat = await upload(); const event = await upload(); const archived = await upload(); const deleted = await upload(); const decoy = await upload();
  insertChatFixture(session.id, imageParts(chat.id), at);
  insertEventFixture(session.id, JSON.stringify({ content: [{ type: 'image', source: { type: 'file', file_id: event.id } }] }), at);
  insertChatFixture(session.id, imageParts(archived.id), at);
  sql.prepare('UPDATE sessions SET archived_at = ? WHERE id = ?').run(at, session.id);
  insertChatFixture(session.id, imageParts(deleted.id), at);
  sql.prepare('UPDATE sessions SET deleted_at = ? WHERE id = ?').run(at, session.id);
  // These rows trigger SQL text prefilters but are not actual image blocks with source.type=file.
  insertChatFixture(session.id, '[{"type":"text","text":"look","file_id":"' + decoy.id + '"}]', at);
  insertEventFixture(session.id, JSON.stringify({ content: [{ type: 'text', text: 'look', file_id: decoy.id }] }), at);

  for (const [label, id] of [['chat_messages', chat.id], ['user.message event', event.id], ['archived session', archived.id], ['soft-deleted session', deleted.id]] as const) {
    expectCode(await remove(id), 409, 'attachment_in_use', label + ' reference blocks original deletion');
    expect(fs.existsSync(blobPath(id)) && !!attachmentRow(id), label + ': original still present');
    const response = await fetch(BASE + '/api/v1/cloud/files/' + id + '/content', { headers: { Cookie: ownerCookie } });
    expect(response.status === 200 && Buffer.from(await response.arrayBuffer()).equals(PNG), label + ': content still readable');
  }
  expectStatus(await remove(decoy.id), 200, 'text-only field named file_id is not an image reference');
  expect(!fs.existsSync(blobPath(decoy.id)) && !attachmentRow(decoy.id), 'decoy upload released');
});

test('TTL and sweep configuration are bounded and explicit zero disables reclamation', async () => {
  const env = process.env;
  const savedTtl = env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS; const savedSweep = env.YANGCLOUD_ATTACHMENT_SWEEP_MS;
  try {
    const TTL = attachments.ATTACHMENT_ORPHAN_TTL_DEFAULT_MS, SW = attachments.ATTACHMENT_SWEEP_DEFAULT_MS;
    eq(TTL, 7 * 24 * 60 * 60_000, 'default orphan TTL seven days'); eq(SW, 60 * 60_000, 'default sweep interval one hour');
    for (const raw of [undefined, '', ' ', 'abc', '-1', 'NaN']) { if (raw === undefined) delete env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS; else env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS = raw; eq(attachments.attachmentOrphanTtlMs(), TTL, 'invalid TTL falls back: ' + String(raw)); }
    process.env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS = '0'; eq(attachments.attachmentOrphanTtlMs(), 0, 'explicit zero disables');
    env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS = '1'; eq(attachments.attachmentOrphanTtlMs(), 1000, 'TTL lower clamp');
    env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS = String(365 * 24 * 60 * 60_000); eq(attachments.attachmentOrphanTtlMs(), 90 * 24 * 60 * 60_000, 'TTL upper clamp');
    for (const raw of [undefined, '', 'abc', '0', '-5']) { if (raw === undefined) delete env.YANGCLOUD_ATTACHMENT_SWEEP_MS; else env.YANGCLOUD_ATTACHMENT_SWEEP_MS = raw; eq(attachments.attachmentSweepIntervalMs(), SW, 'invalid sweep interval falls back: ' + String(raw)); }
    env.YANGCLOUD_ATTACHMENT_SWEEP_MS = '1'; eq(attachments.attachmentSweepIntervalMs(), 250, 'sweep interval lower clamp');
    env.YANGCLOUD_ATTACHMENT_SWEEP_MS = String(7 * 24 * 60 * 60_000); eq(attachments.attachmentSweepIntervalMs(), 24 * 60 * 60_000, 'sweep interval upper clamp');
  } finally {
    if (savedTtl === undefined) delete env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS; else env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS = savedTtl;
    if (savedSweep === undefined) delete env.YANGCLOUD_ATTACHMENT_SWEEP_MS; else env.YANGCLOUD_ATTACHMENT_SWEEP_MS = savedSweep;
  }
});

test('orphan sweep deletes only aged unreferenced originals, preserves fresh and durable references, and disables at TTL zero', async () => {
  const nowMs = Date.parse('2021-01-01T00:00:00.000Z');
  const oldAt = '2020-01-01T00:00:00.000Z';
  const freshAt = '2021-01-01T00:00:00.500Z';
  const savedTtl = process.env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS;
  try {
    const session = await createSession('orphan sweep fixture');
    const refChat = await upload(); const refEvent = await upload(); const refArchived = await upload();
    const oldOrphan = await upload(ownerCookie, 'old-orphan.png'); const decoy = await upload(ownerCookie, 'decoy.png'); const fresh = await upload(ownerCookie, 'fresh.png');
    insertChatFixture(session.id, imageParts(refChat.id), oldAt);
    insertEventFixture(session.id, JSON.stringify({ content: [{ type: 'image', source: { type: 'file', file_id: refEvent.id } }] }), oldAt);
    insertChatFixture(session.id, imageParts(refArchived.id), oldAt);
    sql.prepare('UPDATE sessions SET archived_at = ? WHERE id = ?').run(oldAt, session.id);
    insertChatFixture(session.id, '{ "file_id":"' + decoy.id + '" broken', oldAt);
    insertEventFixture(session.id, JSON.stringify({ content: [{ type: 'text', text: 'not an image', source: { type: 'file', file_id: decoy.id } }] }), oldAt);
    for (const id of [refChat.id, refEvent.id, refArchived.id, oldOrphan.id, decoy.id]) backdate(id, oldAt);
    backdate(fresh.id, freshAt);
    process.env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS = '1000';

    const first = attachments.sweepOrphanAttachments(nowMs);
    eq(JSON.stringify(first), JSON.stringify({ candidates: 5, deleted: 2, referenced: 3, failed: 0 }), 'only aged unreferenced uploads reclaimed');
    for (const id of [refChat.id, refEvent.id, refArchived.id, fresh.id]) expect(!!attachmentRow(id) && fs.existsSync(blobPath(id)), 'retained row and blob ' + id);
    for (const id of [oldOrphan.id, decoy.id]) expect(!attachmentRow(id) && !fs.existsSync(blobPath(id)), 'swept row and blob ' + id);
    const second = attachments.sweepOrphanAttachments(nowMs);
    eq(JSON.stringify(second), JSON.stringify({ candidates: 3, deleted: 0, referenced: 3, failed: 0 }), 'repeat sweep retains durable references');
    backdate(fresh.id, oldAt);
    const third = attachments.sweepOrphanAttachments(nowMs);
    eq(JSON.stringify(third), JSON.stringify({ candidates: 4, deleted: 1, referenced: 3, failed: 0 }), 'previous fresh upload swept once aged');
    expect(!attachmentRow(fresh.id) && !fs.existsSync(blobPath(fresh.id)), 'fresh upload now reclaimed');

    process.env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS = '0';
    const disabled = await upload(ownerCookie, 'disabled.png'); backdate(disabled.id, oldAt);
    const skipped = attachments.sweepOrphanAttachments(nowMs);
    eq(JSON.stringify(skipped), JSON.stringify({ candidates: 0, deleted: 0, referenced: 0, failed: 0 }), 'TTL zero skips sweep');
    expect(!!attachmentRow(disabled.id) && fs.existsSync(blobPath(disabled.id)), 'TTL zero retains old unreferenced upload');
  } finally { if (savedTtl === undefined) delete process.env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS; else process.env.YANGCLOUD_ATTACHMENT_ORPHAN_TTL_MS = savedTtl; }
});

async function main(): Promise<void> {
  console.log('YangCloud attachment lifecycle tests — isolated HTTP + real SQLite, no model calls');
  await startServer(); let passed = 0; let failed = 0;
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'attach_owner', password: 'YangCloud-Attach-Owner-2026', displayName: '附件测试所有者', workspaceName: '附件生命周期工作区' } });
    expectStatus(setup, 200, 'owner setup'); ownerCookie = cookieFrom(setup, 'owner'); workspaceId = setup.body.workspace.id;
    const outsider = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'attach_outsider', password: 'YangCloud-Attach-Outsider-2026', displayName: '另一工作区用户', workspaceName: '隔离附件工作区' } });
    expectStatus(outsider, 200, 'register second workspace owner'); outsiderCookie = cookieFrom(outsider, 'outsider');
    const bootstrap = await req('/api/console/bootstrap', ownerCookie); expectStatus(bootstrap, 200, 'owner bootstrap');
    agentId = bootstrap.body.agents[0]?.id || ''; const env = bootstrap.body.environments.find((e: any) => !e.archived_at && e.network !== 'disabled') || bootstrap.body.environments[0]; environmentId = env?.id || '';
    expect(!!agentId && !!environmentId, 'bootstrap includes deterministic agent and environment');
    for (const [name, fn] of cases) {
      try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n' + String(e?.stack || e)); }
    }
  } finally { await stopServer(); }
  console.log('Attachment lifecycle tests: ' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-4000)); process.exitCode = 1; }
}
await main();
