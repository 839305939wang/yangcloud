// Saved-answer deep links: strict query parsing, honest status copy, native controls and jump wiring.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ANSWER_JUMP_AUTO_PAGES, ANSWER_JUMP_HIGHLIGHT_MS, answerJumpHref, answerJumpMessage, parseAnswerJump } from '../web/src/features/session/answerJump.ts';
import AnswerJumpNotice from '../web/src/features/session/AnswerJumpNotice.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ok ' + name); } catch (error) { console.error('  FAIL ' + name); throw error; } }

check('jump query accepts only one bounded event id and never invents a target when absent or malformed', () => {
  assert.deepEqual(parseAnswerJump('?event=evt_abc123'), { kind: 'target', eventId: 'evt_abc123' });
  assert.deepEqual(parseAnswerJump('?session=x&event=%20evt_A-9_z%20'), { kind: 'target', eventId: 'evt_A-9_z' });
  assert.deepEqual(parseAnswerJump(''), { kind: 'none' }); assert.deepEqual(parseAnswerJump('?tab=notes#frag'), { kind: 'none' }); assert.deepEqual(parseAnswerJump('?other=x%3Fevent=evt_a'), { kind: 'none' });
  for (const invalid of ['?event=', '?event=%20', '?event=bookmark_1', '?event=evt_', '?event=evt_a%20b', '?event=evt_a/b', '?event=' + 'e'.repeat(129), '?event=evt_a&event=evt_b']) {
    assert.deepEqual(parseAnswerJump(invalid), { kind: 'invalid' }, invalid);
  }
  assert.equal(parseAnswerJump('?event=evt_' + 'a'.repeat(120)).kind, 'target');
  assert.equal(parseAnswerJump('?event=evt_a+%23b').kind, 'invalid');
});

check('href preserves the session path and encodes both ids; messages disclose loading, success, absence, invalid and errors', () => {
  assert.equal(answerJumpHref('sess_a b', 'evt_x'), '/sessions/sess_a%20b?event=evt_x');
  assert.equal(answerJumpHref('sess_契约', 'evt_A-9'), '/sessions/sess_%E5%A5%91%E7%BA%A6?event=evt_A-9');
  assert.equal(answerJumpMessage({ status: 'idle' }), '');
  assert.equal(answerJumpMessage({ status: 'locating', pages: 0 }), '正在定位收藏的原回答…');
  assert.match(answerJumpMessage({ status: 'locating', pages: 2 }), /较早记录.*已查找 2 页/);
  assert.match(answerJumpMessage({ status: 'located', eventId: 'evt_x', highlight: true }), /已定位到收藏的原回答/);
  assert.match(answerJumpMessage({ status: 'missing', canContinue: false, pages: 0 }), /未能定位.*当前保留的可读记录/);
  assert.match(answerJumpMessage({ status: 'missing', canContinue: true, pages: 1 }), /已自动查找 1 页较早记录.*可以继续向更早记录查找/);
  assert.match(answerJumpMessage({ status: 'unreadable' }), /不是可读的收藏回答/);
  assert.match(answerJumpMessage({ status: 'invalid' }), /定位参数无效/);
  assert.match(answerJumpMessage({ status: 'error' }), /较早记录加载失败/);
  assert.equal(ANSWER_JUMP_AUTO_PAGES, 8); assert.equal(ANSWER_JUMP_HIGHLIGHT_MS, 3200);
});

check('inline notice is silent when idle, polite while locating and offers only valid recovery actions', () => {
  const render = (state: any) => renderToStaticMarkup(React.createElement(AnswerJumpNotice, { state, onRetry: () => {}, onContinue: () => {}, onClear: () => {} }));
  assert.equal(render({ status: 'idle' }), '');
  const locating = render({ status: 'locating', pages: 2 });
  assert.match(locating, /role="status" aria-live="polite" data-answer-jump="locating"/); assert.ok(locating.includes('answer-jump-dot') && !locating.includes('answer-jump-actions'));
  const located = render({ status: 'located', eventId: 'evt_a', highlight: true });
  assert.match(located, /class="answer-jump-banner is-located".*role="status" aria-live="polite"/); assert.ok(located.includes('<svg') && located.includes('已定位到收藏的原回答') && !located.includes('<button'));
  for (const state of [{ status: 'missing', canContinue: false, pages: 0 }, { status: 'unreadable' }, { status: 'invalid' }]) {
    const html = render(state); assert.match(html, /class="answer-jump-banner is-problem" role="alert"/); assert.ok(html.includes('清除提示')); assert.ok(!html.includes('继续查找') && !html.includes('>重试<'));
  }
  const more = render({ status: 'missing', canContinue: true, pages: 8 });
  assert.match(more, /<button type="button" class="answer-jump-action">继续查找更早记录<\/button>.*<button type="button" class="answer-jump-dismiss">清除提示<\/button>/); assert.ok(more.includes('已自动查找 8 页较早记录') && !more.includes('>重试<'));
  const error = render({ status: 'error' }); assert.match(error, /<button type="button" class="answer-jump-action">重试<\/button>/); assert.ok(!error.includes('继续查找更早记录'));
});

check('controller bounds automatic older-page loading and locates/focuses canonical agent roots without sending messages', () => {
  const root = new URL('../web/src/features/session/', import.meta.url);
  const hook = fs.readFileSync(new URL('useAnswerJump.ts', root), 'utf8');
  assert.ok(hook.includes('loadOlderRef: MutableRefObject<(quiet?: boolean) => Promise<boolean>>'));
  assert.match(hook, /run\.pages >= ANSWER_JUMP_AUTO_PAGES[\s\S]*?canContinue: true/);
  assert.match(hook, /loadOlderRef\.current\(true\)/);
  assert.match(hook, /querySelectorAll<HTMLElement>\('\.chat-msg-agent\[data-event-id\]'\)/);
  assert.match(hook, /focus\(\{ preventScroll: true \}\)/);
  assert.ok(hook.includes("if (!target.closest('[inert]')) target.focus({ preventScroll: true });"));
  // No mutation helper can be reached from this frontend-only jump.
  for (const forbidden of ['consoleApi', 'cloudApi', '/messages', '/answer-bookmarks', 'submitUserEvent']) assert.ok(!hook.includes(forbidden), forbidden);
  const controller = fs.readFileSync(new URL('useSessionController.ts', root), 'utf8');
  assert.ok(controller.includes('const loadOlder = async (quiet = false): Promise<boolean> => {')); assert.ok(controller.includes('if (!events.length || loadingOlderRef.current) return false;'));
  assert.match(controller, /if \(!quiet\) setActionError\(errorMessage\(e\)\);\s*return false;/);
  assert.match(controller, /onAwayFromLatest: \(\) => \{ stickRef\.current = false; \}/);
  const detail = fs.readFileSync(new URL('../../pages/SessionDetail.tsx', root), 'utf8');
  assert.ok(detail.includes('<AnswerJumpNotice state={c.answerJump.state} onRetry={c.answerJump.retry} onContinue={c.answerJump.continueSearch} onClear={c.answerJump.clear} />'));
  assert.ok(detail.includes("locatedEventId={c.answerJump.state.status === 'located' && c.answerJump.state.highlight ? c.answerJump.state.eventId : undefined}"));
  const timeline = fs.readFileSync(new URL('ChatTimeline.tsx', root), 'utf8');
  assert.ok(timeline.includes('located={locatedEventId === entry.event.id}'));
  const item = fs.readFileSync(new URL('ChatEventItem.tsx', root), 'utf8');
  assert.ok(item.includes("cx('chat-msg', 'chat-msg-agent', located && 'chat-answer-located')"));
  const saved = fs.readFileSync(new URL('../../pages/SavedAnswer.tsx', root), 'utf8');
  assert.ok(saved.includes('to={answerJumpHref(data.session_id, data.event_id)}') && saved.includes('回到原回答'));
});

check('jump styles keep banners readable and recovery actions touch-sized on narrow screens; emphasis does not hide focus', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.answer-jump-banner \{[^}]*max-width: 900px;/);
  assert.match(css, /\.answer-jump-copy \{[^}]*min-width: 0; overflow-wrap: anywhere;/);
  assert.match(css, /\.answer-jump-banner\.is-problem \{[^}]*background: #fff8e8; color: #573a12;/);
  assert.match(css, /\.answer-jump-action, \.answer-jump-dismiss \{[^}]*min-height: 30px;/);
  assert.match(css, /\.answer-jump-action:focus-visible, \.answer-jump-dismiss:focus-visible \{[^}]*outline: 2px solid #2d6c4e;/);
  assert.match(css, /\.chat-msg\.chat-answer-located \{[^}]*background: #eaf4eb; box-shadow: 0 0 0 6px #eaf4eb;/);
  assert.match(css, /\.chat-msg\.chat-answer-located:focus \{[^}]*outline: 2px solid #245e41;/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.answer-jump-banner \{[^}]*flex-wrap: wrap;/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.answer-jump-action, \.answer-jump-dismiss \{[^}]*min-height: 44px; flex: 1;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.answer-jump-dot \{ animation: none; \} \}/);
});

console.log('Answer jump: ' + passed + ' checks passed.');
