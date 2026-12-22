// Pure and SSR checks for quoting selected answer text into a local draft. No browser, provider, or database calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { ANSWER_QUOTE_MAX_CHARS, MAX_SESSION_DRAFT_CHARS, appendQuoteToDraft, excerptForQuote, quotePreview } from '../web/src/features/session/answerQuote.ts';
import ChatEventItem from '../web/src/features/session/ChatEventItem.tsx';
import ChatTimeline from '../web/src/features/session/ChatTimeline.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const session = { id: 'sess_quote_qa', status: 'idle', agent: { name: '引用验收智能体' }, _ui: {} } as any;
const answer = (id: string, text: string) => ({ id, type: 'agent.message', content: [{ type: 'text', text }] }) as any;

check('selected rendered text is trimmed, whitespace-normalized, and Unicode-bounded', () => {
  assert.equal(excerptForQuote(''), null);
  assert.equal(excerptForQuote('  \n\t \n '), null);
  assert.equal(excerptForQuote(null as any), null);
  assert.deepEqual(excerptForQuote('  第一行  文字\n  第二行\u00a0内容  \n\n\n\n最后  '), { text: '第一行 文字\n第二行 内容\n\n最后', characters: 17, truncated: false });
  const emoji = '😀' + '字'.repeat(ANSWER_QUOTE_MAX_CHARS - 1);
  assert.deepEqual(excerptForQuote(emoji), { text: emoji, characters: ANSWER_QUOTE_MAX_CHARS, truncated: false });
  const full = '😀'.repeat(ANSWER_QUOTE_MAX_CHARS) + '尾部不应出现';
  const excerpt = excerptForQuote(full);
  assert.ok(excerpt && excerpt.truncated);
  assert.equal(excerpt.characters, ANSWER_QUOTE_MAX_CHARS + Array.from('尾部不应出现').length);
  assert.equal(Array.from(excerpt.text).length, ANSWER_QUOTE_MAX_CHARS);
  assert.ok(excerpt.text.endsWith('…') && !excerpt.text.includes('\ufffd'));
  assert.equal(Array.from(excerpt.text).slice(0, -1).join(''), '😀'.repeat(ANSWER_QUOTE_MAX_CHARS - 1));
  assert.ok(full.startsWith(excerpt.text.slice(0, -1)) && excerpt.text.includes('…') && !excerpt.text.includes('不'));
});

check('quoting appends below existing text without overwriting the draft or adding an image', () => {
  assert.equal(appendQuoteToDraft('', '引用一句'), '引用一句');
  assert.equal(appendQuoteToDraft('我的追问：', '引用一句'), '我的追问：\n\n引用一句');
  assert.equal(appendQuoteToDraft('已经换行\n', '引用一句'), '已经换行\n\n引用一句');
  assert.equal(appendQuoteToDraft('已经空行\n\n', '引用一句'), '已经空行\n\n引用一句');
  assert.equal(appendQuoteToDraft('保留原稿', ''), '保留原稿');
  assert.equal(appendQuoteToDraft('', ''), '');
  const draft = '  保留前导空格与结尾\n';
  assert.ok(appendQuoteToDraft(draft, '回答').startsWith(draft));
  assert.ok(MAX_SESSION_DRAFT_CHARS >= 100000);
  assert.equal(quotePreview('😀引用文字&<>', 5), '😀引用文…');
  assert.equal(quotePreview('短句', 9), '短句');
});

check('readable answers offer citation only when a handler and writable session exist', () => {
  const render = (s: any = session, onOpenQuote?: (id: string, text: string) => void) => renderToStaticMarkup(React.createElement(ChatEventItem, { session: s, ev: answer('evt_answer_quote', '第一段 **重点**'), ...(onOpenQuote ? { onOpenQuote } : {}) }));
  const enabled = render(session, () => {});
  assert.ok(enabled.includes('class="chat-answer-actions"') && enabled.includes('chat-answer-copy'));
  assert.ok(enabled.includes('class="chat-answer-quote"') && enabled.includes('从这条回答选择文字并引用到输入框'));
  assert.ok(enabled.includes('aria-label="复制这条回答"') && enabled.includes('引用</span>'));
  assert.ok(!render(session).includes('chat-answer-quote'), 'no picker without a handler');
  const noop = () => {};
  assert.ok(!render({ ...session, archived_at: '2026-12-23T00:00:00.000Z' }, noop).includes('chat-answer-quote'), 'archived sessions cannot edit a draft');
  assert.ok(!render({ ...session, status: 'terminated' }, noop).includes('chat-answer-quote'), 'terminated sessions cannot edit a draft');
  assert.ok(render({ ...session, status: 'running' }, noop).includes('chat-answer-quote'), 'a draft can be prepared while a turn is running');
  const leaked = renderToStaticMarkup(React.createElement(ChatEventItem, { session, ev: answer('evt_leaked', '<tool_calls><invoke name="Bash">ls</invoke></tool_calls>'), onOpenQuote: () => {} }));
  assert.ok(!leaked.includes('chat-answer-quote') && !leaked.includes('data-event-id="evt_leaked"'));
});

check('floating citation controls name the selected excerpt and stack above return-to-latest', () => {
  const props: any = { session, events: [answer('evt_quote_float', '文字')], streamEntries: [], toolResults: {}, busy: false, cannotSend: false, sending: false, hasMore: false, loadingOlder: false, typing: false, onLoadOlder: () => {}, onSuggestion: () => {}, scrollRef: { current: null }, onScroll: () => {}, unseenMessages: 0, onReturnToLatest: () => {}, onQuoteSelection: () => {}, onOpenQuotePicker: () => {} };
  const render = (extra: Record<string, unknown>) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(ChatTimeline, { ...props, ...extra })));
  const none = render({ detached: false });
  assert.ok(!none.includes('chat-quote-action'), 'no floating action without a live selection');
  const normal = render({ detached: false, quoteCandidate: { text: '一段引用', characters: 4, truncated: false } });
  assert.ok(normal.includes('class="chat-quote-action"') && normal.includes('aria-label="引用所选回答文字到输入框，已选 4 个字符"'));
  assert.ok(normal.includes('引用所选文字') && normal.includes('type="button"'));
  const stacked = render({ detached: true, quoteCandidate: { text: '长引用…', characters: 2500, truncated: true } });
  assert.ok(stacked.includes('class="chat-quote-action with-jump"') && stacked.includes('chat-jump-latest'));
  assert.ok(stacked.includes('已选 2500 个字符，只引用前 2000 个字符'));
  assert.ok(!render({ detached: true, quoteCandidate: { characters: 2, text: 'aa', truncated: false }, onQuoteSelection: undefined }).includes('chat-quote-action'), 'candidate without callback renders nothing');
});

check('quote styles remain scroll-safe, keyboard visible, and touch-sized on compact layouts', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.chat-quote-action.with-jump { bottom: 62px; }') && css.includes('.chat-meta .chat-answer-quote:focus-visible'));
  assert.ok(css.includes('.quote-pick-source {') && css.includes('overflow-wrap: anywhere;') && css.includes('resize: vertical;'));
  assert.ok(css.includes('.chat-meta .chat-answer-actions .chat-answer-copy, .chat-meta .chat-answer-quote { min-height: 44px; min-width: 44px; }'));
  assert.ok(css.includes('.chat-quote-action.with-jump { bottom: 64px; }') && css.includes('.quote-pick-tools .btn { min-height: 44px; }'));
});

console.log('\nAnswer quote: ' + passed + ' passed');