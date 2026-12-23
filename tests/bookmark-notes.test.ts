// Workspace-shared bookmark notes: pure normalization, bounded counts, accessible editor markup and scoped styles.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BOOKMARK_NOTE_MAX_CHARS, normalizeBookmarkNote } from '../server/src/answer-bookmarks.ts';
import { BOOKMARK_NOTE_MAX_CHARS as UI_MAX_CHARS, bookmarkNoteLength, bookmarkNoteTooLong, normalizeBookmarkNoteDraft } from '../web/src/features/session/bookmarkNoteRules.ts';
import BookmarkNote from '../web/src/features/session/BookmarkNote.tsx';

let passed = 0;
function check(name: string, fn: () => void): void {
  try { fn(); passed++; console.log('  ok ' + name); }
  catch (error) { console.error('  FAIL ' + name); throw error; }
}
const renderNote = (note: string, bookmarkId = 'abm_note_qa') => renderToStaticMarkup(React.createElement(BookmarkNote, { bookmarkId, contextLabel: '发布核对手册，收藏于 2026/12/23 18:30', note, onSaved: () => {} }));

check('note normalization is strict about text, normalizes newlines, removes NUL and trims surrounding whitespace', () => {
  assert.equal(BOOKMARK_NOTE_MAX_CHARS, 500);
  assert.equal(UI_MAX_CHARS, BOOKMARK_NOTE_MAX_CHARS);
  assert.deepEqual(normalizeBookmarkNote(' 第一段\r\n第二段\r最后一段\u0000  '), { ok: true, note: '第一段\n第二段\n最后一段', characters: 12 });
  assert.deepEqual(normalizeBookmarkNote('  \r\n\t '), { ok: true, note: '', characters: 0 });
  for (const bad of [undefined, null, 12, true, ['文字'], { text: '文字' }]) {
    const r = normalizeBookmarkNote(bad); assert.equal(r.ok, false); if (!r.ok) assert.equal(r.code, 'invalid_bookmark_note');
  }
});

check('limit counts Unicode code points after normalization and agrees with the editor rules', () => {
  const full = '😀𠮷'.repeat(250); // 500 code points but 1000 UTF-16 units
  const accepted = normalizeBookmarkNote('  ' + full + '\r\n');
  assert.equal(accepted.ok, true); if (accepted.ok) { assert.equal(accepted.note, full); assert.equal(accepted.characters, 500); }
  const rejected = normalizeBookmarkNote(full + '!'); assert.equal(rejected.ok, false);
  if (!rejected.ok) { assert.equal(rejected.code, 'bookmark_note_too_long'); assert.ok(rejected.message.includes('500')); assert.ok(rejected.message.includes('没有变化')); }
  assert.equal(normalizeBookmarkNote('  ' + '文'.repeat(500) + '  ').ok, true);
  assert.equal(bookmarkNoteLength('  ' + full + '\r\n'), 500); assert.equal(bookmarkNoteTooLong(full), false); assert.equal(bookmarkNoteTooLong(full + '!'), true); assert.equal(bookmarkNoteLength('  \r\n\t '), 0);
  assert.equal(bookmarkNoteTooLong('\u0000' + full), false);
  for (const sample of ['plain note', '第一行\r\n第二行', ' 清洁 ', full]) {
    const server = normalizeBookmarkNote(sample); assert.equal(server.ok, true);
    assert.equal(bookmarkNoteLength(sample), server.ok ? server.characters : -1);
    assert.equal(normalizeBookmarkNoteDraft(sample), server.ok ? server.note : 'unreachable');
  }
});

check('idle editor is a named section with a native edit action, empty prompt or exact note text and empty polite status', () => {
  const blank = renderNote('');
  assert.ok(blank.includes('<section class="bookmark-note" aria-label="收藏备注：发布核对手册，收藏于 2026/12/23 18:30（条目 abm_note_qa）">'));
  const second = renderNote('', 'abm_second_answer');
  const labelOf = (html: string) => html.match(/<section[^>]*aria-label="([^"]+)"/)?.[1];
  assert.ok(labelOf(blank) && labelOf(second) && labelOf(blank) !== labelOf(second));
  assert.ok(blank.includes('还没有备注。可以记下这篇回答为什么值得回看，或下次追问的线索。'));
  assert.match(blank, /<button type="button" class="bookmark-note-edit" aria-label="为这条收藏写备注"><svg[^>]*>.*?<\/svg> 写备注<\/button>/);
  assert.ok(!blank.includes('<textarea') && !blank.includes('role="alert"'));
  assert.match(blank, /<div class="bookmark-note-feedback" role="status" aria-live="polite"><\/div><\/section>/);
  const filled = renderNote('先检查回滚步骤 <script>alert(1)</script>\n再继续灰度。');
  assert.ok(filled.includes('先检查回滚步骤 &lt;script&gt;alert(1)&lt;/script&gt;\n再继续灰度。'));
  assert.ok(!filled.includes('<script>alert(1)</script>'));
  assert.ok(filled.includes('class="bookmark-note-text"'));
  assert.ok(filled.includes('工作区共享，可随时修改；回答原文保持不变。'));
  assert.match(filled, /aria-label="编辑收藏备注"/); assert.ok(filled.includes('编辑备注'));
  assert.ok(!filled.includes('还没有备注。'));
});

check('note styling keeps a readable warm-paper block, visible wrapping, focus rings and touch-sized controls', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.saved-answer-main \.bookmark-note \{[^}]*border: 1px solid #e1d8be;[^}]*background: #fcf9f0;/);
  assert.match(css, /\.saved-answer-card > \.bookmark-note \{[^}]*padding: 14px 24px;[^}]*background: #fdfaf2;/);
  assert.match(css, /\.bookmark-note-text \{[^}]*white-space: pre-wrap; overflow-wrap: anywhere;/);
  assert.match(css, /\.bookmark-note-input:focus-visible \{[^}]*outline: 2px solid #2d6c4e;/);
  assert.match(css, /\.bookmark-note-count\.is-over \{[^}]*color: #9b2c1f;/);
  assert.match(css, /\.bookmark-note-error \{[^}]*background: #fff4f1;[^}]*overflow-wrap: anywhere;/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.bookmark-note-edit \{[^}]*min-height: 44px; min-width: 44px;[^}]*\}[\s\S]*?\.bookmark-note-actions \.btn \{ min-height: 44px; \}[\s\S]*?\.bookmark-note-input \{[^}]*font-size: 16px;/);
});

console.log('Bookmark notes: ' + passed + ' checks passed.');
