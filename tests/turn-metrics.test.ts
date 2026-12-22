// Pure checks for completed-turn elapsed time, model calls and recorded credits.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatTurnDuration, turnMetricsByEvent, turnMetricsSummary } from '../web/src/features/session/turnMetrics.ts';
import ChatEventItem from '../web/src/features/session/ChatEventItem.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
let seq = 0;
const at = (ms: number) => new Date(Date.UTC(2026, 11, 22, 10, 0, 0, ms)).toISOString();
const ev = (type: string, ms?: number, fields: Record<string, unknown> = {}) => ({ id: 'evt_turn_test_' + (++seq), type, ...(ms === undefined ? {} : { processed_at: at(ms) }), ...fields });
const running = (ms: number) => ev('session.status_running', ms);
const idle = (ms: number, stop = 'end_turn') => ev('session.status_idle', ms, { stop_reason: { type: stop } });
const end = (ms: number, value: unknown, isError = false) => ev('span.model_request_end', ms, { is_error: isError, model_usage: { credits: value } });

check('each completed turn gets its own elapsed time, actual settled credits and call count', () => {
  const firstIdle = idle(30400); const secondIdle = idle(120000);
  const events: any[] = [ev('user.message', 0), running(0), ev('span.model_request_start', 100), end(25100, 0.03), ev('agent.message', 25500, { content: [{ type: 'text', text: '先看结果。' }] }), ev('span.model_request_start', 26000), end(30200, 0.05), firstIdle,
    ev('session.updated', 40000, { title: '与费用无关的更新' }), running(50000), ev('span.model_request_start', 50100), end(119900, 0.21), secondIdle, ev('span.model_request_end', 130000, { model_usage: { credits: 99 } })];
  const before = JSON.stringify(events); const metrics = turnMetricsByEvent(events);
  assert.equal(JSON.stringify(events), before);
  assert.equal(metrics.size, 2);
  assert.deepEqual(metrics.get(firstIdle.id), { durationMs: 30400, credits: 0.08, modelCalls: 2 });
  assert.deepEqual(metrics.get(secondIdle.id), { durationMs: 70000, credits: 0.21, modelCalls: 1 });
  assert.equal(metrics.has('evt_turn_test_' + seq), false);
});

check('rescheduling keeps the original turn start and charges every recorded failed or successful end', () => {
  const finished = idle(60000);
  const events: any[] = [running(0), ev('span.model_request_start', 100), end(18000, 0.11), ev('session.status_rescheduled', 18100), running(30000), ev('span.model_request_start', 30100), end(47000, 0.07, true), ev('session.status_rescheduled', 47100), running(50000), ev('span.model_request_start', 50100), end(59000, 0, true), { ...finished, stop_reason: { type: 'error' } }];
  assert.deepEqual(turnMetricsByEvent(events).get(finished.id), { durationMs: 60000, credits: 0.18, modelCalls: 3 });
});

check('partial history, idle without a running boundary and spans outside a turn never fabricate a footer', () => {
  const orphanIdle = idle(1000);
  const afterIdle = ev('span.model_request_end', 1200, { model_usage: { credits: 9 } });
  assert.equal(turnMetricsByEvent([ev('span.model_request_end', 500, { model_usage: { credits: 1 } }), orphanIdle, afterIdle] as any).size, 0);
  assert.equal(turnMetricsByEvent([running(0), ev('span.model_request_start', 1), end(999, 0.12)] as any).size, 0);
  const fresh = idle(2500);
  const metrics = turnMetricsByEvent([orphanIdle, running(2000), ev('span.model_request_start', 2001), end(2300, 0.04), fresh] as any);
  assert.equal(metrics.size, 1); assert.deepEqual(metrics.get(fresh.id), { durationMs: 500, credits: 0.04, modelCalls: 1 });
});

check('malformed timestamps or usage skip only the unsafe value and reset at idle; valid numeric strings still count', () => {
  const badIdle = idle(1000);
  const valid = idle(11500);
  const events: any[] = [ev('session.status_running', undefined, { processed_at: 'not-a-date' }), end(100, 78), badIdle,
    running(1000), end(2000, '0.04'), end(3000, -8), end(4000, null), end(5000, true), end(6000, '  '), ev('span.model_request_end', 7000, { model_usage: { credits: 'NaN' } }), ev('span.model_request_end', 7100, { model_usage: null }),
    ev('session.status_idle', undefined, { stop_reason: { type: 'cancelled' } }), running(8000), ev('span.model_request_end', 9000, { model_usage: { credits: '0.03' } }), valid, running(12000), end(12100, 0.50)];
  const metrics = turnMetricsByEvent(events);
  assert.equal(metrics.size, 1); assert.deepEqual(metrics.get(valid.id), { durationMs: 3500, credits: 0.03, modelCalls: 1 });
  assert.equal(metrics.has(badIdle.id), false);
});

check('duration and summary formatting stay compact, deterministic and truthful about calls and credits', () => {
  assert.equal(formatTurnDuration(0), '0.0 秒'); assert.equal(formatTurnDuration(30400), '30.4 秒'); assert.equal(formatTurnDuration(59940), '59.9 秒');
  assert.equal(formatTurnDuration(59960), '1 分 0 秒'); assert.equal(formatTurnDuration(65000), '1 分 5 秒'); assert.equal(formatTurnDuration(3723000), '1 小时 2 分');
  assert.equal(formatTurnDuration(Number.NaN), '0.0 秒');
  assert.equal(turnMetricsSummary({ durationMs: 30250, credits: 0.45, modelCalls: 2 }), '本轮用时 30.3 秒 · 2 次模型调用 · 模型费用 0.45 credits');
  assert.equal(formatTurnDuration(30400), formatTurnDuration(30400));
});

check('the idle divider renders the note only when paired metrics exist, without changing the stop label', () => {
  const finish = ev('session.status_idle', 30250, { stop_reason: { type: 'budget_reached' } });
  const element = (metrics?: any) => React.createElement(ChatEventItem, { ev: finish as any, session: { agent: { name: '测试智能体' } } as any, ...(metrics ? { metrics } : {}) });
  const html = renderToStaticMarkup(element({ durationMs: 30250, credits: 0.45, modelCalls: 2 }));
  assert.match(html, /role="note"/); assert.match(html, /本轮用时 <b>30\.3 秒<\/b>/); assert.match(html, /2 次模型调用/); assert.match(html, /模型费用 <b>0\.45 credits<\/b>/); assert.match(html, /本轮结束 · 达到预算上限/);
  assert.equal(renderToStaticMarkup(element()).includes('chat-turn-metrics'), false);
  assert.match(renderToStaticMarkup(element()), /本轮结束 · 达到预算上限/);
});

console.log('\nTurn metrics projection: ' + passed + ' passed');
