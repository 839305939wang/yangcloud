// Pure checks for the conversation's activity disclosure model. No UI or network required.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { activityCategory, groupSessionActivity, summarizeActivity, REUSED_READONLY_PREFIX, type ActivityCall, type ActivityGroup } from '../web/src/features/session/activityModel.ts';
import ToolCallCard from '../web/src/features/session/ToolCallCard.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const use = (id: string, name: string) => ({ id, type: 'agent.tool_use', name, input: {} }) as any;
const result = (id: string, tool_use_id: string, is_error = 0) => ({ id, type: 'agent.tool_result', tool_use_id, is_error, content: 'ok' }) as any;
const event = (id: string, type: string) => ({ id, type }) as any;
const groups = (entries: ReturnType<typeof groupSessionActivity>) => entries.filter((e): e is ActivityGroup => e.kind === 'activity');

check('categories are presentation-only and unknown tools stay visible as other', () => {
  assert.equal(activityCategory('Read'), 'inspect');
  assert.equal(activityCategory('Write'), 'change');
  assert.equal(activityCategory('Edit'), 'change');
  assert.equal(activityCategory('Bash'), 'command');
  assert.equal(activityCategory('Glob'), 'search');
  assert.equal(activityCategory('Grep'), 'search');
  assert.equal(activityCategory('WebSearch'), 'web');
  assert.equal(activityCategory('WebFetch'), 'web');
  assert.equal(activityCategory('TodoWrite'), 'plan');
  assert.equal(activityCategory('future_tool'), 'other');
});

check('consecutive calls and their interim status/span events collapse to one group', () => {
  const events = [event('u','user.message'), use('t1','Read'), event('s1','span.model_request_start'), result('r1','t1'), event('s2','status_running'), use('t2','Grep'), use('t3','Edit'), result('r3','t3'), event('m','agent.message')];
  const entries = groupSessionActivity(events, { t1: result('r1','t1'), t3: result('r3','t3') });
  const g = groups(entries);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].calls.map(c => c.event.id), ['t1','t2','t3']);
  assert.equal(g[0].id, 'activity-t1');
  assert.equal(g[0].calls[0].result?.id, 'r1');
  assert.equal(g[0].calls[1].result, undefined);
  assert.equal(g[0].calls[2].result?.id, 'r3');
  assert.deepEqual(entries.filter(e => e.kind === 'event').map(e => (e as any).event.id), ['u','s1','r1','s2','r3','m']);
});

check('answers, errors, stops, interrupts and a new user message break activity groups', () => {
  for (const boundary of ['agent.message','session.error','session.status_idle','session.status_rescheduled','session.status_terminated','session.sandbox_recycled','session.sandbox_revived','user.interrupt','user.message']) {
    const entries = groupSessionActivity([use('a','Read'), event('b',boundary), use('c','Bash')], {});
    const g = groups(entries);
    assert.equal(g.length, 2, boundary);
    assert.deepEqual(g.map(x => x.calls.map(c => c.event.id)), [['a'],['c']], boundary);
  }
  assert.equal(groups(groupSessionActivity([use('a','Read'), event('h','span.model_request_end'), use('b','Bash')], {})).length, 1);
});

check('summaries show honest counts while work is pending, finished, or contains a failure', () => {
  const calls: ActivityCall[] = [use('a','Read'), use('b','Grep'), use('c','Bash'), use('d','Read'), use('e','TodoWrite')].map(event => ({ event }));
  let s = summarizeActivity(calls);
  assert.deepEqual({ total:s.total, completed:s.completed, failed:s.failed, pending:s.pending }, { total:5, completed:0, failed:0, pending:5 });
  assert.equal(s.phase, 'running');
  assert.equal(s.headline, '正在更新任务清单…');
  assert.equal(s.breakdown, '查看文件 2 · 运行命令 1 · 查找内容 1 · 更新任务清单 1');
  calls[0].result = result('ra','a',0) as any;
  calls[1].result = result('rb','b',0) as any;
  calls[2].result = result('rc','c',0) as any;
  calls[3].result = result('rd','d',0) as any;
  calls[4].result = result('re','e',0) as any;
  s = summarizeActivity(calls);
  assert.deepEqual({ phase:s.phase, headline:s.headline, total:s.total, completed:s.completed, failed:s.failed, pending:s.pending }, { phase:'completed', headline:'已完成 5 项处理', total:5, completed:5, failed:0, pending:0 });
  calls[2].result = result('rc','c',1) as any;
  s = summarizeActivity(calls);
  assert.equal(s.phase, 'attention');
  assert.equal(s.failed, 1);
  assert.equal(s.completed, 4);
  assert.equal(s.headline, '共 5 项处理，其中 1 项出错');
  calls[4].result = undefined;
  s = summarizeActivity(calls);
  assert.equal(s.phase, 'attention');
  assert.equal(s.pending, 1);
  assert.equal(s.headline, '已有 1 项出错 · 仍在继续');
  const web = summarizeActivity([{ event: use('w1','WebSearch') }, { event: use('w2','WebFetch') }]);
  assert.equal(web.headline, '正在联网查阅…');
  assert.equal(web.breakdown, '联网查阅 2');
});

check('a completed call is matched by tool_use event id, never by its own result id', () => {
  const a = use('evt_call','Bash'); const r = result('evt_result','evt_call',0);
  const group = groups(groupSessionActivity([a, r], { evt_call: r }))[0];
  assert.equal(group.calls[0].result, r);
  const wrong = groups(groupSessionActivity([a], { evt_result: r }))[0];
  assert.equal(wrong.calls[0].result, undefined);
  assert.equal(summarizeActivity(wrong.calls).phase, 'running');
});

check('an empty input and a single call remain deterministic', () => {
  assert.deepEqual(groupSessionActivity([], {}), []);
  const g = groups(groupSessionActivity([use('x','Mystery')], {}))[0];
  const s = summarizeActivity(g.calls);
  assert.equal(s.headline, '正在使用工具…');
  assert.equal(s.breakdown, '使用工具 1');
});

check('reused read-only results are transparent in summaries and tool cards without changing completed counts', () => {
  const reusedResult = result('r2r', 'r2', 0) as any; reusedResult.content = REUSED_READONLY_PREFIX + '\nfirst result';
  const calls: ActivityCall[] = [{ event: use('r1', 'Read'), result: result('r1r', 'r1', 0) as any }, { event: use('r2', 'Read'), result: reusedResult }, { event: use('a', 'Bash'), result: result('ar', 'a', 0) as any }];
  const s = summarizeActivity(calls);
  assert.equal(s.total, 3); assert.equal(s.completed, 3); assert.equal(s.failed, 0); assert.equal(s.phase, 'completed');
  assert.equal(s.headline, '已完成 3 项处理 · 复用 1 项');
  assert.equal(s.breakdown, '查看文件 2 · 运行命令 1 · 复用 1 项');
  const html = renderToStaticMarkup(React.createElement(ToolCallCard, { ev: use('r2', 'Read') as any, result: reusedResult }));
  assert.ok(html.includes('tool-state reused') && html.includes('>已复用</span>'), 'reused badge shown');
  assert.ok(html.includes(REUSED_READONLY_PREFIX), 'cached result stays visibly labeled with provenance');
});

console.log('\nExecution activity projection: ' + passed + ' passed');
