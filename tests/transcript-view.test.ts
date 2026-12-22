// Focus-view projection, browser-local preference and pressed toolbar (no server, provider or database).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TRANSCRIPT_VIEW_STORAGE_KEY, filterTranscriptTimeline, parseTranscriptView, readTranscriptView, writeTranscriptView } from '../web/src/features/session/transcriptView.ts';
import SessionChatToolbar from '../web/src/features/session/SessionChatToolbar.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const event = (id: string, type: string, extra: Record<string, unknown> = {}) => ({ kind: 'event', id, event: { id: 'evt_' + id, type, ...extra } }) as any;
const entries: any[] = [
  { kind: 'activity', id: 'activity-a', calls: [] },
  event('question', 'user.message'),
  event('running', 'session.status_running'),
  event('span-start', 'span.model_request_start'),
  event('thinking', 'agent.thinking'),
  event('result', 'agent.tool_result'),
  event('span-end', 'span.model_request_end'),
  event('answer', 'agent.message'),
  event('usage', 'session.usage'),
  event('idle-end', 'session.status_idle', { stop_reason: { type: 'end_turn' } }),
  event('idle-turns', 'session.status_idle', { stop_reason: { type: 'max_turns' } }),
  event('idle-tokens', 'session.status_idle', { stop_reason: { type: 'max_tokens' } }),
  event('idle-cancel', 'session.status_idle', { stop_reason: { type: 'cancelled' } }),
  event('idle-budget', 'session.status_idle', { stop_reason: { type: 'budget_reached' } }),
  event('idle-error', 'session.status_idle', { stop_reason: { type: 'error' } }),
  event('idle-retries', 'session.status_idle', { stop_reason: { type: 'retries_exhausted' } }),
  event('idle-other', 'session.status_idle', { stop_reason: { type: 'new_server_stop' } }),
  event('error', 'session.error', { error: { type: 'malformed_final_answer' } }),
  event('interrupt', 'user.interrupt'),
  event('rescheduled', 'session.status_rescheduled'),
  event('terminated', 'session.status_terminated'),
  event('recycled', 'session.sandbox_recycled'),
  event('revived', 'session.sandbox_revived'),
];

check('full view keeps every entry while focused view removes process rows without mutating the source', () => {
  const snapshot = entries.map(entry => entry.kind === 'activity' ? entry.id : entry.event.id);
  assert.equal(filterTranscriptTimeline(entries, 'full'), entries);
  const focused = filterTranscriptTimeline(entries, 'focused');
  assert.deepEqual(focused.map((entry: any) => entry.event.id), [
    'evt_question', 'evt_answer', 'evt_idle-cancel', 'evt_idle-budget', 'evt_idle-error', 'evt_idle-retries', 'evt_idle-other',
    'evt_error', 'evt_interrupt', 'evt_rescheduled', 'evt_terminated',
  ]);
  assert.ok(focused.every((entry: any) => entry.kind === 'event'));
  assert.deepEqual(entries.map(entry => entry.kind === 'activity' ? entry.id : entry.event.id), snapshot);
});

check('preference parser defaults every unknown value to the complete transcript', () => {
  assert.equal(parseTranscriptView('focused'), 'focused');
  assert.equal(parseTranscriptView('full'), 'full');
  assert.equal(parseTranscriptView(null), 'full');
  assert.equal(parseTranscriptView(''), 'full');
  assert.equal(parseTranscriptView('compact'), 'full');
  assert.equal(readTranscriptView(), 'full');
});

check('browser-local preference round-trips and storage failures degrade quietly', () => {
  const prior = (globalThis as any).window;
  try {
    const values = new Map<string, string>();
    (globalThis as any).window = { localStorage: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } } };
    writeTranscriptView('focused');
    assert.equal(values.get(TRANSCRIPT_VIEW_STORAGE_KEY), 'focused');
    assert.equal(TRANSCRIPT_VIEW_STORAGE_KEY, 'yangcloud.transcript-view.v1');
    assert.equal(readTranscriptView(), 'focused');
    writeTranscriptView('full');
    assert.equal(readTranscriptView(), 'full');
    (globalThis as any).window = { localStorage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } } };
    assert.equal(readTranscriptView(), 'full');
    assert.doesNotThrow(() => writeTranscriptView('focused'));
  } finally { if (prior === undefined) delete (globalThis as any).window; else (globalThis as any).window = prior; }
});

check('toolbar exposes a native pressed toggle and the off/on labels stay explicit', () => {
  const base = { busy: false, status: 'idle', hasMore: false, events: [] };
  const off = renderToStaticMarkup(React.createElement(SessionChatToolbar, { ...base, conversationOnly: false, onToggleConversation: () => {} }));
  const on = renderToStaticMarkup(React.createElement(SessionChatToolbar, { ...base, conversationOnly: true, onToggleConversation: () => {} }));
  assert.match(off, /<button type="button" class="outline-open conversation-only-toggle" aria-pressed="false" aria-label="只看问答，未开启；开启后隐藏执行摘要、沙箱生命周期与正常结束分隔"/);
  assert.match(on, /<button type="button" class="outline-open conversation-only-toggle" aria-pressed="true" aria-label="只看问答，已开启；关闭后恢复执行摘要、沙箱生命周期与正常结束分隔"/);
  assert.ok(off.includes('<span>只看问答</span>') && on.includes('<span>只看问答</span>'));
  assert.ok(off.includes('仅显示最近历史') === false);
  const unavailable = renderToStaticMarkup(React.createElement(SessionChatToolbar, base));
  assert.match(unavailable, /class="outline-open conversation-only-toggle" aria-pressed="false" disabled=""/);
});

check('pressed styling keeps a visible state and mobile targets remain touch-sized', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.outline-open\[aria-pressed="true"\] \{[^}]*background: #23583f; color: #fff;/);
  assert.match(css, /\.outline-open\[aria-pressed="true"\]:hover:not\(:disabled\) \{[^}]*background: #1b4933; color: #fff;/);
  assert.match(css, /\.conversation-only-empty \{[^}]*color: #334b3c;[^}]*overflow-wrap: anywhere;/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.outline-open \{ min-height: 44px; padding: 8px 12px; \}/);
});

console.log('Transcript focus view: ' + passed + ' checks passed.');
