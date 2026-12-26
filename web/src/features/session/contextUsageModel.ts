import type { SessionContextUsage } from '../../types';

export const CONTEXT_USAGE_ATTENTION_PERCENT = 75;

/** Presentation of recorded token usage. This is deliberately not a tokenizer estimate. */
export function contextUsagePercentText(usage: Pick<SessionContextUsage, 'used_percent' | 'used_tokens'>): string {
  const raw = Number(usage.used_percent);
  const percent = Number.isFinite(raw) ? Math.max(0, raw) : 0;
  if (percent === 0 && Number(usage.used_tokens) > 0) return '<0.01%';
  if (percent < 0.01) return percent > 0 ? '<0.01%' : '0%';
  const rounded = Math.round(percent * 100) / 100;
  return String(rounded) + '%';
}

export function contextUsageNeedsAttention(usage: Pick<SessionContextUsage, 'used_percent'>): boolean {
  return Number.isFinite(Number(usage.used_percent)) && Number(usage.used_percent) >= CONTEXT_USAGE_ATTENTION_PERCENT;
}

export function contextUsageValueText(usage: SessionContextUsage): string {
  return '占上下文窗口 ' + contextUsagePercentText(usage) + '：输入 ' + usage.input_tokens + '，输出 ' + usage.output_tokens + '，窗口 ' + usage.context_window + ' tokens。上一次已记录的模型请求。';
}
