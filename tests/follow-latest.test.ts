// Pure and SSR checks for the transcript follow-latest affordance; no browser or provider calls.
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { FOLLOW_BOTTOM_THRESHOLD_PX, conversationMessageIds, isConversationMessage, isNearBottom, unseenMessageCount } from '../web/src/features/session/followLatest.ts';
import ChatTimeline from '../web/src/features/session/ChatTimeline.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }

check('follow threshold uses the original 90px distance and boundary is strictly near', () => {
  assert.equal(FOLLOW_BOTTOM_THRESHOLD_PX, 90);
  assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 100, clientHeight: 900 }), true, 'at latest');
  assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 10.5, clientHeight: 900 }), true, '89.5px away still near');
  assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 10, clientHeight: 900 }), false, 'exactly 90px away detaches');
  assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 0, clientHeight: 600 }), false, 'scrolled up');
  assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 300, clientHeight: 900 }), true, 'long overscroll at bottom');
  assert.equal(isNearBottom({ scrollHeight: 300, scrollTop: 0, clientHeight: 900 }), true, 'short conversation cannot detach');
});

check('only canonical user and agent messages belong to the readable conversation count', () => {
  const events = [
    { id: 'e1', type: 'user.message' }, { id: 'e2', type: 'agent.message' }, { id: 'e3', type: 'agent.message' },
    { id: 'e4', type: 'agent.thinking' }, { id: 'e5', type: 'agent.tool_use' }, { id: 'e6', type: 'agent.tool_result' },
    { id: 'e7', type: 'span.model_request_end' }, { id: 'e8', type: 'session.status_idle' }, { id: 'e9', type: 'session.error' },
  ];
  assert.equal(isConversationMessage({ type: 'user.message' }), true);
  assert.equal(isConversationMessage({ type: 'agent.message' }), true);
  assert.equal(isConversationMessage({ type: 'agent.thinking' }), false);
  assert.equal(isConversationMessage({ type: 'session.status_running' }), false);
  assert.deepEqual([...conversationMessageIds(events)], ['e1', 'e2', 'e3']);
  assert.deepEqual([...conversationMessageIds([...events, { id: 'e2', type: 'agent.message' }])], ['e1', 'e2', 'e3'], 'duplicate merges remain one message');
});

check('unread count is distinct newly arrived messages beyond the detachment baseline', () => {
  const original = [{ id: 'u1', type: 'user.message' }, { id: 'a1', type: 'agent.message' }, { id: 'tool1', type: 'agent.tool_use' }];
  const baseline = conversationMessageIds(original);
  assert.equal(unseenMessageCount(original, baseline), 0, 'existing history never counts');
  const during = [...original, { id: 'a2', type: 'agent.message' }, { id: 'tool2', type: 'agent.tool_result' }, { id: 's1', type: 'span.model_request_end' }, { id: 'u2', type: 'user.message' }];
  assert.equal(unseenMessageCount(during, baseline), 2, 'agent and user messages count; tools and spans do not');
  assert.equal(unseenMessageCount([...during, { id: 'a2', type: 'agent.message' }, { id: 'u2', type: 'user.message' }], baseline), 2, 'SSE merge duplicates stable');
  assert.equal(unseenMessageCount(during, baseline).toString(), '2');
  assert.equal(unseenMessageCount([...original, ...during.slice(0,4)], baseline), 1, 'canonical agent message without trailing user counts once');
  const withOlder = [{ id: 'old-user', type: 'user.message' }, ...during];
  const safeBaseline = new Set([...baseline, ...conversationMessageIds(withOlder.slice(0, 1))]);
  assert.equal(unseenMessageCount(withOlder, safeBaseline), 2, 'newly fetched old history added to baseline never counts');
  assert.equal(unseenMessageCount([], baseline), 0);
});

check('timeline renders a focusable return action only while detached and announces only new messages', () => {
  const session = { id: 'sess_follow', agent: { name: '测试智能体' }, _ui: {} } as any;
  const events = [{ id: 'evt_follow_user', seq: 1, created_at: '2026-12-22T00:00:00.000Z', type: 'user.message', content: [{ type: 'text', text: '请整理一下。' }] }] as any[];
  const render = (detached = false, unseenMessages = 0) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(ChatTimeline, { session, events, streamEntries: [], toolResults: {}, busy: false, cannotSend: false, sending: false, hasMore: false, loadingOlder: false, typing: false, onLoadOlder: () => {}, onSuggestion: () => {}, scrollRef: { current: null }, onScroll: () => {}, detached, unseenMessages, onReturnToLatest: () => {} })));
  const attached = render();
  assert.ok(attached.includes('class="chat-stage"') && attached.includes('class="chat-scroll"') && attached.includes('role="region" aria-label="会话消息"') && attached.includes('tabindex="0"'), 'existing scroll region remains focusable inside stage');
  assert.ok(!attached.includes('chat-jump-latest'), 'no jump action while following');
  assert.ok(attached.includes('role="status" aria-live="polite" aria-atomic="true"></div>'), 'empty polite live region always present');
  const away = render(true);
  assert.ok(away.includes('<button type="button" class="chat-jump-latest" aria-label="回到最新消息">'), 'explicit type and accessible name');
  assert.ok(away.includes('回到最新') && !away.includes('条新消息'), 'no count is invented without new messages');
  const unread = render(true, 3);
  assert.ok(unread.includes('aria-label="回到最新消息，收到 3 条新消息"'), 'button names the new count');
  assert.ok(unread.includes('class="chat-jump-latest-badge" aria-hidden="true">3 条新消息</span>'), 'visible badge hidden from duplicate naming');
  assert.ok(unread.includes('已离开最新位置，收到 3 条新消息。使用“回到最新”按钮查看。'), 'polite status describes departure and meaningful messages only');
  assert.ok(unread.includes('class="chat-jump-latest-count" aria-hidden="true">3</span>'), 'compact mobile count repeats the already-named count visually only');
  assert.ok(!away.includes('chat-jump-latest-count'), 'zero unread has no compact count');
  const hiddenCount = render(true, 0);
  assert.ok(!hiddenCount.includes('aria-hidden="true">0'), 'zero unread does not show a zero badge');
});

console.log('\nFollow latest: ' + passed + ' passed');
