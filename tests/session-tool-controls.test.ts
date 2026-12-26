import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { SESSION_CONTROLLABLE_TOOL_NAMES, normalizeSessionDisabledTools, sessionDisabledTools, applySessionDisabledTools } from '../server/src/session-tool-controls.ts';
import { addSessionWebTools } from '../server/src/session-web-tools.ts';
import { SESSION_CONTROLLABLE_TOOLS, sessionControllableAvailability, disabledToolsFromDraft } from '../web/src/features/session/toolControlsModel.ts';

// v4.83 per-session switches over six base tools: pure rules and isolated HTTP/SQLite.
// No provider calls, Docker turns or production data are used by these checks.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let passed = 0; let failed = 0;
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
async function check(name: string, fn: () => Promise<void> | void): Promise<void> { try { await fn(); passed++; console.log('  ok ' + name); } catch (e: any) { failed++; console.error('  FAIL ' + name + '\n' + String(e?.stack || e)); } }

let BASE = ''; let tempRoot = ''; let dataDir = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
type R = { status: number; body: any; text: string; headers: Headers };
async function req(p: string, cookie?: string, opts: { method?: string; body?: any } = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (cookie) headers.Cookie = cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + p, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, body, text, headers: response.headers };
}
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' envelope'); eq(r.body?.error?.code, code, label + ' code'); }
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-session-tool-controls-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-tool-controls-test', DEEPSEEK_API_KEY: 'invalid-tool-controls-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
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
function listEvents(id: string): any[] { return sql(db => db.prepare('SELECT type, payload FROM events WHERE session_id = ? ORDER BY seq ASC').all(id) as any[]).map(r => ({ ...JSON.parse(r.payload), type: r.type })); }

async function main(): Promise<void> {
  console.log('YangCloud session tool-controls tests — pure validation, availability, isolated HTTP/SQLite');
  await check('pure strict validation accepts only distinct controllable names in canonical order', () => {
    eq(SESSION_CONTROLLABLE_TOOL_NAMES.join(','), 'Bash,Read,Write,Edit,Glob,Grep', 'six controllable names');
    const reordered = normalizeSessionDisabledTools(['Grep', 'Bash', 'Edit']); expect(reordered.ok, 'valid reordered'); if (reordered.ok) eq(reordered.tools.join(','), 'Bash,Edit,Grep', 'canonical order');
    const empty = normalizeSessionDisabledTools([]); expect(empty.ok, 'empty restores'); if (empty.ok) eq(empty.tools.length, 0, 'empty canonical');
    for (const value of [null, undefined, 'Bash', 3, true, {}, [1], [null], ['Shell'], ['bash'], ['WebSearch'], ['MemoryWrite']]) {
      const r = normalizeSessionDisabledTools(value); expect(!r.ok, 'reject ' + JSON.stringify(value));
      if (!r.ok) { eq(r.code, 'invalid_disabled_tools', 'invalid code'); expect(r.message.includes('只能包含') || r.message.includes('必须是工具名数组'), 'actionable invalid type message'); }
    }
    const duplicate = normalizeSessionDisabledTools(['Bash', 'Read', 'Bash']); expect(!duplicate.ok, 'duplicates rejected'); if (!duplicate.ok) eq(duplicate.message, 'disabled_tools 中同一个工具名只能出现一次。', 'duplicate message');
    const wrong = normalizeSessionDisabledTools('Bash'); expect(!wrong.ok, 'scalar rejected'); if (!wrong.ok) eq(wrong.message, 'disabled_tools 必须是工具名数组，例如 ["Bash"]；传 [] 可恢复全部基础工具。', 'type message');
  });

  await check('stored values are read defensively and filtering never mutates the input or removes web tools', () => {
    eq(sessionDisabledTools({ disabled_tools: '["Grep","Bash","Unknown",4,"Bash"]' }).join(','), 'Bash,Grep', 'canonical filtered from JSON');
    eq(sessionDisabledTools({ disabled_tools: '{bad json' }).length, 0, 'malformed JSON disables nothing');
    eq(sessionDisabledTools({ disabled_tools: ['Edit', 'Read'] }).join(','), 'Read,Edit', 'array input canonicalized');
    eq(sessionDisabledTools({}).length, 0, 'absent default none');
    const input = ['Bash', 'Read', 'Write']; const out = applySessionDisabledTools(input, { disabled_tools: '["Bash","Write"]' });
    eq(out.join(','), 'Read', 'remaining base tool'); eq(input.join(','), 'Bash,Read,Write', 'input untouched');
    const enabledWeb = addSessionWebTools(['Bash', 'Glob'], 1); const filtered = applySessionDisabledTools(enabledWeb, { disabled_tools: '["Bash"]' });
    expect(!filtered.includes('Bash') && filtered.includes('Glob'), 'base filter'); expect(filtered.includes('WebSearch') && filtered.includes('WebFetch'), 'web tools separate and preserved');
    const offWeb = applySessionDisabledTools(addSessionWebTools(['Bash'], 0), { disabled_tools: '["Bash"]' }); eq(offWeb.length, 0, 'both sets off yields no core tool');
    const allOff = applySessionDisabledTools(addSessionWebTools(['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep'], 0), { disabled_tools: '["Bash","Read","Write","Edit","Glob","Grep"]' }); eq(allOff.length, 0, 'all six can be omitted');
  });

  await check('frontend availability mirrors Agent snapshot and only omits available tools', () => {
    eq(SESSION_CONTROLLABLE_TOOLS.map(t => t.name).join(','), SESSION_CONTROLLABLE_TOOL_NAMES.join(','), 'same six names');
    expect(SESSION_CONTROLLABLE_TOOLS.every(t => t.label.length > 0 && t.description.length > 0), 'labels and descriptions present');
    const emptyAgent = sessionControllableAvailability({ tools: [] }); eq(Object.values(emptyAgent).filter(Boolean).length, 6, 'empty snapshot falls back to six');
    const subset = sessionControllableAvailability({ tools: ['Bash', 'Read', 'WebSearch'] }); eq(Object.keys(subset).filter(k => subset[k]).join(','), 'Bash,Read', 'only six subset available');
    const objects = sessionControllableAvailability({ tools: [{ enabled_tools: ['Write', 'Grep'] }] }); eq(Object.keys(objects).filter(k => objects[k]).join(','), 'Write,Grep', 'enabled_tools object form');
    eq(disabledToolsFromDraft({ tools: ['Bash', 'Read', 'Write'] }, ['Read']).join(','), 'Bash,Write', 'unchecking unavailable tools cannot be saved');
    eq(disabledToolsFromDraft({ tools: [] }, []).join(','), 'Bash,Read,Write,Edit,Glob,Grep', 'all six can be turned off');
  });

  await startServer();
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'tools_owner', password: 'YangCloud-Tools-Owner-2026!', displayName: '工具开关测试所有者', workspaceName: '工具开关测试工作区' } }); expectStatus(setup, 200, 'isolated owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'tools_owner', password: 'YangCloud-Tools-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); const ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'tools_outsider', password: 'YangCloud-Tools-Outsider-2026!', displayName: '另一空间所有者', workspaceName: '工具开关隔离验证空间' } }); expectStatus(other, 200, 'outsider register'); const outsiderCookie = cookieFrom(other, 'outsider');
    const boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.agents) && boot.agents.length > 0, 'bootstrap agent fixture'); const env = boot.environments.find((e: any) => !e.archived_at); expect(!!env, 'bootstrap environment fixture');
    const make = async (title: string, extra: any = {}) => { const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title, ...extra } }); expectStatus(r, 200, 'create ' + title); return r.body; };
    let mainSession: any; let guard: any;

    await check('new and fetched sessions expose disabled_tools [] and creation cannot inject it', async () => {
      mainSession = await make('工具开关主要夹具', { disabled_tools: ['Bash'] });
      eq(JSON.stringify(mainSession.disabled_tools), '[]', 'create-time field ignored'); eq(row(mainSession.id).disabled_tools, '[]', 'stored default empty JSON');
      const got = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie); expectStatus(got, 200, 'GET session'); eq(JSON.stringify(got.body.disabled_tools), '[]', 'GET exposes array');
      guard = await make('工具开关边界夹具'); eq(JSON.stringify(guard.disabled_tools), '[]', 'second session default');
    });

    await check('set persists canonical list, bumps once, emits session.updated and preserves the Agent snapshot', async () => {
      const before = row(mainSession.id); const snap = before.agent_snapshot; const beforeEvents = listEvents(mainSession.id); const oldUpdated = before.updated_at; await sleep(8);
      const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { disabled_tools: ['Grep', 'Bash'] } }); expectStatus(r, 200, 'set two disabled tools');
      eq(r.body.disabled_tools.join(','), 'Bash,Grep', 'canonical response'); eq(row(mainSession.id).disabled_tools, '["Bash","Grep"]', 'canonical stored JSON');
      expect(r.body.updated_at !== oldUpdated, 'real change bumps timestamp'); eq(r.body.updated_at, row(mainSession.id).updated_at, 'response timestamp mirrors stored');
      eq(row(mainSession.id).agent_snapshot, snap, 'frozen Agent snapshot unchanged'); eq(row(guard.id).disabled_tools, '[]', 'other session unchanged');
      eq(r.body.max_steps, mainSession.max_steps, 'step setting unchanged'); eq(r.body.response_mode, mainSession.response_mode, 'response mode unchanged');
      const events = listEvents(mainSession.id); eq(events.length, beforeEvents.length + 1, 'one new event'); const last = events[events.length - 1];
      eq(last.type, 'session.updated', 'event type'); eq(last.disabled_tools.join(','), 'Bash,Grep', 'event carries effective disabled tools');
      const got = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie); expectStatus(got, 200, 'GET after set'); eq(got.body.disabled_tools.join(','), 'Bash,Grep', 'GET persisted value');
    });

    await check('a reordered repeat is an idempotent no-op with no timestamp bump or event', async () => {
      const before = row(mainSession.id); const count = listEvents(mainSession.id).length;
      const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { disabled_tools: ['Grep', 'Bash'] } }); expectStatus(r, 200, 'repeat reordered');
      eq(r.body.disabled_tools.join(','), 'Bash,Grep', 'same canonical result'); eq(r.body.updated_at, before.updated_at, 'timestamp unchanged'); eq(row(mainSession.id).updated_at, before.updated_at, 'stored timestamp unchanged'); eq(listEvents(mainSession.id).length, count, 'no duplicate event');
    });

    await check('empty list restores all base tools, and repeating restore is idempotent', async () => { await sleep(8);
      const before = row(mainSession.id); const count = listEvents(mainSession.id).length;
      const reset = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { disabled_tools: [] } }); expectStatus(reset, 200, 'restore all');
      eq(JSON.stringify(reset.body.disabled_tools), '[]', 'response empty'); eq(row(mainSession.id).disabled_tools, '[]', 'stored empty canonical'); expect(reset.body.updated_at !== before.updated_at, 'restore bumps timestamp');
      const events = listEvents(mainSession.id); eq(events.length, count + 1, 'restore emits one event'); eq(events[events.length - 1].type, 'session.updated', 'restore event type'); eq(JSON.stringify(events[events.length - 1].disabled_tools), '[]', 'restore event payload');
      const again = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { disabled_tools: [] } }); expectStatus(again, 200, 'repeat restore'); eq(again.body.updated_at, reset.body.updated_at, 'same timestamp'); eq(listEvents(mainSession.id).length, count + 1, 'no extra event');
    });

    await check('invalid lists and mixed invalid requests reject atomically without touching any field', async () => {
      const before = row(mainSession.id); const count = listEvents(mainSession.id).length;
      for (const value of [null, 'Bash', 3, true, {}, [1], [null], ['Shell'], ['WebSearch'], ['Bash', 'Bash']]) {
        const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { disabled_tools: value } }); expectCode(r, 400, 'invalid_disabled_tools', 'invalid ' + JSON.stringify(value)); eq(r.body.error.type, 'invalid_request_error', 'invalid type field');
      }
      const mixed = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { title: 'SHOULD_NOT_SAVE', disabled_tools: ['Bash', 'Bash'] } }); expectCode(mixed, 400, 'invalid_disabled_tools', 'mixed invalid field'); eq(row(mainSession.id).title, before.title, 'mixed invalid leaves title untouched');
      eq(row(mainSession.id).disabled_tools, before.disabled_tools, 'stored value untouched'); eq(row(mainSession.id).updated_at, before.updated_at, 'timestamp untouched'); eq(listEvents(mainSession.id).length, count, 'events untouched');
      await sleep(8); const set = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { disabled_tools: ['Read'] } }); expectStatus(set, 200, 'set one for guard checks');
    });

    await check('running, terminated, archived and deleted sessions reject changes, with validation still first', async () => {
      const before = row(mainSession.id); const count = listEvents(mainSession.id).length;
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('running', mainSession.id));
      const invalidBusy = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { disabled_tools: 'bogus' } }); expectCode(invalidBusy, 400, 'invalid_disabled_tools', 'validation precedes busy guard');
      const busy = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { disabled_tools: ['Bash'] } }); expectCode(busy, 409, 'session_busy', 'running guard'); eq(busy.body.error.type, 'conflict_error', 'conflict error type'); eq(busy.body.error.message, '本轮尚未结束，暂时不能调整本会话的工具设置。请等待智能体完成后再试。', 'busy message');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('terminated', mainSession.id));
      const terminated = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { disabled_tools: ['Bash'] } }); expectCode(terminated, 409, 'session_busy', 'terminated guard');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(before.status, mainSession.id)); eq(row(mainSession.id).disabled_tools, before.disabled_tools, 'guards leave stored value'); eq(row(mainSession.id).updated_at, before.updated_at, 'guards leave timestamp'); eq(listEvents(mainSession.id).length, count, 'guards leave events');
      const guardBefore = row(guard.id); const guardEvents = listEvents(guard.id).length;
      sql(db => db.prepare('UPDATE sessions SET archived_at = ? WHERE id = ?').run(new Date().toISOString(), guard.id));
      expectStatus(await req('/api/v1/cloud/sessions/' + guard.id, ownerCookie, { method: 'POST', body: { disabled_tools: ['Bash'] } }), 404, 'archived update hidden'); eq(row(guard.id).disabled_tools, guardBefore.disabled_tools, 'archived value untouched'); eq(listEvents(guard.id).length, guardEvents, 'archived adds no event');
      sql(db => db.prepare('UPDATE sessions SET archived_at = NULL, deleted_at = ? WHERE id = ?').run(new Date().toISOString(), guard.id));
      expectStatus(await req('/api/v1/cloud/sessions/' + guard.id, ownerCookie, { method: 'POST', body: { disabled_tools: ['Bash'] } }), 404, 'soft-deleted update hidden'); eq(row(guard.id).disabled_tools, guardBefore.disabled_tools, 'deleted value untouched');
    });

    await check('anonymous and foreign workspace requests cannot read or change the choice', async () => {
      const before = row(mainSession.id); const count = listEvents(mainSession.id).length;
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, undefined, { method: 'POST', body: { disabled_tools: ['Bash'] } }), 401, 'anonymous POST');
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, outsiderCookie, { method: 'POST', body: { disabled_tools: ['Bash'] } }), 404, 'foreign POST');
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, outsiderCookie), 404, 'foreign GET');
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie), 200, 'owner GET');
      eq(row(mainSession.id).disabled_tools, before.disabled_tools, 'auth attempts leave stored value'); eq(listEvents(mainSession.id).length, count, 'auth attempts leave events');
    });
  } finally { await stopServer(); }
}

try { await main(); } catch (e: any) { failed++; console.error('FATAL ' + String(e?.stack || e)); }
console.log('session-tool-controls: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
