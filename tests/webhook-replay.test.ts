import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = '';
type R = { status: number; body: any; text: string; headers: Headers };
type OPTS = { method?: string; body?: any; headers?: Record<string, string>; cookie?: string };
type Hit = { path: string; id: string; raw: string; body: any; headers: http.IncomingHttpHeaders; at: number };
const hits: Hit[] = [];
let recoverMode: 'fail' | 'slow' | 'ok' = 'fail';
function expect(cond: unknown, message: string): void { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 800)); }
function expectCode(r: R, status: number, code: string, label: string): void { expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.code, code, label + ' error code'); expect(typeof r.body?.error?.message === 'string' && r.body.error.message.length > 0, label + ' error message'); }
async function req(pathname: string, opts: OPTS = {}): Promise<R> {
  const headers: Record<string, string> = { ...(opts.headers || {}) }; if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + pathname, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text(); let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string { const hit = r.headers.getSetCookie().find(v => v.startsWith('yc_session=')); expect(!!hit, label + ': expected session cookie'); return String(hit).split(';')[0]; }
async function freePort(): Promise<number> { return await new Promise((resolve, reject) => { const srv = net.createServer(); srv.once('error', reject); srv.listen(0, '127.0.0.1', () => { const p = (srv.address() as net.AddressInfo).port; srv.close(() => resolve(p)); }); }); }
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-webhook-replay-')); const dataRoot = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  const tsx = path.join(ROOT, 'node_modules', '.bin', 'tsx');
  serverProc = spawn(tsx, ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataRoot, YANGCLOUD_REGISTRATION: 'open', OPENCODE_GO_API_KEY: 'invalid-webhook-replay-test-key', DEEPSEEK_API_KEY: 'invalid-webhook-replay-test-key', YANGCLOUD_WEBHOOK_ALLOW_PRIVATE: '1', YANGCLOUD_WEBHOOK_POLL_MS: '35', YANGCLOUD_WEBHOOK_RETRY_SCALE: '0.01', YANGCLOUD_WEBHOOK_TIMEOUT_MS: '3000' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 240; i++) { if (serverProc.exitCode !== null) throw new Error('server exited before ready (' + serverProc.exitCode + '): ' + serverLog.slice(-2500)); try { const r = await fetch(BASE + '/api/health'); if (r.ok) return; } catch {} await sleep(100); }
  throw new Error('server did not become ready on ' + BASE);
}
async function stopServer(): Promise<void> { const proc = serverProc; serverProc = null; if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } }); if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; } }
async function waitFor<T>(fn: () => Promise<T | null | undefined | false>, label: string, timeoutMs = 12000): Promise<T> { const deadline = Date.now() + timeoutMs; let last: any; while (Date.now() < deadline) { last = await fn(); if (last) return last as T; await sleep(30); } throw new Error('timed out waiting for ' + label + '; last=' + JSON.stringify(last).slice(0, 700) + '; server=' + serverLog.slice(-1300)); }
function signatureValid(secret: string, hit: Hit): boolean { const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64'); const expected = 'v1,' + crypto.createHmac('sha256', key).update(String(hit.headers['webhook-id']) + '.' + String(hit.headers['webhook-timestamp']) + '.' + hit.raw).digest('base64'); return hit.headers['webhook-signature'] === expected; }

let ownerCookie = ''; let otherCookie = ''; let receiverBase = ''; let receiver: http.Server | null = null;
let envId = ''; let hookA: any; let hookB: any; let hookC: any; let hookD: any; let eventA = ''; let eventB = ''; let eventC = '';
const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };
const hookUrl = '/api/console/webhooks';
async function listHook(id: string): Promise<any> { const r = await req(hookUrl + '?page_size=100', { cookie: ownerCookie }); expectStatus(r, 200, 'list webhooks'); return r.body.data.find((h: any) => h.id === id); }
async function outbox(id: string, status = 'failed', extra = ''): Promise<R> { return await req(hookUrl + '/' + id + '/outbox?status=' + status + '&page_size=100' + extra, { cookie: ownerCookie }); }
async function failedRow(id: string, outboxId: string): Promise<any | null> { const r = await outbox(id, 'failed'); expectStatus(r, 200, 'list failed outbox'); return r.body.data.find((o: any) => o.id === outboxId) || null; }

test('automatic retries reach a terminal failure, record immutable event bytes and expose the failed outbox without secrets', async () => {
  let r = await req('/api/auth/setup', { method: 'POST', body: { username: 'replay_owner', password: 'YangCloud-Replay-Owner-2026', displayName: 'Webhook 重投所有者', workspaceName: 'Webhook 重投测试工作区' } }); expectStatus(r, 200, 'owner setup'); ownerCookie = cookieFrom(r, 'owner setup');
  r = await req('/api/auth/register', { method: 'POST', body: { username: 'replay_other', password: 'YangCloud-Replay-Other-2026', displayName: '其他工作区成员', workspaceName: '其他工作区' } }); expectStatus(r, 200, 'second workspace registration'); otherCookie = cookieFrom(r, 'other registration');
  r = await req('/api/v1/cloud/environments', { cookie: ownerCookie, method: 'POST', body: { name: 'Webhook replay fixture', image: 'yangcloud-sandbox:latest' } }); expectStatus(r, 200, 'environment fixture'); envId = r.body.id; expect(Boolean(envId), 'environment fixture id');
  for (const [key, name, endpoint] of [['A', '终态失败端点', '/terminal'], ['B', '恢复成功端点', '/recover'], ['C', '重定向恢复端点', '/redirect']] as const) {
    r = await req(hookUrl, { cookie: ownerCookie, method: 'POST', body: { name, url: receiverBase + endpoint, events: ['environment.updated'], enabled: true } }); expectStatus(r, 200, 'create hook ' + name); if (key === 'A') hookA = r.body; if (key === 'B') hookB = r.body; if (key === 'C') hookC = r.body;
  }
  r = await req('/api/v1/cloud/environments/' + envId, { cookie: ownerCookie, method: 'POST', body: { description: 'webhook replay round 1' } }); expectStatus(r, 200, 'environment update emits event');
  const terminalA = await waitFor(async () => { const rows = (await outbox(hookA.id)).body?.data || []; const row = rows[0]; return row?.status === 'failed' && row.attempts === 3 && row.last_status === 500 ? row : null; }, 'hook A exhausted'); eventA = terminalA.id;
  eq(terminalA.webhook_id, hookA.id, 'outbox belongs to hook'); eq(terminalA.event_type, 'environment.updated', 'event type'); eq(terminalA.resource_id, envId, 'resource id'); eq(terminalA.max_attempts, 3, 'automatic budget'); eq(terminalA.replay_count, 0, 'never replayed'); eq(terminalA.last_replayed_at, null, 'no replay time'); eq(terminalA.delivered_at, null, 'failed event never delivered'); expect(terminalA.last_error.includes('HTTP 500'), 'terminal error retained'); expect(!('secret' in terminalA) && !('url' in terminalA) && !terminalA.workspace_id, 'outbox DTO omits secret, URL and tenant key');
  const cHits = hits.filter(h => h.path === '/terminal'); eq(cHits.length, 3, 'terminal receiver saw three automatic attempts'); expect(cHits.every(h => h.id === eventA && h.headers['webhook-id'] === eventA), 'all attempts carry same Webhook-Id'); eq(new Set(cHits.map(h => h.raw)).size, 1, 'all attempts carry identical raw event bytes'); eq(cHits[0].body.type, 'event', 'event envelope type'); eq(cHits[0].body.data.type, 'environment.updated', 'event envelope data.type'); eq(cHits[0].body.data.id, envId, 'event envelope resource id'); eq(Object.keys(cHits[0].body.data).length, 2, 'envelope data is minimal'); expect(cHits.every(h => signatureValid(hookA.secret, h)), 'each automatic attempt has a valid Standard Webhooks signature');
  const failedB = await waitFor(async () => { const r2 = await outbox(hookB.id); const row = r2.body?.data?.[0]; return row?.status === 'failed' && row.attempts === 3 ? row : null; }, 'hook B exhausted'); eventB = failedB.id; eq(failedB.last_status, 500, 'hook B terminal status');
  const redirectState = await waitFor(async () => { const h = await listHook(hookC.id); return h?.enabled === false && h.failed_outbox === 1 ? h : null; }, 'redirect auto-disable'); eq(redirectState.disabled_reason?.includes('重定向'), true, 'redirect pause reason');
  const rowsC = (await outbox(hookC.id)).body.data; eq(rowsC.length, 1, 'one failed redirect event'); eventC = rowsC[0].id; eq(rowsC[0].attempts, 1, 'redirect not retried automatically'); eq(rowsC[0].max_attempts, 3, 'redirect retains original auto budget'); eq(rowsC[0].last_status, 302, 'redirect status retained');
  const list = await req(hookUrl + '?page_size=100', { cookie: ownerCookie }); expectStatus(list, 200, 'hook list'); const a = list.body.data.find((h: any) => h.id === hookA.id); const b = list.body.data.find((h: any) => h.id === hookB.id); eq(a.failed_outbox, 1, 'hook A failed count'); eq(a.pending_deliveries, 0, 'hook A pending zero'); eq(b.failed_outbox, 1, 'hook B failed count'); eq(list.body.summary.failed, 3, 'workspace failed outbox summary'); eq(list.body.summary.pending, 0, 'workspace pending summary');
  const audit = await req(hookUrl + '/' + hookA.id + '/deliveries?page_size=100', { cookie: ownerCookie }); expectStatus(audit, 200, 'hook A delivery audit'); const ordered = audit.body.data.slice().reverse(); eq(ordered.map((d: any) => d.attempt).join(','), '1,2,3', 'three audit attempts'); eq(ordered.map((d: any) => d.status_code).join(','), '500,500,500', 'all HTTP 500'); expect(ordered.every((d: any) => d.event_id === eventA && d.ok === false && d.error?.includes('HTTP 500')), 'audit rows refer to same outbox event with errors');
  expect(!JSON.stringify(terminalA).includes(hookA.secret) && !audit.text.includes(hookA.secret) && !(await outbox(hookA.id)).text.includes(hookA.secret), 'new outbox and delivery responses never contain the endpoint signing secret');
});

test('only an enabled endpoint can manually requeue one failed event; tenant and state guards do not dispatch', async () => {
  let r = await outbox(hookA.id); expectStatus(r, 200, 'anonymous outbox read');
  r = await req(hookUrl + '/' + hookA.id + '/outbox'); expectStatus(r, 401, 'unauthenticated outbox read rejected');
  r = await req(hookUrl + '/' + hookA.id + '/outbox/' + eventA + '/replay', { method: 'POST' }); expectStatus(r, 401, 'unauthenticated replay rejected');
  r = await req(hookUrl + '/' + hookA.id + '/outbox?status=failed', { cookie: otherCookie }); expectStatus(r, 404, 'other workspace cannot inspect owner failed outbox');
  r = await req(hookUrl + '/' + hookA.id + '/outbox/' + eventA + '/replay', { cookie: otherCookie, method: 'POST' }); expectCode(r, 404, 'webhook_not_found', 'other workspace cannot replay owner event');
  r = await outbox(hookA.id, 'unsupported'); expectCode(r, 400, 'invalid_outbox_status', 'invalid outbox status filter');
  r = await req(hookUrl + '/' + hookA.id + '/outbox?status=failed&page=0', { cookie: ownerCookie }); expectStatus(r, 400, 'invalid outbox page rejected');
  r = await req(hookUrl + '/whk_missing/outbox/missing/replay', { cookie: ownerCookie, method: 'POST' }); expectCode(r, 404, 'webhook_not_found', 'unknown hook replay');
  r = await req(hookUrl + '/' + hookA.id + '/outbox/whe_missing/replay', { cookie: ownerCookie, method: 'POST' }); expectCode(r, 404, 'outbox_event_not_found', 'unknown event replay');
  const before = hits.length;
  r = await req(hookUrl + '/' + hookC.id + '/outbox/' + eventC + '/replay', { cookie: ownerCookie, method: 'POST' }); expectCode(r, 409, 'webhook_disabled', 'paused endpoint refuses replay');
  eq(hits.length, before, 'refused replays dispatch nothing'); eq((await outbox(hookC.id)).body.data[0].replay_count, 0, 'refused replay does not mutate counter');
  r = await req(hookUrl + '/' + hookC.id, { cookie: ownerCookie, method: 'POST', body: { url: receiverBase + '/fixed', enabled: true } }); expectStatus(r, 200, 'fix URL and re-enable endpoint'); eq(r.body.enabled, true, 'endpoint re-enabled'); eq(r.body.disabled_reason, null, 'enable clears auto-disabled reason');
  r = await req(hookUrl + '/' + hookC.id + '/outbox/' + eventC + '/replay', { cookie: ownerCookie, method: 'POST' }); expectStatus(r, 200, 'manual replay redirect event to fixed URL');
  eq(r.body.replayed, true, 'replay acknowledged'); eq(r.body.outbox.id, eventC, 'same logical event'); eq(r.body.outbox.status, 'pending', 'requeued pending'); eq(r.body.outbox.attempts, 1, 'prior attempts preserved'); eq(r.body.outbox.max_attempts, 2, 'manual replay permits only one added attempt'); eq(r.body.outbox.replay_count, 1, 'replay count incremented'); expect(typeof r.body.outbox.last_replayed_at === 'string' && r.body.outbox.last_replayed_at.length > 10, 'replay timestamp recorded'); expect(!('secret' in r.body.outbox) && !r.text.includes('whsec_'), 'replay response omits secret');
  const doneC = await waitFor(async () => { const row = (await outbox(hookC.id, 'delivered')).body?.data?.find((o: any) => o.id === eventC); return row?.status === 'delivered' ? row : null; }, 'fixed hook delivered'); eq(doneC.attempts, 2, 'manual delivery is attempt two'); eq(doneC.max_attempts, 2, 'manual ceiling recorded'); eq(doneC.replay_count, 1, 'replay count survives delivery'); eq(doneC.last_status, 200, 'updated last HTTP status'); eq(doneC.last_error, null, 'success clears outbox error'); expect(typeof doneC.delivered_at === 'string', 'delivered_at recorded');
  const fixedHits = hits.filter(h => h.path === '/fixed'); eq(fixedHits.length, 1, 'fixed receiver hit once'); const originalRedirect = hits.find(h => h.path === '/redirect'); expect(!!originalRedirect, 'original redirect hit recorded'); eq(fixedHits[0].id, eventC, 'event id unchanged'); eq(fixedHits[0].raw, originalRedirect!.raw, 'manual replay reuses same raw event bytes'); eq(fixedHits[0].headers['webhook-id'], originalRedirect!.headers['webhook-id'], 'Webhook-Id stable between original and replay'); expect(signatureValid(hookC.secret, fixedHits[0]), 'manual delivery signed with current secret');
  const cHook = await listHook(hookC.id); eq(cHook.enabled, true, 'successful replay leaves endpoint enabled'); eq(cHook.failed_outbox, 0, 'endpoint failed outbox cleared'); eq(cHook.pending_deliveries, 0, 'endpoint pending cleared'); eq(cHook.last_error, null, 'endpoint error cleared on success');
  r = await req(hookUrl + '/' + hookC.id + '/outbox/' + eventC + '/replay', { cookie: ownerCookie, method: 'POST' }); expectCode(r, 409, 'outbox_event_not_failed', 'delivered event cannot replay'); eq(hits.filter(h => h.path === '/fixed').length, 1, 'rejected replay sends nothing'); eq((await outbox(hookC.id, 'delivered')).body.data[0].replay_count, 1, 'delivered replay count unchanged');
});

test('a retried event remains single-attempt even when it fails again; an in-flight pending replay is refused', async () => {
  const beforeA = hits.filter(h => h.path === '/terminal').length;
  let r = await req(hookUrl + '/' + hookA.id + '/outbox/' + eventA + '/replay', { cookie: ownerCookie, method: 'POST' }); expectStatus(r, 200, 'replay still-failing event'); eq(r.body.outbox.attempts, 3, 'attempts not reset'); eq(r.body.outbox.max_attempts, 4, 'exactly one extra attempt budgeted'); eq(r.body.outbox.replay_count, 1, 'first manual replay recorded');
  const failA = await waitFor(async () => { const row = await failedRow(hookA.id, eventA); return row?.attempts === 4 ? row : null; }, 'manual failing attempt terminal'); eq(failA.max_attempts, 4, 'failed manual attempt stays terminal'); eq(failA.last_status, 500, 'manual failure status'); eq(failA.last_error?.includes('HTTP 500'), true, 'manual failure error'); eq(failA.replay_count, 1, 'counter stays one'); await sleep(350); eq(hits.filter(h => h.path === '/terminal').length, beforeA + 1, 'no automatic attempts after failed manual replay');
  const priorAudit = (await req(hookUrl + '/' + hookA.id + '/deliveries?page_size=100', { cookie: ownerCookie })).body.data; eq(priorAudit[0].attempt, 4, 'manual attempt appended to audit'); eq(priorAudit[0].event_id, eventA, 'manual attempt uses original event id'); eq(priorAudit[0].status_code, 500, 'manual attempt status audited'); eq(new Set(hits.filter(h => h.path === '/terminal').map(h => h.id)).size, 1, 'manual attempt reuses event id');
  await sleep(1100);
  recoverMode = 'slow';
  r = await req(hookUrl + '/' + hookB.id + '/outbox/' + eventB + '/replay', { cookie: ownerCookie, method: 'POST' }); expectStatus(r, 200, 'replay recoverable event'); eq(r.body.outbox.status, 'pending', 'recoverable event pending'); eq(r.body.outbox.replay_count, 1, 'recover replay tracked'); eq(r.body.outbox.max_attempts, 4, 'recover budget one extra'); eq(r.body.outbox.last_status, 500, 'previous failure remains visible while pending');
  await waitFor(async () => hits.filter(h => h.path === '/recover').length === 4 ? true : null, 'fourth receiver request in flight');
  const inFlight = await outbox(hookB.id, 'all'); expectStatus(inFlight, 200, 'read pending while worker in flight'); eq(inFlight.body.data[0].status, 'pending', 'event still pending during slow response');
  r = await req(hookUrl + '/' + hookB.id + '/outbox/' + eventB + '/replay', { cookie: ownerCookie, method: 'POST' }); expectCode(r, 409, 'outbox_event_not_failed', 'pending event cannot be queued twice'); eq(hits.filter(h => h.path === '/recover').length, 4, 'double-click guard sends no extra HTTP request'); eq((await outbox(hookB.id, 'all')).body.data[0].replay_count, 1, 'refused in-flight replay does not increment counter');
  const deliveredB = await waitFor(async () => { const row = (await outbox(hookB.id, 'delivered')).body?.data?.find((o: any) => o.id === eventB); return row?.status === 'delivered' ? row : null; }, 'slow replay accepted', 18000); eq(deliveredB.last_status, 202, 'manual retry accepted status'); eq(deliveredB.attempts, 4, 'delivery is fourth and final attempt'); eq(deliveredB.max_attempts, 4, 'manual ceiling'); eq(deliveredB.replay_count, 1, 'manual count'); eq(deliveredB.last_error, null, 'success clears error'); expect(typeof deliveredB.delivered_at === 'string', 'delivery timestamp');
  const recoverHits = hits.filter(h => h.path === '/recover'); eq(recoverHits.map(h => h.body.id === eventB).join(','), 'true,true,true,true', 'all four receiver requests share one event id'); eq(new Set(recoverHits.map(h => h.raw)).size, 1, 'manual retry keeps raw body byte-identical'); eq(new Set(recoverHits.map(h => h.headers['webhook-id'])).size, 1, 'Webhook-Id stable'); expect(recoverHits.every(h => signatureValid(hookB.secret, h)), 'all recover attempts valid signatures'); expect(Number(recoverHits[3].headers['webhook-timestamp']) > Number(recoverHits[2].headers['webhook-timestamp']), 'manual retry refreshes timestamp');
  const audit = await req(hookUrl + '/' + hookB.id + '/deliveries?page_size=100', { cookie: ownerCookie }); expectStatus(audit, 200, 'recover delivery audit'); const ordered = audit.body.data.slice().reverse(); eq(ordered.map((d: any) => d.attempt).join(','), '1,2,3,4', 'contiguous attempts with manual'); eq(ordered.map((d: any) => d.status_code).join(','), '500,500,500,202', 'audited status sequence'); eq(ordered.map((d: any) => d.ok).join(','), 'false,false,false,true', 'only manual success accepted'); eq(new Set(ordered.map((d: any) => d.event_id)).size, 1, 'audit keeps one event id');
  r = await req(hookUrl + '/' + hookB.id + '/outbox/' + eventB + '/replay', { cookie: ownerCookie, method: 'POST' }); expectCode(r, 409, 'outbox_event_not_failed', 'delivered retry cannot replay'); eq(hits.filter(h => h.path === '/recover').length, 4, 'delivered event does not resend');
});

test('failed outbox listing is paginated per endpoint and remains tenant-scoped', async () => {
  let r = await req(hookUrl + '/' + hookB.id, { cookie: ownerCookie, method: 'POST', body: { enabled: false } }); expectStatus(r, 200, 'pause recovered endpoint'); eq(r.body.enabled, false, 'B paused for second event');
  r = await req(hookUrl + '/' + hookC.id, { cookie: ownerCookie, method: 'POST', body: { enabled: false } }); expectStatus(r, 200, 'pause fixed endpoint'); eq(r.body.enabled, false, 'C paused for second event');
  r = await req(hookUrl, { cookie: ownerCookie, method: 'POST', body: { name: '分页失败端点', url: receiverBase + '/terminal', events: ['environment.updated'], enabled: true } }); expectStatus(r, 200, 'create pagination hook'); hookD = r.body;
  r = await req('/api/v1/cloud/environments/' + envId, { cookie: ownerCookie, method: 'POST', body: { description: 'webhook replay round 2' } }); expectStatus(r, 200, 'second environment update emits second event');
  const aRows = await waitFor(async () => { const rows = (await outbox(hookA.id)).body?.data || []; return rows.length === 2 && rows.every((o: any) => o.status === 'failed' && (o.attempts === 3 || o.attempts === 4)) ? rows : null; }, 'A has two terminal events'); expect(aRows.every((o: any) => o.event_type === 'environment.updated' && o.resource_id === envId), 'second event is distinct'); eq(new Set(aRows.map((o: any) => o.id)).size, 2, 'second event has a fresh outbox id'); const secondA = aRows.find((o: any) => o.id !== eventA); eq(secondA.attempts, 3, 'second event used normal automatic retry budget'); eq(secondA.replay_count, 0, 'new event has no replay count'); eq(secondA.last_replayed_at, null, 'new event no replay timestamp');
  const dRows = await waitFor(async () => { const rows = (await outbox(hookD.id)).body?.data || []; return rows.length === 1 && rows[0].status === 'failed' && rows[0].attempts === 3 ? rows : null; }, 'D exhausted its first event');
  eq(hits.filter(h => h.path === '/terminal').length, 10, 'A first cycle 3 + manual 1 + A second cycle 3 + D first cycle 3 = 10 terminal requests');
  const p1 = await req(hookUrl + '/' + hookA.id + '/outbox?status=failed&page=1&page_size=1', { cookie: ownerCookie }); expectStatus(p1, 200, 'first outbox page'); eq(p1.body.data.length, 1, 'first page one row'); eq(p1.body.pagination.page, 1, 'page one'); eq(p1.body.pagination.page_size, 1, 'page size one'); eq(p1.body.pagination.total, 2, 'A total two terminal events'); eq(p1.body.pagination.total_pages, 2, 'two pages'); eq(p1.body.pagination.has_previous, false, 'no previous'); eq(p1.body.pagination.has_next, true, 'has next');
  const p2 = await req(hookUrl + '/' + hookA.id + '/outbox?status=failed&page=2&page_size=1', { cookie: ownerCookie }); expectStatus(p2, 200, 'second outbox page'); eq(p2.body.data.length, 1, 'second page one row'); eq(p2.body.pagination.page, 2, 'page two'); eq(p2.body.pagination.has_previous, true, 'has previous'); eq(p2.body.pagination.has_next, false, 'no next'); expect(p1.body.data[0].id !== p2.body.data[0].id, 'pages contain different events'); eq(new Set([p1.body.data[0].id, p2.body.data[0].id]).has(eventA), true, 'paged events include original failed event');
  r = await req(hookUrl + '/' + hookA.id + '/outbox?status=failed&page=1&page_size=0', { cookie: ownerCookie }); expectStatus(r, 400, 'page size zero rejected');
  r = await req(hookUrl + '/' + hookA.id + '/outbox?status=all&page_size=100', { cookie: ownerCookie }); expectStatus(r, 200, 'all A outbox events'); eq(r.body.pagination.total, 2, 'A all statuses total'); expect(r.body.data.every((o: any) => o.status === 'failed'), 'both A rows failed');
  const dOnly = await req(hookUrl + '/' + hookD.id + '/outbox?status=failed&page_size=100', { cookie: ownerCookie }); expectStatus(dOnly, 200, 'D own failed events'); eq(dOnly.body.pagination.total, 1, 'D only its event'); eq(dOnly.body.data[0].id, dRows[0].id, 'no cross-endpoint rows');
  r = await req(hookUrl + '/' + hookD.id + '/outbox/' + eventA + '/replay', { cookie: ownerCookie, method: 'POST' }); expectCode(r, 404, 'outbox_event_not_found', 'event id cannot be replayed through another endpoint');
  r = await req(hookUrl + '/' + hookD.id + '/outbox/' + eventA + '/replay', { cookie: otherCookie, method: 'POST' }); expectCode(r, 404, 'webhook_not_found', 'other tenant cannot replay through another endpoint');
  r = await req(hookUrl + '?page_size=100', { cookie: ownerCookie }); expectStatus(r, 200, 'workspace summary after retries'); eq(r.body.summary.failed, 3, 'two failed A events plus one failed D event');
  eq((await req(hookUrl + '?page_size=100', { cookie: otherCookie })).body.summary.failed, 0, 'other tenant sees empty failed summary');
  const auditA = await req(hookUrl + '/' + hookA.id + '/deliveries?page_size=100', { cookie: ownerCookie }); eq(auditA.body.pagination.total, 7, 'A audit covers 3 auto + 1 manual + 3 second-cycle attempts'); eq(hits.filter(h => h.path === '/terminal').length, 10, 'no hidden retries at end (7 A + 3 D)');
});

async function main(): Promise<void> {
  console.log('YangCloud webhook failed-event replay tests — real worker, receiver and signatures');
  receiver = http.createServer((request, response) => {
    const chunks: Buffer[] = []; request.on('data', chunk => chunks.push(chunk)); request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8'); let body: any = null; try { body = JSON.parse(raw); } catch {} const pathname = request.url || '/'; const id = typeof body?.id === 'string' ? body.id : ''; hits.push({ path: pathname, id, raw, body, headers: request.headers, at: Date.now() });
      if (pathname === '/terminal') { response.statusCode = 500; response.end('terminal receiver failure'); }
      else if (pathname === '/redirect') { response.statusCode = 302; response.setHeader('location', '/fixed'); response.end('redirect'); }
      else if (pathname === '/recover') { if (recoverMode === 'fail') { response.statusCode = 500; response.end('temporary failure'); } else if (recoverMode === 'slow') { const timer = setTimeout(() => { if (!response.writableEnded) { response.statusCode = 202; response.end('manual retry accepted'); } }, 900); timer.unref(); } else { response.statusCode = 202; response.end('accepted'); } }
      else if (pathname === '/fixed') { response.statusCode = 200; response.end('fixed and verified'); }
      else { response.statusCode = 404; response.end('unknown receiver path'); }
    });
  });
  await new Promise<void>((resolve, reject) => { receiver!.once('error', reject); receiver!.listen(0, '127.0.0.1', () => resolve()); }); receiverBase = 'http://127.0.0.1:' + (receiver.address() as net.AddressInfo).port;
  let passed = 0; let failed = 0;
  try { await startServer(); for (const [name, fn] of cases) { try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name); console.error(e); } } } catch (e) { failed++; console.error(e); } finally { await stopServer(); await new Promise<void>(resolve => { receiver!.closeAllConnections(); receiver!.close(() => resolve()); }); }
  console.log('Webhook replay tests: ' + passed + ' passed, ' + failed + ' failed'); if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-3000)); process.exitCode = 1; }
}
await main();
