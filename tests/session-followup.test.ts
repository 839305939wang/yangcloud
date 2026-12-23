import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FOLLOWUP_MAX_CHARS, normalizeFollowupText } from '../server/src/session-followups.ts';
import { queuedFollowupPreview, restoreCanceledFollowup } from '../web/src/features/session/queuedFollowup.ts';
import QueuedFollowupBar from '../web/src/features/session/QueuedFollowupBar.tsx';
import ChatComposer from '../web/src/features/session/ChatComposer.tsx';

// v4.69 explicit one plain-text next-turn queue: strict storage rules, SSR disclosure and isolated HTTP + SQLite.
// The promotion helper runs in a short child process so the normal runner never contacts a provider in this test.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = ''; let ownerCookie = ''; let outsiderCookie = ''; let dataDir = '';
type R = { status: number; body: any; text: string; headers: Headers };
let passed = 0; let failed = 0;
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectErr(r: R, status: number, type: string, code: string | undefined, message: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.type, type, label + ' type'); if (code !== undefined) eq(r.body?.error?.code, code, label + ' code'); else eq(r.body?.error?.code, undefined, label + ' default envelope has no custom code'); eq(r.body?.error?.message, message, label + ' message'); }
async function check(name: string, fn: () => void | Promise<void>): Promise<void> { try { await fn(); passed++; console.log('  ok ' + name); } catch (e: any) { failed++; console.error('  FAIL ' + name + String.fromCharCode(10) + String(e?.stack || e)); } }
async function req(p: string, cookie?: string, opts: { method?: string; body?: any } = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (cookie) headers.Cookie = cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + p, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }); const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-session-followup-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-session-followup-test', DEEPSEEK_API_KEY: 'invalid-session-followup-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited early (' + serverProc.exitCode + '): ' + serverLog.slice(-2200)); try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} if (i === 199) throw new Error('server not ready'); await sleep(100); }
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); timer.unref(); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}
function sql<T = any>(fn: (db: DatabaseSync) => T): T { const db = new DatabaseSync(path.join(dataDir, 'yangcloud.db')); try { db.exec('PRAGMA busy_timeout = 5000'); return fn(db); } finally { db.close(); } }
function pendingText(sid: string): string | null { const row = sql(db => db.prepare('SELECT text FROM session_followups WHERE session_id = ?').get(sid) as any); return row ? String(row.text) : null; }
function followupRows(sid: string): number { return Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM session_followups WHERE session_id = ?').get(sid) as any).n)); }
function count(table: string, sid: string): number { return Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM ' + table + ' WHERE session_id = ?').get(sid) as any).n)); }
function exhaust(sid: string): void { sql(db => db.prepare('UPDATE sessions SET model_credits = 1, budget = ? WHERE id = ?').run(JSON.stringify({ type: 'limit', max_credit_cost: '0.0001' }), sid)); }
async function waitTurn(sid: string): Promise<any> { for (let i = 0; i < 140; i++) { const t = sql(db => db.prepare('SELECT * FROM turns WHERE session_id = ? ORDER BY rowid DESC LIMIT 1').get(sid)); if (t && t.status !== 'queued' && t.status !== 'running') return t; await sleep(50); } throw new Error('turn did not settle: ' + sid); }
function dispatch(sid: string): string {
  const script = "import { dispatchQueuedFollowup } from './server/src/runner.ts'; import fs from 'node:fs'; const ok = dispatchQueuedFollowup(" + JSON.stringify(sid) + "); fs.writeSync(1, 'DISPATCH=' + String(ok) + String.fromCharCode(10)); process.exit(0);";
  const r = spawnSync(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['--eval', script], { cwd: ROOT, env: { ...process.env, YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0' }, encoding: 'utf8', timeout: 10000 });
  if (r.error) throw r.error; expect(r.status === 0, 'dispatch helper exit ' + r.status + ': ' + r.stderr);
  const hit = String(r.stdout).match(/DISPATCH=(true|false)/); expect(!!hit, 'dispatch helper printed result: ' + r.stdout + ' / ' + r.stderr); return String(hit![1]);
}

async function main(): Promise<void> {
  console.log('YangCloud session queued follow-up — strict text rules, inline disclosure, isolated HTTP + SQLite');
  await check('normalizer accepts text only and bounds Unicode characters after newline/NUL cleanup', () => {
    const ok = normalizeFollowupText('  \r\n第一行\r第二行\0  '); expect(ok.ok, 'valid string'); if (ok.ok) eq(ok.text, '第一行' + String.fromCharCode(10) + '第二行', 'CRLF/CR normalized, NUL removed, outer whitespace trimmed');
    const emoji = String.fromCodePoint(0x1F600); const max = normalizeFollowupText(emoji.repeat(FOLLOWUP_MAX_CHARS)); expect(max.ok, 'code-point max accepted'); if (max.ok) eq(Array.from(max.text).length, 200000, 'counts Unicode code points, not UTF-16 units');
    const over = normalizeFollowupText(emoji.repeat(FOLLOWUP_MAX_CHARS + 1)); expect(!over.ok, '501 rejected'); if (!over.ok) { eq(over.code, 'invalid_followup', 'code'); eq(over.message, '排队消息最多 200000 个字符；请缩短后再试，草稿仍会保留。', 'recoverable length message'); }
    const blank = normalizeFollowupText(' \r\n\0 '); expect(!blank.ok, 'blank rejected'); if (!blank.ok) eq(blank.message, '排队消息不能为空；请先写下要在下一轮发送的文字。', 'blank message');
    eq(FOLLOWUP_MAX_CHARS, 200000, 'limit documented');
    for (const bad of [undefined, null, 42, true, false, [], {}, { text: 'x' }, ['text']]) { const r = normalizeFollowupText(bad); expect(!r.ok, 'reject ' + JSON.stringify(bad)); if (!r.ok) { eq(r.code, 'invalid_followup', 'non-string code'); eq(r.message, '排队消息必须是一段文字。', 'plain text only'); } }
  });
  await check('preview and withdrawal restore preserve all text, existing draft and ordering', () => {
    const multiline = '  第一行' + String.fromCharCode(10) + '第二行   多个空格'; eq(queuedFollowupPreview(multiline), '第一行 第二行 多个空格', 'single-line bounded preview only');
    const long = '长'.repeat(181); eq(queuedFollowupPreview(long), '长'.repeat(180) + '…', '181 code points become 180 ellipsis');
    eq(JSON.stringify(restoreCanceledFollowup('   ', '排队原文')), JSON.stringify({ text: '排队原文', merged: false }), 'empty draft gets queued text');
    eq(JSON.stringify(restoreCanceledFollowup('现有草稿', '排队原文')), JSON.stringify({ text: '排队原文' + String.fromCharCode(10, 10) + '现有草稿', merged: true }), 'queued original placed ahead of preserved existing draft');
  });
  await check('inline bar exposes full text, polite status, native cancel label and escapes untrusted characters', () => {
    const text = '下一轮核对 <img src=x onerror=alert(1)> & 证据';
    const html = renderToStaticMarkup(React.createElement(QueuedFollowupBar, { followup: { id: 'fup_qa', text, characters: 34, created_at: '2026-12-23T00:00:00.000Z' }, canceling: false, onCancel: () => {} }));
    expect(html.includes('class="composer-queue" role="region" aria-label="下一轮排队消息"'), 'named composer region'); expect(html.includes('role="status" aria-live="polite"'), 'live status for queued title'); expect(html.includes('下一轮已排队') && html.includes('34 个字符'), 'characters and state visible'); expect(html.includes('type="button"') && html.includes('aria-label="撤回排队消息：下一轮核对 &lt;img'), 'native cancel names preview'); expect(!html.includes('<img src=x'), 'masks markup'); expect(html.includes('&lt;img src=x onerror=alert(1)&gt; &amp; 证据'), 'escapes full queued text'); expect(html.includes('tabindex="0"') && html.includes('aria-label="排队消息全文"'), 'long full text is keyboard reachable'); expect(html.includes('当前回合结束后自动作为新消息发送，只排入文字。停止本轮不会撤回这条排队消息；可在发送前点“撤回”。'), 'truthful auto-send and stop limits');
    const busy = renderToStaticMarkup(React.createElement(QueuedFollowupBar, { followup: { id: 'fup_qa', text, characters: 34, created_at: '2026-12-23T00:00:00.000Z' }, canceling: true, onCancel: () => {} })); expect(busy.includes('disabled=""') && busy.includes('spin'), 'withdraw pending disables action and shows progress');
  });
  await check('composer offers explicit queue button only in a busy turn and explains blocked states', () => {
    const noop = () => {}; const props: any = { session: { id: 'sess_busy_qa', status: 'running', response_mode: 'execute', _ui: { model_name: '测试模型' }, queued_followup: null }, busy: true, cannotSend: false, input: '下一条文字草稿', setInput: noop, draftStatus: 'dirty', draftRestored: false, sending: false, stopping: false, actionError: '', onSend: noop, onStop: noop, pendingImages: [], uploadingImages: false, onAddImages: noop, onRemoveImage: noop, onRetryImage: noop, modeSaving: false, modeError: '', onModeChange: noop, onQueue: noop, onCancelQueued: noop };
    const html = renderToStaticMarkup(React.createElement(ChatComposer, props)); expect(html.includes('class="btn btn-primary btn-sm composer-queue-send"') && html.includes('aria-label="排队下一轮"') && html.includes('排队下一轮'), 'explicit queued-next button'); expect(!html.includes('composer-queue-send" disabled'), 'button enabled with plain text'); expect(html.includes('把输入框里的文字排到当前回合之后；本轮结束后自动发送，不会立即调用模型。'), 'helper does not promise immediate send');
    const empty = renderToStaticMarkup(React.createElement(ChatComposer, { ...props, input: '   ' })); expect(empty.includes('composer-queue-send" disabled=""') && empty.includes('先写下要在下一轮自动发送的文字'), 'blank input blocked and explained');
    const imageBlocked = renderToStaticMarkup(React.createElement(ChatComposer, { ...props, pendingImages: [{ localId: 'l1', name: 'qa.png', previewUrl: 'blob:qa', status: 'uploading' }] })); expect(imageBlocked.includes('composer-queue-send" disabled=""') && imageBlocked.includes('排队仅支持文字'), 'pending image blocks text-only queue');
    const idle = renderToStaticMarkup(React.createElement(ChatComposer, { ...props, busy: false, session: { ...props.session, status: 'idle' }, sending: false })); expect(!idle.includes('composer-queue-send'), 'idle composer uses normal send, no queue affordance');
    const pending = renderToStaticMarkup(React.createElement(ChatComposer, { ...props, session: { ...props.session, queued_followup: { id: 'fup_qa', text: '等待下一轮', characters: 5, created_at: '2026-12-23T00:00:00.000Z' } } })); expect(pending.includes('下一轮已排队') && pending.includes('等待下一轮') && pending.includes('composer-queue-send" disabled=""'), 'existing queue visible while follow-up draft remains editable');
    const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8'); expect(css.includes('.composer-queue { margin-bottom: 8px; padding: 10px 12px; border: 1px solid #b5ccb8;'), 'scoped warm-green queue card'); expect(css.includes('.composer-queue .composer-queue-cancel { min-height: 44px; padding: 0 13px; font-size: 12px; }'), 'mobile withdraw target 44px');
  });

  await startServer();
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'followup_owner', password: 'YangCloud-Followup-Owner-2026!', displayName: '排队测试所有者', workspaceName: '排队测试工作区' } }); expectStatus(setup, 200, 'owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'followup_owner', password: 'YangCloud-Followup-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'followup_outsider', password: 'YangCloud-Followup-Outsider-2026!', displayName: '另一工作区所有者', workspaceName: '隔离排队测试工作区' } }); expectStatus(other, 200, 'outsider register'); outsiderCookie = cookieFrom(other, 'outsider');
    const boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.agents) && Array.isArray(boot.environments), 'bootstrap arrays');
    const env = boot.environments.find((e: any) => !e.archived_at); expect(!!env, 'env fixture'); const agent = boot.agents[0];
    const createIdle = async (title: string): Promise<string> => { const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: agent.id, environment_id: env.id, title, response_mode: 'direct' } }); expectStatus(r, 200, 'create ' + title); const sid = r.body.id; exhaust(sid); expectStatus(await req('/api/v1/cloud/sessions/' + sid + '/events', ownerCookie, { method: 'POST', body: { events: [{ type: 'user.message', content: [{ type: 'text', text: '先完成当前回合。' }] }] } }), 200, 'seed turn'); await waitTurn(sid); return sid; };
    const setRunning = async (sid: string): Promise<void> => { const ev = String(sql(db => (db.prepare('SELECT id FROM events WHERE session_id = ? ORDER BY seq LIMIT 1').get(sid) as any).id)); sql(db => { db.prepare("INSERT INTO turns (id, session_id, user_event_id, status, answer_only, created_at, started_at) VALUES (?, ?, ?, 'running', 0, ?, ?)").run('turn_busy_' + sid, sid, ev, '2026-12-23T01:00:00.000Z', '2026-12-23T01:00:01.000Z'); db.prepare("UPDATE sessions SET status = 'running', stop_reason = NULL WHERE id = ?").run(sid); }); };
    const setSettled = (sid: string, status = 'completed', stopReason = 'end_turn') => { sql(db => { db.prepare("UPDATE turns SET status = ?, ended_at = ? WHERE id = ?").run(status, '2026-12-23T01:00:02.000Z', 'turn_busy_' + sid); db.prepare("UPDATE sessions SET status = 'idle', stop_reason = ? WHERE id = ?").run(JSON.stringify({ type: stopReason }), sid); }); };
    const busy = await createIdle('排队验收｜当前回合进行中'); await setRunning(busy);
    const followPath = '/api/v1/cloud/sessions/' + busy + '/followups';
    const postF = (p: string, body: any, cookie = ownerCookie) => req(p, cookie, { method: 'POST', body });
    const snapshot = () => JSON.stringify({ events: count('events', busy), messages: count('chat_messages', busy), turns: count('turns', busy) });
    await check('busy text enqueue is durable, visible, metadata-only and independent of transcript/events', async () => {
      const beforeCounts = snapshot(); const beforeAgent = (await req('/api/v1/cloud/sessions/' + busy, ownerCookie)).body.agent; const beforeEvents = count('events', busy);
      const raw = '  下一轮只核对来源。\r\n保留第二行 😀  '; const r = await postF(followPath, { text: raw }); expectStatus(r, 200, 'enqueue accepted'); eq(r.body.data.queued, true, 'queued now'); eq(r.body.data.followup.text, '下一轮只核对来源。' + String.fromCharCode(10) + '保留第二行 😀', 'normalized queued text'); eq(r.body.data.followup.characters, Array.from(r.body.data.followup.text).length, 'public code point count'); eq(r.body.session.queued_followup.id, r.body.data.followup.id, 'session exposes queue'); eq(snapshot(), beforeCounts, 'no event, chat message, or turn written'); eq(count('events', busy), beforeEvents, 'no canonical user message before promotion'); eq(JSON.stringify(r.body.session.agent), JSON.stringify(beforeAgent), 'Agent untouched');
      const detail = (await req('/api/v1/cloud/sessions/' + busy, ownerCookie)).body; eq(detail.queued_followup.text, r.body.data.followup.text, 'detail persists after fresh read'); eq(detail.status, 'running', 'does not pretend turn ended');
      const second = await postF(followPath, { text: '第二条不应覆盖' }); expectErr(second, 409, 'conflict_error', 'followup_full', '已有一条排队消息；请先撤回，再保存新的排队消息。', 'second pending rejected'); eq((await req('/api/v1/cloud/sessions/' + busy, ownerCookie)).body.queued_followup.text, r.body.data.followup.text, 'first preserved unchanged'); eq(snapshot(), beforeCounts, 'rejection caused no writes');
      const ordinary = await req('/api/v1/cloud/sessions/' + busy + '/events', ownerCookie, { method: 'POST', body: { events: [{ type: 'user.message', content: [{ type: 'text', text: '普通发送' }] }] } }); expectErr(ordinary, 409, 'conflict_error', undefined, 'Session 当前正在运行一个 turn，请等待完成后再发送用户消息，或使用 busy_mode:"steer"。', 'ordinary send remains rejected while busy');
      const list = (await req('/api/console/sessions?page=1&page_size=10', ownerCookie)).body; const row = list.data.find((x: any) => x.id === busy); expect(!!row && row.queued_followup.text === r.body.data.followup.text, 'console list carries same persistent queue');
    });
    await check('invalid text, foreign/deleted sessions and wrong HTTP guards are atomic and actionable', async () => {
      const before = snapshot(); const badCases: any[] = [{}, { text: null }, { text: 1 }, { text: true }, { text: [] }, { text: {} }, { text: ' \r\n ' }, { text: '字'.repeat(FOLLOWUP_MAX_CHARS + 1) }];
      for (const body of badCases) { const r = await postF(followPath, body); expectStatus(r, 400, 'invalid queue input'); eq(r.body.error.type, 'invalid_request_error', 'invalid envelope'); eq(r.body.error.code, 'invalid_followup', 'invalid code'); }
      const tooLong = await postF(followPath, { text: '字'.repeat(FOLLOWUP_MAX_CHARS + 1) }); eq(tooLong.body.error.message, '排队消息最多 200000 个字符；请缩短后再试，草稿仍会保留。', 'length message');
      const badType = await postF(followPath, { text: 5 }); eq(badType.body.error.message, '排队消息必须是一段文字。', 'type message');
      eq(snapshot(), before, 'invalid inputs never alter rows'); const anonymous = await postF(followPath, { text: 'anonymous' }, ''); expectStatus(anonymous, 401, 'auth required'); const foreign = await postF(followPath, { text: 'foreign' }, outsiderCookie); expectErr(foreign, 404, 'not_found_error', undefined, 'Session 不存在。', 'foreign hidden');
      sql(db => db.prepare("UPDATE sessions SET archived_at = ? WHERE id = ?").run('2026-12-23T01:01:00.000Z', busy)); expectStatus(await postF(followPath, { text: 'archived' }), 404, 'archived refuses enqueue'); sql(db => db.prepare('UPDATE sessions SET archived_at = NULL WHERE id = ?').run(busy));
      const del = await createIdle('排队验收｜随后删除'); await setRunning(del); expectStatus(await postF('/api/v1/cloud/sessions/' + del + '/followups', { text: 'later deleted' }), 200, 'queue before deletion fixture'); sql(db => db.prepare("UPDATE sessions SET deleted_at = ? WHERE id = ?").run('2026-12-23T01:02:00.000Z', del)); expectErr(await postF('/api/v1/cloud/sessions/' + del + '/followups', { text: 'deleted' }), 404, 'not_found_error', undefined, 'Session 不存在。', 'deleted refuses enqueue'); eq(followupRows(del), 1, 'hidden deleted fixture row untouched by rejected post'); sql(db => db.prepare('UPDATE sessions SET deleted_at = NULL WHERE id = ?').run(del));
    });
    await check('withdraw removes only pending queue and is idempotent; canonical history stays intact', async () => {
      const before = snapshot(); const pending = (await req('/api/v1/cloud/sessions/' + busy, ownerCookie)).body.queued_followup; expect(!!pending, 'pending fixture exists');
      const r = await req(followPath, ownerCookie, { method: 'DELETE' }); expectStatus(r, 200, 'withdraw accepted'); eq(r.body.data.canceled, true, 'was pending'); eq(r.body.data.followup.text, pending.text, 'returns exact original for draft restore'); eq(r.body.session.queued_followup, null, 'public queue cleared'); eq(snapshot(), before, 'no canonical history change'); eq(pendingText(busy), null, 'storage cleared');
      const again = await req(followPath, ownerCookie, { method: 'DELETE' }); expectStatus(again, 200, 'idempotent withdraw'); eq(again.body.data.canceled, false, 'nothing left to cancel'); eq(again.body.data.followup, null, 'no stale text'); eq(snapshot(), before, 'second withdraw metadata-only');
      const foreign = await req(followPath, outsiderCookie, { method: 'DELETE' }); expectErr(foreign, 404, 'not_found_error', undefined, 'Session 不存在。', 'foreign withdraw hidden');
      const accepted = await postF(followPath, { text: '撤回后再排入的完整原文。' }); expectStatus(accepted, 200, 'can enqueue again after withdraw'); eq(accepted.body.session.queued_followup.text, '撤回后再排入的完整原文。', 'new text accepted');
    });
    await check('promotion waits for idle, then atomically appends ordinary user turn after prior transcript', async () => {
      const beforeEvents = count('events', busy); const beforeMsgs = count('chat_messages', busy); const beforeTurns = count('turns', busy); eq(dispatch(busy), 'false', 'running fixture refuses promotion'); eq(followupRows(busy), 1, 'pending survives running guard'); eq(snapshot(), JSON.stringify({ events: beforeEvents, messages: beforeMsgs, turns: beforeTurns }), 'no rows while still running');
      setSettled(busy); eq(dispatch(busy), 'true', 'promotes once prior turn durably idle'); eq(pendingText(busy), null, 'single pending claimed');
      const evs = sql(db => db.prepare('SELECT * FROM events WHERE session_id = ? ORDER BY seq').all(busy)); eq(evs.length, beforeEvents + 1, 'exactly one new canonical event'); const added = evs.at(-1) as any; eq(added.type, 'user.message', 'ordinary user event only'); eq(JSON.stringify(JSON.parse(added.payload).content), JSON.stringify([{ type: 'text', text: '撤回后再排入的完整原文。' }]), 'exact queued normalized text promoted'); expect(!!JSON.parse(added.payload).processed_at, 'processed timestamp set');
      const turns = sql(db => db.prepare('SELECT * FROM turns WHERE session_id = ? ORDER BY rowid').all(busy)); eq(turns.length, beforeTurns + 1, 'one new turn only'); const turn = turns.at(-1) as any; eq(turn.user_event_id, added.id, 'turn linked to promoted event'); eq(turn.status, 'queued', 'ordinary queued turn enters existing scheduler'); eq(turn.answer_only, 0, 'not recap'); eq(count('chat_messages', busy), beforeMsgs + 1, 'one user chat message added after prior rows'); const lastMsg = sql(db => db.prepare('SELECT role, content, source_event_id, turn_id FROM chat_messages WHERE session_id = ? ORDER BY id DESC LIMIT 1').get(busy) as any); eq(lastMsg.role, 'user', 'user chat role'); eq(lastMsg.content, '撤回后再排入的完整原文。', 'plain text content'); eq(lastMsg.source_event_id, added.id, 'chat linked to canonical event'); eq(lastMsg.turn_id, turn.id, 'chat linked to ordinary turn');
      const pub = (await req('/api/v1/cloud/sessions/' + busy, ownerCookie)).body; eq(pub.queued_followup, null, 'UI queue clears on promotion'); eq(pub.status, 'idle', 'scheduler has not started promoted turn in helper-only test'); eq(dispatch(busy), 'false', 'repeat dispatch cannot duplicate'); eq(count('chat_messages', busy), beforeMsgs + 1, 'no duplicate user chat'); eq(followupRows(busy), 0, 'storage empty');
    });
    await check('session soft-delete also removes its still-pending follow-up row', async () => {
      const sid = String(sql(db => (db.prepare("SELECT session_id FROM session_followups WHERE text = 'later deleted'").get() as any).session_id)); expect(pendingText(sid) === 'later deleted', 'deleted fixture has pending text'); setSettled(sid); expectStatus(await req('/api/v1/cloud/sessions/' + sid, ownerCookie, { method: 'DELETE' }), 200, 'soft delete'); eq(pendingText(sid), null, 'pending queue removed with session'); eq(followupRows(sid), 0, 'recovery cannot promote a deleted session queue');
    });
  } finally { await stopServer(); }
  console.log(String.fromCharCode(10) + passed + ' passed, ' + failed + ' failed'); if (failed) process.exitCode = 1;
}
await main();