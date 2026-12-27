export type SessionSettingKind = 'budget' | 'model' | 'checkpoint' | 'tools' | 'instructions' | 'stepLimit' | 'toolBudget' | 'reasoningEffort' | 'memory' | 'confirmation';

/** Why a session-level setting dialog cannot be opened right now. Pure UI copy, never an API guard. */
export function sessionSettingBlockedReason(kind: SessionSettingKind, state: { busy: boolean; sending: boolean; archived: boolean; terminated: boolean; terminalOpen?: boolean }): string {
  if (kind === 'budget' && state.terminalOpen) return '关闭控制台终端后可调整预算。';
  if (state.busy) return ({
    budget: '本轮结束后可调整预算。',
    model: '本轮结束后可切换模型。',
    checkpoint: '本轮结束后可生成上下文检查点。',
    tools: '本轮结束后可调整本会话工具。',
    instructions: '本轮结束后可修改本会话补充要求。',
    stepLimit: '本轮结束后可调整每轮步骤上限。',
    toolBudget: '本轮结束后可调整每轮工具调用上限。',
    reasoningEffort: '本轮结束后可调整本会话推理强度。',
    memory: '本轮结束后可调整本会话记忆库。',
    confirmation: '本轮结束后可调整执行前确认。',
  } satisfies Record<SessionSettingKind, string>)[kind];
  if (state.sending) return '正在发送消息，请稍候。';
  if (state.archived || state.terminated) {
    const stateLabel = state.archived ? '已归档' : '已终止';
    return ({
      budget: stateLabel + '的会话不能调整预算。',
      model: stateLabel + '的会话不能切换模型。',
      checkpoint: stateLabel + '的会话不能生成上下文检查点。',
      tools: stateLabel + '的会话不能调整本会话工具。',
      instructions: stateLabel + '的会话不能修改本会话补充要求。',
      stepLimit: stateLabel + '的会话不能调整每轮步骤上限。',
      toolBudget: stateLabel + '的会话不能调整每轮工具调用上限。',
      reasoningEffort: stateLabel + '的会话不能调整本会话推理强度。',
      memory: stateLabel + '的会话不能调整本会话记忆库。',
      confirmation: stateLabel + '的会话不能调整执行前确认。',
    } satisfies Record<SessionSettingKind, string>)[kind];
  }
  return '';
}

/** Precompute the blocked reason for every session setting shown on the session page. */
export function sessionSettingBlockedReasons(state: { busy: boolean; sending: boolean; archived: boolean; terminated: boolean; terminalOpen?: boolean }): Record<SessionSettingKind, string> {
  const kinds: SessionSettingKind[] = ['budget', 'model', 'checkpoint', 'tools', 'instructions', 'stepLimit', 'toolBudget', 'reasoningEffort', 'memory', 'confirmation'];
  return Object.fromEntries(kinds.map((kind) => [kind, sessionSettingBlockedReason(kind, state)])) as Record<SessionSettingKind, string>;
}
