import type { ApiEvent } from '../../types';
import { textOf } from './sessionModel';

export const REUSED_READONLY_PREFIX = '已复用本轮此前的相同只读调用结果，未重复执行。';

// Presentation projection only: raw events, tool inputs, and raw results remain authoritative.
// Consecutive tool calls become one on-demand activity disclosure instead of a stack of tool rows.
export type ActivityCategory = 'inspect' | 'change' | 'command' | 'search' | 'web' | 'plan' | 'other';
export type ActivityCall = { event: ApiEvent; result?: ApiEvent };
export type ActivityGroup = { kind: 'activity'; id: string; calls: ActivityCall[] };
export type TimelineEntry = { kind: 'event'; event: ApiEvent } | ActivityGroup;
export type ActivityPhase = 'running' | 'completed' | 'attention';
export type ActivitySummary = {
  total: number; completed: number; failed: number; pending: number;
  phase: ActivityPhase; headline: string; breakdown: string;
  categories: Array<{ category: ActivityCategory; count: number }>;
};

// These events are visible conversation boundaries. Hidden events (deltas, spans, status_running)
// stay inside one activity cluster, so each stretch of tool work gets one quiet summary.
const ACTIVITY_BOUNDARIES = new Set([
  'user.message', 'agent.message', 'session.error', 'session.status_idle',
  'session.status_rescheduled', 'session.status_terminated', 'session.sandbox_recycled',
  'session.sandbox_revived', 'user.interrupt',
]);

const CATEGORY_ORDER: ActivityCategory[] = ['inspect', 'change', 'command', 'search', 'web', 'plan', 'other'];
const CATEGORY_LABELS: Record<ActivityCategory, string> = {
  inspect: '查看文件', change: '修改文件', command: '运行命令', search: '查找内容', web: '联网查阅', plan: '更新任务清单', other: '使用工具',
};
const CATEGORY_RUNNING: Record<ActivityCategory, string> = {
  inspect: '正在查看文件…', change: '正在修改文件…', command: '正在运行命令…', search: '正在查找内容…', web: '正在联网查阅…', plan: '正在更新任务清单…', other: '正在使用工具…',
};

export function activityCategory(name: string): ActivityCategory {
  if (name === 'Read') return 'inspect';
  if (name === 'Write' || name === 'Edit') return 'change';
  if (name === 'Bash') return 'command';
  if (name === 'Glob' || name === 'Grep') return 'search';
  if (name === 'WebSearch' || name === 'WebFetch') return 'web';
  if (name === 'TodoWrite') return 'plan';
  return 'other';
}

export function groupSessionActivity(events: ApiEvent[], toolResults: Record<string, ApiEvent>, hiddenToolUseIds?: Set<string>): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  let current: ActivityGroup | null = null;
  for (const event of events) {
    if (event.type === 'agent.tool_use') {
      // A pending structured question is rendered as its own interactive card, not routine activity.
      if (hiddenToolUseIds?.has(event.id)) continue;
      if (!current) {
        current = { kind: 'activity', id: 'activity-' + event.id, calls: [] };
        entries.push(current);
      }
      current.calls.push({ event, result: toolResults[event.id] });
      continue;
    }
    if (ACTIVITY_BOUNDARIES.has(event.type)) current = null;
    entries.push({ kind: 'event', event });
  }
  return entries;
}

export function summarizeActivity(calls: ActivityCall[]): ActivitySummary {
  let completed = 0;
  let failed = 0;
  let pending = 0;
  let reused = 0;
  const byCategory = new Map<ActivityCategory, number>();
  let activeCategory: ActivityCategory | null = null;
  for (const call of calls) {
    const category = activityCategory(String(call.event.name || ''));
    byCategory.set(category, (byCategory.get(category) || 0) + 1);
    if (!call.result) { pending++; activeCategory = category; }
    else if (call.result.is_error) failed++;
    else {
      completed++;
      if (textOf(call.result.content).startsWith(REUSED_READONLY_PREFIX)) reused++;
    }
  }
  const categories = CATEGORY_ORDER.filter(category => byCategory.has(category)).map(category => ({ category, count: byCategory.get(category)! }));
  const breakdown = categories.map(({ category, count }) => CATEGORY_LABELS[category] + ' ' + count).join(' · ') + (reused > 0 ? ' · 复用 ' + reused + ' 项' : '');
  const total = calls.length;
  let phase: ActivityPhase = 'completed';
  let headline = '已完成 ' + total + ' 项处理';
  if (failed > 0) {
    phase = 'attention';
    headline = pending > 0 ? '已有 ' + failed + ' 项出错 · 仍在继续' : '共 ' + total + ' 项处理，其中 ' + failed + ' 项出错';
  } else if (pending > 0) {
    phase = 'running';
    headline = activeCategory ? CATEGORY_RUNNING[activeCategory] : '正在处理…';
  }
  if (phase === 'completed' && reused > 0) headline += ' · 复用 ' + reused + ' 项';
  return { total, completed, failed, pending, phase, headline, breakdown, categories };
}
