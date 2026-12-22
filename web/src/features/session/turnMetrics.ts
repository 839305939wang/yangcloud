import type { ApiEvent } from '../../types';

// Presentation-only projection over canonical events. No extra API call or persistence:
// a footer exists only when both the turn's running boundary and its idle boundary are loaded.
export type TurnMetrics = { durationMs: number; credits: number; modelCalls: number };
export type LiveTurnProgress = { startedAt: number; modelCalls: number; toolCalls: number; credits: number };

function numericCredits(raw: unknown): number {
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) return 0;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function timestamp(raw: unknown): number | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const value = Date.parse(raw);
  return Number.isFinite(value) ? value : null;
}

/**
 * Pair each completed turn with the actual model charges recorded inside that turn.
 * A rescheduling `status_running` event belongs to the same turn: never reset its start.
 * Idle events without a loaded running boundary are omitted rather than presented as 0 ms turns.
 */
export function turnMetricsByEvent(events: ApiEvent[]): Map<string, TurnMetrics> {
  const result = new Map<string, TurnMetrics>();
  let startedAt: number | null = null;
  let credits = 0;
  let modelCalls = 0;
  for (const event of events) {
    if (event.type === 'session.status_running') {
      if (startedAt === null) startedAt = timestamp(event.processed_at ?? event.created_at);
      continue;
    }
    if (startedAt === null) continue;
    if (event.type === 'span.model_request_end') {
      modelCalls += 1;
      const usage = event.model_usage;
      if (usage && typeof usage === 'object' && !Array.isArray(usage)) credits += numericCredits(usage.credits);
      continue;
    }
    if (event.type === 'session.status_idle') {
      const endedAt = timestamp(event.processed_at ?? event.created_at);
      if (endedAt !== null) result.set(event.id, { durationMs: Math.max(0, endedAt - startedAt), credits: Math.round(credits * 1e6) / 1e6, modelCalls });
      startedAt = null; credits = 0; modelCalls = 0;
    }
  }
  return result;
}

/**
 * Project only the currently active turn. Recorded ends include failed provider attempts,
 * and a tool call is counted when its use is recorded, not only after it succeeds.
 * Recorded model charges use the same positive finite usage values as the settled footer.
 * An idle event always clears the active state, even if its timestamp is malformed.
 */
export function activeTurnProgress(events: ApiEvent[]): LiveTurnProgress | null {
  let startedAt: number | null = null;
  let modelCalls = 0;
  let toolCalls = 0;
  let credits = 0;
  for (const event of events) {
    if (event.type === 'session.status_running') {
      if (startedAt === null) startedAt = timestamp(event.processed_at ?? event.created_at);
      continue;
    }
    if (startedAt === null) continue;
    if (event.type === 'span.model_request_end') {
      modelCalls += 1;
      const usage = event.model_usage;
      if (usage && typeof usage === 'object' && !Array.isArray(usage)) credits += numericCredits(usage.credits);
      continue;
    }
    if (event.type === 'agent.tool_use') { toolCalls += 1; continue; }
    if (event.type === 'session.status_idle') { startedAt = null; modelCalls = 0; toolCalls = 0; credits = 0; }
  }
  return startedAt === null ? null : { startedAt, modelCalls, toolCalls, credits: Math.round(credits * 1e6) / 1e6 };
}

/** Compact Chinese duration. Sub-minute spans keep 0.1 s precision; longer spans show minutes or hours. */
export function formatTurnDuration(durationMs: number): string {
  const safe = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  const tenths = Math.round(safe / 100);
  if (tenths < 600) return (tenths / 10).toFixed(1) + ' 秒';
  const totalSeconds = Math.round(safe / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0 ? hours + ' 小时 ' + minutes + ' 分' : minutes + ' 分 ' + seconds + ' 秒';
}

/**
 * Live copy deliberately says only what the loaded events already prove. Zero counts are omitted.
 * Once a model call has ended, show its recorded charge from the same usage values as the footer.
 * This is not an estimate of an in-flight call or of costs not recorded yet.
 */
export function liveTurnSummary(progress: LiveTurnProgress, nowMs: number): string {
  const elapsed = Number.isFinite(nowMs) ? Math.max(0, nowMs - progress.startedAt) : 0;
  let summary = '本轮已进行 ' + formatTurnDuration(elapsed);
  if (progress.modelCalls > 0) {
    summary += ' · ' + progress.modelCalls + ' 次模型调用';
    const recorded = Number.isFinite(progress.credits) ? Math.max(0, progress.credits) : 0;
    if (progress.toolCalls > 0) summary += ' · ' + progress.toolCalls + ' 项工具操作';
    summary += ' · 已记录模型费用 ' + recorded.toFixed(2) + ' credits';
  } else if (progress.toolCalls > 0) {
    summary += ' · ' + progress.toolCalls + ' 项工具操作';
  }
  return summary;
}

export function turnMetricsSummary(metrics: TurnMetrics): string {
  return '本轮用时 ' + formatTurnDuration(metrics.durationMs) + ' · ' + metrics.modelCalls + ' 次模型调用 · 模型费用 ' + metrics.credits.toFixed(2) + ' credits';
}
