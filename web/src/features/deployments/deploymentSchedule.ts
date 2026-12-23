import type { DeploymentSchedule } from '../../types';
import { formatDateTime, intervalText } from '../../util';

export const DEPLOYMENT_WEEKDAYS = [
  { value: 1, label: '周一', short: '一' }, { value: 2, label: '周二', short: '二' }, { value: 3, label: '周三', short: '三' },
  { value: 4, label: '周四', short: '四' }, { value: 5, label: '周五', short: '五' }, { value: 6, label: '周六', short: '六' }, { value: 7, label: '周日', short: '日' },
] as const;
export const DEPLOYMENT_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Friendly schedule chip; daily/weekly zone is shown with the next-run instant. */
export function deploymentScheduleLabel(schedule: DeploymentSchedule): string {
  if (!schedule || schedule.type === 'manual') return '仅手动运行';
  if (schedule.type === 'interval') return intervalText(schedule.interval_minutes);
  if (schedule.type === 'daily') return '每天 ' + schedule.time;
  return '每周' + schedule.days.map(day => DEPLOYMENT_WEEKDAYS.find(d => d.value === day)?.short || '').join('、') + ' ' + schedule.time;
}

export function formatInTimeZone(iso: string, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
    const get = (type: string) => parts.find(p => p.type === type)?.value || '';
    return get('year') + '/' + get('month') + '/' + get('day') + ' ' + get('hour') + ':' + get('minute');
  } catch { return formatDateTime(iso); }
}

export function nextDeploymentRunLabel(schedule: DeploymentSchedule, enabled: boolean, nextRunAt: string | null): string {
  if (!enabled) return '已暂停';
  if (!schedule || schedule.type === 'manual') return '仅手动运行';
  if (!nextRunAt) return '—';
  if (schedule.type === 'interval') return formatDateTime(nextRunAt) + '（本机时间）';
  return formatInTimeZone(nextRunAt, schedule.time_zone) + ' · ' + schedule.time_zone;
}

const FALLBACK_TIME_ZONES = ['UTC', 'Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Taipei', 'Asia/Tokyo', 'Asia/Seoul', 'Asia/Singapore', 'Asia/Bangkok', 'Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Australia/Sydney', 'Pacific/Auckland'];
export function deploymentTimeZones(extra?: string | null): string[] {
  let zones: string[] = [];
  try { const supported = (Intl as any).supportedValuesOf?.('timeZone'); if (Array.isArray(supported) && supported.length) zones = supported.filter((z: unknown): z is string => typeof z === 'string'); } catch { /* fall back to common zones */ }
  if (!zones.length) zones = [...FALLBACK_TIME_ZONES];
  return [...new Set([...zones, ...(extra ? [extra] : [])])].sort((a, b) => a.localeCompare(b, 'en'));
}
