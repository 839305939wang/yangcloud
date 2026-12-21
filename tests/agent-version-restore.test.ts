import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
let ownerCookie = ''; let ownerId = ''; let outsiderCookie = ''; let boot: any = null;
type R = { status: number; body: any; text: string; headers: Headers };
type OPTS = { method?: string; body?: any; cookie?: string };
function expect(cond: unknown, message: string): void { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 800)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.code, code, label + ' error code'); expect(typeof r.body?.error?.message === 'string' && r.body.error.message.length > 0, label + ' error message'); }
async function req(pathname: string, opts: OPTS = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (opts.cookie) headers.Cookie = opts.cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + pathname, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find((v: string) => v.startsWith('yc_session=')); expect(!!hit, label + ': expected yc_session Set-Cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise<number>((resolve, reject) => { const srv = net.createServer(); srv.once('error', reject); srv.listen(0, '127.0.0.1', () => { const p = (srv.address() as net.AddressInfo).port; srv.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-agent-restore-')); const dataRoot = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataRoot, YANGCLOUD_REGISTRATION: 'open', OPENCODE_GO_API_KEY: 'invalid-agent-restore-test-key', DEEPSEEK_API_KEY: 'invalid-agent-restore-test-key' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited before ready (' + serverProc.exitCode + '): ' + serverLog.slice(-2500)); try { const r = await fetch(BASE + '/api/health'); if (r.ok) return; } catch {} await sleep(100); }
  throw new Error('server did not become ready on ' + BASE);
}
async function stopServer(): Promise<void> { const proc = serverProc; serverProc = null; if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } }); if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; } }
const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };
const AGENTS = '/api/v1/cloud/agents';
const TOOLSET = 'agent_toolset_20260401';
async function createAgent(name: string, model: string, extra: Record<string, any> = {}): Promise<any> { const r = await req(AGENTS, { method: 'POST', cookie: ownerCookie, body: { name, model, ...extra } }); expectStatus(r, 200, 'create restore fixture ' + name); return r.body; }
async function updateAgent(id: string, version: number, body: Record<string, any>, label: string): Promise<any> { const r = await req(AGENTS + '/' + id, { method: 'POST', cookie: ownerCookie, body: { version, ...body } }); expectStatus(r, 200, label); return r.body; }
async function versionsOf(id: string): Promise<any[]> { const r = await req(AGENTS + '/' + id + '/versions', { cookie: ownerCookie }); expectStatus(r, 200, 'read agent versions'); return r.body.data; }
function storedVersionCount(agentId: string): number { const db = new DatabaseSync(path.join(tempRoot, 'data', 'yangcloud.db')); try { return Number((db.prepare('SELECT COUNT(*) AS n FROM agent_versions WHERE agent_id = ?').get(agentId) as any).n); } finally { db.close(); } }
function mutateSnapshot(agentId: string, version: number, change: (snap: any) => string | void): void {
  const db = new DatabaseSync(path.join(tempRoot, 'data', 'yangcloud.db')); try { db.exec('PRAGMA busy_timeout = 5000'); const row = db.prepare('SELECT id, snapshot FROM agent_versions WHERE agent_id = ? AND version = ?').get(agentId, version) as any; expect(!!row, 'fixture snapshot exists for mutation'); const snap = JSON.parse(row.snapshot); const raw = change(snap); db.prepare('UPDATE agent_versions SET snapshot = ? WHERE id = ?').run(typeof raw === 'string' ? raw : JSON.stringify(snap), row.id); } finally { db.close(); }
}
const CONFIG_FIELDS = ['name', 'description', 'model', 'system_prompt', 'temperature', 'color', 'icon', 'skills', 'tools', 'mcp_servers', 'metadata', 'multiagent', 'effort', 'context_window'];

test('restore appends an exact configuration snapshot as a new version while preserving immutable history and pinned sessions', async () => {
  let r = await req('/api/auth/setup', { method: 'POST', body: { username: 'restore_owner', password: 'YangCloud-Restore-Owner-2026', displayName: '版本恢复测试所有者', workspaceName: '版本恢复测试工作区' } }); expectStatus(r, 200, 'owner setup'); ownerCookie = cookieFrom(r, 'owner setup'); ownerId = r.body.user?.id || r.body.data?.user?.id || '';
  r = await req('/api/console/bootstrap', { cookie: ownerCookie }); expectStatus(r, 200, 'restore bootstrap'); boot = r.body;
  const chats = boot.models.filter((m: any) => m.type === 'chat' && m.availability === 'available'); expect(chats.length >= 2, 'at least two usable chat models for fixture'); const m1 = chats[0]; const m2 = chats[1];
  const env = boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled'); expect(!!env, 'bootstrap has runnable environment');
  const base = '恢复验收智能体 ' + Date.now().toString(36);
  const v1 = await createAgent(base, m1.model_key, { description: 'v1 原始描述', system: '【v1】先阅读，再写下结论。\n保留换行与标点。', model: { id: m1.model_key, effort: 'high', context_window: 32768 }, tools: [{ type: 'agent_toolset_20260401', enabled_tools: ['Read', 'Write'] }], metadata: { release: 'v1', nested: { count: 1 } }, mcp_servers: [{ name: 'docs-v1', url: 'https://example.invalid/mcp-v1' }], multiagent: { mode: 'serial', handoffs: ['Read'] }, color: 'amber', icon: 'search' });
  eq(v1.version, 1, 'v1 starts at version one'); eq(v1.description, 'v1 原始描述', 'v1 description stored'); eq(v1.system.includes('【v1】'), true, 'v1 prompt stored'); eq(v1._ui.color, 'amber', 'v1 color stored'); eq(v1._ui.icon, 'search', 'v1 icon stored'); eq(JSON.stringify(v1.metadata), JSON.stringify({ release: 'v1', nested: { count: 1 } }), 'v1 metadata stored'); eq(JSON.stringify(v1.mcp_servers), JSON.stringify([{ name: 'docs-v1', url: 'https://example.invalid/mcp-v1' }]), 'v1 MCP stored'); eq(JSON.stringify(v1.multiagent), JSON.stringify({ mode: 'serial', handoffs: ['Read'] }), 'v1 multiagent stored');
  const v2 = await updateAgent(v1.id, 1, { name: base + ' v2', description: 'v2 更新描述', system: '【v2】只输出 JSON。', model: { id: m2.model_key, effort: 'low', context_window: 8192 }, tools: [{ type: TOOLSET, enabled_tools: ['Bash', 'Grep'] }], metadata: { release: 'v2' }, mcp_servers: [{ name: 'ops-v2', url: 'https://example.invalid/mcp-v2' }], multiagent: { mode: 'parallel', handoffs: ['Bash'] }, color: 'violet', icon: 'terminal' }, 'write v2');
  eq(v2.version, 2, 'v2 increments version'); eq(v2.model, m2.model_key, 'v2 switched model'); eq(v2._ui.color, 'violet', 'v2 color');
  const v3 = await updateAgent(v1.id, 2, { name: base + ' v3', system: '【v3】最终版本提示词。' }, 'write v3'); eq(v3.version, 3, 'v3 increments version');
  const before = await versionsOf(v1.id); eq(before.length, 3, 'three snapshots before restore'); const beforeRaw = new Map<number, any>(before.map((v: any) => [v.version, JSON.stringify(v.agent)])); const sourceV1 = before.find((v: any) => v.version === 1).agent; eq(sourceV1.system_prompt, v1.system, 'snapshot stores raw prompt field'); eq(sourceV1.version, 1, 'source snapshot keeps its own version');
  const pinned = await req('/api/v1/cloud/sessions', { method: 'POST', cookie: ownerCookie, body: { agent: v1.id, environment_id: env.id, title: '恢复前固定 v3' } }); expectStatus(pinned, 200, 'session pinned before restore'); const pinnedId = pinned.body.id; eq(pinned.body.agent.version, 3, 'existing session pins v3'); eq(pinned.body.agent.name, base + ' v3', 'existing session keeps v3 name');
  r = await req(AGENTS + '/' + v1.id + '/versions/1/restore', { method: 'POST', cookie: ownerCookie, body: { expected_version: 3 } }); expectStatus(r, 200, 'restore v1 as v4'); const restored = r.body; eq(restored.version, 4, 'restore appends version four'); eq(restored.created_at, v1.created_at, 'restore keeps Agent identity creation time'); expect(typeof restored.updated_at === 'string' && Date.parse(restored.updated_at) >= Date.parse(v3.updated_at), 'restore advances updated_at'); expect(restored.updated_at !== v1.updated_at, 'restore is a new write');
  eq(restored.name, base, 'restored name equals v1'); eq(restored.description, 'v1 原始描述', 'restored description equals v1'); eq(restored.system, v1.system, 'restored prompt byte-for-byte equals v1'); eq(restored.model, v1.model, 'restored model equals v1'); eq(restored.effort, v1.effort, 'restored effort equals v1'); eq(restored.context_window, v1.context_window, 'restored context window equals v1'); eq(JSON.stringify(restored.tools), JSON.stringify(v1.tools), 'restored tools equal v1'); eq(JSON.stringify(restored.metadata), JSON.stringify(v1.metadata), 'restored metadata equals v1'); eq(JSON.stringify(restored.mcp_servers), JSON.stringify(v1.mcp_servers), 'restored MCP equals v1'); eq(JSON.stringify(restored.multiagent), JSON.stringify(v1.multiagent), 'restored multiagent equals v1'); eq(restored._ui.color, 'amber', 'restored color equals v1'); eq(restored._ui.icon, 'search', 'restored icon equals v1');
  const after = await versionsOf(v1.id); eq(after.length, 4, 'history gained one snapshot'); eq(after.map((v: any) => v.version).join(','), '4,3,2,1', 'newest-first order and no rewritten versions'); for (const n of [1, 2, 3]) eq(JSON.stringify(after.find((v: any) => v.version === n).agent), beforeRaw.get(n), 'stored v' + n + ' snapshot remains byte-identical');
  const v4raw = after.find((v: any) => v.version === 4).agent; for (const field of CONFIG_FIELDS) eq(JSON.stringify(v4raw[field]), JSON.stringify(sourceV1[field]), 'new v4 snapshot field matches v1: ' + field); eq(v4raw.id, v1.id, 'new snapshot retains current agent id'); eq(v4raw.workspace_id, boot.workspace.id, 'new snapshot retains workspace'); eq(v4raw.version, 4, 'new snapshot records its own version'); eq(v4raw.archived_at, null, 'new snapshot remains active');
  r = await req(AGENTS + '/' + v1.id, { cookie: ownerCookie }); expectStatus(r, 200, 'read current agent after restore'); eq(r.body.version, 4, 'current agent is v4'); eq(r.body.system, v1.system, 'current agent exposes restored prompt');
  r = await req('/api/v1/cloud/sessions/' + pinnedId, { cookie: ownerCookie }); expectStatus(r, 200, 'read pre-restore session'); eq(r.body.agent.version, 3, 'existing session remains on v3 after restore'); eq(r.body.agent.name, base + ' v3', 'existing session snapshot name unchanged'); eq(r.body.agent.system, v3.system, 'existing session prompt unchanged');
  const fresh = await req('/api/v1/cloud/sessions', { method: 'POST', cookie: ownerCookie, body: { agent: v1.id, environment_id: env.id, title: '恢复后使用 v4' } }); expectStatus(fresh, 200, 'new session after restore'); eq(fresh.body.agent.version, 4, 'new session pins restored v4'); eq(fresh.body.agent.name, base, 'new session uses restored name'); eq(fresh.body.agent.system, v1.system, 'new session uses restored prompt');
  expectStatus(await req('/api/v1/cloud/sessions/' + fresh.body.id, { method: 'DELETE', cookie: ownerCookie }), 200, 'cleanup fresh session'); expectStatus(await req('/api/v1/cloud/sessions/' + pinnedId, { method: 'DELETE', cookie: ownerCookie }), 200, 'cleanup pinned session'); eq((await versionsOf(v1.id)).length, 4, 'session reads and deletes do not mint agent versions');
});

test('restore rejects stale, unknown, foreign, anonymous, archived, and unusable snapshots without changing state', async () => {
  const m1 = boot.models.find((m: any) => m.type === 'chat' && m.availability === 'available'); expect(!!m1, 'available model');
  const g = await createAgent('恢复守卫 ' + Date.now().toString(36), m1.model_key, { system: 'guard v1' }); const v2 = await updateAgent(g.id, 1, { system: 'guard v2' }, 'prepare guard v2'); eq(v2.version, 2, 'guard fixture at v2');
  const restorePath = AGENTS + '/' + g.id + '/versions/';
  for (const bad of ['0', '-1', 'abc', '1.0', '1e2', '999999999999999999999999']) { const rr = await req(restorePath + encodeURIComponent(bad) + '/restore', { method: 'POST', cookie: ownerCookie, body: { expected_version: 2 } }); expectCode(rr, 400, 'invalid_agent_version', 'invalid source version ' + bad); }
  for (const expected of [undefined, null, 0, -1, 1.5, '2', true, {}, []]) { const rr = await req(restorePath + '1/restore', { method: 'POST', cookie: ownerCookie, body: expected === undefined ? {} : { expected_version: expected } }); expectCode(rr, 400, 'expected_version_required', 'invalid expected_version ' + JSON.stringify(expected)); }
  expectCode(await req(restorePath + '99/restore', { method: 'POST', cookie: ownerCookie, body: { expected_version: 2 } }), 404, 'agent_version_not_found', 'missing source version');
  expectCode(await req(restorePath + '1/restore', { method: 'POST', cookie: ownerCookie, body: { expected_version: 1 } }), 409, 'agent_version_conflict', 'stale expected version');
  let r = await req('/api/auth/register', { method: 'POST', body: { username: 'restore_outsider', password: 'YangCloud-Restore-Outsider-2026', displayName: '其他工作区用户', workspaceName: '恢复隔离工作区' } }); expectStatus(r, 200, 'register outsider workspace'); outsiderCookie = cookieFrom(r, 'outsider registration');
  r = await req(restorePath + '1/restore', { method: 'POST', cookie: outsiderCookie, body: { expected_version: 2 } }); expectStatus(r, 404, 'foreign restore rejected'); eq(r.body?.type, 'error', 'foreign restore error envelope'); eq(r.body?.error?.code, undefined, 'foreign restore hides resource-specific code');
  r = await req(restorePath + '1/restore', { method: 'POST', body: { expected_version: 2 } }); expectStatus(r, 401, 'anonymous restore rejected');
  r = await req(AGENTS + '/' + g.id, { cookie: ownerCookie }); eq(r.body.version, 2, 'rejected attempts leave guard at v2'); eq(r.body.system, 'guard v2', 'rejected attempts leave guard config unchanged'); eq((await versionsOf(g.id)).length, 2, 'rejected attempts add no version');
  const p = await createAgent('模型策略守卫 ' + Date.now().toString(36), m1.model_key, { system: 'policy source' }); const pPath = AGENTS + '/' + p.id + '/versions/1/restore';
  const blocked = boot.models.find((m: any) => m.availability === 'policy_restricted'); if (blocked) { mutateSnapshot(p.id, 1, snap => { snap.model = blocked.model_key; }); expectCode(await req(pPath, { method: 'POST', cookie: ownerCookie, body: { expected_version: 1 } }), 400, 'model_not_available', 'restore cannot reactivate policy-restricted model'); }
  mutateSnapshot(p.id, 1, snap => { snap.model = 'no-such:model'; }); expectCode(await req(pPath, { method: 'POST', cookie: ownerCookie, body: { expected_version: 1 } }), 400, 'model_not_available', 'restore rejects model absent from catalog');
  mutateSnapshot(p.id, 1, snap => { snap.model = m1.model_key; snap.name = '   '; }); expectCode(await req(pPath, { method: 'POST', cookie: ownerCookie, body: { expected_version: 1 } }), 409, 'agent_version_invalid', 'restore rejects incomplete snapshot');
  mutateSnapshot(p.id, 1, () => '{broken-json'); expectCode(await req(pPath, { method: 'POST', cookie: ownerCookie, body: { expected_version: 1 } }), 409, 'agent_version_invalid', 'restore rejects malformed snapshot JSON');
  r = await req(AGENTS + '/' + p.id, { cookie: ownerCookie }); eq(r.body.version, 1, 'unusable snapshots never change active agent'); eq(r.body.model, m1.model_key, 'failed model restores leave active model intact'); eq(storedVersionCount(p.id), 1, 'failed restores never append versions');
  r = await req(AGENTS + '/' + g.id + '/archive', { method: 'POST', cookie: ownerCookie }); expectStatus(r, 200, 'archive guard agent'); expect(!!r.body.archived_at, 'guard is archived');
  expectCode(await req(restorePath + '1/restore', { method: 'POST', cookie: ownerCookie, body: { expected_version: 2 } }), 409, 'agent_archived', 'archived agent cannot be restored'); eq((await versionsOf(g.id)).length, 2, 'archived rejection adds no version');
});

test('concurrent restores with one expected version allow exactly one append and one conflict', async () => {
  const m1 = boot.models.find((m: any) => m.type === 'chat' && m.availability === 'available'); const c = await createAgent('并发恢复 ' + Date.now().toString(36), m1.model_key, { system: 'concurrent v1' }); const v2 = await updateAgent(c.id, 1, { system: 'concurrent v2' }, 'prepare concurrent v2'); eq(v2.version, 2, 'concurrency fixture at v2');
  const before = await versionsOf(c.id); const raw = new Map<number, string>(before.map((v: any) => [v.version, JSON.stringify(v.agent)]));
  const [a, b] = await Promise.all([req(AGENTS + '/' + c.id + '/versions/1/restore', { method: 'POST', cookie: ownerCookie, body: { expected_version: 2 } }), req(AGENTS + '/' + c.id + '/versions/1/restore', { method: 'POST', cookie: ownerCookie, body: { expected_version: 2 } })]);
  eq([a.status, b.status].sort().join(','), '200,409', 'one concurrent restore wins and the other conflicts'); const winner = a.status === 200 ? a : b; const loser = a.status === 409 ? a : b; eq(winner.body.version, 3, 'winner appends v3'); eq(winner.body.system, 'concurrent v1', 'winner applies source v1'); expectCode(loser, 409, 'agent_version_conflict', 'loser sees stale expected version');
  const after = await versionsOf(c.id); eq(after.length, 3, 'race appends only one snapshot'); eq(after.map((v: any) => v.version).join(','), '3,2,1', 'race has no duplicate version'); for (const n of [1, 2]) eq(JSON.stringify(after.find((v: any) => v.version === n).agent), raw.get(n), 'race leaves source v' + n + ' unchanged');
  const current = await req(AGENTS + '/' + c.id, { cookie: ownerCookie }); eq(current.body.version, 3, 'persisted current version is three'); eq(current.body.system, 'concurrent v1', 'persisted config is the single winner');
});

async function main(): Promise<void> {
  console.log('YangCloud Agent version restore tests — immutable snapshots, append-only restore, guards, concurrency'); await startServer(); let passed = 0; let failed = 0;
  try { for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name); console.error(e); } } } finally { await stopServer(); }
  console.log('Agent version restore tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-2500)); process.exitCode = 1; }
}
await main();
