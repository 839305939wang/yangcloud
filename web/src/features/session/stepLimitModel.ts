export const MAX_SESSION_STEPS = 64;

export type StepLimitParse = { ok: true; value: number } | { ok: false; error: string };

// Mirrors the server's 1..64 integer contract; only plain digits are accepted in the dialog.
export function parseStepLimitInput(raw: string): StepLimitParse {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return { ok: false, error: '请输入 1–64 的整数。' };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_SESSION_STEPS) return { ok: false, error: '每轮步骤上限必须是 1–64 的整数。' };
  return { ok: true, value };
}

// Suggest a materially larger but bounded allowance after a turn exhausts its steps.
// Returns null at the maximum or for an invalid current value.
export function recommendedStepLimit(current: number): number | null {
  if (!Number.isSafeInteger(current) || current < 1 || current >= MAX_SESSION_STEPS) return null;
  return Math.min(MAX_SESSION_STEPS, Math.max(current + 8, current * 2));
}

export type RecoveryStepAdvice = { suggestion: number | null; note: string };

// Advise next-turn allowance only after a closing failure. Once the saved allowance is already
// above the failed turn's, the next useful action is to continue, not to raise it again.
export function answerRecoveryStepAdvice(input: { stage?: string; responseMode?: string; failedMaxSteps?: number | null; currentMaxSteps?: number | null }): RecoveryStepAdvice {
  if (input.stage !== 'closing') return { suggestion: null, note: '' };
  const mode = input.responseMode ?? 'execute';
  if (mode === 'consult') return { suggestion: null, note: '咨询答复每轮最多 5 个模型步骤，无法再调高；可以只整理已有结果，或切换到执行任务后再发送“继续”。' };
  if (mode !== 'execute') return { suggestion: null, note: '' };
  const valid = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 1;
  const failed = valid(input.failedMaxSteps) ? input.failedMaxSteps : null;
  const fallback = failed ?? 12;
  const current = valid(input.currentMaxSteps) ? input.currentMaxSteps : fallback;
  if (failed !== null && current > failed) return { suggestion: null, note: `本轮失败时的步骤上限是 ${failed} 步，当前每轮上限已是 ${current} 步。现在可以在下方发送“继续”，带着已有工具记录接着调查；也可以先只整理已有结果。` };
  const suggestion = recommendedStepLimit(current);
  if (suggestion !== null) return { suggestion, note: `可在下一步把每轮步骤上限提高到建议的 ${suggestion} 步：只影响之后的回合，不会自动发起调用；保存后在下方发送“继续”，即可带着已有工具记录接着调查。` };
  return { suggestion: null, note: '每轮步骤上限已是 64 步，这是可设置的最大值；可以只整理已有结果，或换一个模型后继续。' };
}
