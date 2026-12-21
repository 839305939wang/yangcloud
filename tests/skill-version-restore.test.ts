import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
let ownerCookie = ''; let outsiderCookie = ''; let boot: any = null;
type R = { status: number; body: any; text: string; headers: Headers; bytes: Uint8Array | null };
type OPTS = { method?: string; body?: any; cookie?: string; binary?: boolean };
function expect(cond: unknown, message: string): void { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 800)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.code, code, label + ' error code'); expect(typeof r.body?.error?.message === 'string' && r.body.error.message.length > 0, label + ' error message'); }
async function responseOf(response: Response, binary = false): Promise<R> { const bytes = binary ? new Uint8Array(await response.arrayBuffer()) : null; const text = bytes ? '' : await response.text(); let body: any = null; if (!bytes) { try { body = text ? JSON.parse(text) : null; } catch { body = null; } } return { status: response.status, text, body, headers: response.headers, bytes }; }
async function req(pathname: string, opts: OPTS = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (opts.cookie) headers.Cookie = opts.cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + pathname, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  return responseOf(response, opts.binary);
}
async function upload(pathname: string, cookie: string, manifestText: string, directory: string, fields: Record<string, string> = {}): Promise<R> {
  const fd = new FormData(); fd.append('files', new Blob([manifestText], { type: 'text/markdown' }), directory + '/SKILL.md'); for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  const response = await fetch(BASE + pathname, { method: 'POST', headers: { Cookie: cookie }, body: fd });
  return responseOf(response);
}
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find((v: string) => v.startsWith('yc_session=')); expect(!!hit, label + ': expected yc_session Set-Cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise<number>((resolve, reject) => { const srv = net.createServer(); srv.once('error', reject); srv.listen(0, '127.0.0.1', () => { const p = (srv.address() as net.AddressInfo).port; srv.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-skill-restore-')); const dataRoot = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataRoot, YANGCLOUD_REGISTRATION: 'open', OPENCODE_GO_API_KEY: 'invalid-skill-restore-test-key', DEEPSEEK_API_KEY: 'invalid-skill-restore-test-key' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited before ready (' + serverProc.exitCode + '): ' + serverLog.slice(-2500)); try { const r = await fetch(BASE + '/api/health'); if (r.ok) return; } catch {} await sleep(100); }
  throw new Error('server did not become ready on ' + BASE);
}
async function stopServer(): Promise<void> { const proc = serverProc; serverProc = null; if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } }); if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; } }
function manifest(name: string, description: string, body: string): string { return '---\nname: ' + JSON.stringify(name) + '\ndescription: ' + JSON.stringify(description) + '\n---\n\n' + body + '\n'; }
function dbRows(skillId: string): any[] { const db = new DatabaseSync(path.join(tempRoot, 'data', 'yangcloud.db')); try { return db.prepare('SELECT * FROM skill_versions WHERE skill_id = ? ORDER BY length(version) DESC, version DESC').all(skillId) as any[]; } finally { db.close(); } }
function comparable(row: any): string { return JSON.stringify({ workspace_id: row.workspace_id, skill_id: row.skill_id, name: row.name, description: row.description, directory: row.directory, content: row.content, content_size: row.content_size, content_sha256: row.content_sha256, archive_hex: Buffer.from(row.archive).toString('hex') }); }
const SK = '/api/v1/cloud/skills';
const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };
async function makeSkill(identifier: string, title: string): Promise<any> {
  const r = await upload(SK, ownerCookie, manifest(identifier, 'v1 触发：整理研究资料', '## v1 流程\n\n1. 收集来源。\n2. 标注证据。'), identifier, { display_title: title }); expectStatus(r, 201, 'create fixture skill ' + identifier); return r.body;
}
async function addVersion(skillId: string, identifier: string, description: string, body: string): Promise<any> { const r = await upload(SK + '/' + skillId + '/versions', ownerCookie, manifest(identifier, description, body), identifier); expectStatus(r, 201, 'append fixture version'); return r.body; }

test('restore republishes an exact historical snapshot as a fresh latest version while preserving all old versions', async () => {
  let r = await req('/api/auth/setup', { method: 'POST', body: { username: 'skill_restore_owner', password: 'YangCloud-Skill-Restore-Owner-2026!', displayName: '技能恢复测试所有者', workspaceName: '技能恢复测试工作区' } }); expectStatus(r, 200, 'owner setup'); ownerCookie = cookieFrom(r, 'owner setup');
  r = await req('/api/console/bootstrap', { cookie: ownerCookie }); expectStatus(r, 200, 'bootstrap'); boot = r.body;
  const id = 'restore_m' + Date.now().toString(36); const title = '恢复验收技能'; const created = await makeSkill(id, title);
  eq(created.version, created.latest_version, 'new skill latest points at first version'); eq(created.display_title, title, 'display title preserved'); eq(created.package_name, id, 'package identifier preserved'); eq(created.enabled, true, 'new skill enabled');
  const v1 = created.version;
  const second = await addVersion(created.id, id, 'v2 触发：输出发布说明', '## v2 流程\n\n1. 用新模板写发布说明。\n2. 检查链接。'); eq(second.version !== v1, true, 'second immutable version gets a distinct timestamp-derived number'); eq(BigInt(second.version) > BigInt(v1), true, 'second version sorts after first');
  const v2 = second.version;
  const v1zip = await req(SK + '/' + created.id + '/versions/' + v1 + '/content', { cookie: ownerCookie, binary: true }); expectStatus(v1zip, 200, 'download original v1'); const v2zip = await req(SK + '/' + created.id + '/versions/' + v2 + '/content', { cookie: ownerCookie, binary: true }); expectStatus(v2zip, 200, 'download original v2');
  const rawBefore = dbRows(created.id); eq(rawBefore.length, 2, 'two raw snapshots before restore'); const byVersionBefore = new Map<string, string>(rawBefore.map((row: any) => [row.version, comparable(row)]));
  const currentBefore = await req(SK + '/' + created.id, { cookie: ownerCookie }); eq(currentBefore.body.description, 'v2 触发：输出发布说明', 'latest describes v2'); eq(currentBefore.body.content.includes('用新模板写发布说明'), true, 'latest exposes v2 manifest');
  r = await req(SK + '/' + created.id + '/versions/' + v1 + '/restore', { method: 'POST', cookie: ownerCookie, body: { expected_latest_version: v2 } }); expectStatus(r, 200, 'restore v1 with expected latest v2');
  eq(r.body.restored_from, v1, 'response identifies restored source'); eq(r.body.version.version !== v1 && r.body.version.version !== v2, true, 'restore creates a distinct new version'); eq(r.body.version.id !== rawBefore.find((x: any) => x.version === v1).id, true, 'new snapshot has new immutable id'); const v3 = r.body.version.version; eq(BigInt(v3) > BigInt(v2), true, 'new version sorts above previous latest'); eq(r.body.version.name, id, 'frontmatter name copied'); eq(r.body.version.directory, id, 'directory copied'); eq(r.body.version.description, 'v1 触发：整理研究资料', 'v1 description copied'); eq(r.body.version.content_sha256, rawBefore.find((x: any) => x.version === v1).content_sha256, 'content digest matches v1'); eq(r.body.version.content_size, rawBefore.find((x: any) => x.version === v1).content_size, 'content size matches v1'); eq(r.body.version.status, 'active', 'version view retains active status label');
  eq(r.body.data.version, v3, 'skill latest version advances to restored copy'); eq(r.body.data.latest_version, v3, 'latest_version matches'); eq(r.body.data.display_title, title, 'display title does not regress to package name'); eq(r.body.data.package_name, id, 'package identifier stays stable'); eq(r.body.data.description, 'v1 触发：整理研究资料', 'skill description reads source v1'); eq(r.body.data.content.includes('## v1 流程'), true, 'skill manifest content reads source v1'); eq(BigInt(v3) > BigInt(v2), true, 'latest numeric pointer advanced'); eq(r.body.data.created_at, created.created_at, 'skill identity creation time preserved'); expect(Date.parse(r.body.data.updated_at) >= Date.parse(currentBefore.body.updated_at), 'skill updated_at advances');
  const rawAfter = dbRows(created.id); eq(rawAfter.length, 3, 'restore appends exactly one snapshot'); const newRow = rawAfter.find((x: any) => x.version === v3); const oldV1 = rawBefore.find((x: any) => x.version === v1); const fieldsOfCopy = JSON.parse(comparable(newRow)); const fieldsOfV1 = JSON.parse(comparable(oldV1)); eq(JSON.stringify(fieldsOfCopy), JSON.stringify(fieldsOfV1), 'copy preserves archive bytes, manifest, directory, digest, name, description and tenant'); for (const old of rawBefore) eq(comparable(rawAfter.find((x: any) => x.version === old.version)), comparable(old), 'old raw snapshot remains byte-identical ' + old.version);
  const v3zip = await req(SK + '/' + created.id + '/versions/' + v3 + '/content', { cookie: ownerCookie, binary: true }); expectStatus(v3zip, 200, 'download restored v3'); eq(Buffer.from(v3zip.bytes!).equals(Buffer.from(v1zip.bytes!)), true, 'restored download equals v1 ZIP bytes'); eq(Buffer.from(v3zip.bytes!).equals(Buffer.from(v2zip.bytes!)), false, 'restored download differs from v2 ZIP bytes');
  r = await req(SK + '/' + created.id + '/versions', { cookie: ownerCookie }); expectStatus(r, 200, 'list versions'); eq(r.body.data.length, 3, 'history endpoint lists all three versions'); eq(r.body.data.map((v: any) => v.version).join(','), [v3, v2, v1].join(','), 'versions sorted newest first'); eq(r.body.data[0].description, 'v1 触发：整理研究资料', 'newest history row is restored snapshot');
  r = await req(SK + '/' + created.id, { cookie: ownerCookie }); eq(r.body.version, v3, 'GET after restore reports v3'); eq(r.body.content.includes('## v1 流程'), true, 'GET after restore reports restored content');
  const restoreAgain = await req(SK + '/' + created.id + '/versions/' + v1 + '/restore', { method: 'POST', cookie: ownerCookie, body: { expected_latest_version: v3 } }); expectStatus(restoreAgain, 200, 'restoring same source again is an explicit new append'); eq(BigInt(restoreAgain.body.version.version) > BigInt(v3), true, 'second explicit restore gets yet another version'); eq(dbRows(created.id).length, 4, 'each explicit restore appends one snapshot');
});

test('restore guards reject invalid input, stale pointers, current version, foreign callers and anonymous writes without mutation', async () => {
  const id = 'guard_m' + Date.now().toString(36); const created = await makeSkill(id, '恢复守卫技能'); const v1 = created.version; eq(BigInt(v1) > 0n, true, 'first version numeric'); const v2row = await addVersion(created.id, id, 'v2 guard', '## v2\n\n保留这个版本。'); const v2 = v2row.version; const pathBase = SK + '/' + created.id + '/versions/';
  for (const bad of ['0', '01', '-1', 'abc', 'latest', '1.0', '1e2', ' 1']) { const rr = await req(pathBase + encodeURIComponent(bad) + '/restore', { method: 'POST', cookie: ownerCookie, body: { expected_latest_version: v2 } }); expectCode(rr, 400, 'invalid_skill_version', 'invalid source version ' + bad); }
  for (const expected of [undefined, null, '', 0, 123, v2.length, true, {}, [], 'abc', '0' + v2]) { const rr = await req(pathBase + v1 + '/restore', { method: 'POST', cookie: ownerCookie, body: expected === undefined ? {} : { expected_latest_version: expected } }); expectCode(rr, 400, 'expected_latest_version_required', 'invalid expected_latest_version ' + JSON.stringify(expected)); }
  expectCode(await req(pathBase + '99999999999999999999999999999999/restore', { method: 'POST', cookie: ownerCookie, body: { expected_latest_version: v2 } }), 404, 'skill_version_not_found', 'numeric but missing source');
  { const missing = await req(SK + '/no-such-skill/versions/' + v1 + '/restore', { method: 'POST', cookie: ownerCookie, body: { expected_latest_version: v2 } }); expectStatus(missing, 404, 'unknown skill'); eq(missing.body?.error?.code, undefined, 'missing skill keeps generic not-found envelope'); }
  expectCode(await req(pathBase + v1 + '/restore', { method: 'POST', cookie: ownerCookie, body: { expected_latest_version: v1 } }), 409, 'skill_version_conflict', 'stale latest pointer');
  expectCode(await req(pathBase + v2 + '/restore', { method: 'POST', cookie: ownerCookie, body: { expected_latest_version: v2 } }), 409, 'skill_already_latest', 'restoring current latest rejected');
  let r = await req('/api/auth/register', { method: 'POST', body: { username: 'skill_restore_outsider', password: 'YangCloud-Skill-Restore-Outsider-2026!', displayName: '其他工作区用户', workspaceName: '技能恢复隔离工作区' } }); expectStatus(r, 200, 'register outsider'); outsiderCookie = cookieFrom(r, 'outsider');
  r = await req(pathBase + v1 + '/restore', { method: 'POST', cookie: outsiderCookie, body: { expected_latest_version: v2 } }); expectStatus(r, 404, 'foreign skill restore hidden'); eq(r.body?.type, 'error', 'foreign error envelope'); eq(r.body?.error?.code, undefined, 'foreign hides skill-specific code');
  r = await req(pathBase + v1 + '/restore', { method: 'POST', body: { expected_latest_version: v2 } }); expectStatus(r, 401, 'anonymous restore rejected');
  r = await req(SK + '/' + created.id, { cookie: ownerCookie }); eq(r.body.version, v2, 'guards leave latest unchanged'); eq(r.body.description, 'v2 guard', 'guards leave description unchanged'); eq(r.body.content.includes('保留这个版本'), true, 'guards leave content unchanged'); eq(dbRows(created.id).length, 2, 'guards append no snapshot');
  r = await req(SK + '/' + created.id, { method: 'POST', cookie: ownerCookie, body: { enabled: false } }); expectStatus(r, 200, 'disable skill'); eq(r.body.enabled, false, 'skill disabled'); r = await req(pathBase + v1 + '/restore', { method: 'POST', cookie: ownerCookie, body: { expected_latest_version: v2 } }); expectStatus(r, 200, 'disabled skill version can still be restored'); eq(r.body.data.enabled, false, 'restore does not silently enable disabled skill');
});

test('concurrent restores with the same expected pointer append exactly once and report one conflict', async () => {
  const id = 'race_m' + Date.now().toString(36); const created = await makeSkill(id, '并发恢复技能'); const v1 = created.version; const second = await addVersion(created.id, id, 'v2 race', '## race v2'); const v2 = second.version; const before = dbRows(created.id); const pathName = SK + '/' + created.id + '/versions/' + v1 + '/restore';
  const [a, b] = await Promise.all([req(pathName, { method: 'POST', cookie: ownerCookie, body: { expected_latest_version: v2 } }), req(pathName, { method: 'POST', cookie: ownerCookie, body: { expected_latest_version: v2 } })]);
  eq([a.status, b.status].sort().join(','), '200,409', 'exactly one winner and one conflict'); const winner = a.status === 200 ? a : b; const loser = a.status === 409 ? a : b; expectCode(loser, 409, 'skill_version_conflict', 'loser stale pointer'); const v3 = winner.body.version.version; eq(BigInt(v3) > BigInt(v2), true, 'winner advances version'); const after = dbRows(created.id); eq(after.length, 3, 'race appends one snapshot total'); eq(after.map((x: any) => x.version).join(','), [v3, v2, v1].join(','), 'race leaves one fresh copy'); for (const old of before) eq(comparable(after.find((x: any) => x.version === old.version)), comparable(old), 'race leaves old snapshot unchanged ' + old.version); eq(comparable(after.find((x: any) => x.version === v3)), comparable(before.find((x: any) => x.version === v1)), 'winner snapshot copies v1 bytes exactly');
});

async function main(): Promise<void> {
  console.log('YangCloud Skill version restore tests — immutable snapshots, append-only restore, guards, concurrency'); await startServer(); let passed = 0; let failed = 0;
  try { for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name); console.error(e); } } } finally { await stopServer(); }
  console.log('Skill version restore tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-3500)); process.exitCode = 1; }
}
await main();
