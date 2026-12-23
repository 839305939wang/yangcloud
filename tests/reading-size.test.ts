// Reading-size preference, pressed toolbar and scoped large-answer typography (pure/SSR; no browser or provider).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { READING_SIZE_STORAGE_KEY, parseReadingSize, readReadingSize, writeReadingSize } from '../web/src/features/session/readingSize.ts';
import SessionChatToolbar from '../web/src/features/session/SessionChatToolbar.tsx';
import ChatTimeline from '../web/src/features/session/ChatTimeline.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }

check('unknown or missing persisted sizes fall back to standard and only exact large opts in', () => {
  assert.equal(READING_SIZE_STORAGE_KEY, 'yangcloud.reading-size.v1');
  assert.equal(parseReadingSize('large'), 'large');
  assert.equal(parseReadingSize('standard'), 'standard');
  for (const raw of [null, '', 'LARGE', ' large', 'huge', 'true', '1']) assert.equal(parseReadingSize(raw), 'standard');
  assert.equal(readReadingSize(), 'standard');
});

check('browser-local reading size round-trips and blocked storage never breaks the preference', () => {
  const prior = (globalThis as any).window;
  try {
    const values = new Map<string, string>();
    (globalThis as any).window = { localStorage: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } } };
    writeReadingSize('large');
    assert.equal(values.get(READING_SIZE_STORAGE_KEY), 'large');
    assert.equal(readReadingSize(), 'large');
    writeReadingSize('standard');
    assert.equal(readReadingSize(), 'standard');
    values.set(READING_SIZE_STORAGE_KEY, 'unsupported');
    assert.equal(readReadingSize(), 'standard');
    (globalThis as any).window = { localStorage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } } };
    assert.equal(readReadingSize(), 'standard');
    assert.doesNotThrow(() => writeReadingSize('large'));
  } finally { if (prior === undefined) delete (globalThis as any).window; else (globalThis as any).window = prior; }
});

check('toolbar exposes a native pressed large-reading toggle with explicit labels, title and unavailable state', () => {
  const base = { busy: false, status: 'idle', hasMore: false, events: [] };
  const off = renderToStaticMarkup(React.createElement(SessionChatToolbar, { ...base, largeReading: false, onToggleLargeReading: () => {} }));
  const on = renderToStaticMarkup(React.createElement(SessionChatToolbar, { ...base, largeReading: true, onToggleLargeReading: () => {} }));
  assert.match(off, /<button type="button" class="outline-open large-reading-toggle" aria-pressed="false" aria-label="大字阅读，未开启；点击放大回答正文" title="大字阅读未开启：[^"]*只影响当前浏览器显示，不改变内容、复制或导出。">/);
  assert.match(on, /<button type="button" class="outline-open large-reading-toggle" aria-pressed="true" aria-label="大字阅读，已开启；点击恢复标准回答字号" title="大字阅读已开启：[^"]*点击恢复标准字号；只影响当前浏览器显示，不改变内容、复制或导出。">/);
  assert.ok(off.includes('<span>大字阅读</span>') && on.includes('<span>大字阅读</span>'));
  const both = renderToStaticMarkup(React.createElement(SessionChatToolbar, { ...base, conversationOnly: true, onToggleConversation: () => {}, largeReading: true, onToggleLargeReading: () => {} }));
  assert.ok(both.includes('conversation-only-toggle" aria-pressed="true"') && both.includes('large-reading-toggle" aria-pressed="true"'), 'the two independent presentation preferences can both be active');
  const unavailable = renderToStaticMarkup(React.createElement(SessionChatToolbar, base));
  assert.match(unavailable, /class="outline-open large-reading-toggle" aria-pressed="false" disabled=""/);
});

check('only the transcript attribute changes; canonical message markup and focus-view filtering stay identical', () => {
  const session = { id: 'sess_read', agent: { name: '测试智能体' }, _ui: {} } as any;
  const events = [
    { id: 'evt_read_u', seq: 1, created_at: '2026-12-23T00:00:00.000Z', type: 'user.message', content: [{ type: 'text', text: '请解释 **这个结论**。' }] },
    { id: 'evt_read_a', seq: 2, created_at: '2026-12-23T00:00:01.000Z', type: 'agent.message', content: [{ type: 'text', text: '## 结论\n\n这是 **加粗** 的正文。\n\n- 要点一\n- 要点二\n\n| 列 | 值 |\n| --- | --- |\n| A | 1 |\n\n```ts\nconst enlarged = true;\n```' }] },
  ] as any[];
  const render = (largeReading?: boolean, conversationOnly?: boolean) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(ChatTimeline, { session, events, streamEntries: [], toolResults: {}, busy: false, cannotSend: false, sending: false, hasMore: false, loadingOlder: false, typing: false, onLoadOlder: () => {}, onSuggestion: () => {}, scrollRef: { current: null }, onScroll: () => {}, detached: false, unseenMessages: 0, onReturnToLatest: () => {}, largeReading, conversationOnly })));
  const standard = render();
  const large = render(true);
  assert.ok(standard.includes('class="chat-scroll" data-reading-size="standard"'));
  assert.ok(large.includes('class="chat-scroll" data-reading-size="large"'));
  assert.equal(large.replace('data-reading-size="large"', 'data-reading-size="standard"'), standard, 'preference is purely a presentation attribute');
  assert.ok(large.includes('<h2>结论</h2>') && large.includes('<strong>加粗</strong>') && large.includes('<table>') && large.includes('const enlarged = true;'));
  const focused = render(true, true);
  assert.ok(focused.includes('data-reading-size="large"') && focused.includes('这是 <strong>加粗</strong> 的正文。'), 'large reading composes with focused transcript view');
});

check('large style is scoped to assistant answers, leaves standard typography intact and inherits touch-sized toolbar controls', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.markdown-body { font-size: 13.1px; line-height: 1.77; color: #30372f; }'), 'standard answer typography remains available');
  const marker = '/* v4.68.0';
  const block = css.slice(css.lastIndexOf(marker));
  assert.ok(block.length > 100 && block.includes('.chat-scroll[data-reading-size="large"] .chat-msg-agent .markdown-body { font-size: 15.5px; line-height: 1.86;'));
  for (const rule of ['h1 { font-size: 24px;', 'h2 { font-size: 20.5px;', 'h3 { font-size: 17.5px;', 'h4 { font-size: 15.5px;', 'font-size: 13px; line-height: 1.75;', 'table { font-size: 13px;', '.answer-fold-preview p { font-size: 14px;']) assert.ok(block.includes(rule), 'large answer typography rule: ' + rule);
  assert.ok(!block.includes('.chat-msg-user') && !block.includes('.user-bubble'), 'the question bubble is not enlarged');
  const toolbar = fs.readFileSync(new URL('../web/src/features/session/SessionChatToolbar.tsx', import.meta.url), 'utf8');
  assert.ok(toolbar.includes('className="outline-open large-reading-toggle"'), 'large toggle uses shared outline control with its existing mobile 44px rule');
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.outline-open \{ min-height: 44px; padding: 8px 12px; \}/);
});

console.log('Large reading size: ' + passed + ' checks passed.');
