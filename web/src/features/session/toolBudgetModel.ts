export const MAX_SESSION_TOOL_CALLS = 100;
export const DEFAULT_SESSION_TOOL_CALLS = 24;

export type ToolBudgetParse = { ok: true; value: number } | { ok: false; error: string };

// Mirrors the server's 1..100 integer contract; only plain digits are accepted in the dialog.
export function parseToolBudgetInput(raw: string): ToolBudgetParse {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return { ok: false, error: '请输入 1–100 的整数。' };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_SESSION_TOOL_CALLS) return { ok: false, error: '每轮工具调用上限必须是 1–100 的整数。' };
  return { ok: true, value };
}

// Suggest a materially larger but bounded allowance after a turn exhausts its tool budget.
// Returns null at the maximum or for an invalid current value.
export function recommendedToolBudget(current: number): number | null {
  if (!Number.isSafeInteger(current) || current < 1 || current >= MAX_SESSION_TOOL_CALLS) return null;
  return Math.min(MAX_SESSION_TOOL_CALLS, Math.max(current + 8, current * 2));
}

export type RecoveryToolBudgetAdvice = { suggestion: number | null; note: string };

// Advise a next-turn tool allowance only after the budget-closing step failed. Once the saved
// allowance is already above the failed turn's, the next useful action is to continue.
export function answerRecoveryToolBudgetAdvice(input: { stage?: string; responseMode?: string; failedMaxToolCalls?: number | null; currentMaxToolCalls?: number | null }): RecoveryToolBudgetAdvice {
  if (input.stage !== 'tool_budget') return { suggestion: null, note: '' };
  const mode = input.responseMode ?? 'execute';
  if (mode !== 'execute' && mode !== 'consult') return { suggestion: null, note: '' };
  const valid = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 1;
  const failed = valid(input.failedMaxToolCalls) ? input.failedMaxToolCalls : null;
  const fallback = failed ?? DEFAULT_SESSION_TOOL_CALLS;
  const current = valid(input.currentMaxToolCalls) ? input.currentMaxToolCalls : fallback;
  if (failed !== null && current > failed) return { suggestion: null, note: `本轮失败时的工具调用上限是 ${failed} 次，当前每轮上限已是 ${current} 次。现在可以在下方发送“继续”，带着已有工具记录接着调查；也可以先只整理已有结果。` };
  const suggestion = recommendedToolBudget(current);
  if (suggestion !== null) return { suggestion, note: `可在下一步把每轮工具调用上限提高到建议的 ${suggestion} 次：只影响之后的回合，不会自动发起调用；保存后在下方发送“继续”，即可带着已有工具记录接着调查。` };
  return { suggestion: null, note: `每轮工具调用上限已是 ${MAX_SESSION_TOOL_CALLS} 次，这是可设置的最大值；可以只整理已有结果，或换一个模型后继续。` };
}
