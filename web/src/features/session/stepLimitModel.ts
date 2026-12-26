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
