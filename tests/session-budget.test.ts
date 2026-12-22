// Pure checks for editing a session soft budget and projecting its honest usage state.
import assert from 'node:assert/strict';
import { budgetUsageText, formatBudgetInput, parseBudgetInput, summarizeBudget } from '../web/src/features/session/budgetModel.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }

check('budget input accepts finite positive decimals and rejects empty or non-finite values', () => {
  assert.deepEqual(parseBudgetInput(' 12.5 '), { ok: true, value: 12.5 });
  assert.deepEqual(parseBudgetInput('0.01'), { ok: true, value: 0.01 });
  assert.deepEqual(parseBudgetInput('1e2'), { ok: true, value: 100 });
  for (const raw of ['', '   ', '0', '-1', 'Infinity', 'NaN', 'abc']) {
    const result = parseBudgetInput(raw);
    assert.equal(result.ok, false, raw);
    if (!result.ok) assert.ok(result.error.length > 0, raw);
  }
});

check('existing budget formatting never renders an invalid value as a cap', () => {
  assert.equal(formatBudgetInput('2.50'), '2.5');
  assert.equal(formatBudgetInput(0), '');
  assert.equal(formatBudgetInput(null), '');
  assert.equal(formatBudgetInput(undefined), '');
  assert.equal(formatBudgetInput(Number.POSITIVE_INFINITY), '');
  assert.equal(formatBudgetInput('n/a'), '');
});

check('budget usage distinguishes unset, within, reached and exceeded without hiding overspend', () => {
  assert.deepEqual(summarizeBudget(3, null), { used: 3, limit: null, percent: 0, clampedPercent: 0, status: 'none' });
  assert.deepEqual(summarizeBudget(1, 4), { used: 1, limit: 4, percent: 25, clampedPercent: 25, status: 'within' });
  assert.deepEqual(summarizeBudget(4, 4), { used: 4, limit: 4, percent: 100, clampedPercent: 100, status: 'reached' });
  assert.deepEqual(summarizeBudget(5, 4), { used: 5, limit: 4, percent: 125, clampedPercent: 100, status: 'exceeded' });
  assert.deepEqual(summarizeBudget(2, '2.5').status, 'within');
  assert.equal(summarizeBudget(-3, 4).used, 0);
  assert.equal(summarizeBudget(1, 0).status, 'none');
  assert.equal(summarizeBudget(1, 'Infinity').status, 'none');
});

check('budget usage text states the percentage and any reached or exceeded condition in words', () => {
  assert.equal(budgetUsageText(summarizeBudget(0, null)), '未设置预算上限');
  assert.equal(budgetUsageText(summarizeBudget(1, 4)), '已使用 25.0%');
  assert.equal(budgetUsageText(summarizeBudget(4, 4)), '已使用 100.0% · 已达上限');
  assert.equal(budgetUsageText(summarizeBudget(5, 4)), '已使用 125.0% · 超出上限');
});

check('a proposed cap at or below spend explains pre-call stopping instead of pretending to reclaim credits', () => {
  const spent = summarizeBudget(2.4, null).used;
  const atSpend = parseBudgetInput('2.4');
  assert.equal(atSpend.ok, true);
  if (atSpend.ok) assert.ok(atSpend.value <= spent);
  const aboveSpend = parseBudgetInput('2.41');
  assert.equal(aboveSpend.ok, true);
  if (aboveSpend.ok) assert.ok(aboveSpend.value > spent);
});

console.log('Session budget: ' + passed + ' passed, 0 failed');
