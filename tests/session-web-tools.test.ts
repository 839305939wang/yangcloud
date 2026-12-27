import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { addSessionWebTools, normalizeSessionWebTools, SESSION_WEB_TOOL_NAMES } from '../server/src/session-web-tools.ts';
import { agentWebToolsAvailability, sessionWebToolsCopy } from '../web/src/features/session/sessionWebTools.ts';
import SessionResponseMode from '../web/src/features/session/SessionResponseMode.tsx';

// v4.67 per-session native web-tool opt-in: pure rules, SSR control, and isolated HTTP + SQLite updates.
// Only isolated fixtures; no provider call, Docker turn, or production data.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = ''; let ownerCookie = ''; let outsiderCookie = ''; let boot: any = null; let dataDir = '';
type R = { status: number; body: any; text: string; headers: Headers };
let passed = 0; let failed = 0; let currentSession: any = null;
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.code, code, label + ' error code'); }
async function check(name: string, fn: () => void | Promise<void>): Promise<void> { try { await fn(); passed++; console.log('  ok ' + name); } catch (e: any) { failed++; console.error('  FAIL ' + name + '\n' + String(e?.stack || e)); } }
async function req(p: string, cookie?: string, opts: { method?: string; body?: any } = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (cookie) headers.Cookie = cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + p, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-session-web-tools-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-session-web-tools-test', DEEPSEEK_API_KEY: 'invalid-session-web-tools-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited early (' + serverProc.exitCode + '): ' + serverLog.slice(-2200)); try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} if (i === 199) throw new Error('server not ready'); await sleep(100); }
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); timer.unref(); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}
function sql<T = any>(fn: (db: DatabaseSync) => T): T { const db = new DatabaseSync(path.join(dataDir, 'yangcloud.db')); try { db.exec('PRAGMA busy_timeout = 5000'); return fn(db); } finally { db.close(); } }
function row(id: string): any { return sql(db => db.prepare('SELECT * FROM sessions WHERE id = ?').get(id)); }
function countEvents(id: string): number { return Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM events WHERE session_id = ?').get(id) as any).n)); }

function modeHtml(overrides: any = {}): string {
  const props: any = { value: 'execute', disabled: false, saving: false, error: '', onChange: () => {}, ...overrides };
  return renderToStaticMarkup(React.createElement(SessionResponseMode, props));
}
function webHtml(session: any, extra: any = {}): string {
  return modeHtml({ webTools: { session, saving: false, error: '', disabled: false, onToggle: () => {}, ...extra } });
}

async function main(): Promise<void> {
  console.log('YangCloud session web tools — strict flag, capability copy, SSR composer bar, isolated HTTP + SQLite');
  await check('strict boolean flag and additive tool merge preserve existing order, duplicates, and Agent snapshot', () => {
    eq(JSON.stringify(normalizeSessionWebTools(true)), JSON.stringify({ ok: true, enabled: true }), 'true accepted');
    eq(JSON.stringify(normalizeSessionWebTools(false)), JSON.stringify({ ok: true, enabled: false }), 'false accepted');
    for (const value of [undefined, null, 1, 0, 'true', 'false', '', [], {}]) { const r = normalizeSessionWebTools(value); eq(r.ok, false, 'reject ' + JSON.stringify(value)); if (!r.ok) { eq(r.code, 'invalid_web_tools_enabled', 'code'); eq(r.message, 'web_tools_enabled 必须是布尔值 true 或 false。', 'exact message'); } }
    const six = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep']; const original = [...six];
    eq(JSON.stringify(SESSION_WEB_TOOL_NAMES), JSON.stringify(['WebSearch', 'WebFetch']), 'only native web tools are appended');
    eq(JSON.stringify(addSessionWebTools(six, 0)), JSON.stringify(six), 'disabled keeps the old six');
    eq(JSON.stringify(addSessionWebTools(six, 'true' as any)), JSON.stringify(six), 'truthy string is not a stored opt-in');
    eq(JSON.stringify(addSessionWebTools(six, true)), JSON.stringify([...six, 'WebSearch', 'WebFetch']), 'enabled appends both without changing order');
    eq(JSON.stringify(six), JSON.stringify(original), 'source list not mutated');
    eq(JSON.stringify(addSessionWebTools(six, 1)), JSON.stringify([...six, 'WebSearch', 'WebFetch']), 'persisted integer one maps to enabled');
    eq(JSON.stringify(addSessionWebTools([...six, 'WebSearch'], 1)), JSON.stringify([...six, 'WebSearch', 'WebFetch']), 'partial Agent only gets missing Fetch');
    eq(JSON.stringify(addSessionWebTools([...six, 'WebFetch', 'Custom', 'WebSearch'], 1)), JSON.stringify([...six, 'WebFetch', 'Custom', 'WebSearch']), 'existing tools untouched, no duplicates');
  });
  await check('capability copy is truthful for old six, partial, fully inherited, enabled, and saving states', () => {
    const six = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep'];
    // An unrecognized/empty Agent tool declaration falls back to the full built-in Runtime toolset.
    for (const agent of [{ tools: [] }, { tools: undefined }, {}]) { const a = agentWebToolsAvailability(agent); eq(a.both, true, 'empty/fallback includes both native web tools'); }
    for (const agent of [{ tools: six }, { tools: [{ type: 'agent_toolset_20260401', enabled_tools: six }] }, { tools: six.map(name => ({ name })) }]) { const a = agentWebToolsAvailability(agent); eq(a.both, false, 'explicit legacy six excludes both native web tools'); }
    eq(agentWebToolsAvailability({ tools: ['WebFetch'] }).both, false, 'object/string mixed partial does not assume the other native tool');
    eq(JSON.stringify(agentWebToolsAvailability({ tools: six })), JSON.stringify({ hasSearch: false, hasFetch: false, both: false }), 'frozen six has no web tools');
    eq(JSON.stringify(agentWebToolsAvailability({ tools: [...six, 'WebSearch'] })), JSON.stringify({ hasSearch: true, hasFetch: false, both: false }), 'partial Agent detected');
    const oldOff = sessionWebToolsCopy({ tools: six }, false); eq(oldOff.inherited, false, 'six is opt-in'); eq(oldOff.label, '启用本会话联网', 'off action label'); expect(oldOff.help.includes('不修改 Agent') && oldOff.help.includes('WebSearch') && oldOff.help.includes('WebFetch'), 'off help discloses additive scope'); expect(oldOff.help.includes('查实时资料或网页时建议开启') && oldOff.help.includes('避免用命令反复抓取'), 'off help recommends native web tools over shell fetching'); expect(oldOff.title.includes('不修改 Agent、模型或已有工具') && oldOff.title.includes('避免用命令反复抓取'), 'title discloses no Agent edit and avoids shell fetching');
    const oldOn = sessionWebToolsCopy({ tools: six }, true); eq(oldOn.label, '本会话联网已开启', 'on state label'); eq(oldOn.inherited, false, 'still toggleable off'); expect(oldOn.help.includes('已为本会话追加') && oldOn.help.includes('仍受答复方式与 Environment 网络限制'), 'on help gives truthful runtime limits'); expect(oldOn.onTitle.includes('关闭本会话追加') && oldOn.onTitle.includes('Agent 原本提供'), 'on title explains undo');
    const partial = sessionWebToolsCopy({ tools: [...six, 'WebSearch'] }, false); eq(partial.label, '补齐本会话联网', 'partial label'); expect(partial.help.includes('WebFetch') && !partial.help.includes('只会追加缺少的 WebSearch'), 'partial names only the missing tool'); expect(partial.help.includes('避免用命令反复抓取'), 'partial help also recommends native tools'); eq(sessionWebToolsCopy({ tools: [...six, 'WebSearch'] }, true).label, '本会话联网已补齐', 'partial on label');
    const bothOff = sessionWebToolsCopy({ tools: [...six, 'WebSearch', 'WebFetch'] }, false); eq(bothOff.inherited, true, 'both inherited'); eq(bothOff.label, 'Agent 已含联网', 'inherited label'); expect(bothOff.help.includes('无需追加'), 'inherited copy no opt-in needed');
    const fallback = sessionWebToolsCopy({ tools: [] }, false); eq(fallback.inherited, true, 'empty-tools fallback inherits all core tools');
    eq(sessionWebToolsCopy({ tools: six }, true, true).label, '正在保存…', 'saving label'); eq(sessionWebToolsCopy({ tools: six }, true, true).title, '正在保存联网设置…', 'saving title');
  });
  await check('SSR bar exposes native pressed toggle, truthful help, inline saving/error, and inherited non-action', () => {
    const base: any = { status: 'idle', archived_at: null, web_tools_enabled: false, agent: { tools: ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep'] } };
    const off = webHtml(base); expect(off.includes('session-web-toggle'), 'off toggle present'); expect(off.includes('aria-pressed="false"'), 'off pressed false'); expect(off.includes('>启用本会话联网</span>'), 'off label visible'); expect(off.includes('aria-describedby='), 'described by help'); expect(off.includes('不修改 Agent') && off.includes('避免用命令反复抓取'), 'help shown inline with native-tool recommendation'); expect(off.includes('aria-pressed="false"') && off.includes('>启用本会话联网</span>'), 'toggle SSR state');
    const on = webHtml({ ...base, web_tools_enabled: true }); expect(on.includes('aria-pressed="true"') && on.includes('>本会话联网已开启</span>'), 'on pressed state and label'); expect(on.includes('仍受答复方式与 Environment 网络限制'), 'on help');
    const saving = webHtml({ ...base, web_tools_enabled: true }, { saving: true }); expect(saving.includes('aria-busy="true"') && saving.includes(' disabled='), 'saving marks busy and disables'); expect(saving.includes('正在保存…'), 'saving label');
    const disabled = webHtml(base, { disabled: true, hint: '本轮进行中，结束后可调整联网工具。' }); expect(disabled.includes(' disabled='), 'busy disables toggle'); expect(disabled.includes('title="本轮进行中，结束后可调整联网工具。"'), 'disabled explains reason via title');
    const error = webHtml(base, { error: '网络暂时不可用。' }); expect(error.includes('role="alert"') && error.includes('session-web-error') && error.includes('网络暂时不可用。'), 'inline web error alert');
    const inherited = webHtml({ ...base, agent: { tools: ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'] } }); expect(inherited.includes('Agent 已含联网') && !inherited.includes('session-web-toggle'), 'fully inherited Agent shows non-interactive status');
  });

  await startServer();
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'web_owner', password: 'YangCloud-Web-Owner-2026!', displayName: '联网开关测试所有者', workspaceName: '联网开关测试工作区' } }); expectStatus(setup, 200, 'owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'web_owner', password: 'YangCloud-Web-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'web_outsider', password: 'YangCloud-Web-Outsider-2026!', displayName: '另一工作区所有者', workspaceName: '隔离联网开关测试工作区' } }); expectStatus(other, 200, 'outsider register'); outsiderCookie = cookieFrom(other, 'outsider');
    boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.agents) && Array.isArray(boot.environments), 'bootstrap fixture available');
    const env = boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled'); expect(!!env, 'usable environment fixture');
    await check('new sessions expose web_tools_enabled false by default and ignore create-time opt-in', async () => {
      const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title: 'Web tools default', web_tools_enabled: true } }); expectStatus(r, 200, 'create session'); eq(r.body.web_tools_enabled, false, 'create always starts disabled (explicit update required)'); eq(row(r.body.id).web_tools_enabled, 0, 'stored integer zero');
      const again = await req('/api/v1/cloud/sessions/' + r.body.id, ownerCookie); expectStatus(again, 200, 'fetch session'); eq(again.body.web_tools_enabled, false, 'GET public flag');
      currentSession = r.body;
    });
    const created: any = currentSession; const id = created.id;
    await check('enabling persists and bumps once; event is additive, same-value repeat is a no-op', async () => {
      const before = (await req('/api/v1/cloud/sessions/' + id + '/events?limit=100', ownerCookie)).body.data; const old = row(id);
      const r = await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { web_tools_enabled: true } }); expectStatus(r, 200, 'enable'); eq(r.body.web_tools_enabled, true, 'response true'); eq(row(id).web_tools_enabled, 1, 'stored integer one'); expect(typeof r.body.updated_at === 'string' && r.body.updated_at !== old.updated_at, 'real change bumps updated_at'); eq(r.body.title, old.title, 'title untouched'); eq(r.body.response_mode, created.response_mode, 'response_mode not sticky-mutated'); eq(r.body.agent.id, old.agent_id, 'no Agent change'); eq(JSON.stringify(JSON.parse(row(id).agent_snapshot)), JSON.stringify(JSON.parse(old.agent_snapshot)), 'frozen Agent snapshot byte-identical');
      const after = (await req('/api/v1/cloud/sessions/' + id + '/events?limit=100', ownerCookie)).body.data; eq(after.length, before.length + 1, 'one event'); eq(JSON.stringify(after.slice(0, before.length)), JSON.stringify(before), 'prior events unchanged'); const next = after[after.length - 1]; eq(next.type, 'session.updated', 'event type'); eq(next.web_tools_enabled, true, 'event carries explicit boolean');
      const again = await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { web_tools_enabled: true } }); expectStatus(again, 200, 'idempotent enable'); eq(again.body.updated_at, r.body.updated_at, 'same value keeps updated_at'); eq(countEvents(id), after.length, 'same value appends no event');
    });
    await check('invalid values reject atomically before any combined field applies', async () => {
      const before = row(id); const count = countEvents(id);
      for (const value of [null, 1, 0, 'true', 'false', '', [], {}]) { const r = await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { web_tools_enabled: value } }); expectCode(r, 400, 'invalid_web_tools_enabled', 'invalid ' + JSON.stringify(value)); eq(r.body.error.message, 'web_tools_enabled 必须是布尔值 true 或 false。', 'exact message'); }
      const mixed = await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { title: 'SHOULD_NOT_SAVE', web_tools_enabled: 'false' } }); expectCode(mixed, 400, 'invalid_web_tools_enabled', 'mixed invalid'); eq(row(id).title, before.title, 'title untouched'); eq(row(id).web_tools_enabled, 1, 'flag untouched'); eq(row(id).updated_at, before.updated_at, 'updated_at untouched'); eq(countEvents(id), count, 'no event');
    });
    await check('active and terminated sessions keep a concurrency guard while invalid values remain validation errors', async () => {
      const before = row(id); const count = countEvents(id);
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('running', id));
      const bad = await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { web_tools_enabled: 'nope' } }); expectCode(bad, 400, 'invalid_web_tools_enabled', 'validation precedes busy guard');
      const busy = await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { web_tools_enabled: false } }); expectCode(busy, 409, 'session_busy', 'running guard'); eq(busy.body.error.type, 'conflict_error', 'conflict envelope'); eq(busy.body.error.message, '本轮尚未结束，暂时不能调整本会话联网工具。请等待智能体完成后再试。', 'actionable busy message');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('terminated', id));
      const stopped = await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { web_tools_enabled: false } }); expectCode(stopped, 409, 'session_busy', 'terminated guard');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(before.status, id)); eq(row(id).web_tools_enabled, 1, 'guard left flag unchanged'); eq(row(id).updated_at, before.updated_at, 'guard left updated_at unchanged'); eq(countEvents(id), count, 'guard left events unchanged');
    });
    await check('disabling clears the opt-in explicitly with a new event; repeated disable is a no-op', async () => {
      const enabledAt = row(id).updated_at; await sleep(5);
      const prior = countEvents(id); const off = await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { web_tools_enabled: false } }); expectStatus(off, 200, 'disable'); eq(off.body.web_tools_enabled, false, 'response false'); eq(row(id).web_tools_enabled, 0, 'stored zero'); eq(countEvents(id), prior + 1, 'one event for disable'); expect(off.body.updated_at !== enabledAt, 'disable bumps updated_at'); eq(off.body.updated_at, row(id).updated_at, 'response mirrors stored');
      const again = await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { web_tools_enabled: false } }); expectStatus(again, 200, 'idempotent disable'); eq(again.body.updated_at, off.body.updated_at, 'same timestamp'); eq(countEvents(id), prior + 1, 'no duplicate event');
    });
    await check('mixed valid fields update together once, and private/foreign requests cannot see or toggle', async () => {
      const r = await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { title: 'Web tools enabled and renamed', web_tools_enabled: true } }); expectStatus(r, 200, 'mixed update'); eq(r.body.title, 'Web tools enabled and renamed', 'title changed'); eq(r.body.web_tools_enabled, true, 'flag changed'); const count = countEvents(id); eq(count, 3, 'one event for the combined update: enable, disable, combined'); const last = (await req('/api/v1/cloud/sessions/' + id + '/events?limit=100', ownerCookie)).body.data.at(-1); eq(last.type, 'session.updated', 'event type'); eq(last.title, 'Web tools enabled and renamed', 'event title'); eq(last.web_tools_enabled, true, 'event flag');
      const before = row(id);
      expectStatus(await req('/api/v1/cloud/sessions/' + id, undefined, { method: 'POST', body: { web_tools_enabled: false } }), 401, 'anonymous'); expectStatus(await req('/api/v1/cloud/sessions/' + id, outsiderCookie), 404, 'foreign GET'); expectStatus(await req('/api/v1/cloud/sessions/' + id, outsiderCookie, { method: 'POST', body: { web_tools_enabled: false } }), 404, 'foreign update'); eq(JSON.stringify(row(id)), JSON.stringify(before), 'owner row untouched'); eq(countEvents(id), count, 'no foreign event');
      const outside = await req('/api/console/sessions?page=1&page_size=10&status=all', outsiderCookie); expectStatus(outside, 200, 'outsider list'); eq(outside.body.data.length, 0, 'isolated list empty');
    });
    await check('archived and soft-deleted sessions expose no update surface (404)', async () => {
      eq(sql(db => { db.prepare('UPDATE sessions SET archived_at = ? WHERE id = ?').run(new Date().toISOString(), id); return row(id).archived_at ? 'archived' : ''; }), 'archived', 'fixture archived'); const before = row(id); const count = countEvents(id);
      const r = await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { web_tools_enabled: false } }); expectStatus(r, 404, 'archived update hidden'); eq(row(id).web_tools_enabled, before.web_tools_enabled, 'archived flag unchanged'); eq(countEvents(id), count, 'archived no event');
      sql(db => { db.prepare('UPDATE sessions SET archived_at = NULL, deleted_at = ? WHERE id = ?').run(new Date().toISOString(), id); }); expectStatus(await req('/api/v1/cloud/sessions/' + id, ownerCookie, { method: 'POST', body: { web_tools_enabled: false } }), 404, 'soft-deleted hidden');
    });
  } finally { await stopServer(); }
  console.log('Session web tools checks: ' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
