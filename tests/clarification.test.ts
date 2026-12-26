// Pure clarification projection and SSR surface tests. No provider, network, or browser calls.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildClarificationDraft, clarificationHasAnswer, normalizeClarificationQuestions, pendingClarification } from '../web/src/features/session/clarificationModel.ts';
import PendingClarificationCard from '../web/src/features/session/PendingClarificationCard.tsx';
import { groupSessionActivity } from '../web/src/features/session/activityModel.ts';
import { ASK_USER_QUESTION_TOOL_DEFINITION } from '../server/src/agent-question.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ok ' + name); } catch (e) { console.error('  failed ' + name); throw e; } }
const questions = [
  { header: '范围', question: '先测哪一层？', options: [{ label: '接口', description: '只检查请求。' }, { label: '界面', description: '顺带检查键盘。' }] },
  { header: '方式', question: '希望怎样交付？', multiSelect: true, options: [{ label: '文档' }, { label: '可运行脚本' }] },
];
const use = { id: 'evt_ask_use', type: 'agent.tool_use', name: 'AskUserQuestion', input: { questions } } as any;
const result = { id: 'evt_ask_result', type: 'agent.tool_result', tool_use_id: 'evt_ask_use', is_error: false, content: [{ type: 'text', text: 'shown' }] } as any;
const idle = { status: 'idle', stop_reason: { type: 'requires_action' } } as any;

check('question schema is native, bounded, and offered only through the tool definition', () => {
  assert.equal(ASK_USER_QUESTION_TOOL_DEFINITION.name, 'AskUserQuestion');
  const schema: any = ASK_USER_QUESTION_TOOL_DEFINITION.parameters;
  assert.equal(schema.required[0], 'questions');
  assert.equal(schema.properties.questions.minItems, 1); assert.equal(schema.properties.questions.maxItems, 4);
  const item = schema.properties.questions.items;
  assert.equal(item.properties.options.minItems, 2); assert.equal(item.properties.options.maxItems, 6);
  assert.ok(item.properties.question.description.includes('500'));
});

check('normalizer trims text, counts Unicode points, preserves multiSelect and rejects malformed questions', () => {
  const normalized = normalizeClarificationQuestions({ questions: [{ ...questions[1], header: '  方式\r\n ', question: '  选择😀  ', multiSelect: true, options: [{ label: ' 文档 ', description: ' 有\u0000说明 ' }, { label: '脚本' }] }] });
  assert.ok(normalized); assert.equal(normalized![0].header, '方式'); assert.equal(normalized![0].question, '选择😀');
  assert.equal(normalized![0].multiSelect, true); assert.equal(normalized![0].options[0].description, '有说明');
  assert.equal(normalizeClarificationQuestions({ questions: [] }), null);
  assert.equal(normalizeClarificationQuestions({ questions: [{ question: 'a', options: [{ label: 'x' }] }] }), null);
  assert.equal(normalizeClarificationQuestions({ questions: [{ question: 'a', options: [{ label: 'X' }, { label: 'ｘ' }] }] }), null);
  assert.equal(normalizeClarificationQuestions({ questions: [{ question: 'a'.repeat(501), options: [{ label: 'x' }, { label: 'y' }] }] }), null);
  assert.ok(normalizeClarificationQuestions({ questions: [{ question: '😀'.repeat(500), options: [{ label: 'x' }, { label: 'y' }] }] }));
  for (let n = 0; n < 5; n++) { const many = normalizeClarificationQuestions({ questions: Array.from({ length: n + 1 }, () => questions[0]) }); assert.equal(many === null, n === 4); }
  assert.equal(normalizeClarificationQuestions({ questions: [{ question: 'a', multiSelect: 'yes', options: [{ label: 'x' }, { label: 'y' }] }] }), null);
});

check('pending card appears only while idle requires_action has a successful matching canonical call', () => {
  const card = pendingClarification(idle, [use, result], { evt_ask_use: result });
  assert.equal(card?.toolUseId, 'evt_ask_use'); assert.equal(card?.resultId, 'evt_ask_result'); assert.equal(card?.questions.length, 2);
  assert.equal(pendingClarification({ ...idle, status: 'running' }, [use, result], { evt_ask_use: result }), null);
  assert.equal(pendingClarification({ ...idle, stop_reason: { type: 'end_turn' } }, [use, result], { evt_ask_use: result }), null);
  assert.equal(pendingClarification(idle, [use, { ...result, is_error: true }], { evt_ask_use: { ...result, is_error: true } }), null);
  assert.equal(pendingClarification(idle, [use], {}), null);
  assert.equal(pendingClarification(idle, [{ ...use, name: 'Bash' }, result], { evt_ask_use: result }), null);
  assert.equal(pendingClarification(idle, [{ ...use, input: { questions: [] } }, result], { evt_ask_use: result }), null);
});

check('explicit answers build plain draft text without assumptions or automatic sending', () => {
  const q = normalizeClarificationQuestions({ questions })!;
  assert.equal(clarificationHasAnswer({}, 0), false);
  const answers = { 0: { selected: [1, 99, 1], other: '  先跑冒烟用例  ' }, 1: { selected: [0, 1], other: '' } };
  assert.equal(clarificationHasAnswer(answers, 1), true);
  const draft = buildClarificationDraft(q, answers);
  assert.ok(draft.startsWith('关于刚才的问题，我的回答如下：'));
  assert.ok(draft.includes('[范围] 先测哪一层？') && draft.includes('我的选择：界面') && draft.includes('我的补充：先跑冒烟用例'));
  assert.ok(draft.includes('[方式] 希望怎样交付？') && draft.includes('我的选择：文档、可运行脚本'));
  assert.ok(!draft.includes('只检查请求') && !draft.includes('接口'));
  assert.equal(buildClarificationDraft(q, { 0: { selected: [], other: '   ' } }).includes('我的选择：'), false);
});

check('pending terminal tool is omitted from routine activity and the card is an escaped native form', () => {
  const events = [use, result]; const results = { evt_ask_use: result };
  assert.equal(groupSessionActivity(events, results).filter(e => e.kind === 'activity').length, 1);
  assert.equal(groupSessionActivity(events, results, new Set(['evt_ask_use'])).filter(e => e.kind === 'activity').length, 0);
  const hostile = [{ question: '<img src=x onerror=alert(1)>', header: '<b>h</b>', multiSelect: false, options: [{ label: 'A & B', description: '<script>x</script>' }, { label: 'C' }] }];
  const markup = renderToStaticMarkup(React.createElement(PendingClarificationCard, { clarification: { toolUseId: 'evt_x', resultId: 'evt_r', questions: hostile }, canDraft: true, onApply: () => false }));
  assert.ok(markup.includes('&lt;img src=x onerror=alert(1)&gt;')); assert.ok(!markup.includes('<img src=x'));
  assert.ok(markup.includes('type="radio"') && !markup.includes('type="checkbox"'));
  assert.ok(markup.includes('把回答填入输入框') && markup.includes('只填入下方输入框'));
  assert.ok(markup.includes('disabled=""'));
});

console.log('Clarification: ' + passed + ' passed');
