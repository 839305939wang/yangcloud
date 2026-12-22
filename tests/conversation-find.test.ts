import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { findableMessages, findConversation, FIND_QUERY_MAX, FIND_RESULTS_MAX, FIND_EXCERPTS_MAX } from '../web/src/features/session/conversationFind';
import SessionChatToolbar from '../web/src/features/session/SessionChatToolbar';

let passed = 0;
function check(name: string, fn: () => void) { fn(); passed += 1; console.log('  ok ' + name); }
const user = (id: string, content: any) => ({ id, type: 'user.message', content });
const agent = (id: string, content: string) => ({ id, type: 'agent.message', content });

check('only canonical readable messages with visible text are findable', () => {
  const events = [
    { id: 'run', type: 'session.status_running', content: '运行状态不能搜' },
    user('img', [{ type: 'image', source: { type: 'file', file_id: 'file_a' } }]),
    user('u1', [{ type: 'text', text: '第一问 Search Term' }]),
    { id: 'think', type: 'agent.thinking', content: '内部思考 Search Term' },
    { id: 'tool', type: 'agent.tool_use', content: '工具 Search Term' },
    { id: 'tool-out', type: 'agent.tool_result', content: '输出 Search Term' },
    agent('bad', '<tool_calls><invoke name="Bash">Search Term</invoke></tool_calls>'),
    agent('blank', '   '),
    agent('a1', '第一答 Search Term 与后续 Search Term'),
    agent('a2', '同轮第二段也含 Search Term'),
    { id: 'u1', type: 'session.updated' },
    user('u2', '第二问'),
    { id: 'error', type: 'session.error', error: { message: '失败 Search Term' } },
  ] as any[];
  const found = findableMessages(events);
  assert.deepEqual(found.map(m => [m.id, m.roleLabel, m.position]), [['u1', '提问 1', 1], ['a1', '回答 1', 1], ['a2', '回答 2', 2], ['u2', '提问 2', 2]]);
  const result = findConversation(events, 'search term');
  assert.equal(result.totalMatches, 4);
  assert.equal(result.messageCount, 3);
  assert.deepEqual(result.matches.map(m => [m.messageId, m.label, m.excerpts.length]), [['u1', '提问 1 条', 1], ['a1', '回答 1 条', 2], ['a2', '回答 2 条', 1]]);
  assert.ok(!JSON.stringify(result).includes('内部') && !JSON.stringify(result).includes('工具') && !JSON.stringify(result).includes('失败'));
});

check('literal lookup escapes regex characters and keeps the matched casing', () => {
  const events = [user('u', '检查 a.*b 和 A.*B 与 a.b'), agent('a', '例如 (x+y)? 和 [a-z]')] as any[];
  const literal = findConversation(events, 'A.*b');
  assert.equal(literal.totalMatches, 2);
  assert.deepEqual(literal.matches[0].excerpts[0].segments.filter(s => s.hit).map(s => s.text), ['a.*b']);
  assert.equal(findConversation(events, '.*').totalMatches, 2);
  assert.equal(findConversation(events, '(x+y)?').totalMatches, 1);
  assert.equal(findConversation(events, '[a-z]').totalMatches, 1);
  assert.equal(findConversation(events, 'nomatch').messageCount, 0);
  assert.equal(findConversation(events, '   ').totalMatches, 0);
  assert.equal(findConversation(events, '   A.*b  ').query, 'A.*b');
});

check('excerpts show bounded context, explicit ellipses and at most three highlights per message', () => {
  const long = '😀'.repeat(50) + '关键内容' + '😀'.repeat(50) + ' 关键内容 再次关键内容';
  const result = findConversation([agent('a', long)] as any[], '关键内容');
  const match = result.matches[0];
  assert.equal(result.totalMatches, 3);
  assert.equal(match.excerpts.length, FIND_EXCERPTS_MAX);
  for (const excerpt of match.excerpts) {
    const first = excerpt.segments[0].text; const last = excerpt.segments[excerpt.segments.length - 1].text;
    assert.ok(!(first.charCodeAt(0) >= 0xdc00 && first.charCodeAt(0) <= 0xdfff), 'does not start with a lone low surrogate');
    assert.ok(!(last.charCodeAt(last.length - 1) >= 0xd800 && last.charCodeAt(last.length - 1) <= 0xdbff), 'does not end with a lone high surrogate');
  }
  assert.equal(match.excerpts[0].beforeEllipsis, true); assert.equal(match.excerpts[0].afterEllipsis, true);
  assert.deepEqual(match.excerpts[0].segments.filter(s => s.hit).map(s => s.text), ['关键内容']);
  const raw = findConversation([user('u', '  前\n后  TARGET   尾\t更多  ')] as any[], 'TARGET');
  assert.deepEqual(raw.matches[0].excerpts[0].segments, [{ text: '前 后 ', hit: false }, { text: 'TARGET', hit: true }, { text: ' 尾 更多', hit: false }]);
});

check('result limit and query bound are explicit and counted accurately', () => {
  const events = []; for (let i = 0; i < 45; i++) events.push(user('u' + i, '命中 HIT hit'));
  const result = findConversation(events as any[], 'hit');
  assert.equal(result.messageCount, 45); assert.equal(result.totalMatches, 90);
  assert.equal(result.matches.length, FIND_RESULTS_MAX); assert.equal(result.limited, true);
  assert.equal(result.matches[0].excerpts.length, 2);
  const query = 'q'.repeat(FIND_QUERY_MAX + 20);
  assert.equal(findConversation([user('u', query)] as any[], query).totalMatches, 1);
  assert.equal(findConversation([user('u', query)] as any[], query).query.length, FIND_QUERY_MAX);
  assert.equal(findConversation([], 'anything').messageCount, 0);
});

check('toolbar exposes finder entry with clear enabled/disabled naming', () => {
  const html = renderToStaticMarkup(React.createElement(SessionChatToolbar, { busy: false, status: 'idle', hasMore: false, events: [], findCount: 4, onOpenFind: () => {} }));
  assert.ok(html.includes('class="outline-open find-open"') && html.includes('aria-label="打开会话内查找，可查找 4 条消息"') && html.includes('>查找</span>'));
  const empty = renderToStaticMarkup(React.createElement(SessionChatToolbar, { busy: false, status: 'idle', hasMore: false, events: [] }));
  assert.ok(empty.includes('aria-label="会话内查找，暂无可查找的已加载文字消息"') && empty.includes('disabled=""'));
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.find-excerpt mark') && css.includes('.find-result:focus-visible') && css.includes('min-height: 44px'));
});

console.log('\nConversation find: ' + passed + ' passed');
