// Saved-answer integrity, bookmark action semantics and library rendering.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { answerTextFromPayload, bookmarkExcerpt, isLeakedAnswerText, readableAnswerFromEvent } from '../server/src/answer-bookmarks.ts';
import ChatEventItem from '../web/src/features/session/ChatEventItem.tsx';
import AnswerBookmarksPage from '../web/src/pages/AnswerBookmarks.tsx';
import SavedAnswerPage from '../web/src/pages/SavedAnswer.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (error) { console.error('  ✗ ' + name); throw error; } }
const session = { id: 'sess_bm_qa', status: 'idle', agent: { name: '收藏回答验收' }, _ui: {} } as any;
const answer = (id: string, text: string) => ({ id, type: 'agent.message', content: [{ type: 'text', text }] });

check('answer projection uses only canonical text blocks and preserves the raw readable answer', () => {
  assert.equal(answerTextFromPayload(JSON.stringify({ content: [{ type: 'thinking', thinking: '不公开' }, { type: 'text', text: '# 发布\n\n**先回滚**' }, { type: 'image', source: { file_id: 'f1' } }, { type: 'text', text: ' 第二段' }] })), '# 发布\n\n**先回滚** 第二段');
  assert.equal(answerTextFromPayload({ content: '内联字符串' }), '内联字符串');
  assert.equal(answerTextFromPayload('{broken'), '');
  assert.equal(answerTextFromPayload({ content: [{ type: 'tool_result', content: '不应进入正文' }] }), '');
  assert.equal(readableAnswerFromEvent('agent.message', { content: [{ type: 'text', text: '  \n ' }] }), null);
  assert.equal(readableAnswerFromEvent('session.updated', { content: '普通更新不算回答' }), null);
  assert.equal(isLeakedAnswerText('normal answer'), false);
});

check('leaked tool-protocol envelopes are never bookmarkable, while normal Markdown stays verbatim', () => {
  for (const bad of ['<tool_calls><invoke>echo no</invoke></tool_calls>', '  <｜DSML｜tool_calls><｜DSML｜invoke name="Write">x</invoke></DSML｜tool_calls>', '\uFEFF＜function_calls＞<invoke>x</invoke>']) assert.equal(readableAnswerFromEvent('agent.message', { content: [{ type: 'text', text: bad }] }), null, bad);
  assert.equal(isLeakedAnswerText('代码示例：<tool_calls> 标记呢？'), false);
  const canonical = '# 记录\n\n显示 **原样** 的 <tool_calls> 标签讨论，不是协议信封。';
  assert.equal(readableAnswerFromEvent('agent.message', { content: [{ type: 'text', text: canonical }] }), canonical);
});

check('library excerpts are bounded Unicode previews while the detail API contract preserves full source separately', () => {
  const source = '# 部署要点\n\n**重点**  保持原样\n\n- 第一项\n- 第二项';
  assert.equal(bookmarkExcerpt(source), '部署要点 重点 保持原样 - 第一项 - 第二项');
  const emoji = '😀'.repeat(210);
  const short = bookmarkExcerpt(emoji);
  assert.equal(Array.from(short).length, 200); assert.ok(short.endsWith('…')); assert.equal(short.slice(0, -1), '😀'.repeat(199));
  assert.equal(Array.from(bookmarkExcerpt('𠮷'.repeat(201))).length, 200);
});

check('readable answer meta exposes a native toggle bookmark control with persisted pressed state and busy/disabled semantics', () => {
  const ev = answer('evt_bm_qa', '# 标题\n\n回答正文');
  const without = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: ev as any }));
  assert.ok(!without.includes('chat-answer-bookmark') && !without.includes('has-answer-bookmark'));
  const idle = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: ev as any, bookmark: { saved: false, busy: false, disabled: false, title: '收藏这条回答，不会改动回答。', onToggle: () => {} } }));
  assert.equal((idle.match(/class="chat-answer-bookmark"/g) || []).length, 1);
  assert.match(idle, /class="chat-meta has-answer-bookmark"><span>收藏回答验收<\/span><button type="button" class="chat-answer-bookmark" aria-pressed="false" aria-label="收藏这条回答" title="收藏这条回答，不会改动回答。"><svg/);
  assert.ok(!idle.includes('aria-busy="true"') && !idle.includes(' disabled=""'));
  const saved = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: ev as any, bookmark: { saved: true, busy: false, disabled: false, title: '已收藏。', onToggle: () => {} } }));
  assert.match(saved, /aria-pressed="true" aria-label="取消收藏这条回答"/);
  assert.ok(saved.includes('fill="currentColor"'));
  assert.match(saved, /class="chat-answer-actions"/); assert.ok(saved.includes('chat-answer-plain'));
  const saving = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: ev as any, bookmark: { saved: true, busy: true, disabled: true, title: '正在保存收藏状态…', onToggle: () => {} } }));
  assert.match(saving, /aria-pressed="true" aria-busy="true" aria-label="收藏状态暂不可用"/); assert.ok(saving.includes(' disabled=""'));
  const failed = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: ev as any, bookmark: { saved: false, busy: false, disabled: true, title: '无法读取', onToggle: () => {} } }));
  assert.match(failed, /aria-pressed="false" aria-label="收藏状态暂不可用"/); assert.ok(failed.includes(' disabled=""'));
  for (const nonAnswer of [answer('x', ''), answer('x', '   '), answer('x', '<tool_calls><invoke>x</invoke></tool_calls>'), { id: 'x', type: 'agent.thinking', content: '思考' }]) {
    const html = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: nonAnswer as any, bookmark: { saved: false, busy: false, disabled: false, title: 'title', onToggle: () => {} } }));
    assert.ok(!html.includes('chat-answer-bookmark'), 'non-readable output gets no bookmark action');
  }
});

check('library and saved-answer routes render accessible warm-paper shells with consumer explanations', () => {
  const list = renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/bookmarks'] }, React.createElement(AnswerBookmarksPage)));
  assert.ok(list.includes('收藏回答') && list.includes('正在读取收藏的回答') && list.includes('不会触发模型调用或费用'));
  assert.match(list, /<h1[^>]*>收藏回答<\/h1>/);
  const detail = renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/bookmarks/abm_qa'] }, React.createElement(Routes, null, React.createElement(Route, { path: '/bookmarks/:id', element: React.createElement(SavedAnswerPage) }))));
  assert.ok(detail.includes('正在打开收藏的回答') && detail.includes('返回收藏回答') && detail.includes('显示收藏的原回答正文') && detail.includes('只属于工作区收藏的备注'));
  assert.match(detail, /<h1[^>]*>收藏的回答<\/h1>/);
});

check('styles size the star for desktop/touch, preserve focus, and let saved answers wrap inside responsive cards', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.chat-meta \.chat-answer-bookmark \{[^}]*min-width: 32px; min-height: 32px;/);
  assert.match(css, /\.chat-meta \.chat-answer-bookmark:focus-visible \{[^}]*outline: 2px solid #2d6c4e;/);
  assert.match(css, /\.chat-meta \.chat-answer-bookmark\[aria-pressed="true"\] \{[^}]*background: #fff3cf; color: #75510c;/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.chat-meta \.chat-answer-bookmark \{[^}]*min-width: 44px; min-height: 44px;/);
  assert.match(css, /\.chat-msg-agent \.chat-meta\.has-answer-bookmark \{[^}]*display: grid; grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.match(css, /\.chat-meta\.has-answer-bookmark \.chat-answer-bookmark \{ margin: 0; \}/);
  assert.match(css, /\.chat-meta\.has-answer-bookmark \.chat-answer-actions \{[^}]*grid-column: 1 \/ -1; margin: 0;[^}]*\}/);
  assert.match(css, /\.saved-answer-card \{[^}]*max-width: 980px; overflow: hidden;/);
  assert.match(css, /\.saved-answer-body \{[^}]*overflow-wrap: anywhere;/);
});

console.log('Answer bookmarks: ' + passed + ' checks passed.');
