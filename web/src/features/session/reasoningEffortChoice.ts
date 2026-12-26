// Pure copy and draft mapping for the per-session reasoning effort dialog (v4.85).
export const EFFORT_INHERIT = '__inherit__';

const EFFORT_LABELS: Record<string, string> = { none: '无', minimal: '最小', low: '较低', medium: '中等', high: '较高', xhigh: '很高', max: '最高' };

export function effortOptionTitle(value: string): string {
  const label = EFFORT_LABELS[value];
  return label ? value + ' · ' + label : value;
}

export function effortValueText(value: string | null | undefined): string {
  return value ? effortOptionTitle(value) : '模型默认';
}

export function effortSourceText(source: string | null | undefined): string {
  if (source === 'session') return '本会话选择';
  if (source === 'agent') return '继承 Agent 设置';
  return '模型没有给出单独档位，使用服务商默认';
}

export function initialEffortDraft(session: { reasoning_effort?: string | null; reasoning_effort_source?: string }): string {
  return session.reasoning_effort_source === 'session' && session.reasoning_effort ? session.reasoning_effort : EFFORT_INHERIT;
}

export function effortValueFromDraft(draft: string): string | null {
  return draft === EFFORT_INHERIT ? null : draft;
}
