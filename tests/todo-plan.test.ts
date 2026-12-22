// Pure checks for the TodoWrite projection. Real Runtime execution is covered in tests/runtime.test.ts.
import assert from 'node:assert/strict';
import { TODO_LIMITS, findTodoPlan, parseTodoList, planStats } from '../web/src/features/session/todoPlan.ts';
import { PLAN_TOOL_DEFINITION } from '../server/src/runner.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const valid = [
  { content: ' 阅读现有实现 ', status: 'completed' },
  { content: '修改代码并运行检查', status: 'in_progress' },
  { content: '记录结果', status: 'pending' },
];

check('plan schema advertises a complete replacement array without enforcing presentation limits at the model boundary', () => {
  assert.equal(PLAN_TOOL_DEFINITION.name, 'TodoWrite');
  assert.deepEqual(PLAN_TOOL_DEFINITION.parameters.required, ['todos']);
  const todos = PLAN_TOOL_DEFINITION.parameters.properties.todos;
  assert.equal(todos.type, 'array');
  assert.deepEqual(todos.items.required, ['content', 'status']);
  assert.deepEqual(todos.items.properties.status.enum, ['pending', 'in_progress', 'completed']);
});

check('parser accepts 1 and 20 entries, trims content, and computes honest status totals', () => {
  assert.deepEqual(parseTodoList({ todos: valid }), [
    { content: '阅读现有实现', status: 'completed' }, { content: '修改代码并运行检查', status: 'in_progress' }, { content: '记录结果', status: 'pending' },
  ]);
  assert.deepEqual(planStats(parseTodoList({ todos: valid })!), { total: 3, done: 1, active: 1, pending: 1, percent: 33 });
  assert.equal(parseTodoList({ todos: Array.from({ length: 20 }, (_, i) => ({ content: '任务 ' + i, status: 'pending' })) })?.length, 20);
  assert.equal(parseTodoList({ todos: [{ content: 'x'.repeat(200), status: 'completed' }] })?.[0].content.length, 200);
  assert.equal(planStats([]!).percent, 0);
  assert.equal(planStats([{ content: 'x', status: 'completed' }]).percent, 100);
});

check('parser rejects malformed or ambiguous plans exactly like the Runtime validator', () => {
  const invalid: unknown[] = [
    null, {}, { todos: [] }, { todos: 'read' }, { todos: Array.from({ length: 21 }, () => ({ content: 'x', status: 'pending' })) },
    { todos: [null] }, { todos: [[]] }, { todos: [{ content: 42, status: 'pending' }] }, { todos: [{ content: '   ', status: 'pending' }] },
    { todos: [{ content: 'x'.repeat(201), status: 'pending' }] }, { todos: [{ content: 'task', status: 'doing' }] },
    { todos: [{ content: 'one', status: 'in_progress' }, { content: 'two', status: 'in_progress' }] },
  ];
  for (const input of invalid) assert.equal(parseTodoList(input), null, JSON.stringify(input));
});

check('latest successful complete list wins; failed and invalid calls never replace the visible plan', () => {
  const events: any[] = [
    { id: 'evt_1', type: 'agent.tool_use', name: 'TodoWrite', input: { todos: valid }, processed_at: '2026-12-22T01:00:00Z' },
    { id: 'evt_r1', type: 'agent.tool_result', tool_use_id: 'evt_plan_1', is_error: 0 },
    { id: 'evt_2', type: 'agent.tool_use', name: 'TodoWrite', input: { todos: [{ content: '错误状态', status: 'in_progress' }, { content: '第二项进行中', status: 'in_progress' }] } },
    { id: 'evt_r2', type: 'agent.tool_result', tool_use_id: 'evt_2', is_error: 0 },
    { id: 'evt_3', type: 'agent.tool_use', name: 'TodoWrite', input: { todos: [{ content: '最终未成功', status: 'completed' }] } },
    { id: 'evt_r3', type: 'agent.tool_result', tool_use_id: 'evt_3', is_error: 1 },
    { id: 'evt_4', type: 'agent.tool_use', name: 'Bash', input: { todos: [{ content: 'Relevant name but other tool', status: 'completed' }] } },
  ];
  const results = Object.fromEntries(events.filter(e => e.type === 'agent.tool_result').map(e => [e.tool_use_id, e]));
  const plan = findTodoPlan(events, results);
  assert.equal(plan?.eventId, 'evt_1');
  assert.deepEqual(plan?.items, [
    { content: '阅读现有实现', status: 'completed' }, { content: '修改代码并运行检查', status: 'in_progress' }, { content: '记录结果', status: 'pending' },
  ]);
  assert.equal(plan?.updatedAt, '2026-12-22T01:00:00Z');
  events.push({ id: 'evt_5', type: 'agent.tool_use', name: 'TodoWrite', input: { todos: [{ content: '真正的更新', status: 'completed' }] }, created_at: '2026-12-22T01:05:00Z' });
  assert.equal(findTodoPlan(events, results)?.eventId, 'evt_5', 'a pending valid call is visible immediately');
  results.evt_5 = { is_error: 1 };
  assert.equal(findTodoPlan(events, results)?.eventId, 'evt_1', 'an eventually failed call falls back to the previous valid plan');
  delete results.evt_5;
  events.push({ id: 'evt_r5', type: 'agent.tool_result', tool_use_id: 'evt_5', is_error: 0 });
  results.evt_5 = events[events.length - 1];
  assert.equal(findTodoPlan(events, results)?.items[0].content, '真正的更新');
  assert.equal(findTodoPlan([events[0]], {})?.eventId, 'evt_1', 'valid pending call is visible before its result arrives and is removed if the result is an error');
  assert.equal(findTodoPlan([events[2], events[4]], { evt_2: events[3], evt_3: events[5] }), null, 'only rejected or invalid calls yields no plan');
});

console.log('\nTodoWrite plan projection: ' + passed + ' passed');
