import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { SESSION_INSTRUCTIONS_MAX_CHARS, normalizeSessionInstructions, sessionInstructions } from '../server/src/session-instructions.ts';

// v4.84 per-session user instructions: pure normalization plus an isolated HTTP/SQLite contract.
// These checks never invoke a model, Docker or production data.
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
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-session-instructions-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-session-instructions-test', DEEPSEEK_API_KEY: 'invalid-session-instructions-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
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
function ledgerCount(): number { return Number((sql(db => db.prepare('SELECT COUNT(*) AS n FROM usage_ledger').get()) as any).n); }

async function main(): Promise<void> {
  console.log('YangCloud session instructions tests — pure rules and isolated HTTP/SQLite contract');
  await check('pure Unicode/whitespace normalization, strict types and character limits', () => {
    eq(SESSION_INSTRUCTIONS_MAX_CHARS, 4000, 'max constant');
    const value = '  第一行\r\n第二行\r第三行\u0000  ';
    const ok = normalizeSessionInstructions(value); expect(ok.ok, 'string accepted'); if (ok.ok) eq(ok.value, '第一行\n第二行\n第三行', 'CRLF/CR normalized, NUL removed, trimmed');
    const semantic = normalizeSessionInstructions('甲\n\n  乙  \n丙'); expect(semantic.ok, 'internal whitespace sample'); if (semantic.ok) eq(semantic.value, '甲\n\n  乙  \n丙', 'internal newlines and indentation are preserved');
    for (const blank of [null, '', '   ', ' \r\n\t ', '\u0000  ']) { const r = normalizeSessionInstructions(blank); expect(r.ok, 'blank accepted'); if (r.ok) eq(r.value, '', 'blank clears ' + JSON.stringify(blank)); }
    for (const invalid of [undefined, 0, 24, true, false, {}, [], ['Bash']]) { const r = normalizeSessionInstructions(invalid); expect(!r.ok, 'non-string rejected ' + String(invalid)); if (!r.ok) { eq(r.code, 'invalid_session_instructions', 'type code'); eq(r.message, 'user_instructions 必须是一段文字或 null；传 null 或空字符串可清除本会话补充要求。', 'type message'); } }
    const max = normalizeSessionInstructions('😀'.repeat(4000)); expect(max.ok, '4000 astral Unicode code points fit'); if (max.ok) eq(Array.from(max.value).length, 4000, 'counts code points, not UTF-16 units');
    const tooLong = normalizeSessionInstructions('😀'.repeat(4001)); expect(!tooLong.ok, '4001 rejected'); if (!tooLong.ok) { eq(tooLong.code, 'session_instructions_too_long', 'length code'); eq(tooLong.message, '本会话补充要求最多 4000 个字符；请缩短后再保存。原要求没有变化。', 'length message'); }
    eq(sessionInstructions({ user_instructions: 'ok' }), 'ok', 'defensive read'); eq(sessionInstructions({ user_instructions: null }), '', 'missing value is empty'); eq(sessionInstructions(null), '', 'null session is empty');
  });

  await startServer();
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'instructions_owner', password: 'YangCloud-Instructions-Owner-2026!', displayName: '补充要求测试所有者', workspaceName: '补充要求测试工作区' } }); expectStatus(setup, 200, 'isolated owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'instructions_owner', password: 'YangCloud-Instructions-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); const ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'instructions_outsider', password: 'YangCloud-Instructions-Outsider-2026!', displayName: '另一空间所有者', workspaceName: '补充要求隔离验证空间' } }); expectStatus(other, 200, 'outsider register'); const outsiderCookie = cookieFrom(other, 'outsider');
    const boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.agents) && boot.agents.length > 0, 'bootstrap agent fixture'); const env = boot.environments.find((e: any) => !e.archived_at); expect(!!env, 'bootstrap environment fixture');
    const make = async (title: string, extra: any = {}) => { const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title, ...extra } }); expectStatus(r, 200, 'create ' + title); return r.body; };
    let mainSession: any; let guard: any; let normalized = '';

    await check('new and fetched sessions default to empty instructions; create cannot inject them', async () => {
      mainSession = await make('补充要求主要夹具', { user_instructions: '创建时不应注入' });
      eq(mainSession.user_instructions, '', 'create-time field ignored'); eq(row(mainSession.id).user_instructions, '', 'new row default empty');
      const got = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie); expectStatus(got, 200, 'GET new session'); eq(got.body.user_instructions, '', 'GET exposes empty guidance');
      guard = await make('补充要求隔离夹具'); eq(guard.user_instructions, '', 'second session also empty');
      const mixed = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: boot.agents[0].id, environment_id: env.id, title: '含非法创建字段', user_instructions: 123 } }); expectStatus(mixed, 200, 'valid create ignores invalid create-time injection'); eq(mixed.body.user_instructions, '', 'invalid create-time value not persisted');
      const warm = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { max_steps: 24, response_mode: 'consult', web_tools_enabled: true, pinned: true } }); expectStatus(warm, 200, 'set other session controls');
      eq(warm.body.max_steps, 24, 'other control max_steps'); eq(warm.body.response_mode, 'consult', 'other control response mode'); eq(warm.body.web_tools_enabled, true, 'other control web opt-in');
    });

    await check('explicit text persists on only one session, bumps once, emits session.updated and preserves all other state', async () => {
      normalized = '回答先给结论，再解释依据。\n文件路径要写完整。\n\n  保持原有缩进。';
      const before = row(mainSession.id); const guardBefore = row(guard.id); const snap = before.agent_snapshot; const beforeEvents = listEvents(mainSession.id); const ledgerBefore = ledgerCount(); await sleep(8);
      const posted = '  ' + normalized.replace(/\n/g, '\r\n') + '  ';
      const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: posted } }); expectStatus(r, 200, 'set instructions');
      eq(r.body.user_instructions, normalized, 'response carries canonical saved text'); eq(row(mainSession.id).user_instructions, normalized, 'stored canonical text');
      expect(r.body.updated_at !== before.updated_at, 'real change bumps updated_at'); eq(r.body.updated_at, row(mainSession.id).updated_at, 'response mirrors stored timestamp');
      eq(row(mainSession.id).agent_snapshot, snap, 'frozen Agent snapshot byte-identical'); eq(r.body.title, before.title, 'title untouched'); eq(r.body.max_steps, 24, 'max_steps untouched'); eq(r.body.max_steps_source, 'session', 'max_steps source untouched'); eq(r.body.response_mode, 'consult', 'effective response mode untouched'); eq(r.body.web_tools_enabled, true, 'web opt-in untouched'); eq(row(mainSession.id).pinned_at, before.pinned_at, 'pin untouched'); eq(r.body.usage.total_credits, Number(before.total_credits || 0), 'usage credits untouched'); eq(ledgerCount(), ledgerBefore, 'no model usage ledger row created');
      const events = listEvents(mainSession.id); eq(events.length, beforeEvents.length + 1, 'exactly one new event'); const last = events[events.length - 1]; eq(last.type, 'session.updated', 'event type'); eq(last.user_instructions, normalized, 'event carries saved text'); eq(last.title, before.title, 'event still identifies session');
      eq(row(guard.id).user_instructions, '', 'other session untouched'); eq(row(guard.id).updated_at, guardBefore.updated_at, 'other session timestamp untouched'); eq(listEvents(guard.id).length, 0, 'guard session receives no event');
      const got = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie); expectStatus(got, 200, 'GET after set'); eq(got.body.user_instructions, normalized, 'GET persisted instructions');
    });

    await check('repeating the same canonical value (even with CRLF/padding) is an idempotent no-op', async () => {
      const before = row(mainSession.id); const events = listEvents(mainSession.id).length; await sleep(8);
      const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: '\r\n ' + normalized.replace(/\n/g, '\r\n') + '  \n' } }); expectStatus(r, 200, 'repeat canonical value');
      eq(r.body.user_instructions, normalized, 'saved value unchanged'); eq(r.body.updated_at, before.updated_at, 'same timestamp'); eq(row(mainSession.id).updated_at, before.updated_at, 'stored timestamp untouched'); eq(listEvents(mainSession.id).length, events, 'no duplicate event');
    });

    await check('invalid values, atomic mixed updates and busy/terminated guards reject without changing state', async () => {
      const before = row(mainSession.id); const events = listEvents(mainSession.id).length;
      const invalidMessage = 'user_instructions 必须是一段文字或 null；传 null 或空字符串可清除本会话补充要求。';
      for (const value of [123, true, {}, [], ['x']]) { const r = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: value } }); expectCode(r, 400, 'invalid_session_instructions', 'invalid ' + JSON.stringify(value)); eq(r.body.error.message, invalidMessage, 'invalid type message'); }
      const tooLong = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: 'x'.repeat(4001) } }); expectCode(tooLong, 400, 'session_instructions_too_long', 'over limit'); eq(tooLong.body.error.message, '本会话补充要求最多 4000 个字符；请缩短后再保存。原要求没有变化。', 'over-limit message');
      const mixed = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { title: 'SHOULD_NOT_SAVE', user_instructions: 123 } }); expectCode(mixed, 400, 'invalid_session_instructions', 'mixed invalid field'); eq(row(mainSession.id).title, before.title, 'mixed invalid leaves title untouched');
      eq(row(mainSession.id).user_instructions, normalized, 'invalid attempts leave saved value'); eq(row(mainSession.id).updated_at, before.updated_at, 'invalid attempts leave timestamp'); eq(listEvents(mainSession.id).length, events, 'invalid attempts leave events');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('running', mainSession.id));
      const invalidBusy = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: 123, title: 'SHOULD_NOT_SAVE' } }); expectCode(invalidBusy, 400, 'invalid_session_instructions', 'validation precedes busy guard'); eq(row(mainSession.id).title, before.title, 'invalid busy leaves title untouched');
      const busy = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: '本轮不应保存的要求' } }); expectCode(busy, 409, 'session_busy', 'running turn guard'); eq(busy.body.error.type, 'conflict_error', 'conflict error type'); eq(busy.body.error.message, '本轮尚未结束，暂时不能调整本会话补充要求。请等待智能体完成后再试。', 'busy message');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run('terminated', mainSession.id));
      const terminated = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: '终止后不应保存的要求' } }); expectCode(terminated, 409, 'session_busy', 'terminated guard');
      sql(db => db.prepare('UPDATE sessions SET status = ? WHERE id = ?').run(before.status, mainSession.id));
      eq(row(mainSession.id).user_instructions, normalized, 'guards leave saved value'); eq(row(mainSession.id).updated_at, before.updated_at, 'guards leave timestamp'); eq(listEvents(mainSession.id).length, events, 'guards leave events');
    });

    await check('null, whitespace-only and empty strings clear; repeated clearing is idempotent', async () => {
      const before = row(mainSession.id); let events = listEvents(mainSession.id).length; await sleep(8);
      const reset = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: null } }); expectStatus(reset, 200, 'clear with null');
      eq(reset.body.user_instructions, '', 'null clears public value'); eq(row(mainSession.id).user_instructions, '', 'null clears stored value'); expect(reset.body.updated_at !== before.updated_at, 'real clear bumps timestamp');
      const afterClear = listEvents(mainSession.id); eq(afterClear.length, events + 1, 'clear emits one event'); eq(afterClear[afterClear.length - 1].type, 'session.updated', 'clear event type'); eq(afterClear[afterClear.length - 1].user_instructions, '', 'clear event carries empty value'); events = afterClear.length;
      const again = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: null } }); expectStatus(again, 200, 'repeat null'); eq(again.body.updated_at, reset.body.updated_at, 'repeat null keeps timestamp'); eq(listEvents(mainSession.id).length, events, 'repeat null emits no event');
      const blank = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: ' \r\n\t ' } }); expectStatus(blank, 200, 'whitespace-only'); eq(blank.body.user_instructions, '', 'whitespace normalizes to empty'); eq(blank.body.updated_at, reset.body.updated_at, 'blank when already empty is a no-op');
      const nextText = '再次设置的要求\n- 第二行'; const next = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: nextText } }); expectStatus(next, 200, 'set again'); eq(next.body.user_instructions, nextText, 'value set again');
      const clearedByEmpty = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: '' } }); expectStatus(clearedByEmpty, 200, 'clear with empty string'); eq(clearedByEmpty.body.user_instructions, '', 'empty string clears'); eq(row(mainSession.id).user_instructions, '', 'stored value empty after explicit clear'); eq(listEvents(mainSession.id).length, events + 2, 'set and empty clear emitted exactly two events');
    });

    await check('the inclusive 4000-code-point boundary saves exactly; 4001 is rejected without mutation', async () => {
      const boundary = '😀'.repeat(4000); const before = row(mainSession.id); await sleep(8);
      const ok = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: boundary } }); expectStatus(ok, 200, 'save 4000 astral chars'); eq(ok.body.user_instructions, boundary, 'exact boundary persisted'); eq(row(mainSession.id).user_instructions, boundary, 'stored boundary'); eq(Array.from(ok.body.user_instructions).length, 4000, 'code-point count is 4000');
      const after = row(mainSession.id); const events = listEvents(mainSession.id).length; const rejected = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: boundary + '😀', title: 'SHOULD_NOT_SAVE' } }); expectCode(rejected, 400, 'session_instructions_too_long', '4001 astral chars'); eq(row(mainSession.id).user_instructions, boundary, 'over limit leaves boundary untouched'); eq(row(mainSession.id).updated_at, after.updated_at, 'over limit timestamp untouched'); eq(row(mainSession.id).title, before.title, 'over limit leaves title untouched'); eq(listEvents(mainSession.id).length, events, 'over limit adds no event');
      const clear = await req('/api/v1/cloud/sessions/' + mainSession.id, ownerCookie, { method: 'POST', body: { user_instructions: null } }); expectStatus(clear, 200, 'cleanup boundary'); eq(clear.body.user_instructions, '', 'boundary cleared');
    });

    await check('anonymous, foreign-workspace, archived and soft-deleted sessions cannot read or change instructions', async () => {
      const before = row(mainSession.id); const events = listEvents(mainSession.id).length;
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, undefined, { method: 'POST', body: { user_instructions: '匿名不应保存' } }), 401, 'anonymous POST');
      expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, outsiderCookie, { method: 'POST', body: { user_instructions: '异空间不应保存' } }), 404, 'foreign POST'); expectStatus(await req('/api/v1/cloud/sessions/' + mainSession.id, outsiderCookie), 404, 'foreign GET');
      eq(row(mainSession.id).user_instructions, before.user_instructions, 'auth attempts leave stored value'); eq(listEvents(mainSession.id).length, events, 'auth attempts leave events');
      const guardBefore = row(guard.id); sql(db => db.prepare('UPDATE sessions SET archived_at = ? WHERE id = ?').run(new Date().toISOString(), guard.id)); const archivedCount = listEvents(guard.id).length;
      expectStatus(await req('/api/v1/cloud/sessions/' + guard.id, ownerCookie, { method: 'POST', body: { user_instructions: '归档后不应保存' } }), 404, 'archived update hidden'); eq(row(guard.id).user_instructions, guardBefore.user_instructions, 'archived value untouched'); eq(listEvents(guard.id).length, archivedCount, 'archived adds no event');
      sql(db => db.prepare('UPDATE sessions SET archived_at = NULL, deleted_at = ? WHERE id = ?').run(new Date().toISOString(), guard.id));
      expectStatus(await req('/api/v1/cloud/sessions/' + guard.id, ownerCookie, { method: 'POST', body: { user_instructions: '删除后不应保存' } }), 404, 'soft-deleted update hidden'); eq(row(guard.id).user_instructions, guardBefore.user_instructions, 'deleted value untouched');
    });
  } finally { await stopServer(); }
}

try { await main(); } catch (e: any) { failed++; console.error('FATAL ' + String(e?.stack || e)); }
console.log('session-instructions: ' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;