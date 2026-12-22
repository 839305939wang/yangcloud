// Pure and SSR checks for reusing a prior question as an unsent draft; no browser, provider, or database calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { questionCharacterCount, questionReuseConflict, questionReuseExcerpt } from '../web/src/features/session/questionReuse.ts';
import { QuestionReuseContent } from '../web/src/features/session/QuestionReuseDialog.tsx';
import ChatEventItem from '../web/src/features/session/ChatEventItem.tsx';
import ChatComposer from '../web/src/features/session/ChatComposer.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name); throw e; } }
const image = (filename: string) => ({ type: 'image', source: { type: 'file', file_id: 'file_reuse' }, filename, width: 100, height: 80 });
const event = (id: string, content: unknown[]) => ({ id, type: 'user.message', content });
const writable = { id: 'sess_reuse_qa', status: 'idle', agent: { name: '编辑测试智能体' }, _ui: {} };
const renderEvent = (content: unknown[], session: Record<string, unknown> = writable, onReuseQuestion?: (question: string) => void) => renderToStaticMarkup(React.createElement(ChatEventItem, { session: session as any, ev: event('u1', content) as any, onReuseQuestion }));

check('empty drafts and identical text never need a replacement confirmation', () => {
  assert.equal(questionReuseConflict({ text: '', imageNames: [] }, '  新的问题  '), null);
  assert.equal(questionReuseConflict({ text: '保留中的草稿', imageNames: ['图.png'] }, '  \n\t '), null);
  assert.equal(questionReuseConflict({ text: '完全相同的问题', imageNames: ['图.png'] }, '完全相同的问题'), null);
});

check('a different draft or pending image is returned as a snapshot for explicit confirmation', () => {
  const images = ['桌面截图.png', '手机截图.png'];
  const conflict = questionReuseConflict({ text: '  正在修改的草稿\n第二行', imageNames: images }, '想重新编辑的问题');
  assert.deepEqual(conflict, { question: '想重新编辑的问题', currentText: '  正在修改的草稿\n第二行', imageNames: ['桌面截图.png', '手机截图.png'] });
  images.push('之后新增的图片.png');
  assert.deepEqual(conflict?.imageNames, ['桌面截图.png', '手机截图.png'], 'the displayed comparison cannot change when the live list changes');
  assert.deepEqual(questionReuseConflict({ text: '', imageNames: ['未发送.png'] }, '新的提问'), { question: '新的提问', currentText: '', imageNames: ['未发送.png'] });
  assert.deepEqual(questionReuseConflict({ text: '只有文字', imageNames: [] }, '另一条提问'), { question: '另一条提问', currentText: '只有文字', imageNames: [] });
});

check('character counts and compact previews are Unicode-safe and do not alter the original', () => {
  const original = '  😀 第一行\n\n第二行\t' + '长'.repeat(160);
  assert.equal(questionCharacterCount('😀好'), 2);
  assert.equal(questionCharacterCount(original), Array.from(original).length);
  const snippet = questionReuseExcerpt(original, 12);
  assert.equal(Array.from(snippet).length, 12);
  assert.equal(snippet, '😀 第一行 第二行 长…');
  assert.ok(original.includes('\n\n'));
  assert.equal(questionReuseExcerpt('  A\n\tB  '), 'A B');
  assert.equal(questionReuseExcerpt('   \n '), '');
  assert.equal(questionReuseExcerpt('😀'.repeat(10), 5), '😀😀😀😀…');
});

check('confirmation compares both drafts with explicit destructive and non-billing wording', () => {
  const markup = renderToStaticMarkup(React.createElement(QuestionReuseContent, { conflict: { question: '  新的提问\n包含 <重点>  ', currentText: '旧草稿 **原样**', imageNames: ['截图一.png', '截图二.png', '截图三.png', '截图四.png', '截图五.png'] } }));
  assert.ok(markup.includes('输入框里还有未发送的内容。载入这条提问会替换当前草稿，并移除 5 张尚未发送的图片。原草稿不会发送。'));
  assert.ok(markup.includes('<section class="reuse-compare-card is-current" aria-label="将被替换的当前草稿">'));
  assert.ok(markup.includes('<section class="reuse-compare-card" aria-label="将载入输入框的提问">'));
  assert.ok(markup.includes('旧草稿 **原样**') && markup.includes('新的提问 包含 &lt;重点&gt;'));
  assert.ok(markup.includes('10 个字符') && markup.includes('16 个字符'));
  assert.ok(markup.includes('<li>截图一.png</li><li>截图二.png</li><li>截图三.png</li><li>另有 2 张</li>'));
  assert.ok(!markup.includes('截图四.png'), 'only a bounded filename preview is rendered');
  assert.ok(markup.includes('只填写文字，不包含图片或其他附件'));
  assert.ok(markup.includes('只会改动输入框里的草稿，不会发送消息、启动模型调用或产生费用。已有对话记录保持不变。'));
  const clearer = renderToStaticMarkup(React.createElement(QuestionReuseContent, { conflict: { question: '新的提问', currentText: '', imageNames: ['待发图片.png', '第二张.png'] } }));
  assert.ok(clearer.includes('载入这条提问会清空当前草稿并移除 2 张尚未发送的图片。'));
  assert.ok(clearer.includes('没有文字') && clearer.includes('2 张待发送图片'));
  const whitespace = renderToStaticMarkup(React.createElement(QuestionReuseContent, { conflict: { question: '新的提问', currentText: '  \n ', imageNames: [] } }));
  assert.ok(whitespace.includes('只有空白字符'));
});

check('only writable text-only questions get an explicit action; images are never offered for text reuse', () => {
  const enabled = renderEvent([{ type: 'text', text: '  帮我检查这条提问  ' }], writable, () => {});
  assert.ok(enabled.includes('class="chat-question-reuse"'));
  assert.ok(enabled.includes('重新编辑') && enabled.includes('把这条提问载入输入框继续编辑；不会自动发送。'));
  assert.ok(enabled.includes('aria-label="复制这条提问"') && enabled.includes('>复制</span>'));
  assert.ok(enabled.includes('帮我检查这条提问'));
  const noHandler = renderEvent([{ type: 'text', text: '仅展示' }]);
  assert.ok(!noHandler.includes('chat-question-reuse') && noHandler.includes('aria-label="复制这条提问"'));
  for (const state of [{ archived_at: '2026-12-23T02:00:00Z' }, { status: 'terminated' }]) {
    const disabled = renderEvent([{ type: 'text', text: '历史提问' }], { ...writable, ...state }, () => {});
    assert.ok(!disabled.includes('chat-question-reuse') && disabled.includes('aria-label="复制这条提问"'));
  }
  const imageOnly = renderEvent([image('仅图片.png')], writable, () => {});
  assert.ok(!imageOnly.includes('chat-question-reuse') && !imageOnly.includes('复制这条提问'));
  assert.ok(imageOnly.includes('仅图片.png'));
  const mixed = renderEvent([{ type: 'text', text: '请比较这两张图' }, image('图一.png'), image('图二.png')], writable, () => {});
  assert.ok(!mixed.includes('chat-question-reuse') && !mixed.includes('重新编辑'));
  assert.ok(mixed.includes('aria-label="复制这条提问"'));
  const whitespace = renderEvent([image('图.png')], writable, () => {});
  assert.ok(!whitespace.includes('chat-question-reuse'));
  const blankText = renderEvent([{ type: 'text', text: '   \n  ' }], writable, () => {});
  assert.equal(blankText, '');
});

check('reuse success is an inline polite status in the composer, not a transient overlay', () => {
  const noop = () => {};
  const notice = '已把这条提问载入输入框，尚未发送；可以继续编辑。';
  const renderComposer = (reuseNotice?: string) => renderToStaticMarkup(React.createElement(ChatComposer, {
    session: { id: 'sess_reuse_qa', status: 'idle', response_mode: 'execute', _ui: { model_name: '测试模型' } } as any, busy: false, cannotSend: false, input: '载入的提问', setInput: noop, draftStatus: 'empty', draftRestored: false, sending: false, stopping: false, actionError: '', reuseNotice, onSend: noop, onStop: noop, pendingImages: [], uploadingImages: false, onAddImages: noop, onRemoveImage: noop, onRetryImage: noop, modeSaving: false, modeError: '', onModeChange: noop,
  }));
  const withNotice = renderComposer(notice);
  assert.ok(withNotice.includes('<div class="composer-reuse-notice" role="status" aria-live="polite"><svg'));
  assert.ok(withNotice.includes('<span>' + notice + '</span>'));
  assert.ok(withNotice.indexOf('composer-reuse-notice') < withNotice.indexOf('class="composer-box"'), 'the notice sits above the editable controls');
  assert.ok(!renderComposer().includes('composer-reuse-notice'));
});

check('reuse controls keep compact desktop targets and 44px touch targets with a visible focus ring', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.chat-question-reuse \{[^}]*min-height: 32px;[^}]*font-family: inherit; font-size: 11px; font-weight: 600;/);
  assert.match(css, /\.chat-question-reuse:focus-visible \{ outline: 2px solid #2d6c4e; outline-offset: 2px; \}/);
  assert.match(css, /\.chat-meta \.chat-question-copy, \.chat-question-reuse \{ min-height: 44px; \}/);
  assert.match(css, /\.reuse-preview \{[^}]*overflow-wrap: anywhere;/);
  assert.match(css, /\.composer-area \.composer-reuse-notice \{[^}]*background: #f0f6ef;[^}]*color: #244b35;/);
});

console.log('\nQuestion reuse: ' + passed + ' passed');
