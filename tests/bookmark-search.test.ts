// Saved-answer literal search: normalization, fields/excerpts, bounded scan and search controls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { BOOKMARK_SEARCH_EXCERPT_CHARS, BOOKMARK_SEARCH_SCAN_LIMIT, bookmarkSearchExcerpt, bookmarkSearchMatch, boundedBookmarkScan } from '../server/src/bookmark-search.ts';
import AnswerBookmarksPage from '../web/src/pages/AnswerBookmarks.tsx';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ok ' + name); } catch (error) { console.error('  FAIL ' + name); throw error; } }

check('literal search folds NFKC, case and whitespace and reports every matching field', () => {
  const all = { session_title: '发布检查清单', note: '参考：发布检查清单', answer_text: '结论：发布检查清单完成。' };
  assert.deepEqual(bookmarkSearchMatch('发布检查清单', all)?.fields, ['title', 'note', 'answer']);
  assert.deepEqual(bookmarkSearchMatch('  发布检查清单  ', all)?.fields, ['title', 'note', 'answer']);
  assert.deepEqual(bookmarkSearchMatch('发布  检查清单', { session_title: '发布  检查清单', note: '参考：发布 \n 检查清单', answer_text: '结论：发布\t检查清单完成。' })?.fields, ['title', 'note', 'answer']);
  const unicode = { session_title: 'Ｒｅｌｅａｓｅ   Checklist', note: '备注：ＦＡＳＴ  Track', answer_text: 'Answer mentions ＦＡＳＴ Track only.' };
  assert.deepEqual(bookmarkSearchMatch('ｒｅｌｅａｓｅ checklist', unicode)?.fields, ['title']);
  assert.deepEqual(bookmarkSearchMatch('fast\ttrack', unicode)?.fields, ['note', 'answer']);
  assert.deepEqual(bookmarkSearchMatch('  答案：fast track', { ...unicode, answer_text: '答案：fast track' })?.fields, ['answer']);
  assert.equal(bookmarkSearchMatch('', all), null); assert.equal(bookmarkSearchMatch(' \t\n ', all), null);
  assert.equal(bookmarkSearchMatch('不存在的关键词', all), null); assert.equal(bookmarkSearchMatch('发布检查', { session_title: 7, note: null, answer_text: {} }), null);
  // Literal substring only: no wildcard or token semantics.
  assert.equal(bookmarkSearchMatch('%', { answer_text: '100% 完成' })?.fields[0], 'answer'); assert.equal(bookmarkSearchMatch('%', { answer_text: '100 完成' }), null);
  assert.equal(bookmarkSearchMatch('.*', { answer_text: '普通文字' }), null);
});

check('answer hits deep in the complete canonical text get a bounded plain window around the literal match', () => {
  const answer = '前文。'.repeat(120) + ' Alpha SecretToken Ωmega ' + '后记。'.repeat(120);
  const hit = bookmarkSearchMatch('  secretToken   ΩMEGA ', { answer_text: answer });
  assert.deepEqual(hit?.fields, ['answer']); const excerpt = hit?.excerpt || '';
  assert.ok(excerpt.includes('alpha') && excerpt.includes('secrettoken') && excerpt.includes('ωmega'), 'centered plain lowered window includes the hit');
  assert.ok(excerpt.startsWith('…') && excerpt.endsWith('…'), 'both distant sides are marked truncated');
  assert.ok(Array.from(excerpt).length <= BOOKMARK_SEARCH_EXCERPT_CHARS + 2, 'bounded Unicode window plus ellipses');
  assert.ok(excerpt.length < answer.length && excerpt.startsWith('…') && excerpt.endsWith('…'), 'bounded clipped plain context is shorter than the complete saved answer');
  const trailingAnswer = '前文'.repeat(140) + ' Alpha Token 标记TOKEN ' + 'aftercontext '.repeat(12);
  const trailingHit = bookmarkSearchExcerpt(trailingAnswer, '标记token') || '';
  assert.ok(trailingHit.includes('标记token') && trailingHit.includes('aftercontext'), 'a deep hit retains surrounding context after the matched text');
  assert.ok(trailingHit.indexOf('aftercontext') > trailingHit.indexOf('标记token') && trailingHit.endsWith('…'), 'trailing context remains on the right, not pinned behind the query');
  assert.equal(bookmarkSearchMatch('数据库', { answer_text: '# 发布\n\n**核 对\n步骤**', session_title: '其他', note: '数据库备注' })?.excerpt, null, 'non-answer hits retain the ordinary lossy list excerpt');
  assert.equal(bookmarkSearchMatch('先**回滚', { answer_text: '**先**回滚**' })?.excerpt, null, 'markup-only query may match raw text but never fabricates a plain preview');
  assert.ok(bookmarkSearchExcerpt('short exact hit', 'hit') === 'short exact hit');
  const longQuery = '命中'.repeat(110); const longExcerpt = bookmarkSearchExcerpt('前'.repeat(200) + longQuery + '后'.repeat(200), longQuery);
  assert.ok(longExcerpt?.includes(longQuery), 'even a near-maximum query is shown completely');
});

check('bounded scan keeps exactly one fixed cap and flags older bookmarks truthfully at the boundary', () => {
  assert.equal(BOOKMARK_SEARCH_SCAN_LIMIT, 5000);
  const rows = Array.from({ length: 5001 }, (_, i) => i);
  const capped = boundedBookmarkScan(rows); assert.equal(capped.scanned.length, 5000); assert.equal(capped.scanned[0], 0); assert.equal(capped.scanned[4999], 4999); assert.equal(capped.truncated, true);
  const exact = boundedBookmarkScan(rows.slice(0, 5000)); assert.equal(exact.scanned.length, 5000); assert.equal(exact.truncated, false);
  assert.deepEqual(boundedBookmarkScan([1, 2, 3], 2), { scanned: [1, 2], truncated: true }); assert.deepEqual(boundedBookmarkScan([], 2), { scanned: [], truncated: false });
  assert.deepEqual(boundedBookmarkScan([1, 2], 0), { scanned: [1], truncated: true }, 'non-positive limits still scan one row');
});

check('library renders a labelled native search input with folding/local-only explanation and a clear action only when typed', () => {
  const html = renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/bookmarks'] }, React.createElement(AnswerBookmarksPage)));
  assert.match(html, /<label class="saved-answers-search-label" for="saved-answer-search-field">搜索收藏回答<\/label>/);
  assert.match(html, /<input id="saved-answer-search-field" type="search" maxLength="120" autoComplete="off" enterKeyHint="search" placeholder="搜索会话标题、收藏备注或回答原文…" aria-describedby="saved-answer-search-hint"/);
  assert.ok(html.includes('按字面文字查找，不区分大小写、全半角和连续空白。只检索当前工作区的收藏，不调用模型，也不改写备注或原回答。'));
  assert.ok(html.includes('id="saved-answer-search-hint"') && html.includes('搜索收藏回答'));
  assert.ok(!html.includes('saved-answers-search-clear') && !html.includes('清空搜索'), 'initial empty input does not show clear controls');
  const source = fs.readFileSync(new URL('../web/src/pages/AnswerBookmarks.tsx', import.meta.url), 'utf8');
  for (const copy of ['没有找到匹配的收藏回答', '本次只检索了最近 ', '更早的收藏没有参与匹配', '匹配{MATCH_FIELDS[field]}', '清空收藏搜索', 'aria-busy={updating || undefined}', '正在检索收藏…']) assert.ok(source.includes(copy), 'search state copy present: ' + copy);
  assert.ok(!source.includes('<select'), 'does not introduce native selects');
});

check('search styling supplies focus affordances, readable hints/badges and 44px mobile input/clear controls', () => {
  const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.saved-answers-search-field:focus-within \{[^}]*border-color: #2d6c4e;[^}]*box-shadow:/);
  assert.match(css, /\.saved-answers-search-field input \{[^}]*font-size: 14px;/);
  assert.match(css, /\.saved-answers-search-field input::placeholder \{[^}]*color: #586b5e;/);
  assert.match(css, /\.saved-answer-tag\.is-match \{[^}]*background: #e1f0e5; color: #19422e;/);
  assert.match(css, /\.saved-answers-search-scope \{[^}]*background: #fff8e6; color: #564016;/);
  assert.match(css, /@media \(max-width: 600px\) \{[\s\S]*?\.saved-answers-search-field \{[^}]*min-height: 48px;[\s\S]*?\.saved-answers-search-field input \{[^}]*min-height: 44px; font-size: 16px;[\s\S]*?\.saved-answers-search-clear \{[^}]*width: 44px; height: 44px; min-width: 44px;/);
});

console.log('Bookmark search: ' + passed + ' checks passed.');
