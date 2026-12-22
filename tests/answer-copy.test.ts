// Pure and SSR checks for precise copying of a whole answer or one fenced code block.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { answerCodeBlock } from '../web/src/features/session/answerCopy.ts';
import MarkdownBody from '../web/src/features/session/MarkdownBody.tsx';
import ChatEventItem from '../web/src/features/session/ChatEventItem.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }

check('code extraction joins every text node and reads the fence language without DOM mutation', () => {
  const element = React.createElement('code', { className: 'language-ts hljs' }, 'const a = 1;', '\n', React.createElement('span', null, 'console.log(a);'), '\n');
  assert.deepEqual(answerCodeBlock(element), { code: 'const a = 1;\nconsole.log(a);\n', language: 'ts' });
  assert.deepEqual(answerCodeBlock('plain & <tag>'), { code: 'plain & <tag>', language: null });
  assert.deepEqual(answerCodeBlock(null), { code: '', language: null });
  assert.deepEqual(answerCodeBlock([React.createElement('code', { className: 'other language-py' }, 'print(1)', '\n'), 'tail']), { code: 'print(1)\ntail', language: 'py' });
});

check('fenced blocks receive labelled copy actions, exact code and preserved inline code', () => {
  const markdown = ['说明文字', '', '```ts', 'const a = 1;', 'console.log(a);', '```', '', '行内 `inline` 保留。', '', '```', 'plain & <tag>', '```'].join('\n');
  const html = renderToStaticMarkup(React.createElement(MarkdownBody, { children: markdown }));
  assert.equal((html.match(/class="markdown-code-block"/g) || []).length, 2);
  assert.match(html, /aria-label="复制 ts 代码"/);
  assert.match(html, /aria-label="复制代码"/);
  assert.match(html, /role="group" aria-label="ts 代码块" tabindex="0"/);
  assert.match(html, /role="group" aria-label="代码块" tabindex="0"/);
  assert.match(html, /const a = 1;/);
  assert.match(html, /plain &amp; &lt;tag&gt;/);
  assert.equal((html.match(/<code>inline<\/code>/g) || []).length, 1);
});

check('empty fenced code has a language bar but no misleading empty copy action', () => {
  const html = renderToStaticMarkup(React.createElement(MarkdownBody, { children: '```text\n```' }));
  assert.match(html, /markdown-code-bar/);
  assert.equal((html.match(/复制代码/g) || []).length, 0);
});

check('a readable assistant answer has one whole-answer copy button; protocol and user messages do not', () => {
  const base = { id: 'evt_copy_test', seq: 1, created_at: '2026-12-22T00:00:00.000Z' };
  const session = { id: 'sess_copy_test', agent: { name: '测试智能体' }, _ui: {} } as any;
  const md = '第一段\n\n```js\nconst answer = 42;\n```';
  const html = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: { ...base, type: 'agent.message', content: [{ type: 'text', text: md }] } as any }));
  assert.equal((html.match(/aria-label="复制这条回答"/g) || []).length, 1);
  assert.equal((html.match(/aria-label="复制 js 代码"/g) || []).length, 1);
  assert.match(html, /复制回答/);
  const leaked = '<｜DSML｜calls>\n<｜DSML｜invoke name="Bash"><｜DSML｜parameter name="command">x</｜DSML｜parameter></｜DSML｜invoke></｜DSML｜calls>';
  const hidden = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: { ...base, type: 'agent.message', content: [{ type: 'text', text: leaked }] } as any }));
  assert.doesNotMatch(hidden, /复制这条回答/);
  assert.match(hidden, /这条回复没有形成可读答案/);
  const user = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: { ...base, type: 'user.message', content: [{ type: 'text', text: 'hello' }] } as any }));
  assert.doesNotMatch(user, /复制这条回答/);
});

console.log('\nAnswer copy: ' + passed + ' passed');