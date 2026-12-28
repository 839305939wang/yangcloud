// v4.98.0 search-hit jump: clickable snippets, safe rendering, canonical user/answer highlights and source anchors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import SessionSearchMatches from '../web/src/features/session/SessionSearchMatches.tsx';
import ChatTimeline from '../web/src/features/session/ChatTimeline.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ok ' + name); } catch (error) { console.error('  FAIL ' + name); throw error; } }

check('search hits render one accessible locator link per snippet and keep excerpts as literal text', () => {
  const assistant = '先核对 星火计划 的预算，再确认交付日期。';
  const user = '请记录 <img src=x onerror="window.__searchJumpXss=1"> 星火计划';
  const userStart = user.indexOf('星火计划');
  const matches = { total: 7, items: [
    { event_id: 'evt_assistant_1', role: 'assistant', created_at: '2026-12-28T00:00:00.000Z', excerpt: assistant, highlight_start: assistant.indexOf('星火计划'), highlight_end: assistant.indexOf('星火计划') + 4 },
    { event_id: 'evt_user_1', role: 'user', created_at: '2026-12-28T00:00:01.000Z', excerpt: user, highlight_start: userStart, highlight_end: userStart + 4 },
  ] } as any;
  const html = renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/sessions?q=星火计划'] }, React.createElement(SessionSearchMatches, { sessionId: 'sess_search jump', matches, returnTo: '/sessions?q=星火计划&tab=all' })));
  assert.equal((html.match(/class="session-match-link"/g) || []).length, 2, 'two individual locator links');
  assert.ok(html.includes('href="/sessions/sess_search%20jump?event=evt_assistant_1"') && html.includes('href="/sessions/sess_search%20jump?event=evt_user_1"'), 'links reuse the encoded session route and exact event deep link');
  assert.ok(html.includes('title="在原会话中定位这条回答" aria-label="定位到这条回答：先核对 星火计划 的预算，再确认交付日期。"'), 'assistant link names its target and excerpt');
  assert.ok(html.includes('title="在原会话中定位这条提问" aria-label="定位到这条提问：请记录 &lt;img src=x'), 'user link names its target and escapes the excerpt');
  assert.ok(html.includes('<span class="session-match-role">智能体</span>') && html.includes('<span class="session-match-role">你</span>'), 'role labels remain visible inside each link');
  assert.equal((html.match(/<mark>星火计划<\/mark>/g) || []).length, 2, 'both literal matches are highlighted');
  assert.equal((html.match(/class="session-match-go" aria-hidden="true"/g) || []).length, 2, 'each link carries an explicit locator cue');
  assert.ok(html.includes('role="group" aria-label="命中消息，可点击定位到原消息"'), 'snippet group is described without an extra tab stop');
  assert.ok(html.includes('共 7 条消息命中 · 显示最新 2 条 · 点击摘录定位'), 'summary explains the cap and how to open a hit');
  assert.ok(!html.includes('<img src=x') && !html.includes('onerror="window.__searchJumpXss=1">'), 'untrusted excerpt never becomes markup');
  assert.ok(!html.includes('target="_blank"'), 'locators navigate in the current app frame');
});

check('search hits handle invalid highlight bounds and omit empty result blocks', () => {
  const render = (matches: any) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(SessionSearchMatches, { sessionId: 'sess_edge', matches })));
  assert.equal(render(undefined), '');
  assert.equal(render({ total: 0, items: [] }), '');
  const html = render({ total: 1, items: [{ event_id: 'evt_safe', role: 'assistant', created_at: '2026-12-28T00:00:00.000Z', excerpt: '安全摘录', highlight_start: 99, highlight_end: 101 }] });
  assert.ok(html.includes('安全摘录') && !html.includes('<mark>'));
  assert.ok(html.includes('共 1 条消息命中 · 点击摘录定位') && !html.includes('显示最新'), 'single hit does not claim truncated results');
  assert.ok(html.includes('href="/sessions/sess_edge?event=evt_safe"'));
});

check('transcript highlights and focuses the located user question or assistant answer with separate classes', () => {
  const session = { id: 'sess_highlight', agent: { name: '测试智能体' }, _ui: {} } as any;
  const events = [
    { id: 'evt_user_1', seq: 1, created_at: '2026-12-28T00:00:00.000Z', type: 'user.message', content: [{ type: 'text', text: '请核对预算。' }] },
    { id: 'evt_agent_1', seq: 2, created_at: '2026-12-28T00:00:01.000Z', type: 'agent.message', content: [{ type: 'text', text: '预算为 120 万。' }] },
  ] as any[];
  const render = (locatedEventId?: string) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(ChatTimeline, { session, events, streamEntries: [], toolResults: {}, busy: false, cannotSend: false, sending: false, hasMore: false, loadingOlder: false, typing: false, onLoadOlder: () => {}, onSuggestion: () => {}, scrollRef: { current: null }, onScroll: () => {}, detached: false, unseenMessages: 0, onReturnToLatest: () => {}, locatedEventId })));
  const question = render('evt_user_1');
  assert.ok(question.includes('class="chat-msg chat-msg-user chat-question-located"') && question.includes('data-event-id="evt_user_1" tabindex="-1"'), 'canonical user root becomes focusable and highlighted');
  assert.ok(!question.includes('chat-answer-located'), 'answer highlight is not reused for questions');
  const answer = render('evt_agent_1');
  assert.ok(answer.includes('class="chat-msg chat-msg-agent chat-answer-located"') && answer.includes('data-event-id="evt_agent_1" tabindex="-1"'), 'canonical agent root keeps its existing answer highlight');
  assert.ok(!answer.includes('chat-question-located'), 'question highlight is not reused for answers');
  const none = render(undefined);
  assert.ok(!none.includes('chat-question-located') && !none.includes('chat-answer-located'), 'no highlight without a located id');
});

check('search list uses a stretched cover link so locator anchors are never nested and the card remains clickable', () => {
  const root = new URL('../web/src/', import.meta.url);
  const sessions = fs.readFileSync(new URL('pages/Sessions.tsx', root), 'utf8');
  const component = fs.readFileSync(new URL('features/session/SessionSearchMatches.tsx', root), 'utf8');
  assert.ok(sessions.includes('<article className={cx(\'session-row-card card\', s.archived_at && \'is-archived\')} key={s.id}>'), 'card is an article container, not a wrapping link');
  assert.ok(sessions.includes('<Link className="session-row-cover" to={\'/sessions/\' + encodeURIComponent(s.id)} state={{ fromSessions: returnContextRef.current }} aria-label={\'打开会话：\' + (s.title || \'未命名会话\')}'), 'cover link opens the session at the latest position');
  assert.ok(sessions.includes('<SessionSearchMatches sessionId={s.id} matches={s.matches} returnTo={returnContextRef.current} />'), 'snippets receive the owning session and search return context');
  assert.ok(sessions.includes('</article>') && !sessions.includes("className={cx('session-row-card card', s.archived_at && 'is-archived')} key={s.id}>\n              <div className=\"session-row-identity\">"), 'no link wrapper remains around the row');
  assert.ok(component.includes('state={returnTo ? { fromSessions: returnTo } : undefined}'), 'locator links preserve the search return context');
  assert.ok(component.includes('answerJumpHref(sessionId, item.event_id)'), 'locator links reuse the exact event URL helper');
  assert.ok(component.includes('role="group" aria-label="命中消息，可点击定位到原消息"'), 'locator group label present');
  const css = fs.readFileSync(new URL('styles.css', root), 'utf8');
  assert.match(css, /\.session-row-card \{[^}]*position: relative;/);
  assert.match(css, /\.session-row-cover \{[^}]*position: absolute; inset: 0; z-index: 1;/);
  assert.match(css, /\.session-row-cover:focus-visible \{[^}]*outline: 2px solid #2d6c4e;/);
  assert.match(css, /\.session-match-link \{[^}]*position: relative; z-index: 2;[^}]*min-height: 30px;/);
  assert.match(css, /\.session-match-link:hover \{[^}]*background: #f0f5ee;/);
  assert.match(css, /\.session-match-link:focus-visible \{[^}]*outline: 2px solid #2d6c4e;/);
  assert.match(css, /\.session-match-text \{[^}]*flex: 1 1 0%;[^}]*line-clamp: 2;/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.session-match-link \{[^}]*min-height: 44px;/);
  const detail = fs.readFileSync(new URL('pages/SessionDetail.tsx', root), 'utf8');
  assert.ok(detail.includes("(c.answerJump.state.status !== 'idle' ? ' has-answer-jump' : '')"), 'active jump status marks the session card for mobile layout');
  assert.match(css, /@media \(max-width: 920px\) \{\s*\.session-main\.has-answer-jump \{ height: auto; max-height: none; \}\s*\.session-main\.has-answer-jump \.chat-scroll \{ flex: 0 0 clamp\(300px, 44dvh, 420px\); min-height: 300px; \}/, 'narrow screens reserve a readable transcript window while locating');
});

console.log('Search jump: ' + passed + ' checks passed.');
