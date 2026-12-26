import type { SessionContextUsage } from '../../types';
import { num } from '../../util';
import { CONTEXT_USAGE_ATTENTION_PERCENT, contextUsageNeedsAttention, contextUsagePercentText, contextUsageValueText } from './contextUsageModel';

/** A recorded-token gauge, not an estimate of the next request. */
export default function ContextUsageMeter({ usage }: { usage: SessionContextUsage }) {
  const high = contextUsageNeedsAttention(usage);
  const percent = contextUsagePercentText(usage);
  const raw = Number(usage.used_percent);
  const clamped = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
  return (
    <div className={'context-usage' + (high ? ' is-high' : '')}>
      <div className='context-usage-head'>
        <span>上次请求的上下文占用</span>
        <strong>{percent}</strong>
      </div>
      <div className='context-usage-track' role='progressbar' aria-label='上次请求的上下文占用' aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clamped * 100) / 100} aria-valuetext={contextUsageValueText(usage)}>
        <span style={{ width: clamped + '%' }} />
      </div>
      <p className='context-usage-detail'><b>{num(usage.used_tokens)}</b> / {num(usage.context_window)} tokens<span>输入 {num(usage.input_tokens)} · 输出 {num(usage.output_tokens)}</span></p>
      {high ? <p className='context-usage-alert'>已达到 {CONTEXT_USAGE_ATTENTION_PERCENT}% 关注线。可考虑生成或更新上下文检查点，让之后请求携带的较早上下文更短。</p> : null}
      <p className='context-usage-note'>只统计上一次已记录的模型请求，不是下一轮的精确预测；换模型后会按新模型的记录显示。</p>
    </div>
  );
}
