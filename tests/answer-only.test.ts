import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { normalizeAnswerOnly, responseModeForTurn } from '../server/src/answer-only.ts';
import AnswerRecovery from '../web/src/features/session/AnswerRecovery.tsx';
import { ANSWER_RECOVERY_PROMPT } from '../web/src/features/session/finalAnswer.ts';

// v4.63 per-turn recap request option: strict pure resolver, disclosure SSR, and isolated real HTTP + SQLite.
// Valid-message persistence uses an exhausted soft budget so the runner persists/stops before any model call.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = ''; let ownerCookie = ''; let dataDir = ''; let passed = 0; let failed = 0;
type R = { status: number; body: any; text: string; headers: Headers };
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectErr(r: R, status: number, type: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.type, type, label + ' error type'); }
async function check(name: string, fn: () => void | Promise<void>): Promise<void> { try { await fn(); passed++; console.log('  ok ' + name); } catch (e: any) { failed++; console.error('  FAIL ' + name + '\n' + String(e?.stack || e)); } }
async function req(p: string, cookie?: string, opts: { method?: string; body?: any } = {}): Promise<R> {
  const headers: Record<string, string> = {}; if (cookie) headers.Cookie = cookie; if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + p, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }); const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': missing cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const s = net.createServer(); s.once('error', reject); s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-answer-only-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-answer-only-test', DEEPSEEK_API_KEY: 'invalid-answer-only-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited early (' + serverProc.exitCode + '): ' + serverLog.slice(-2200)); try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} if (i === 199) throw new Error('server not ready'); await sleep(100); }
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); timer.unref(); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}
function sql<T = any>(fn: (db: DatabaseSync) => T): T { const db = new DatabaseSync(path.join(dataDir, 'yangcloud.db')); try { db.exec('PRAGMA busy_timeout = 5000'); return fn(db); } finally { db.close(); } }
function row(id: string): any { return sql(db => db.prepare('SELECT * FROM turns WHERE id = ?').get(id)); }
function eventsCount(id: string): number { return Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM events WHERE session_id = ?').get(id) as any).n)); }
function messagesCount(id: string): number { return Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM chat_messages WHERE session_id = ?').get(id) as any).n)); }
function exhaust(sessionId: string): void { sql(db => db.prepare('UPDATE sessions SET model_credits = 1, budget = ? WHERE id = ?').run(JSON.stringify({ type: 'limit', max_credit_cost: '0.0001' }), sessionId)); }
async function waitDone(sessionId: string): Promise<any> {
  for (let i = 0; i < 120; i++) { const t = sql(db => db.prepare('SELECT * FROM turns WHERE session_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(sessionId)); if (t && t.status !== 'queued' && t.status !== 'running') return t; await sleep(50); }
  throw new Error('turn did not settle for ' + sessionId + ': ' + JSON.stringify(sql(db => db.prepare('SELECT * FROM turns WHERE session_id = ?').all(sessionId))));
}

async function main(): Promise<void> {
  console.log('YangCloud per-turn answer-only tests — pure validation, disclosure SSR, isolated HTTP + SQLite');
  await check('strict boolean validator accepts omitted/false/true and rejects every coercible non-boolean', () => {
    eq(JSON.stringify(normalizeAnswerOnly(undefined)), JSON.stringify({ ok: true, answerOnly: false }), 'omission defaults false'); eq(JSON.stringify(normalizeAnswerOnly(false)), JSON.stringify({ ok: true, answerOnly: false }), 'false'); eq(JSON.stringify(normalizeAnswerOnly(true)), JSON.stringify({ ok: true, answerOnly: true }), 'true');
    for (const v of [null, 0, 1, 'true', 'false', '', '1', [], {}, [true]]) { const r = normalizeAnswerOnly(v); eq(r.ok, false, 'reject ' + JSON.stringify(v)); if (!r.ok) { eq(r.code, 'invalid_answer_only', 'code'); eq(r.message, 'answer_only 必须是布尔值 true 或 false。', 'exact actionable message'); } }
  });
  await check('only a true turn flag selects recap; ordinary turns retain Agent and Session-effective posture', () => {
    eq(responseModeForTurn(0, { response_mode: 'consult' }, null), 'consult', 'ordinary inherits consult'); eq(responseModeForTurn(0, { response_mode: 'execute' }, 'direct'), 'direct', 'ordinary honors session direct override'); eq(responseModeForTurn(1, { response_mode: 'execute' }, null), 'recap', 'flag true overrides execute'); eq(responseModeForTurn(1, { response_mode: 'consult' }, 'execute'), 'recap', 'flag true overrides consult and session'); eq(responseModeForTurn(1, { response_mode: 'direct' }, null), 'recap', 'flag true is distinct from direct'); eq(responseModeForTurn(0, { response_mode: 'direct' }, null), 'direct', 'historical direct Agent stays direct without recap flag');
  });
  await check('recovery card discloses another paid model call, no tools, no file change, and draft/result context', () => {
    const html = renderToStaticMarkup(React.createElement(AnswerRecovery, { recovery: { kind: 'missing', stage: 'ordinary', modelCalls: 2, toolCalls: 3 }, sending: false, onContinue: () => {} }));
    expect(html.includes('这轮还没有形成答复') && html.includes('这一轮已完成 2 次生成、3 次工具操作。') && html.includes('模型在给出最终答复前没有返回可读的答复正文。'), 'ordinary missing state is described honestly and keeps attempt counts');
    expect(html.includes('这次只整理已有结果：会再次调用模型并产生费用，不提供工具，不继续调查，也不改动文件。缺少的信息可另发消息追问。'), 'cost/no-tool/no-followup/no-file-change disclosure is explicit');
    expect(html.includes('整理已有结果') && html.includes('<button'), 'native action names truthful recap'); const leaked = renderToStaticMarkup(React.createElement(AnswerRecovery, { recovery: { kind: 'leaked', stage: 'ordinary', modelCalls: 1, toolCalls: 0, countsPartial: true } as any, sending: true, onContinue: () => {} })); expect(leaked.includes('这次回复没有形成可读答案') && leaked.includes('disabled'), 'leaked state and pending disable remain intact');
    expect(ANSWER_RECOVERY_PROMPT.includes('只根据上面这一轮已经获得的工具结果') && ANSWER_RECOVERY_PROMPT.includes('本轮不会提供工具') && ANSWER_RECOVERY_PROMPT.includes('未完成或未确认的内容如实标注') && ANSWER_RECOVERY_PROMPT.includes('只输出面向用户的自然语言答复'), 'prompt is answer-only over existing evidence, not another investigation');
  });
  await check('recovery card explains a used-up model-step allowance and offers a prefilled step-limit adjustment', () => {
    const closing = { kind: 'missing' as const, stage: 'closing' as const, maxSteps: 12, attempts: 3, modelCalls: 14, toolCalls: 11 };
    const html = renderToStaticMarkup(React.createElement(AnswerRecovery, { recovery: closing, sending: false, onContinue: () => {}, onOpenStepLimit: () => {}, stepLimitSuggestion: 24 }));
    for (const expected of ['步骤用完了，收尾还没有形成答复', '最后一步自动收尾时，模型没有返回可读的答复正文。', '本轮 12 个模型步骤已用完，最后一步用于自动收尾（自动收尾尝试了 3 次）', '这一轮已完成 14 次生成、11 次工具操作。', '工具结果和工作区文件都还在。', '整理已有结果', '调整步骤上限', '建议的 24 步', '只影响之后的回合，不会自动发起调用', '保存后在下方发送“继续”', '打开步骤上限设置，已预填建议值 24 步']) expect(html.includes(expected), 'closing recovery includes: ' + expected);
    expect(!html.includes('工具执行上限') && !html.includes('没有整理成答复'), 'closing copy does not call model steps tool-execution steps or reuse the ordinary title');
    const malformed = renderToStaticMarkup(React.createElement(AnswerRecovery, { recovery: { kind: 'leaked', stage: 'closing', maxSteps: 8, modelCalls: 8, toolCalls: 4 }, sending: false, onContinue: () => {}, onOpenStepLimit: () => {}, stepLimitSuggestion: 16 }));
    expect(malformed.includes('步骤用完了，收尾没有形成可读答案') && malformed.includes('模型误把内部工具格式写进了回复，系统已隐藏这段内容，没有把它当作答案。') && malformed.includes('本轮 8 个模型步骤已用完'), 'malformed closing clearly separates hidden protocol from a step-budget explanation');
    const pending = renderToStaticMarkup(React.createElement(AnswerRecovery, { recovery: closing, sending: true, onContinue: () => {}, onOpenStepLimit: () => {}, stepLimitSuggestion: 24 }));
    expect((pending.match(/<button[^>]*disabled/g) || []).length === 2, 'pending recovery disables both the secondary step-limit action and the primary retry');
    const maxed = renderToStaticMarkup(React.createElement(AnswerRecovery, { recovery: { ...closing, maxSteps: 64 }, sending: false, onContinue: () => {}, onOpenStepLimit: () => {}, stepLimitNote: '每轮步骤上限已是 64 步，这是可设置的最大值；可以只整理已有结果，或换一个模型后继续。' }));
    expect(maxed.includes('本轮 64 个模型步骤已用完') && maxed.includes('每轮步骤上限已是 64 步') && !maxed.includes('调整步骤上限') && !maxed.includes('建议的 64 步'), 'a maxed-out allowance explains why no raise action is offered');
    const noHandler = renderToStaticMarkup(React.createElement(AnswerRecovery, { recovery: closing, sending: false, onContinue: () => {}, stepLimitSuggestion: 24 }));
    expect(!noHandler.includes('调整步骤上限') && !noHandler.includes('建议的 24 步'), 'suggestion is inert without an action handler');
  });
  await check('fixed-posture recovery cards use matching titles, actions and disclosures', () => {
    const recap = renderToStaticMarkup(React.createElement(AnswerRecovery, { recovery: { kind: 'leaked', stage: 'recap', modelCalls: 1, toolCalls: 0 }, sending: false, onContinue: () => {} }));
    expect(recap.includes('整理已有结果时没有形成可读答案') && recap.includes('再整理一次') && recap.includes('本次只整理已有结果，不提供工具，不继续调查，也不改动文件。') && !recap.includes('调整步骤上限'), 'recap failure asks to recap again and states its no-tool limits');
    const direct = renderToStaticMarkup(React.createElement(AnswerRecovery, { recovery: { kind: 'missing', stage: 'direct', modelCalls: 0, toolCalls: 0 }, sending: false, onContinue: () => {} }));
    expect(direct.includes('这次纯对话没有返回答复') && direct.includes('纯对话时，模型没有返回可读的答复正文。') && direct.includes('再试一次') && direct.includes('本次仍是纯对话，不提供工具，不继续调查，也不改动文件。') && direct.includes('对话记录仍会保留。') && !direct.includes('工具结果和工作区文件都还在'), 'direct failure asks for a plain retry without claiming tool results exist');
  });

  await check('a visible recovery card lets the session grow instead of clipping the composer on narrow screens', () => {
    const detail = fs.readFileSync(path.join(ROOT, 'web/src/pages/SessionDetail.tsx'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'web/src/styles.css'), 'utf8');
    expect(detail.includes("(recovery && !busy && !cannotSend ? ' has-answer-recovery' : '')"), 'the layout flag is scoped to exactly the same condition as the visible recovery card');
    expect(css.includes('.session-main.has-answer-recovery { height: auto; max-height: none; }') && css.includes('.session-main.has-answer-recovery .chat-scroll { flex: 0 0 clamp(180px, 32dvh, 320px); }'), 'recovery sessions grow and keep a bounded scrollable transcript like the queued-composer layout');
  });

  await check('step-limit dialog keeps a recovery fallback focus target after saving a prefilled suggestion', () => {
    const dialog = fs.readFileSync(path.join(ROOT, 'web/src/features/session/SessionStepLimitDialog.tsx'), 'utf8');
    const detail = fs.readFileSync(path.join(ROOT, 'web/src/pages/SessionDetail.tsx'), 'utf8');
    expect(/returnFocus\?:\s*\(\)\s*=>\s*HTMLElement\s*\|\s*null/.test(dialog) && dialog.includes('returnFocus={returnFocus}'), 'dialog forwards an optional DOM fallback to Modal');
    expect(dialog.includes('onSave(parsed.value)') && dialog.includes('if (ok) onClose()'), 'successful save closes the dialog so fallback focus can move');
    expect(detail.includes("returnFocus={() => document.querySelector<HTMLElement>('.answer-recovery-actions .btn-primary')}"), 'recovery-originated save falls back to the remaining primary recovery action');
  });

  await startServer();
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'recap_owner', password: 'YangCloud-Recap-Owner-2026!', displayName: '整理测试所有者', workspaceName: '整理测试工作区' } }); expectStatus(setup, 200, 'owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'recap_owner', password: 'YangCloud-Recap-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); ownerCookie = cookieFrom(login, 'owner');
    const boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.agents) && Array.isArray(boot.environments), 'bootstrap arrays');
    const env = boot.environments.find((e: any) => !e.archived_at); expect(!!env, 'environment fixture'); const agent = boot.agents[0];
    const create = async (title: string): Promise<string> => { const r = await req('/api/v1/cloud/sessions', ownerCookie, { method: 'POST', body: { agent: agent.id, environment_id: env.id, title } }); expectStatus(r, 200, 'create ' + title); return r.body.id; };
    const oneText = [{ type: 'user.message', content: [{ type: 'text', text: '请整理前面已经获得的检查结果。' }] }];
    const post = (id: string, body: any) => req('/api/v1/cloud/sessions/' + id + '/events', ownerCookie, { method: 'POST', body });
    const sTrue = await create('Recap true fixture'); const sOmitted = await create('Recap omitted fixture'); const sFalse = await create('Recap false fixture'); exhaust(sTrue); exhaust(sOmitted); exhaust(sFalse);

    await check('answer_only true persists on the queued turn only and budget-stops without entering Runtime or calling tools', async () => {
      const before = (await req('/api/v1/cloud/sessions/' + sTrue, ownerCookie)).body;
      const r = await post(sTrue, { events: oneText, answer_only: true }); expectStatus(r, 200, 'answer_only true accepted'); eq(r.body.data.length, 1, 'one canonical user event returned'); eq(r.body.data[0].type, 'user.message', 'user message canonical type');
      const t = await waitDone(sTrue); eq(t.answer_only, 1, 'turns.answer_only persisted integer 1'); eq(t.status, 'completed', 'budget stop is terminal normal completion status'); eq(t.user_event_id, r.body.data[0].id, 'turn linked to submitted canonical event');
      const s = (await req('/api/v1/cloud/sessions/' + sTrue, ownerCookie)).body; eq(s.status, 'idle', 'idle after budget stop'); eq(s.stop_reason.type, 'budget_reached', 'exhausted fixture stops before model invocation'); eq(s.response_mode, before.response_mode, 'recap request never rewrites effective Session response mode'); expect(!('answer_only' in s), 'request option is not persisted as Session API state');
      const evs = (await req('/api/v1/cloud/sessions/' + sTrue + '/events?limit=100', ownerCookie)).body.data; eq(evs.filter((e: any) => e.type === 'user.message').length, 1, 'exactly one submitted input'); expect(!evs.some((e: any) => e.type === 'span.model_request_start' || e.type === 'model_result' || e.type === 'tool_use'), 'fixture never enters Runtime or executes tools'); eq(Number(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM usage_ledger WHERE turn_id = ?').get(t.id) as any).n)), 0, 'no billed usage fixture row');
    });
    await check('omitted or false flags persist as ordinary zero-flag turns and retries keep request semantics', async () => {
      expectStatus(await post(sOmitted, { events: oneText }), 200, 'omitted flag accepted'); const a = await waitDone(sOmitted); eq(a.answer_only, 0, 'omitted stored as 0'); eq(a.status, 'completed', 'ordinary turn settled');
      expectStatus(await post(sFalse, { events: oneText, answer_only: false }), 200, 'explicit false accepted'); const b = await waitDone(sFalse); eq(b.answer_only, 0, 'false stored as 0');
      const again = await post(sTrue, { events: oneText }); expectStatus(again, 200, 'later ordinary turn in previously recap session'); const c = await waitDone(sTrue); eq(c.answer_only, 0, 'recap does not stick to the next turn'); eq(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM turns WHERE session_id = ?').get(sTrue) as any).n), 2, 'two independent turns recorded');
    });
    await check('invalid flag types and invalid recap combinations reject atomically with actionable errors', async () => {
      const sid = sOmitted; const beforeTurns = sql(db => db.prepare('SELECT * FROM turns WHERE session_id = ? ORDER BY rowid').all(sid)); const evCount = eventsCount(sid); const msgCount = messagesCount(sid);
      for (const value of [null, 0, 1, 'true', 'false', '', [], {}]) { const r = await post(sid, { events: oneText, answer_only: value }); expectErr(r, 400, 'invalid_request_error', 'invalid flag ' + JSON.stringify(value)); eq(r.body.error.code, 'invalid_answer_only', 'stable invalid flag code'); eq(r.body.error.message, 'answer_only 必须是布尔值 true 或 false。', 'exact flag message'); }
      const steer = await post(sid, { events: oneText, answer_only: true, busy_mode: 'steer' }); expectErr(steer, 400, 'invalid_request_error', 'steer combination'); eq(steer.body.error.code, 'invalid_answer_only', 'steer error code'); eq(steer.body.error.message, 'answer_only 只用于普通的新消息，不能与 busy_mode:"steer" 同时使用。', 'steer message');
      const mixed = await post(sid, { events: [...oneText, { type: 'user.interrupt' }], answer_only: true }); expectErr(mixed, 400, 'invalid_request_error', 'mixed batch'); eq(mixed.body.error.code, 'invalid_answer_only', 'mixed batch code'); eq(mixed.body.error.message, 'answer_only 的批次只能包含一条 user.message，不能夹带其他事件。', 'mixed batch message');
      const two = await post(sid, { events: [...oneText, ...oneText], answer_only: true }); expectErr(two, 400, 'invalid_request_error', 'two messages'); eq(two.body.error.code, 'invalid_answer_only', 'two user messages code');
      const systemOnly = await post(sid, { events: [{ type: 'system.message', content: [{ type: 'text', text: 'no user input' }] }], answer_only: true }); expectErr(systemOnly, 400, 'invalid_request_error', 'no user message'); eq(systemOnly.body.error.code, 'invalid_answer_only', 'no user message code');
      eq(JSON.stringify(sql(db => db.prepare('SELECT * FROM turns WHERE session_id = ? ORDER BY rowid').all(sid))), JSON.stringify(beforeTurns), 'no turn inserted by invalid requests'); eq(eventsCount(sid), evCount, 'no canonical event appended'); eq(messagesCount(sid), msgCount, 'no chat message persisted');
    });
    await check('an active turn rejects recap with 409 session_busy before any event or turn mutation', async () => {
      const sid = sFalse; const priorEvent = String(sql(db => (db.prepare('SELECT id FROM events WHERE session_id = ? ORDER BY seq LIMIT 1').get(sid) as any).id)); sql(db => db.prepare("INSERT INTO turns (id, session_id, user_event_id, status, answer_only, created_at, started_at) VALUES (?, ?, ?, 'running', 0, ?, ?)").run('turn_recap_busy_fixture', sid, priorEvent, '2026-12-23T00:00:00.000Z', '2026-12-23T00:00:01.000Z')); const evCount = eventsCount(sid); const msgCount = messagesCount(sid);
      const r = await post(sid, { events: oneText, answer_only: true }); expectErr(r, 409, 'conflict_error', 'active turn'); eq(r.body.error.code, 'session_busy', 'busy code'); eq(r.body.error.message, '本轮尚未结束，不能整理已有结果。请等待智能体完成后再试。', 'busy message explains recap is unavailable until done');
      eq(eventsCount(sid), evCount, 'no user event appended while busy'); eq(messagesCount(sid), msgCount, 'no user message appended while busy'); eq(sql(db => (db.prepare('SELECT COUNT(*) AS n FROM turns WHERE session_id = ?').get(sid) as any).n), 2, 'only pre-existing fixture turns remain');
      sql(db => db.prepare('DELETE FROM turns WHERE id = ?').run('turn_recap_busy_fixture'));
    });
  } finally { await stopServer(); }
  console.log('\n' + passed + ' passed, ' + failed + ' failed'); if (failed) process.exitCode = 1;
}
await main();
