import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';

// v4.32.0 isolated HTTP + real SQLite acceptance for the workspace image attachment library. No model is called.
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
const ids: Record<string, string> = {};
let otherId = '';
let activeSession = ''; let archivedSession = ''; let deletedSession = '';
const initialSummary = { total: 8, referenced: 4, unreferenced: 4, total_bytes: PNG.length * 8 };

async function lib(query = '', cookie = ownerCookie): Promise<R> {
  return req('/api/console/attachments' + query, cookie);
}
async function listIds(query: string): Promise<string[]> {
  const r = await lib(query); expectStatus(r, 200, 'list ' + query); return r.body.data.map((x: any) => x.id);
}
async function removeConsole(id: string, cookie = ownerCookie, headers: Record<string, string> = {}): Promise<R> {
  return req('/api/console/attachments/' + encodeURIComponent(id), cookie, { method: 'DELETE', headers });
}
function expectSummary(summary: any, expected: { total: number; referenced: number; unreferenced: number; total_bytes: number }, label: string): void {
  eq(summary.total, expected.total, label + ' total'); eq(summary.referenced, expected.referenced, label + ' referenced');
  eq(summary.unreferenced, expected.unreferenced, label + ' unreferenced'); eq(summary.total_bytes, expected.total_bytes, label + ' total_bytes');
}

test('lists workspace-scoped original image metadata, reference counts, and session states', async () => {
  const r = await lib(); expectStatus(r, 200, 'owner attachment list');
  expect(Array.isArray(r.body.data) && r.body.data.length === 8, 'default page returns all eight owner images');
  eq(r.body.state, 'all', 'default state'); eq(r.body.q, '', 'default q'); expectSummary(r.body.summary, initialSummary, 'unfiltered summary');
  const byId = new Map<string, any>(r.body.data.map((x: any) => [x.id, x]));
  eq(r.body.data[0].id, ids.mixed, 'newest upload appears first');
  const a1 = byId.get(ids.alpha);
  eq(a1.filename, 'alpha-report.png', 'original filename'); eq(a1.mime_type, 'image/png', 'MIME'); eq(a1.width, 1, 'width'); eq(a1.height, 1, 'height');
  eq(a1.size_bytes, PNG.length, 'bytes'); eq(a1.sha256.length, 64, 'sha256 length'); expect(/^[0-9a-f]{64}$/.test(a1.sha256), 'sha256 hex');
  eq(a1.content_url, '/api/v1/cloud/files/' + ids.alpha + '/content', 'content URL'); expect(typeof a1.created_at === 'string' && a1.created_at.length > 0, 'created timestamp');
  expect(!Object.hasOwn(a1, 'storage_key') && !Object.hasOwn(a1, 'workspace_id'), 'list DTO omits storage internals and tenant id');
  eq(a1.state, 'referenced', 'alpha is referenced'); eq(a1.reference_count, 1, 'multiple messages and an event for one session count once');
  eq(a1.references.length, 1, 'one reference preview'); eq(a1.references_truncated, false, 'not truncated');
  eq(new Set(a1.references.map((x: any) => x.session_id)).size, 1, 'one unique reference session');
  expect(a1.references.every((x: any) => x.state === 'active' && x.title === '发布计划'), 'active reference titles and state');
  eq(byId.get(ids.beta).reference_count, 1, 'beta one reference');
  const archive = byId.get(ids.archived);
  eq(archive.state, 'referenced', 'archived session still protects'); eq(archive.references[0].state, 'archived', 'archived reference state'); eq(archive.references[0].title, '旧版本记录', 'archived title');
  const deleted = byId.get(ids.deletedRef);
  eq(deleted.state, 'referenced', 'soft-deleted session still protects'); eq(deleted.references[0].state, 'deleted', 'deleted reference state');
  for (const key of ['gamma', 'unicode', 'percentUnderscore', 'mixed']) {
    const row = byId.get(ids[key]); eq(row.state, 'unreferenced', key + ' is unreferenced'); eq(row.reference_count, 0, key + ' zero refs'); eq(row.references.length, 0, key + ' empty refs');
  }
  const other = await lib('?page_size=48', outsiderCookie); expectStatus(other, 200, 'outsider list');
  expectSummary(other.body.summary, { total: 1, referenced: 0, unreferenced: 1, total_bytes: PNG.length }, 'outsider workspace summary');
  eq(other.body.data.length, 1, 'outsider sees own upload only'); eq(other.body.data[0].id, otherId, 'outsider id'); eq(other.body.data[0].filename, 'outsider-only.png', 'outsider filename');
  expect(!other.body.data.some((x: any) => Object.values(ids).includes(x.id)), 'owner attachment ids absent from outsider list');
  const foreignContent = await fetch(BASE + byId.get(ids.alpha).content_url, { headers: { Cookie: outsiderCookie } });
  eq(foreignContent.status, 404, 'foreign content lookup remains hidden');
  expectStatus(await req('/api/console/attachments'), 401, 'anonymous attachment list');
});

test('paginates, filters by usage state, searches filenames literally, and validates bounds', async () => {
  const allIds: string[] = []; let sawSummary = false;
  for (let page = 1; page <= 3; page++) {
    const r = await lib('?page=' + page + '&page_size=3'); expectStatus(r, 200, 'page ' + page);
    eq(r.body.data.length, page < 3 ? 3 : 2, 'rows on page ' + page);
    eq(r.body.pagination.page, page, 'page echoed'); eq(r.body.pagination.page_size, 3, 'page size echoed'); eq(r.body.pagination.total, 8, 'matched total');
    eq(r.body.pagination.total_pages, 3, 'total pages'); eq(r.body.pagination.has_previous, page > 1, 'has previous'); eq(r.body.pagination.has_next, page < 3, 'has next');
    expectSummary(r.body.summary, initialSummary, 'summary stays full'); sawSummary = true; for (const x of r.body.data) allIds.push(x.id);
  }
  eq(new Set(allIds).size, 8, 'three pages cover all eight rows exactly once'); expect(sawSummary, 'summary checked');
  const beyond = await lib('?page=4&page_size=3'); expectStatus(beyond, 200, 'page beyond end is an empty page'); eq(beyond.body.data.length, 0, 'no rows beyond end'); eq(beyond.body.pagination.total, 8, 'total retained beyond end');
  const ref = await lib('?state=referenced&page_size=48'); expectStatus(ref, 200, 'referenced filter'); eq(ref.body.state, 'referenced', 'state echoed');
  eq(ref.body.data.length, 4, 'four referenced files'); eq(ref.body.pagination.total, 4, 'referenced matched total');
  expect([ids.alpha, ids.beta, ids.archived, ids.deletedRef].every(id => ref.body.data.some((x: any) => x.id === id)), 'referenced filter includes durable refs only');
  expectSummary(ref.body.summary, initialSummary, 'filtered referenced summary still global');
  const unref = await lib('?state=unreferenced&page_size=48'); expectStatus(unref, 200, 'unreferenced filter'); eq(unref.body.data.length, 4, 'four unreferenced files');
  const other = await lib('?q=' + encodeURIComponent('OUTSIDER'), ownerCookie); expectStatus(other, 200, 'owner search'); eq(other.body.data.length, 0, 'owner cannot find outsider file');
  eq((await listIds('?q=gamma')).length, 1, 'plain filename match'); eq((await listIds('?q=gamma'))[0], ids.gamma, 'gamma result');
  eq((await listIds('?q=' + encodeURIComponent('MIXED-case')))[0], ids.mixed, 'filename search is case-insensitive');
  const percent = await listIds('?q=' + encodeURIComponent('%') + '&page_size=48'); eq(percent.length, 2, 'percent is a literal character, not a wildcard'); expect(percent.includes(ids.unicode) && percent.includes(ids.percentUnderscore), 'both names with percent match');
  eq(JSON.stringify(await listIds('?q=_&page_size=48')), JSON.stringify([ids.percentUnderscore]), 'underscore is literal, not a wildcard');
  const unicode = await listIds('?q=' + encodeURIComponent('  孤儿  ')); eq(unicode.length, 1, 'trimmed Unicode filename search'); eq(unicode[0], ids.unicode, 'Unicode filename result');
  const combo = await lib('?state=referenced&q=' + encodeURIComponent('ALPHA')); expectStatus(combo, 200, 'state plus search'); eq(combo.body.q, 'ALPHA', 'trimmed query echoed'); eq(combo.body.data.length, 1, 'state and query combine'); eq(combo.body.data[0].id, ids.alpha, 'combined result'); expectSummary(combo.body.summary, initialSummary, 'combined summary remains global');
  const none = await lib('?q=nothing-matches-this'); expectStatus(none, 200, 'no results'); eq(none.body.data.length, 0, 'no match rows'); eq(none.body.pagination.total, 0, 'no match total');
  expectCode(await lib('?state=deleted'), 400, 'invalid_attachment_state', 'invalid state');
  expectStatus(await lib('?state=referenced&page=0'), 400, 'invalid page');
  expectStatus(await lib('?page_size=49'), 400, 'page size over max'); expectStatus(await lib('?q=' + encodeURIComponent('x'.repeat(121))), 400, 'query over max');
});

test('deletes only unreferenced originals and refuses referenced, foreign, anonymous, and cross-origin deletion', async () => {
  expectStatus(await removeConsole(ids.gamma, ''), 401, 'anonymous delete');
  expectCode(await removeConsole(ids.gamma, outsiderCookie), 404, 'attachment_not_found', 'foreign delete hides ownership');
  expectCode(await removeConsole(ids.gamma, ownerCookie, { Origin: 'https://evil.example' }), 403, 'cross_origin_forbidden', 'cross-origin delete');
  expect(!!attachmentRow(ids.gamma) && fs.existsSync(blobPath(ids.gamma)), 'rejected requests leave gamma row and blob');
  for (const key of ['alpha', 'archived', 'deletedRef']) {
    const blocked = await removeConsole(ids[key]); expectCode(blocked, 409, 'attachment_in_use', key + ' delete blocked');
    eq(blocked.body.error.message, '图片附件已被会话记录引用，不能删除。', key + ' refusal message'); expect(!!attachmentRow(ids[key]) && fs.existsSync(blobPath(ids[key])), key + ' preserved');
  }
  const removed = await removeConsole(ids.gamma); expectStatus(removed, 200, 'owner deletes unreferenced original');
  eq(JSON.stringify(removed.body), JSON.stringify({ id: ids.gamma, deleted: true }), 'delete receipt');
  expect(!attachmentRow(ids.gamma) && !fs.existsSync(blobPath(ids.gamma)), 'row and original blob removed');
  expectCode(await removeConsole(ids.gamma), 404, 'attachment_not_found', 'second delete is not found');
  eq((await fetch(BASE + '/api/v1/cloud/files/' + ids.gamma + '/content', { headers: { Cookie: ownerCookie } })).status, 404, 'deleted original content unavailable');
  const after = await lib('?page_size=48'); expectStatus(after, 200, 'list after delete');
  expectSummary(after.body.summary, { total: 7, referenced: 4, unreferenced: 3, total_bytes: PNG.length * 7 }, 'summary after delete');
  eq(JSON.stringify((await listIds('?state=unreferenced&page_size=48')).sort()), JSON.stringify([ids.unicode, ids.percentUnderscore, ids.mixed].sort()), 'remaining unreferenced files');
  insertChatFixture(activeSession, imageParts(ids.unicode), new Date().toISOString());
  const nowUsed = await lib('?q=' + encodeURIComponent('孤儿')); expectStatus(nowUsed, 200, 'fresh reference reflected without restart'); eq(nowUsed.body.data[0].state, 'referenced', 'previously unused image now referenced'); eq(nowUsed.body.data[0].reference_count, 1, 'new reference count');
  expectSummary(nowUsed.body.summary, { total: 7, referenced: 5, unreferenced: 2, total_bytes: PNG.length * 7 }, 'summary reflects new reference');
  expectCode(await removeConsole(ids.unicode), 409, 'attachment_in_use', 'newly referenced original protected');
  expect(!!attachmentRow(ids.unicode) && fs.existsSync(blobPath(ids.unicode)), 'newly referenced image remains intact');
});

async function main(): Promise<void> {
  console.log('YangCloud attachment library tests — isolated HTTP + real SQLite, no model calls');
  await startServer(); let passed = 0; let failed = 0;
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'library_owner', password: 'YangCloud-Library-Owner-2026!', displayName: '附件库测试所有者', workspaceName: '图片附件库测试工作区' } });
    expectStatus(setup, 200, 'owner setup'); ownerCookie = cookieFrom(setup, 'owner'); workspaceId = setup.body.workspace.id;
    const outsider = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'library_outsider', password: 'YangCloud-Library-Outsider-2026!', displayName: '另一工作区用户', workspaceName: '附件隔离工作区' } });
    expectStatus(outsider, 200, 'register outsider'); outsiderCookie = cookieFrom(outsider, 'outsider');
    const bootstrap = await req('/api/console/bootstrap', ownerCookie); expectStatus(bootstrap, 200, 'owner bootstrap');
    agentId = bootstrap.body.agents[0]?.id || ''; const env = bootstrap.body.environments.find((e: any) => !e.archived_at && e.network !== 'disabled') || bootstrap.body.environments[0]; environmentId = env?.id || '';
    expect(!!agentId && !!environmentId, 'bootstrap has deterministic agent and environment');
    const names: Array<[string, string]> = [['alpha', 'alpha-report.png'], ['beta', 'beta-photo.png'], ['archived', 'archive-note.png'], ['deletedRef', 'deleted-note.png'], ['gamma', 'gamma.png'], ['unicode', '孤儿 图片 50%.png'], ['percentUnderscore', '100%_real.png'], ['mixed', 'MIXED-Case.PNG']];
    for (const [key, name] of names) ids[key] = (await upload(ownerCookie, name)).id;
    otherId = (await upload(outsiderCookie, 'outsider-only.png')).id;
    const s1 = await createSession('发布计划'); activeSession = s1.id;
    const s2 = await createSession('旧版本记录'); archivedSession = s2.id;
    const s3 = await createSession('已删除草稿'); deletedSession = s3.id;
    const at = new Date().toISOString();
    insertChatFixture(activeSession, imageParts(ids.alpha), at); insertChatFixture(activeSession, imageParts(ids.beta), at);
    insertEventFixture(activeSession, JSON.stringify({ content: [{ type: 'image', source: { type: 'file', file_id: ids.alpha } }] }), at);
    insertChatFixture(archivedSession, imageParts(ids.archived), at); sql.prepare('UPDATE sessions SET archived_at = ? WHERE id = ?').run(at, archivedSession);
    insertChatFixture(deletedSession, imageParts(ids.deletedRef), at); sql.prepare('UPDATE sessions SET deleted_at = ?, status = ? WHERE id = ?').run(at, 'terminated', deletedSession);
    insertChatFixture(activeSession, JSON.stringify([{ type: 'text', text: 'mentions ' + ids.gamma }, { type: 'text', source: { type: 'file', file_id: ids.gamma } }, { type: 'image', source: { type: 'file', file_id: ids.gamma + '-suffix' } }]), at);
    insertChatFixture(activeSession, '{"type":"image","source":{"type":"file","file_id":"' + ids.gamma + '"}', at);
    insertEventFixture(activeSession, JSON.stringify({ content: [{ type: 'text', source: { type: 'file', file_id: ids.gamma } }] }), at);
    for (const [name, fn] of cases) {
      try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e: any) { failed++; console.error('  ✗ ' + name + '\n' + String(e?.stack || e)); }
    }
  } finally { await stopServer(); }
  console.log('Attachment library tests: ' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-4000)); process.exitCode = 1; }
}
await main();
