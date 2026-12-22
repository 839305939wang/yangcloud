// Bounded answer folding helpers and server-rendered control surface. No browser, provider, or database calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ANSWER_FOLD_MIN_CHARS, ANSWER_FOLD_PREVIEW_CHARS, answerCharacterCount, answerFoldPreview, canFoldAnswer } from '../web/src/features/session/answerFold.ts';
import ChatEventItem from '../web/src/features/session/ChatEventItem.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const session = { id: 'sess_fold_qa', status: 'idle', agent: { name: '折叠验收智能体' }, _ui: {} } as any;
const answer = (id: string, text: string) => ({ id, type: 'agent.message', content: [{ type: 'text', text }] }) as any;
const render = (text: string, id = 'evt_fold_answer') => renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: answer(id, text) }));

check('fold threshold counts Unicode code points; short answers are left uncluttered', () => {
  assert.equal(ANSWER_FOLD_MIN_CHARS, 600);
  assert.equal(answerCharacterCount('😀字'), 2);
  assert.equal(answerCharacterCount(''), 0);
  assert.equal(answerCharacterCount(null as any), 0);
  assert.equal(canFoldAnswer('长'.repeat(599)), false);
  assert.equal(canFoldAnswer('长'.repeat(600)), true);
  assert.equal(canFoldAnswer('😀'.repeat(600)), true);
  assert.equal(canFoldAnswer(''), false);
  assert.equal(canFoldAnswer(null as any), false);
});

check('collapsed preview is a bounded plain-text excerpt and never becomes the canonical answer', () => {
  const source = '  第一段 **重点**  有多个空格\n\n' + '第二段😀'.repeat(160) + '\n结尾不会出现在预览';
  const preview = answerFoldPreview(source);
  assert.ok(preview.length > 0);
  assert.ok(Array.from(preview).length <= ANSWER_FOLD_PREVIEW_CHARS);
  assert.ok(preview.includes('重点') && !preview.includes('**'));
  assert.ok(preview.startsWith('第一段 重点 有多个空格 第二段😀'));
  assert.ok(preview.endsWith('…') && !preview.includes('\ufffd'));
  assert.ok(!preview.includes('结尾不会出现在预览'));
  assert.equal(answerFoldPreview('短句 **重点**'), '短句 重点');
  assert.equal(answerFoldPreview('***'), '***');
  assert.equal(answerFoldPreview('   \n '), '');
  assert.equal(answerFoldPreview(null as any), '');
  assert.equal(answerFoldPreview('😀😀😀😀', 3), '😀😀…');
});

check('short readable answers render normally with no fold control', () => {
  const html = render('这是一条简短提醒。', 'evt_short');
  assert.ok(html.includes('class="chat-bubble agent-bubble markdown-body"'));
  assert.ok(!html.includes('chat-answer-fold'));
  assert.ok(!html.includes('aria-expanded'));
  assert.ok(!html.includes('answer-fold-preview'));
});

check('long readable answers render an expanded native toggle wired to the full answer region', () => {
  const text = '开头摘要。\n\n' + '完整回答段落。'.repeat(110);
  const html = render(text, 'evt_fold_long');
  assert.equal((html.match(/class="chat-answer-fold"/g) || []).length, 1);
  assert.match(html, /<button type="button" class="chat-answer-fold" aria-expanded="true" aria-controls="answer-body-evt_fold_long" aria-label="收起这条回答，只显示简短预览"/);
  assert.match(html, /<div id="answer-body-evt_fold_long" class="chat-bubble agent-bubble markdown-body">/);
  assert.ok(html.includes('完整回答段落。完整回答段落。'));
  assert.ok(html.includes('<svg') && html.includes('aria-hidden="true"'));
  assert.ok(!html.includes('answer-fold-preview'));
  assert.ok(!html.includes('回答已收起'));
});

check('styles keep fold controls touch-sized on mobile and the preview visibly distinct without animation', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.chat-meta \.chat-answer-fold \{[^}]*min-width: 32px; min-height: 32px;/);
  assert.match(css, /\.chat-meta \.chat-answer-fold:focus-visible \{[^}]*outline: 2px solid #2d6c4e;/);
  assert.match(css, /\.chat-meta \.chat-answer-fold\[aria-expanded="false"\] \{[^}]*background: #e9f2e8;/);
  assert.match(css, /\.answer-fold-preview \{[^}]*border: 1px dashed #a8bcaa;[^}]*background: #f8faf4;/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.chat-meta \.chat-answer-actions \.chat-answer-fold \{[^}]*min-height: 44px; min-width: 44px;/);
  assert.ok(!css.includes('answer-fold-preview { animation'));
});

console.log('Answer folding: ' + passed + ' checks passed.');
