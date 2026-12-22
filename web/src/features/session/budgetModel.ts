// Pure budget input and projection helpers shared by the session sidebar and its dialog.
// The server accepts any finite, positive numeric limit; keep this parser in step with it.
export type BudgetStatus = 'none' | 'within' | 'reached' | 'exceeded';
export type BudgetSummary = { used: number; limit: number | null; percent: number; clampedPercent: number; status: BudgetStatus };
export type BudgetParseResult = { ok: true; value: number } | { ok: false; error: string };

export function parseBudgetInput(raw: string): BudgetParseResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: '请输入预算上限。' };
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0) return { ok: false, error: '请输入大于 0 的有效数字。' };
  return { ok: true, value };
}

export function formatBudgetInput(value: number | string | null | undefined): string {
  if (value == null) return '';
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? String(n) : '';
}

export function summarizeBudget(usedRaw: number | null | undefined, limitRaw: number | string | null | undefined): BudgetSummary {
  const used = Math.max(0, Number(usedRaw) || 0);
  const parsedLimit = Number(limitRaw);
  const limit = limitRaw != null && Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : null;
  if (limit == null) return { used, limit: null, percent: 0, clampedPercent: 0, status: 'none' };
  const percent = (used / limit) * 100;
  return {
    used, limit, percent,
    clampedPercent: Math.max(0, Math.min(100, percent)),
    status: used > limit ? 'exceeded' : used >= limit ? 'reached' : 'within',
  };
}

export function budgetUsageText(summary: BudgetSummary): string {
  if (summary.limit == null) return '未设置预算上限';
  const percent = summary.percent.toFixed(1) + '%';
  return summary.status === 'exceeded' ? '已使用 ' + percent + ' · 超出上限'
    : summary.status === 'reached' ? '已使用 ' + percent + ' · 已达上限'
    : '已使用 ' + percent;
}
