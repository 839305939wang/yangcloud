// Markdown reading surface: wide answer tables stay enclosed in a named keyboard-scroll region.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import MarkdownBody from '../web/src/features/session/MarkdownBody.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const render = (markdown: string) => renderToStaticMarkup(React.createElement(MarkdownBody, { children: markdown }));

check('a GFM table is wrapped once in a named, focusable region without losing table semantics', () => {
  const html = render('| 任务 | 负责人 | 状态 | 截止日期 |\n| --- | --- | --- | --- |\n| 发布说明 | 小林 | 已完成 | 2026-12-23 |');
  assert.equal((html.match(/<div class="markdown-table-scroll"/g) || []).length, 1);
  assert.match(html, /<div class="markdown-table-scroll" role="region" aria-label="回答中的数据表格，可横向滚动" tabindex="0"><table><thead>/);
  assert.match(html, /<th>任务<\/th><th>负责人<\/th><th>状态<\/th><th>截止日期<\/th>/);
  assert.match(html, /<td>2026-12-23<\/td>/);
  assert.doesNotMatch(html, /\bnode=/);
  assert.equal((html.match(/<\/table><\/div>/g) || []).length, 1);
});

check('each table gets its own scroll region and surrounding prose or code stays outside', () => {
  const markdown = ['前文', '', '| A | B |', '| --- | --- |', '| 1 | 2 |', '', '中间段落', '', '| C | D |', '| --- | --- |', '| 3 | 4 |', '', '```ts', 'const value = 1;', '```'].join('\n');
  const html = render(markdown);
  assert.equal((html.match(/class="markdown-table-scroll"/g) || []).length, 2);
  assert.equal((html.match(/<table>/g) || []).length, 2);
  assert.match(html, /<p>前文<\/p>[\s\S]*<\/div>\s*<p>中间段落<\/p>\s*<div class="markdown-table-scroll"/);
  assert.match(html, /<\/table><\/div>\s*<div class="markdown-code-block">/);
  assert.equal((html.match(/class="markdown-code-block"/g) || []).length, 1);
});

check('plain prose and code never gain an extra table scroll stop', () => {
  const html = render('普通段落。\n\n```text\nA | B\n--- | ---\n1 | 2\n```');
  assert.doesNotMatch(html, /markdown-table-scroll/);
  assert.equal((html.match(/<table/g) || []).length, 0);
  assert.match(html, /role="group" aria-label="text 代码块" tabindex="0"/);
});

check('the wrapper owns horizontal overflow while the table keeps its intrinsic width', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.markdown-table-scroll \{[^}]*overflow-x: auto/);
  assert.match(css, /\.markdown-table-scroll:focus-visible \{[^}]*outline:/);
  assert.match(css, /\.markdown-body table \{[^}]*width: max-content;[^}]*min-width: 100%;[^}]*display: table;/);
  assert.doesNotMatch(css, /\.markdown-body table \{[^}]*overflow-x: auto/);
});

console.log('\nMarkdown reading: ' + passed + ' passed');