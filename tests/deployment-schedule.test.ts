import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import {
  DEPLOYMENT_INTERVAL_MAX_MINUTES, deploymentScheduleFromRow, nextDeploymentRunAt, normalizeDeploymentSchedule, scheduleColumns,
} from '../server/src/deployment-schedule.ts';

// v4.64 deployment schedules: strict normalization, IANA/DST next-run calculation, isolated console CRUD/edit/enable and tenant checks.
// Real scheduler triggers are covered by the separate Chrome acceptance fixture; this suite spends no model credits.
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = ''; let tempRoot = ''; let serverProc: ChildProcess | null = null; let serverLog = ''; let dataDir = ''; let ownerCookie = ''; let outsiderCookie = ''; let passed = 0; let failed = 0;
type R = { status: number; body: any; text: string; headers: Headers };
function expect(cond: unknown, message: string): asserts cond { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void { if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); }
function expectStatus(r: R, status: number, label: string): void { if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 700)); }
function expectCode(r: R, status: number, code: string, label: string, message?: string): void { expectStatus(r, status, label); eq(r.body?.error?.code, code, label + ' error.code'); if (message) eq(r.body?.error?.message, message, label + ' exact message'); }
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
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-deployment-schedule-')); dataDir = path.join(tempRoot, 'data'); const port = await freePort(); BASE = 'http://127.0.0.1:' + port;
  serverProc = spawn(path.join(ROOT, 'node_modules', '.bin', 'tsx'), ['server/src/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataDir, YANGCLOUD_REGISTRATION: 'open', YANGCLOUD_SANDBOX_IDLE_TTL_MS: '0', OPENCODE_GO_API_KEY: 'invalid-deployment-schedule-test', DEEPSEEK_API_KEY: 'invalid-deployment-schedule-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); }); serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) { if (serverProc.exitCode !== null) throw new Error('server exited early (' + serverProc.exitCode + '): ' + serverLog.slice(-2200)); try { if ((await fetch(BASE + '/api/health')).ok) return; } catch {} if (i === 199) throw new Error('server not ready'); await sleep(100); }
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) await new Promise<void>(resolve => { let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); }; const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000); timer.unref(); proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); } });
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}
function sql<T = any>(fn: (db: DatabaseSync) => T): T { const db = new DatabaseSync(path.join(dataDir, 'yangcloud.db')); try { db.exec('PRAGMA busy_timeout = 5000'); return fn(db); } finally { db.close(); } }
function dbRow(id: string): any { return sql(db => db.prepare('SELECT * FROM deployments WHERE id = ?').get(id)); }
function localTime(iso: string, zone: string): { hour: number; minute: number; weekday: string } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', weekday: 'long' }).formatToParts(new Date(iso));
  const p = (type: string) => parts.find(x => x.type === type)?.value || ''; return { hour: Number(p('hour')), minute: Number(p('minute')), weekday: p('weekday') };
}
function invalid(message: string, value: unknown): void { const r = normalizeDeploymentSchedule(value); expect(!r.ok, 'should reject ' + JSON.stringify(value)); if (!r.ok) { eq(r.code, 'invalid_schedule', 'code'); eq(r.message, message, 'message for ' + JSON.stringify(value)); } }

async function main(): Promise<void> {
  console.log('YangCloud deployment schedule tests — strict rules, timezone math, isolated console lifecycle');
  await check('strict schedule shapes: no coercion, unknown keys, out-of-range intervals, invalid clock/zone/days', () => {
    eq(JSON.stringify(normalizeDeploymentSchedule({ type: 'manual' })), JSON.stringify({ ok: true, schedule: { type: 'manual' } }), 'manual');
    eq(JSON.stringify(normalizeDeploymentSchedule({ type: 'interval', interval_minutes: DEPLOYMENT_INTERVAL_MAX_MINUTES })), JSON.stringify({ ok: true, schedule: { type: 'interval', interval_minutes: 10080 } }), 'week interval');
    eq(JSON.stringify(normalizeDeploymentSchedule({ type: 'daily', time: '00:00', time_zone: 'Asia/Shanghai' })), JSON.stringify({ ok: true, schedule: { type: 'daily', time: '00:00', time_zone: 'Asia/Shanghai' } }), 'daily');
    eq(JSON.stringify(normalizeDeploymentSchedule({ type: 'weekly', days: [7, 1, 3, 1].slice(0, 4), time: '23:59', time_zone: 'America/New_York' })), JSON.stringify({ ok: false, code: 'invalid_schedule', message: 'days 中不能包含重复的星期。' }), 'duplicate days rejected');
    eq(JSON.stringify(normalizeDeploymentSchedule({ type: 'weekly', days: [7, 1, 3], time: '23:59', time_zone: 'America/New_York' })), JSON.stringify({ ok: true, schedule: { type: 'weekly', days: [1, 3, 7], time: '23:59', time_zone: 'America/New_York' } }), 'days sorted without mutating');
    for (const v of [null, undefined, [], 'daily']) invalid('schedule 必须是一个调度规则对象。', v);
    invalid('schedule.type 必须是 manual、interval、daily 或 weekly。', {});
    invalid('schedule.type 必须是 manual、interval、daily 或 weekly。', { type: 'cron' }); invalid('仅手动运行不应包含其他调度字段。', { type: 'manual', time_zone: 'UTC' });
    for (const n of [0, 10081, 1.5, '5', null, true, Infinity, NaN]) invalid('固定间隔的 interval_minutes 必须是 1–10080 之间的整数（分钟）。', { type: 'interval', interval_minutes: n });
    invalid('固定间隔调度只接受 interval_minutes。', { type: 'interval', interval_minutes: 5, time: '08:00' });
    for (const time of ['8:30', '24:00', '12:60', '08:30:00', '', 830]) invalid('time 必须是 24 小时制 HH:MM，例如 08:30。', { type: 'daily', time, time_zone: 'Asia/Shanghai' });
    for (const zone of ['', 'Mars/Olympus', ' Asia/Shanghai', 'Asia/Shanghai ', 8, 'x'.repeat(65)]) invalid('time_zone 必须是有效的 IANA 时区名称，例如 Asia/Shanghai。', { type: 'daily', time: '08:30', time_zone: zone });
    for (const days of [[], [0], [8], ['1'], [1.5]]) invalid('days 必须是 1–7 的星期数字数组：1 表示周一，7 表示周日，至少选择一天。', { type: 'weekly', days, time: '08:30', time_zone: 'Asia/Shanghai' });
    invalid('days 中不能包含重复的星期。', { type: 'weekly', days: [1, 1], time: '08:30', time_zone: 'Asia/Shanghai' });
    invalid('每天调度只接受 type、time 和 time_zone。', { type: 'daily', time: '08:30', time_zone: 'UTC', days: [1] }); invalid('每周调度只接受 type、days、time 和 time_zone。', { type: 'weekly', time: '08:30', time_zone: 'UTC', days: [1], hour: 8 });
  });
  await check('next-run arithmetic: interval, daily rollover, canonical weekly weekdays and local date boundaries', () => {
    const from = Date.parse('2026-12-23T00:00:00.000Z'); eq(nextDeploymentRunAt({ type: 'manual' }, from), null, 'manual never scheduled');
    eq(nextDeploymentRunAt({ type: 'interval', interval_minutes: 90 }, from), '2026-12-23T01:30:00.000Z', 'interval from exact instant');
    eq(nextDeploymentRunAt({ type: 'daily', time: '08:30', time_zone: 'Asia/Shanghai' }, from), '2026-12-23T00:30:00.000Z', 'daily later today in Shanghai');
    eq(nextDeploymentRunAt({ type: 'daily', time: '08:30', time_zone: 'Asia/Shanghai' }, Date.parse('2026-12-23T00:30:00.000Z')), '2026-12-24T00:30:00.000Z', 'strictly after, not same minute');
    eq(nextDeploymentRunAt({ type: 'daily', time: '08:30', time_zone: 'Asia/Shanghai' }, Date.parse('2026-12-23T16:30:00.000Z')), '2026-12-24T00:30:00.000Z', 'next Shanghai calendar day after local midnight');
    eq(nextDeploymentRunAt({ type: 'weekly', days: [5], time: '08:00', time_zone: 'Asia/Shanghai' }, Date.parse('2026-12-23T12:00:00.000Z')), '2026-12-25T00:00:00.000Z', 'Wednesday evening to Friday morning');
    eq(nextDeploymentRunAt({ type: 'weekly', days: [3], time: '08:00', time_zone: 'Asia/Shanghai' }, Date.parse('2026-12-23T00:00:00.000Z')), '2026-12-30T00:00:00.000Z', 'weekday already passed rolls one week');
    eq(nextDeploymentRunAt({ type: 'weekly', days: [7], time: '23:30', time_zone: 'America/New_York' }, Date.parse('2026-12-21T05:00:00.000Z')), '2026-12-28T04:30:00.000Z', 'Sunday evening in New York');
  });
  await check('IANA DST: nonexistent spring-forward wall time is skipped; valid fall/winter instants are converted correctly', () => {
    eq(nextDeploymentRunAt({ type: 'daily', time: '02:30', time_zone: 'America/New_York' }, Date.parse('2026-03-08T05:00:00.000Z')), '2026-03-09T06:30:00.000Z', 'skip nonexistent 02:30 on spring-forward day');
    eq(nextDeploymentRunAt({ type: 'weekly', days: [7], time: '02:30', time_zone: 'America/New_York' }, Date.parse('2026-03-08T05:00:00.000Z')), '2026-03-15T06:30:00.000Z', 'weekly skips the gap day and lands on next Sunday');
    eq(nextDeploymentRunAt({ type: 'daily', time: '01:30', time_zone: 'America/New_York' }, Date.parse('2026-11-01T04:00:00.000Z')), '2026-11-01T05:30:00.000Z', 'first repeated fall-back instant');
    eq(nextDeploymentRunAt({ type: 'daily', time: '08:30', time_zone: 'America/New_York' }, Date.parse('2026-11-01T05:31:00.000Z')), '2026-11-01T13:30:00.000Z', 'winter offset after fall-back');
  });
  await check('row compatibility: legacy interval/null inferred; malformed new schedules read as manual; columns persist exact rule', () => {
    eq(JSON.stringify(deploymentScheduleFromRow({ interval_minutes: 45 })), JSON.stringify({ type: 'interval', interval_minutes: 45 }), 'legacy interval'); eq(JSON.stringify(deploymentScheduleFromRow({ interval_minutes: null })), JSON.stringify({ type: 'manual' }), 'legacy manual');
    eq(JSON.stringify(deploymentScheduleFromRow({ schedule_kind: 'manual', interval_minutes: 45 })), JSON.stringify({ type: 'manual' }), 'explicit manual wins over stale legacy');
    eq(JSON.stringify(deploymentScheduleFromRow({ schedule_kind: 'daily', schedule_time: 'bad', schedule_timezone: 'UTC' })), JSON.stringify({ type: 'manual' }), 'bad stored daily safely unscheduled');
    eq(JSON.stringify(scheduleColumns({ type: 'weekly', days: [1, 5], time: '07:05', time_zone: 'UTC' })), JSON.stringify({ schedule_kind: 'weekly', schedule_time: '07:05', schedule_days: '[1,5]', schedule_timezone: 'UTC', interval_minutes: null }), 'weekly columns');
    eq(JSON.stringify(scheduleColumns({ type: 'interval', interval_minutes: 30 })), JSON.stringify({ schedule_kind: 'interval', schedule_time: null, schedule_days: null, schedule_timezone: null, interval_minutes: 30 }), 'interval clears unrelated columns');
  });

  await startServer();
  try {
    const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'schedule_owner', password: 'YangCloud-Schedule-Owner-2026!', displayName: '调度测试所有者', workspaceName: '调度测试工作区' } }); expectStatus(setup, 200, 'owner setup');
    const login = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'schedule_owner', password: 'YangCloud-Schedule-Owner-2026!' } }); expectStatus(login, 200, 'owner login'); ownerCookie = cookieFrom(login, 'owner');
    const other = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'schedule_outsider', password: 'YangCloud-Schedule-Outsider-2026!', displayName: '另一工作区所有者', workspaceName: '隔离调度测试工作区' } }); expectStatus(other, 200, 'outsider register'); outsiderCookie = cookieFrom(other, 'outsider');
    const boot = (await req('/api/console/bootstrap', ownerCookie)).body; expect(Array.isArray(boot.agents) && Array.isArray(boot.environments), 'bootstrap fixtures'); const agentId = boot.agents[0].id; const environmentId = boot.environments.find((e: any) => !e.archived_at && e.network !== 'disabled').id; expect(!!agentId && !!environmentId, 'usable agent/env');
    const base = { name: '仅供调度协议测试（不运行）', description: 'isolated QA fixture', agent_id: agentId, environment_id: environmentId, prompt: '仅验证调度，不触发运行。', enabled: true };
    const create = (extra: any) => req('/api/console/deployments', ownerCookie, { method: 'POST', body: { ...base, ...extra } });
    const update = (id: string, extra: any, cookie = ownerCookie) => req('/api/console/deployments/' + id, cookie, { method: 'POST', body: extra });
    const beforeCreate = Date.now(); let manual: any; let daily: any; let weekly: any; let interval: any; let legacy: any;
    await check('create manual/daily/weekly/interval via console; public schedule and stable next_run_at persisted', async () => {
      let r = await create({ schedule: { type: 'manual' } }); expectStatus(r, 200, 'create manual'); manual = r.body; eq(JSON.stringify(manual.schedule), JSON.stringify({ type: 'manual' }), 'manual public'); eq(manual.next_run_at, null, 'manual next null'); eq(manual.interval_minutes, null, 'manual legacy null'); eq(manual.enabled, true, 'manual remains enabled');
      r = await create({ name: '每天早报验收夹具', schedule: { type: 'daily', time: '08:30', time_zone: 'Asia/Shanghai' } }); expectStatus(r, 200, 'create daily'); daily = r.body; eq(JSON.stringify(daily.schedule), JSON.stringify({ type: 'daily', time: '08:30', time_zone: 'Asia/Shanghai' }), 'daily public'); eq(daily.interval_minutes, null, 'daily not legacy interval'); const ds = Date.parse(daily.next_run_at); expect(ds > Date.now() && ds - beforeCreate <= 24 * 3600000 + 60000, 'daily next within a day'); const dl = localTime(daily.next_run_at, 'Asia/Shanghai'); eq(dl.hour, 8, 'daily hour'); eq(dl.minute, 30, 'daily minute'); eq(daily.next_run_at, nextDeploymentRunAt(daily.schedule, Date.parse(daily.created_at)), 'daily computed from creation clock');
      r = await create({ name: '每周会话复盘夹具', schedule: { type: 'weekly', days: [5, 1, 3], time: '07:05', time_zone: 'America/New_York' } }); expectStatus(r, 200, 'create weekly'); weekly = r.body; eq(JSON.stringify(weekly.schedule), JSON.stringify({ type: 'weekly', days: [1, 3, 5], time: '07:05', time_zone: 'America/New_York' }), 'weekly normalized public'); const ws = Date.parse(weekly.next_run_at); expect(ws > Date.now() && ws - Date.now() <= 8 * 86400000, 'weekly next in 8 days'); const wl = localTime(weekly.next_run_at, 'America/New_York'); eq(wl.hour, 7, 'weekly hour'); eq(wl.minute, 5, 'weekly minute'); expect(['Monday', 'Wednesday', 'Friday'].includes(wl.weekday), 'weekly weekday selected');
      r = await create({ name: '每 90 分钟间隔夹具', schedule: { type: 'interval', interval_minutes: 90 } }); expectStatus(r, 200, 'create interval'); interval = r.body; eq(JSON.stringify(interval.schedule), JSON.stringify({ type: 'interval', interval_minutes: 90 }), 'interval public'); eq(interval.interval_minutes, 90, 'legacy interval retained for callers'); const delta = Date.parse(interval.next_run_at) - Date.parse(interval.created_at); expect(Math.abs(delta - 90 * 60000) < 1500, '90 minute next');
      r = await create({ name: '传统 interval_minutes 夹具', schedule: undefined, interval_minutes: 45 }); expectStatus(r, 200, 'create legacy interval'); legacy = r.body; eq(JSON.stringify(legacy.schedule), JSON.stringify({ type: 'interval', interval_minutes: 45 }), 'legacy inferred public'); eq(legacy.interval_minutes, 45, 'legacy legacy field');
      const raw = dbRow(weekly.id); eq(raw.schedule_kind, 'weekly', 'raw kind'); eq(raw.schedule_days, '[1,3,5]', 'raw sorted days'); eq(raw.schedule_time, '07:05', 'raw time'); eq(raw.schedule_timezone, 'America/New_York', 'raw zone'); eq(raw.interval_minutes, null, 'raw interval null'); eq(raw.next_run_at, weekly.next_run_at, 'raw next persisted');
      const listed = (await req('/api/console/deployments?page=1&page_size=20', ownerCookie)).body; expect(listed.data.some((d: any) => d.id === daily.id && d.schedule?.type === 'daily'), 'list includes normalized schedule'); expect(JSON.stringify(listed.data.find((d: any) => d.id === weekly.id).schedule) === JSON.stringify(weekly.schedule), 'list matches create');
      const pub = (await update(daily.id, {})).body; eq(pub.next_run_at, daily.next_run_at, 'empty edit does not recompute next run'); eq(pub.schedule.type, 'daily', 'empty edit preserves schedule');
    });
    await check('strict isolated validation: invalid create/edit/both forms return 400 and change no row', async () => {
      const cases: any[] = [{ schedule: { type: 'daily', time: '25:00', time_zone: 'Asia/Shanghai' } }, { schedule: { type: 'daily', time: '08:00', time_zone: 'Not/AZone' } }, { schedule: { type: 'weekly', days: [], time: '08:00', time_zone: 'UTC' } }, { schedule: { type: 'interval', interval_minutes: '60' } }, { schedule: { type: 'manual', interval_minutes: 3 } }, { schedule: { type: 'cron', time: '08:00' } }, { schedule: null }, { schedule: { type: 'daily', time: '08:00', time_zone: 'UTC' }, interval_minutes: 30 }, { interval_minutes: 0 }, { interval_minutes: 10081 }];
      const count = () => sql(db => (db.prepare('SELECT COUNT(*) AS n FROM deployments').get() as any).n); const n = count();
      for (const extra of cases) { const r = await create(extra); expectCode(r, 400, 'invalid_schedule', 'invalid create ' + JSON.stringify(extra)); } eq(count(), n, 'no invalid create persisted');
      const rawBefore = JSON.stringify(dbRow(daily.id));
      for (const extra of cases) { const r = await update(daily.id, { ...extra, name: '不应写入的新名字' }); expectCode(r, 400, 'invalid_schedule', 'invalid edit ' + JSON.stringify(extra)); } eq(JSON.stringify(dbRow(daily.id)), rawBefore, 'invalid edit leaves entire row unchanged atomically');
      expectCode(await update(daily.id, { schedule: { type: 'daily', time: '08:30', time_zone: 'Asia/Shanghai' }, interval_minutes: 45 }), 400, 'invalid_schedule', 'both fields', 'schedule 与 interval_minutes 只能提供其中一个。');
    });
    await check('paused auto schedules have no next; edits retain optional enabled; explicit enable recomputes; manual stays unscheduled', async () => {
      let r = await update(daily.id, { enabled: false }); expectStatus(r, 200, 'pause daily'); eq(r.body.enabled, false, 'paused'); eq(r.body.next_run_at, null, 'paused no next'); eq(r.body.schedule.type, 'daily', 'rule retained while paused');
      r = await update(daily.id, { schedule: { type: 'daily', time: '10:15', time_zone: 'Asia/Shanghai' } }); expectStatus(r, 200, 'edit paused rule'); eq(r.body.enabled, false, 'enabled unchanged'); eq(r.body.next_run_at, null, 'still paused no next'); eq(r.body.schedule.time, '10:15', 'new rule stored'); eq(dbRow(daily.id).schedule_time, '10:15', 'new rule persisted');
      r = await update(daily.id, { enabled: true }); expectStatus(r, 200, 'resume daily'); eq(r.body.enabled, true, 'resumed'); expect(!!r.body.next_run_at, 'next computed'); const dl = localTime(r.body.next_run_at, 'Asia/Shanghai'); eq(dl.hour + ':' + dl.minute, '10:15', 'resumed local time');
      r = await update(daily.id, { schedule: { type: 'manual' } }); expectStatus(r, 200, 'switch to manual'); eq(r.body.schedule.type, 'manual', 'manual'); eq(r.body.next_run_at, null, 'cleared next'); eq(dbRow(daily.id).schedule_time, null, 'old clock cleared'); eq(dbRow(daily.id).schedule_timezone, null, 'old zone cleared'); eq(dbRow(daily.id).interval_minutes, null, 'old interval null'); eq(r.body.updated_at !== daily.updated_at, true, 'real change bumps updated_at');
      r = await update(daily.id, { enabled: false }); expectStatus(r, 200, 'disable manual'); eq(r.body.next_run_at, null, 'disabled manual no next'); r = await update(daily.id, { enabled: true }); expectStatus(r, 200, 'enable manual'); eq(r.body.schedule.type, 'manual', 'still manual'); eq(r.body.next_run_at, null, 'enabled manual remains unscheduled');
      r = await update(manual.id, { enabled: false }); expectStatus(r, 200, 'disable manual second'); eq(r.body.next_run_at, null, 'manual never gets clock');
      r = await update(interval.id, { interval_minutes: null }); expectStatus(r, 200, 'legacy null means manual'); eq(r.body.schedule.type, 'manual', 'legacy normalized manual'); eq(r.body.interval_minutes, null, 'legacy field null'); eq(r.body.next_run_at, null, 'no next');
      r = await update(manual.id, { enabled: true }); expectStatus(r, 200, 'reenable manual'); eq(r.body.next_run_at, null, 'manual enable no next');
      r = await update(legacy.id, { enabled: false }); expectStatus(r, 200, 'pause legacy interval'); eq(r.body.schedule.type, 'interval', 'legacy schedule retained when only enabled'); eq(r.body.next_run_at, null, 'paused legacy next null'); r = await update(legacy.id, { enabled: true }); expectStatus(r, 200, 'resume legacy interval'); expect(!!r.body.next_run_at, 'resumed legacy next');
    });
    await check('cross-workspace isolation: outsider cannot edit/run/delete or probe schedule; owner deletes own fixtures', async () => {
      for (const [method, p] of [['POST', '/api/console/deployments/' + daily.id], ['POST', '/api/console/deployments/' + daily.id + '/run'], ['DELETE', '/api/console/deployments/' + daily.id]] as const) { const r = await req(p, outsiderCookie, { method, body: method === 'DELETE' ? undefined : { enabled: true, schedule: { type: 'daily', time: '11:00', time_zone: 'UTC' } } }); expectStatus(r, 404, 'outsider ' + method); expect(dbRow(daily.id).schedule_time !== '11:00', 'not changed by outsider'); }
      const otherList = (await req('/api/console/deployments', outsiderCookie)).body; eq(otherList.data.length, 0, 'outsider list empty'); eq(otherList.pagination.total, 0, 'outsider total');
      for (const d of [manual, daily, weekly, interval, legacy]) { const r = await req('/api/console/deployments/' + d.id, ownerCookie, { method: 'DELETE' }); expectStatus(r, 200, 'delete ' + d.id); eq(r.body.deleted, true, 'deleted flag'); }
      const list = (await req('/api/console/deployments', ownerCookie)).body; eq(list.data.length, 0, 'owner list clean'); eq(list.pagination.total, 0, 'owner total clean');
    });
  } finally { await stopServer(); }
  console.log('  Passed: ' + passed + ', failed: ' + failed); if (failed) process.exitCode = 1;
}
main().catch(e => { console.error(e); try { serverProc?.kill('SIGKILL'); } catch {} if (tempRoot) fs.rmSync(tempRoot, { recursive: true, force: true }); process.exitCode = 1; });