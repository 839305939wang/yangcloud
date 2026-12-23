import { stopLabel } from './sessionModel';

// This is a browser-local, opt-in presentation preference. It never schedules work,
// sends messages, changes canonical events, or writes to the workspace.
export const COMPLETION_REMINDER_STORAGE_KEY = 'yangcloud.completion-reminder.v1';
export type CompletionReminderTitleState = { enabled: boolean; busy: boolean; finished: boolean };

export function parseCompletionReminder(raw: string | null): boolean {
  return raw === 'on';
}

export function readCompletionReminder(): boolean {
  if (typeof window === 'undefined') return false;
  try { return parseCompletionReminder(window.localStorage.getItem(COMPLETION_REMINDER_STORAGE_KEY)); }
  catch { return false; }
}

export function writeCompletionReminder(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(COMPLETION_REMINDER_STORAGE_KEY, enabled ? 'on' : 'off'); }
  catch { /* Storage can be unavailable; the switch still applies until this page unmounts. */ }
}

/** Keep the ordinary title unless the operator explicitly opts in to the tab-title cue. */
export function completionReminderTitle(title: string, state: CompletionReminderTitleState): string {
  const base = title || '会话';
  if (state.enabled && state.busy) return '进行中 · ' + base + ' · YangCloud';
  if (state.enabled && state.finished && !state.busy) return '已结束 · ' + base + ' · YangCloud';
  return base + ' · YangCloud';
}

export function wasCancelledTurn(reason: unknown): boolean {
  const value = reason && typeof reason === 'object' && !Array.isArray(reason) ? (reason as { type?: unknown }).type : reason;
  return value === 'cancelled';
}

export function completionReminderDetail(reason: unknown): string {
  const label = stopLabel(reason);
  return label ? label + '，可以回来查看本轮结果。' : '可以回来查看本轮结果了。';
}
