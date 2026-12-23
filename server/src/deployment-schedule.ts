/** Pure deployment recurrence rules. Clock arithmetic is host-side only; there is no distributed lease. */
export const DEPLOYMENT_INTERVAL_MAX_MINUTES = 10080;
export type DeploymentSchedule =
  | { type: 'manual' }
  | { type: 'interval'; interval_minutes: number }
  | { type: 'daily'; time: string; time_zone: string }
  | { type: 'weekly'; days: number[]; time: string; time_zone: string };
export type DeploymentScheduleResult = { ok: true; schedule: DeploymentSchedule } | { ok: false; code: 'invalid_schedule'; message: string };

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
function isRecord(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v); }
function onlyKeys(value: Record<string, unknown>, allowed: string[]): boolean { return Object.keys(value).every(k => allowed.includes(k)); }
function canonicalZone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length < 1 || value.length > 64 || value.trim() !== value) return null;
  try { return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone || null; } catch { return null; }
}

/** Strict public shape for the forwarded `schedule` field (no coercion of numbers or day strings). */
export function normalizeDeploymentSchedule(value: unknown): DeploymentScheduleResult {
  const bad = (message: string): DeploymentScheduleResult => ({ ok: false, code: 'invalid_schedule', message });
  if (!isRecord(value)) return bad('schedule 必须是一个调度规则对象。');
  if (value.type === 'manual') {
    if (!onlyKeys(value, ['type'])) return bad('仅手动运行不应包含其他调度字段。');
    return { ok: true, schedule: { type: 'manual' } };
  }
  if (value.type === 'interval') {
    if (!onlyKeys(value, ['type', 'interval_minutes'])) return bad('固定间隔调度只接受 interval_minutes。');
    const n = value.interval_minutes;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > DEPLOYMENT_INTERVAL_MAX_MINUTES) return bad('固定间隔的 interval_minutes 必须是 1–10080 之间的整数（分钟）。');
    return { ok: true, schedule: { type: 'interval', interval_minutes: n } };
  }
  if (value.type === 'daily' || value.type === 'weekly') {
    const daily = value.type === 'daily';
    if (!onlyKeys(value, daily ? ['type', 'time', 'time_zone'] : ['type', 'days', 'time', 'time_zone'])) return bad(daily ? '每天调度只接受 type、time 和 time_zone。' : '每周调度只接受 type、days、time 和 time_zone。');
    if (typeof value.time !== 'string' || !TIME_RE.test(value.time)) return bad('time 必须是 24 小时制 HH:MM，例如 08:30。');
    const zone = canonicalZone(value.time_zone);
    if (!zone) return bad('time_zone 必须是有效的 IANA 时区名称，例如 Asia/Shanghai。');
    if (daily) return { ok: true, schedule: { type: 'daily', time: value.time, time_zone: zone } };
    if (!Array.isArray(value.days) || value.days.length < 1 || value.days.length > 7 || value.days.some(d => typeof d !== 'number' || !Number.isInteger(d) || d < 1 || d > 7)) return bad('days 必须是 1–7 的星期数字数组：1 表示周一，7 表示周日，至少选择一天。');
    if (new Set(value.days).size !== value.days.length) return bad('days 中不能包含重复的星期。');
    return { ok: true, schedule: { type: 'weekly', days: [...(value.days as number[])].sort((a, b) => a - b), time: value.time, time_zone: zone } };
  }
  return bad('schedule.type 必须是 manual、interval、daily 或 weekly。');
}

/** Read legacy rows (no schedule_kind) as interval/manual without rewriting them. */
export function deploymentScheduleFromRow(row: any): DeploymentSchedule {
  const kind = row?.schedule_kind;
  if (kind === 'manual') return { type: 'manual' };
  if (kind === 'interval' || kind === undefined || kind === null) {
    const n = Number(row?.interval_minutes); return row?.interval_minutes != null && Number.isInteger(n) && n >= 1 && n <= DEPLOYMENT_INTERVAL_MAX_MINUTES ? { type: 'interval', interval_minutes: n } : { type: 'manual' };
  }
  if (kind === 'daily' || kind === 'weekly') {
    let days: unknown = undefined;
    if (kind === 'weekly') { try { days = JSON.parse(String(row.schedule_days || '')); } catch { days = undefined; } }
    const parsed = normalizeDeploymentSchedule({ type: kind, time: row.schedule_time, ...(kind === 'weekly' ? { days } : {}), time_zone: row.schedule_timezone });
    if (parsed.ok) return parsed.schedule;
  }
  return { type: 'manual' };
}

export function scheduleColumns(schedule: DeploymentSchedule): Record<string, string | number | null> {
  return {
    schedule_kind: schedule.type,
    schedule_time: schedule.type === 'daily' || schedule.type === 'weekly' ? schedule.time : null,
    schedule_days: schedule.type === 'weekly' ? JSON.stringify(schedule.days) : null,
    schedule_timezone: schedule.type === 'daily' || schedule.type === 'weekly' ? schedule.time_zone : null,
    interval_minutes: schedule.type === 'interval' ? schedule.interval_minutes : null,
  };
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function zoneFormatter(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); formatters.set(zone, f); }
  return f;
}
type LocalParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };
function localParts(ms: number, zone: string): LocalParts {
  const out: Record<string, number> = {};
  for (const p of zoneFormatter(zone).formatToParts(new Date(ms))) if (p.type !== 'literal') out[p.type] = Number(p.value);
  return { year: out.year, month: out.month, day: out.day, hour: out.hour === 24 ? 0 : out.hour, minute: out.minute, second: out.second };
}
/** Convert a wall-clock date in an IANA zone to UTC, skipping nonexistent DST-gap times. */
function wallClockInstant(year: number, month: number, day: number, hour: number, minute: number, zone: string): number | null {
  const target = Date.UTC(year, month - 1, day, hour, minute, 0);
  let guess = target;
  for (let i = 0; i < 8; i++) {
    const p = localParts(guess, zone);
    const observed = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = target - observed;
    if (diff === 0) return guess;
    guess += diff;
  }
  return null;
}

/** Next occurrence strictly after `fromMs`; manual rules never become due by themselves. */
export function nextDeploymentRunAt(schedule: DeploymentSchedule, fromMs = Date.now()): string | null {
  if (schedule.type === 'manual') return null;
  if (schedule.type === 'interval') return new Date(fromMs + schedule.interval_minutes * 60000).toISOString();
  const [hour, minute] = schedule.time.split(':').map(Number);
  const start = localParts(fromMs, schedule.time_zone);
  for (let offset = 0; offset < 16; offset++) {
    const date = new Date(Date.UTC(start.year, start.month - 1, start.day + offset));
    const weekday = date.getUTCDay() || 7;
    if (schedule.type === 'weekly' && !schedule.days.includes(weekday)) continue;
    const instant = wallClockInstant(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), hour, minute, schedule.time_zone);
    if (instant !== null && instant > fromMs) return new Date(instant).toISOString();
  }
  return null;
}
