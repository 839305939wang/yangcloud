// Model-authored Markdown may start or jump heading levels arbitrarily. Rendering it
// must keep an accessible heading outline without changing the answer text.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import MarkdownBody from '../web/src/features/session/MarkdownBody.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const render = (markdown: string) => renderToStaticMarkup(React.createElement(MarkdownBody, { children: markdown }));
const levels = (html: string) => [...html.matchAll(/<h([1-6])(?:\s[^>]*)?>/g)].map(match => Number(match[1]));

check('a real direct answer beginning with ### now follows the existing page h1 with h2', () => {
  const html = render('REMINDER474_DESKTOP_ACK\n\n### 发布前值班核对说明\n\n1. **先确认窗口**：核对时间与负责人。\n\nREMINDER474_END');
  assert.deepEqual(levels(html), [2]);
  assert.ok(html.includes('<h2>发布前值班核对说明</h2>') && !html.includes('<h3>'));
  assert.ok(html.includes('<strong>先确认窗口</strong>') && html.includes('REMINDER474_END'));
});

check('arbitrary first, repeated and jumping heading levels never skip deeper and never exceed h6', () => {
  const html = render(['# A', '### B', '##### C', '### D', '## E', '###### F', '###### G', '## H'].join('\n\n'));
  assert.deepEqual(levels(html), [2, 3, 4, 3, 2, 3, 4, 2]);
  const nested = render([1, 2, 3, 4, 5, 6].map(i => '###### H' + i).join('\n\n'));
  assert.deepEqual(levels(nested), [2, 3, 4, 5, 6, 6]);
});

check('normalization touches only heading depth, never code, inline text, tables or ordinary h2 markup', () => {
  const markdown = ['## 原有二级标题', '', '```md', '### 代码里的井号', '```', '', '`### 行内代码`', '', '- 普通项目'].join('\n');
  const html = render(markdown);
  assert.deepEqual(levels(html), [2]);
  assert.ok(html.includes('<code>### 行内代码</code>') && html.includes('<pre') && html.includes('### 代码里的井号'));
  assert.ok(html.includes('<h2>原有二级标题</h2>'));
});

console.log('Markdown heading order: ' + passed + ' checks passed.');
