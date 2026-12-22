// Pure and SSR checks for the in-session Q&A outline; no browser, provider, or database calls.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { conversationOutline, outlineEntryLabel, outlineSnippet, outlineTargetId } from '../web/src/features/session/conversationOutline.ts';
import SessionChatToolbar from '../web/src/features/session/SessionChatToolbar.tsx';
import ChatEventItem from '../web/src/features/session/ChatEventItem.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const user = (id: string, value: unknown) => ({ id, type: 'user.message', content: typeof value === 'string' ? [{ type: 'text', text: value }] : value });
const agent = (id: string, text: string) => ({ id, type: 'agent.message', content: [{ type: 'text', text }] });
const session = { id: 'sess_outline_qa', agent: { name: '目录测试智能体' }, _ui: {} };

check('preview is a bounded plain-text snippet with Unicode-safe truncation', () => {
  assert.equal(outlineSnippet('Hello'), 'Hello');
  assert.equal(outlineSnippet(undefined), '');
  assert.equal(outlineSnippet('# 标题\n\n> 引用 **重点** [说明](https://example.invalid/a) ![架构](img.invalid)'), '标题 引用 重点 说明 架构');
  const fenced = '开头\n```ts\nconst hidden = 1;\n```\n~'.replace('~', String.fromCharCode(96).repeat(3) + 'txt\nno\n' + String.fromCharCode(96).repeat(3));
  assert.equal(outlineSnippet(fenced), '开头 const hidden = 1; no', 'fence markup is omitted while readable code remains available to the bounded preview');
  const emoji = '😀'.repeat(200);
  const short = outlineSnippet(emoji);
  assert.equal(Array.from(short).length, 168);
  assert.ok(short.endsWith('…'));
  assert.equal(short.slice(0, -1), '😀'.repeat(167), 'never split a surrogate pair');
  assert.equal(outlineSnippet('abc', 2), 'a…');
  assert.equal(outlineSnippet('abc', 1), '…');
  assert.equal(outlineSnippet('abc', 0), '…');
  assert.equal(outlineSnippet('**', 168), '', 'format-only snippet strips markup');
  assert.equal(conversationOutline([user('raw', '**')] as any[])[0].question, '**', 'preview fallback retains non-empty visible punctuation');
  assert.equal(outlineSnippet('a'.repeat(300)).length, 168);
});

check('outline pairs readable canonical questions and answers in loaded order', () => {
  const events = [
    { id: 'start', type: 'session.status_running' },
    user('u1', '  第一问？  '),
    { id: 'think1', type: 'agent.thinking', content: '内部思考' },
    { id: 'tool1', type: 'agent.tool_use', content: '工具摘要不能进目录' },
    { id: 'fail', type: 'session.error', error: { type: 'model_error', message: '失败草稿' } },
    agent('a1', '## 第一答\n**加粗** 内容'),
    user('u2', '第二问'),
    agent('bad', '<tool_calls><invoke name="Bash"><parameter name="command">ls</parameter></invoke></tool_calls>'),
    agent('empty', '   '),
    agent('a2', '  第二答的正文  '),
    user('u3', '第三问暂无回答'),
    { id: 'idle', type: 'session.status_idle' },
  ] as any[];
  const entries = conversationOutline(events);
  assert.deepEqual(entries, [
    { key: 'u1', position: 1, questionId: 'u1', question: '第一问？', answerId: 'a1', answer: '第一答 加粗 内容' },
    { key: 'u2', position: 2, questionId: 'u2', question: '第二问', answerId: 'a2', answer: '第二答的正文' },
    { key: 'u3', position: 3, questionId: 'u3', question: '第三问暂无回答', answerId: null, answer: '' },
  ]);
  // Filters are strict enough that tool prose, failed attempts and malformed answer text never become navigation entries.
  assert.ok(!JSON.stringify(entries).includes('工具摘要'));
  assert.ok(!JSON.stringify(entries).includes('内部思考'));
});

check('loaded history boundaries and repeated event ids stay stable', () => {
  const partial = [agent('a_old', '更早的回答还在已加载窗口内'), user('u1', '新的提问'), agent('a1', '完整回答'), user('u1', '新的提问'), agent('a1', '完整回答')] as any[];
  assert.deepEqual(conversationOutline(partial), [
    { key: 'a_old', position: 1, questionId: null, question: '', answerId: 'a_old', answer: '更早的回答还在已加载窗口内' },
    { key: 'u1', position: 2, questionId: 'u1', question: '新的提问', answerId: 'a1', answer: '完整回答' },
  ]);
  assert.deepEqual(conversationOutline([null, { id: '', type: 'user.message', content: '空标识' }, { id: 'blank', type: 'agent.message', content: ' \n ' }] as any), []);
  const multi = conversationOutline([user('u', '问题'), agent('a1', '第一段回答'), agent('a2', '后续补充回答')] as any[]);
  assert.deepEqual(multi.map(e => e.key), ['u', 'a2']);
  assert.equal(multi[0].answerId, 'a1');
});

check('questions with uploaded images keep a visible description even without text', () => {
  const image = (n: number) => ({ type: 'image', source: { type: 'file', file_id: 'file_abc' + n }, filename: '图' + n + '.png', width: 100, height: 80 });
  const entries = conversationOutline([
    user('only-img', [image(1), image(2)]),
    agent('img-answer', '看到了两张图'),
    user('mixed', [{ type: 'text', text: '比较这两张' }, image(3)]),
  ] as any[]);
  assert.equal(entries[0].question, '[2 张图片]');
  assert.equal(entries[0].answerId, 'img-answer');
  assert.equal(entries[1].question, '比较这两张 · 另含 1 张图片');
  assert.equal(entries.length, 2);
});

check('entries map to the readable answer when present, otherwise to the prompt itself', () => {
  const [answered, pending] = conversationOutline([user('u1', '有回答的问题'), agent('a1', '可读回答'), user('u2', '尚无回答')] as any[]);
  assert.equal(outlineTargetId(answered), 'a1');
  assert.equal(outlineTargetId(pending), 'u2');
  assert.equal(outlineTargetId({ questionId: null, answerId: null, key: 'fallback' }), 'fallback');
  assert.equal(outlineEntryLabel(answered), '定位第 1 轮回答：有回答的问题');
  assert.equal(outlineEntryLabel(pending), '定位第 2 轮提问：尚无回答（暂无文字回答）');
  assert.equal(outlineEntryLabel({ position: 3, questionId: null, question: '', answerId: 'a', answer: '更早的回答' }), '定位第 3 项回答：更早的回答');
});

check('toolbar SSR has an explicit accessible outline trigger; readable targets are focusable but hidden drafts are not', () => {
  const toolbar = (count: number) => renderToStaticMarkup(React.createElement(SessionChatToolbar, { busy: false, status: 'idle', hasMore: false, events: [], outlineCount: count, onOpenOutline: () => {} }));
  const ready = toolbar(3);
  assert.ok(ready.includes('<button type="button" class="outline-open" aria-label="打开问答目录，已加载 3 项"'));
  assert.ok(ready.includes('问答目录') && ready.includes('>3</span>'));
  const empty = toolbar(0);
  assert.ok(empty.includes('<button type="button" class="outline-open" disabled=""'));
  assert.ok(empty.includes('暂无可列出的已加载问答'));
  const userHtml = renderToStaticMarkup(React.createElement(ChatEventItem, { session: session as any, ev: user('u1', '问题') as any }));
  assert.ok(userHtml.includes('data-event-id="u1"') && userHtml.includes('tabindex="-1"'));
  const answerHtml = renderToStaticMarkup(React.createElement(ChatEventItem, { session: session as any, ev: agent('a1', '回答正文') as any }));
  assert.ok(answerHtml.includes('data-event-id="a1"') && answerHtml.includes('tabindex="-1"') && answerHtml.includes('回答正文'));
  const hiddenHtml = renderToStaticMarkup(React.createElement(ChatEventItem, { session: session as any, ev: agent('bad', '<tool_calls><invoke name="Bash">ls</invoke></tool_calls>') as any }));
  assert.ok(!hiddenHtml.includes('data-event-id') && !hiddenHtml.includes('tabindex=') && hiddenHtml.includes('没有形成可读答案'));
});

console.log('\nConversation outline: ' + passed + ' passed');
