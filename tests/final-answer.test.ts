// Pure checks for final-answer integrity and the explicit recovery notice.
// Real streaming rejection and retry are exercised in tests/runtime.test.ts.
import assert from 'node:assert/strict';
import { ANSWER_RECOVERY_PROMPT, findActiveReschedule, findAnswerRecovery, isLeakedToolProtocol } from '../web/src/features/session/finalAnswer.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const DSML_LEAK = '<\uFF5CDSML\uFF5C calls>\n<\uFF5CDSML\uFF5C invoke name="Bash">\n<\uFF5CDSML\uFF5C parameter name="command" string="true">echo hi</parameter>\n</\uFF5CDSML\uFF5C invoke>\n</\uFF5CDSML\uFF5C calls>';
const DSML_WIDE_LEAK = '\uFF1C\uFF5CDSML\uFF5Ccalls>\n\uFF1C\uFF5CDSML\uFF5Cinvoke name="Bash">\n\uFF1C\uFF5CDSML\uFF5Cparameter name="command" string="true">echo hi</parameter>\n';

check('serialized DSML or XML tool envelopes are detected even after whitespace or a BOM', () => {
  for (const value of [
    DSML_LEAK,
    DSML_WIDE_LEAK,
    '  \n\uFEFF' + DSML_LEAK,
    '<|DSML| invoke name="Bash"><|DSML| parameter name="command">echo hi</parameter></|DSML| invoke>',
    '<tool_calls>\n<invoke name="Bash"><parameter name="command">echo hi</parameter></invoke>\n</tool_calls>',
    '<function_calls><function_call name="x"><parameter name="a">1</parameter></function_call></function_calls>',
  ]) assert.equal(isLeakedToolProtocol(value), true, JSON.stringify(value.slice(0, 70)));
});

check('ordinary prose, Markdown, HTML and code examples are not misclassified as leaked tool protocol', () => {
  for (const value of [
    '', '   ', '已完成检查，以下是面向用户的答复。', '可以调用 <tool_calls> 标签说明结构，但这里只是举例。',
    '<tool_calls>仅提到开标签，没有协议正文。',
    'Use <invoke> and <parameter> when documenting a format.',
    '<div><p>普通的 HTML 答复</p></div>',
    '```xml\n<tool_calls>\n<invoke name="Read"><parameter name="file_path">a</parameter></invoke>\n</tool_calls>\n```',
    '<parameter name="x">5</parameter>', '<invoke name="x">没有闭合外壳的普通示例',
  ]) assert.equal(isLeakedToolProtocol(value), false, JSON.stringify(value.slice(0, 70)));
});

let seq = 0;
const ev = (type: string, fields: Record<string, unknown> = {}) => ({ id: 'evt_answer_test_' + (++seq), type, ...fields });
const idle = (type = 'max_turns') => ev('session.status_idle', { stop_reason: { type } });
const message = (text: string) => ev('agent.message', { content: [{ type: 'text', text }] });
const failure = (type: string) => ev('session.error', { error: { type, message: '失败说明' } });
const structuredFailure = (type: string, fields: Record<string, unknown> = {}, message = '结构化失败说明') => ev('session.error', { error: { type, message, ...fields } });
const running = () => ev('session.status_running');
const modelStart = () => ev('span.model_request_start');
const modelResult = () => ev('span.model_request_end', { is_error: false });
const toolUse = () => ev('agent.tool_use', { name: 'Bash', input: {} });
const toolResult = () => ev('agent.tool_result', { text: 'ok' });

check('a leaked final message after real tool work yields a leaked recovery with this turn counts only', () => {
  const events: any[] = [
    running(), modelStart(), toolUse(), toolResult(), modelStart(), message('普通答复'), idle(), message(DSML_LEAK), idle('end_turn'),
    running(), modelStart(), toolUse(), toolUse(), modelStart(), toolResult(), message(DSML_LEAK), ev('session.usage', { total_credits: 1 }), idle(),
  ];
  assert.deepEqual(findAnswerRecovery(events), { kind: 'leaked', stage: 'closing', modelCalls: 2, toolCalls: 2 });
  assert.deepEqual(findAnswerRecovery(events, true), { kind: 'leaked', stage: 'closing', modelCalls: 2, toolCalls: 2 }); // an idle boundary proves the turn is whole
});

check('a max_turns close with no readable answer is missing, while an ordinary answer is left alone', () => {
  const missing = [running(), modelStart(), toolUse(), modelStart(), idle()];
  assert.deepEqual(findAnswerRecovery(missing as any), { kind: 'missing', stage: 'closing', modelCalls: 2, toolCalls: 1 });
  const valid = [running(), modelStart(), toolUse(), modelStart(), message('已核实两项证据，以下是结论。'), idle()];
  assert.equal(findAnswerRecovery(valid as any), null);
  const whitespaceOnly = [running(), message('  \n'), idle()];
  assert.deepEqual(findAnswerRecovery(whitespaceOnly as any), { kind: 'missing', stage: 'closing', modelCalls: 0, toolCalls: 0 });
  assert.deepEqual(findAnswerRecovery(missing.slice(2) as any, true), { kind: 'missing', stage: 'closing', modelCalls: 1, toolCalls: 1, countsPartial: true });
});

check('structured malformed and empty closing failures remain recoverable; unrelated failures do not', () => {
  const malformed = [running(), modelStart(), toolUse(), failure('malformed_final_answer'), idle('error')];
  assert.deepEqual(findAnswerRecovery(malformed as any), { kind: 'leaked', stage: 'ordinary', modelCalls: 1, toolCalls: 1 });
  const empty = [running(), failure('empty_final_answer'), idle('error')];
  assert.deepEqual(findAnswerRecovery(empty as any), { kind: 'missing', stage: 'ordinary', modelCalls: 0, toolCalls: 0 });
  for (const type of ['provider_error', 'budget_reached_error', 'malformed_final_answer']) {
    const wrongStop = [running(), failure(type), idle(type === 'malformed_final_answer' ? 'cancelled' : 'error')];
    assert.equal(findAnswerRecovery(wrongStop as any), null, type);
  }
  assert.equal(findAnswerRecovery([running(), failure('provider_error'), idle('error')] as any), null);
  assert.equal(findAnswerRecovery([running(), message(DSML_LEAK), idle('max_tokens')] as any), null);
  assert.equal(findAnswerRecovery([] as any), null);
});

check('a running turn ends the recovery state so a stale notice never outlives its failed turn', () => {
  const failed: any[] = [running(), modelStart(), toolUse(), message(DSML_LEAK), idle()];
  assert.equal(findAnswerRecovery(failed)?.kind, 'leaked');
  const next = [...failed, ev('user.message', { content: [{ type: 'text', text: '继续整理' }] }), running()];
  assert.equal(findAnswerRecovery(next), null);
  assert.equal(findAnswerRecovery([...next, message('整理后的完整答复。'), idle()] as any), null);
  assert.deepEqual(findAnswerRecovery([...next, modelStart(), toolUse(), idle()] as any), { kind: 'missing', stage: 'closing', modelCalls: 1, toolCalls: 1 });
});

check('structured closing metadata distinguishes steps, attempts and stage from ordinary or fixed-posture failures', () => {
  const closing = [
    running(), modelStart(), toolUse(), toolResult(), modelStart(),
    ev('span.model_request_end', { is_error: true }), ev('span.model_request_end', { is_error: true }),
    structuredFailure('empty_final_answer', { stage: 'closing', max_steps: 12, attempts: 3 }), idle('error'),
  ];
  assert.deepEqual(findAnswerRecovery(closing as any), { kind: 'missing', stage: 'closing', maxSteps: 12, attempts: 3, modelCalls: 2, toolCalls: 1 });
  const recap = [running(), modelStart(), structuredFailure('malformed_final_answer', { stage: 'recap', attempts: 3 }), idle('error')];
  assert.deepEqual(findAnswerRecovery(recap as any), { kind: 'leaked', stage: 'recap', attempts: 3, modelCalls: 1, toolCalls: 0 });
  const direct = [running(), structuredFailure('empty_final_answer', { stage: 'direct', attempts: 1 }), idle('error')];
  assert.deepEqual(findAnswerRecovery(direct as any), { kind: 'missing', stage: 'direct', attempts: 1, modelCalls: 0, toolCalls: 0 });
  const ordinary = [running(), modelStart(), ev('span.model_request_end', { is_error: false }), structuredFailure('malformed_final_answer', { stage: 'ordinary' }), idle('error')];
  const projected = findAnswerRecovery(ordinary as any);
  assert.deepEqual(projected, { kind: 'leaked', stage: 'ordinary', modelCalls: 1, toolCalls: 0 });
  assert.equal('attempts' in (projected as any), false, 'no failed tail spans means attempts stay unknown rather than guessed');
});

check('legacy closing failures are inferred from their wording and trailing failed spans without inventing metadata', () => {
  const legacyClosing = [
    running(), modelStart(), toolResult(),
    ev('span.model_request_end', { is_error: true }), ev('span.model_request_end', { is_error: true }),
    ev('session.error', { error: { type: 'malformed_final_answer', message: '已达到本轮工具执行上限，但模型收尾仍未能生成可读答复。' } }), idle('error'),
  ];
  assert.deepEqual(findAnswerRecovery(legacyClosing as any), { kind: 'leaked', stage: 'closing', attempts: 2, modelCalls: 1, toolCalls: 0 });
  const unknownStage = [running(), ev('span.model_request_end', { is_error: true }), ev('span.model_request_end', { is_error: true }), structuredFailure('empty_final_answer', { stage: 'unexpected', max_steps: 0, attempts: -1 }), idle('error')];
  assert.deepEqual(findAnswerRecovery(unknownStage as any), { kind: 'missing', stage: 'ordinary', attempts: 2, modelCalls: 0, toolCalls: 0 });
  const stopsAtReadableSpan = [running(), ev('span.model_request_end', { is_error: true }), ev('span.model_request_end', { is_error: false }), ev('span.model_request_end', { is_error: true }), failure('empty_final_answer'), idle('error')];
  assert.deepEqual(findAnswerRecovery(stopsAtReadableSpan as any), { kind: 'missing', stage: 'ordinary', attempts: 1, modelCalls: 0, toolCalls: 0 });
  const oldRecap = [running(), modelStart(), ev('session.error', { error: { type: 'empty_final_answer', message: '整理已有结果时没有返回可读的答复。' } }), idle('error')];
  assert.equal(findAnswerRecovery(oldRecap as any)?.stage, 'recap', 'a pre-stage recap failure keeps its honest ask-for-recap recovery');
  const oldDirect = [running(), ev('session.error', { error: { type: 'empty_final_answer', message: '纯对话没有返回可读的答复。' } }), idle('error')];
  assert.equal(findAnswerRecovery(oldDirect as any)?.stage, 'direct', 'a pre-stage direct failure keeps its retry wording');
});

check('only the current reschedule attempt is shown; a recovered or finished turn drops its stale retry divider', () => {
  const pending = ev('session.status_rescheduled');
  const retryStarted = ev('session.status_running');
  const done = idle('end_turn');
  assert.equal(findActiveReschedule([running(), pending] as any, 'rescheduling'), pending.id);
  assert.equal(findActiveReschedule([running(), pending] as any, 'running'), null);
  assert.equal(findActiveReschedule([running(), pending, retryStarted] as any, 'rescheduling'), null);
  assert.equal(findActiveReschedule([running(), pending, retryStarted, message('已整理好的答复。'), done] as any, 'rescheduling'), null);
  assert.equal(findActiveReschedule([running(), pending, done] as any, 'rescheduling'), null);
  const secondRetry = ev('session.status_rescheduled');
  assert.equal(findActiveReschedule([running(), pending, secondRetry] as any, 'rescheduling'), secondRetry.id); // only the latest of two retries
  assert.equal(findActiveReschedule([running(), pending, ev('user.message')] as any, 'rescheduling'), null);
});

check('recovery prompt is explicit, natural-language-only, and preserves evidence without promising execution', () => {
  assert.match(ANSWER_RECOVERY_PROMPT, /只根据上面这一轮已经获得的工具结果/);
  assert.match(ANSWER_RECOVERY_PROMPT, /本轮不会提供工具/);
  assert.match(ANSWER_RECOVERY_PROMPT, /不会执行任何新的操作/);
  assert.match(ANSWER_RECOVERY_PROMPT, /未完成或未确认的内容如实标注/);
  assert.match(ANSWER_RECOVERY_PROMPT, /发送下一条追问继续调查/);
  assert.match(ANSWER_RECOVERY_PROMPT, /只输出面向用户的自然语言答复/);
});

console.log('\nFinal-answer integrity projection: ' + passed + ' passed');
