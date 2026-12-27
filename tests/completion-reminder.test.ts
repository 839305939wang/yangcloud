// Completion reminder preference, title text, SSR controls and wiring (pure/SSR; no browser or provider).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { COMPLETION_REMINDER_STORAGE_KEY, completionReminderDetail, completionReminderTitle, parseCompletionReminder, readCompletionReminder, wasCancelledTurn, writeCompletionReminder } from '../web/src/features/session/completionReminder.ts';
import CompletionReminderNotice from '../web/src/features/session/CompletionReminderNotice.tsx';
import SessionChatToolbar from '../web/src/features/session/SessionChatToolbar.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }

check('only an explicit on value enables the local preference and unavailable storage never breaks it', () => {
  assert.equal(COMPLETION_REMINDER_STORAGE_KEY, 'yangcloud.completion-reminder.v1');
  assert.equal(parseCompletionReminder('on'), true);
  for (const raw of [null, '', 'ON', 'on ', 'off', 'true', '1', 'yes']) assert.equal(parseCompletionReminder(raw), false);
  assert.equal(readCompletionReminder(), false);
  const prior = (globalThis as any).window;
  try {
    const values = new Map<string, string>();
    (globalThis as any).window = { localStorage: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } } };
    writeCompletionReminder(true);
    assert.equal(values.get(COMPLETION_REMINDER_STORAGE_KEY), 'on');
    assert.equal(readCompletionReminder(), true);
    writeCompletionReminder(false);
    assert.equal(values.get(COMPLETION_REMINDER_STORAGE_KEY), 'off');
    assert.equal(readCompletionReminder(), false);
    (globalThis as any).window = { localStorage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } } };
    assert.equal(readCompletionReminder(), false);
    assert.doesNotThrow(() => writeCompletionReminder(true));
  } finally { if (prior === undefined) delete (globalThis as any).window; else (globalThis as any).window = prior; }
});

check('title stays ordinary by default and only prefixes active or just-ended watched turns when enabled', () => {
  const title = '发布检查';
  assert.equal(completionReminderTitle(title, { enabled: false, busy: true, finished: false }), '发布检查 · YangCloud');
  assert.equal(completionReminderTitle(title, { enabled: false, busy: false, finished: true }), '发布检查 · YangCloud');
  assert.equal(completionReminderTitle(title, { enabled: true, busy: true, finished: false }), '进行中 · 发布检查 · YangCloud');
  assert.equal(completionReminderTitle(title, { enabled: true, busy: false, finished: true }), '已结束 · 发布检查 · YangCloud');
  assert.equal(completionReminderTitle(title, { enabled: true, busy: false, finished: false }), '发布检查 · YangCloud');
  assert.equal(completionReminderTitle(title, { enabled: true, busy: true, finished: true }), '进行中 · 发布检查 · YangCloud');
  assert.equal(completionReminderTitle('', { enabled: true, busy: false, finished: true }), '已结束 · 会话 · YangCloud');
});

check('honest stop wording covers normal and exceptional ends and recognizes manual cancellation', () => {
  assert.equal(wasCancelledTurn({ type: 'cancelled' }), true);
  assert.equal(wasCancelledTurn('cancelled'), true);
  assert.equal(wasCancelledTurn({ type: 'end_turn' }), false);
  assert.equal(wasCancelledTurn(null), false);
  assert.equal(completionReminderDetail({ type: 'end_turn' }), '任务完成，可以回来查看本轮结果。');
  assert.equal(completionReminderDetail({ type: 'error' }), '执行出错，可以回来查看本轮结果。');
  assert.equal(completionReminderDetail({ type: 'max_turns' }), '模型调用步数已达上限，可以回来查看本轮结果。');
  assert.equal(completionReminderDetail(undefined), '可以回来查看本轮结果了。');
});

check('toolbar adds an independent native pressed toggle with local-only disclosure and an unavailable state', () => {
  const base = { busy: false, status: 'idle', hasMore: false, events: [] };
  const off = renderToStaticMarkup(React.createElement(SessionChatToolbar, { ...base, completionReminder: false, onToggleCompletionReminder: () => {} }));
  const on = renderToStaticMarkup(React.createElement(SessionChatToolbar, { ...base, completionReminder: true, onToggleCompletionReminder: () => {} }));
  assert.ok(off.includes('class="outline-open completion-reminder-toggle" aria-pressed="false"'));
  assert.ok(on.includes('class="outline-open completion-reminder-toggle" aria-pressed="true"'));
  assert.ok(off.includes('本轮结束提醒，未开启；点击开启，在标签页标题显示进行中与已结束，并在本轮结束时提醒'));
  assert.ok(on.includes('本轮结束提醒，已开启；点击关闭标签页标题提示和本轮结束提醒'));
  assert.ok(off.includes('不会发送系统通知，也不会发送消息或调用模型。'));
  assert.ok(on.includes('只影响此浏览器，不会发送系统通知、消息或调用模型。'));
  assert.ok(off.includes('<span>结束提醒</span>') && on.includes('<span>结束提醒</span>'));
  const unavailable = renderToStaticMarkup(React.createElement(SessionChatToolbar, base));
  assert.ok(unavailable.includes('class="outline-open completion-reminder-toggle" aria-pressed="false" disabled=""'));
  assert.ok(on.includes('large-reading-toggle') && on.includes('conversation-only-toggle'), 'existing independent toolbar controls remain present');
});

check('notice keeps a live region mounted, appears only when requested and exposes native review and dismiss actions', () => {
  const hidden = renderToStaticMarkup(React.createElement(CompletionReminderNotice, { visible: false, stopReason: undefined, onView: () => {}, onDismiss: () => {} }));
  assert.ok(hidden.includes('role="status" aria-live="polite" aria-atomic="true"'));
  assert.ok(!hidden.includes('data-completion-reminder') && !hidden.includes('本轮已结束'));
  const shown = renderToStaticMarkup(React.createElement(CompletionReminderNotice, { visible: true, stopReason: { type: 'end_turn' }, onView: () => {}, onDismiss: () => {} }));
  assert.ok(shown.includes('role="status" aria-live="polite" aria-atomic="true">本轮已结束。任务完成，可以回来查看本轮结果。</div>'));
  assert.ok(shown.includes('data-completion-reminder="finished"') && shown.includes('aria-label="本轮结束提醒"'));
  assert.ok(shown.includes('>查看本轮结果</button>') && shown.includes('>关闭提醒</button>'));
  assert.ok(shown.includes('任务完成，可以回来查看本轮结果。'));
});

check('only deliberate observed finishes arm the reminder and the controls have scoped mobile touch styles', () => {
  const hook = fs.readFileSync(new URL('../web/src/features/session/useCompletionReminder.ts', import.meta.url), 'utf8');
  const controller = fs.readFileSync(new URL('../web/src/features/session/useSessionController.ts', import.meta.url), 'utf8');
  const detail = fs.readFileSync(new URL('../web/src/pages/SessionDetail.tsx', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.ok(hook.includes('if (!enabled) { armedRef.current = false; setFinished(false); return; }'));
  assert.ok(hook.includes('if (busy) { armedRef.current = true; setFinished(false); return; }'));
  assert.ok(hook.includes("if (status === 'idle' && armedRef.current)"));
  assert.ok(hook.includes('if (!wasCancelledTurn(stopReason)) setFinished(true);'));
  assert.ok(hook.includes('document.title = title ? completionReminderTitle') && !hook.includes('new Notification'));
  assert.ok(!controller.includes('document.title =') && controller.includes('useCompletionReminder({ sessionId: id'));
  assert.ok(controller.includes('completionReminder.dismissCompletionReminder();') && controller.includes('scrollRef.current?.focus({ preventScroll: true });'));
  assert.ok(detail.includes('<CompletionReminderNotice visible={c.completionReminderFinished} stopReason={session.stop_reason} onView={c.viewCompletionResult} onDismiss={c.dismissCompletionReminder} />'));
  assert.ok(detail.includes('completionReminder={c.completionReminderEnabled} onToggleCompletionReminder={c.toggleCompletionReminder}'), 'toolbar must receive the enabled state and toggle handler wired by the controller');
  const noticeAt = detail.indexOf('<CompletionReminderNotice visible={c.completionReminderFinished}');
  const layoutAt = detail.indexOf('<div className="session-layout">');
  const mainAt = detail.indexOf('<section className={\'session-main card\' +');
  assert.ok(noticeAt > 0 && layoutAt > noticeAt && mainAt > layoutAt, 'completion notice must be outside and before the transcript grid/main so showing it never steals chat height');
  assert.equal(detail.split('<CompletionReminderNotice ').length - 1, 1, 'only one completion notice is rendered');
  const marker = '/* v4.74.0';
  const block = css.slice(css.lastIndexOf(marker));
  assert.ok(block.length > 100 && block.includes('.completion-reminder-toggle[aria-pressed="true"]') && block.includes('.completion-reminder-view:focus-visible, .completion-reminder-dismiss:focus-visible'));
  assert.ok(block.includes('flex-wrap: wrap') && block.includes('min-height: 44px') && block.includes('.completion-reminder-copy'));
  assert.ok(block.includes('position: sticky; top: 67px; z-index: 30'), 'desktop notice remains fully visible below the sticky topbar even when the page was scrolled');
  assert.ok(block.includes('@media (min-width: 921px) { .session-page > .completion-reminder { width: calc(100% - 292px);') && block.includes('top: 61px;'), 'notice aligns with the chat column and clears the shorter mobile topbar');
  for (const file of [hook, controller, detail]) assert.ok(!file.includes("notifications.requestPermission"), 'no system-notification permission is requested');
});

console.log('Completion reminder: ' + passed + ' checks passed.');
