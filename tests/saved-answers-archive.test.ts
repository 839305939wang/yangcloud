// Whole-results saved-answer archive: deterministic naming, exact raw answers and bounded read-only wiring.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderSavedAnswersArchive, savedAnswersArchiveFilename, SAVED_ANSWERS_ARCHIVE_FORMAT, SAVED_ANSWERS_ARCHIVE_MAX } from '../web/src/features/session/savedAnswersArchive.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ok ' + name); } catch (error) { console.error('  FAIL ' + name); throw error; } }
const a = { bookmarkId: 'abm_aaaaaaaaaaaaaaaa', sessionId: 'sess_archive_a', eventId: 'evt_archive_a', sessionTitle: '发布\t核对\n手册', createdAt: '2026-12-26T00:01:00.000Z', answerCreatedAt: '2026-12-25T23:59:00.000Z', note: '第一行\r\n\r\n第二行', answerText: '## 原回答\r\n\r\n第一行\r\n尾巴无换行' };
const b = { bookmarkId: 'abm_bbbbbbbbbbbbbbbb', sessionId: 'sess_archive_b', eventId: 'evt_archive_b', sessionTitle: '第二份', createdAt: '2026-12-26T00:02:00.000Z', answerCreatedAt: '2026-12-25T23:58:00.000Z', note: ' ', answerText: '没有备注的短回答。' };

check('archive filename is a UTC Markdown name without titles or client paths', () => {
  assert.equal(savedAnswersArchiveFilename('2026-12-26T00:12:02.123Z'), 'yangcloud-saved-answers-20261226-001202Z.md');
  assert.match(savedAnswersArchiveFilename('not-a-date'), /^yangcloud-saved-answers-\d{8}-\d{6}Z\.md$/);
});

check('archive preserves each raw answer exactly and quotes notes outside the raw body', () => {
  const output = renderSavedAnswersArchive([a], { exportedAt: '2026-12-26T00:15:00.000Z', origin: 'https://cloud.example' });
  assert.ok(output.startsWith('<!-- ' + SAVED_ANSWERS_ARCHIVE_FORMAT + ' v1 -->'));
  assert.ok(output.includes('# 收藏回答归档'));
  assert.ok(output.includes('- 导出时间：2026-12-26T00:15:00.000Z'));
  assert.ok(output.includes('- 本次导出：1 条'));
  assert.ok(output.includes('## 1. 发布 核对 手册'));
  assert.ok(output.includes('- 定位链接：https://cloud.example/sessions/sess_archive_a?event=evt_archive_a'));
  assert.ok(output.includes('### 收藏备注\n\n> 第一行\n>\n> 第二行'));
  assert.equal(output.split(a.answerText).length - 1, 1, 'raw answer appears unchanged exactly once');
  const body = output.slice(output.indexOf(a.answerText), output.indexOf(a.answerText) + a.answerText.length);
  assert.equal(body, a.answerText);
  assert.ok(output.endsWith('\n'));
});

check('multiple matches keep server order, disclose the filter or truncation limit, and mark empty notes', () => {
  const output = renderSavedAnswersArchive([b, a], { exportedAt: '2026-12-26T00:15:00.000Z', query: '  发布  核对 ', totalMatching: 150, truncated: true, searchScanned: 5000, searchLimit: 5000 } as any);
  assert.ok(output.includes('筛选范围：收藏中含字面关键词“发布 核对”的匹配结果'));
  assert.ok(output.includes('本次导出：2 条（符合条件共 150 条）'));
  assert.ok(output.includes('最多导出前 100 条'));
  assert.ok(output.includes('检索范围：收藏搜索本次扫描最近 5000 条（上限 5000 条）'));
  assert.ok(output.indexOf('## 1. 第二份') < output.indexOf('## 2. 发布 核对 手册'), 'page order is stable newest-first');
  assert.ok(output.includes('### 收藏备注\n\n> （这条收藏没有备注）'));
  assert.ok(output.includes('### 回答原文\n\n没有备注的短回答。'));
});

check('an empty archive is explicit and the entry module never emits HTML or mutates input', () => {
  const empty = renderSavedAnswersArchive([], { exportedAt: '2026-12-26T00:15:00.000Z' });
  assert.ok(empty.includes('本次导出：0 条') && empty.includes('（本次没有可导出的收藏回答。）'));
  const before = JSON.stringify(a); renderSavedAnswersArchive([a]); assert.equal(JSON.stringify(a), before);
  assert.ok(!renderSavedAnswersArchive([a]).includes('<script'));
});

(() => {
  const root = new URL('../', import.meta.url);
  const page = fs.readFileSync(new URL('web/src/pages/AnswerBookmarks.tsx', root), 'utf8');
  const css = fs.readFileSync(new URL('web/src/styles.css', root), 'utf8');
  check('library action reads all pages up to the hard cap, loads full details and downloads one Markdown Blob', () => {
    assert.ok(page.includes('导出当前结果') && page.includes("onClick={() => void exportCurrent()}"));
    assert.ok(page.includes('matched.length < SAVED_ANSWERS_ARCHIVE_MAX'));
    assert.ok(page.includes("page_size: String(SAVED_ANSWERS_ARCHIVE_PAGE_SIZE)"));
    assert.ok(page.includes("params.set('q', activeQuery)"));
    assert.ok(page.includes("consoleApi<BookmarkDetail>('/answer-bookmarks/' + encodeURIComponent(item.id))"));
    assert.ok(page.includes('answerText: detail.answer_text'));
    assert.ok(page.includes("new Blob([content], { type: 'text/markdown;charset=utf-8' })"));
    assert.ok(page.includes('anchor.download = filename') && page.includes('URL.revokeObjectURL(url), 1000'));
    assert.ok(page.includes("setActionError('导出收藏未完成：' + errorMessage(e)"));
    assert.ok(page.includes('{exporting ? \'正在整理收藏…\' : \'导出当前结果\'}'));
    assert.ok(page.includes('最多包含前 100 条'));
    assert.ok(page.includes('const searchSettling = search.trim() !== query;'));
    assert.ok(page.includes('disabled={updating || searchSettling || !paged.response || paged.data.length === 0}'));
    const body = page.slice(page.indexOf('async function exportCurrent'), page.indexOf('  return (', page.indexOf('async function exportCurrent')));
    for (const forbidden of ["method: 'POST'", "method: 'PUT'", "method: 'PATCH'", "method: 'DELETE'"]) assert.ok(!body.includes(forbidden), forbidden);
  });
  check('an export success notice is scoped to its result set and clears when the search or pagination changes', () => {
    assert.ok(page.includes('const noticeFromExportRef = useRef(false);'));
    assert.equal(page.split('noticeFromExportRef.current = true;').length - 1, 1, 'only a completed export marks its notice as export-derived');
    assert.ok(page.includes('function clearExportNotice() { if (noticeFromExportRef.current) { noticeFromExportRef.current = false; setNotice(\'\'); } }'));
    assert.ok(page.includes('function changeSearch(value: string) { clearExportNotice(); setSearch(value); paged.setPage(1); }'));
    assert.ok(page.includes('function clearSearch() { clearExportNotice(); setSearch(\'\'); paged.setPage(1); searchRef.current?.focus(); }'));
    assert.ok(page.includes('}, [query, paged.page, paged.pageSize]);'));
    assert.ok(page.includes('function refresh() { noticeFromExportRef.current = false; setNotice(\'\');'));
  });
  check('export control is keyboard focusable through the shared Button and reaches 44px on mobile', () => {
    assert.ok(page.includes('className="saved-answers-export"'));
    const tail = css.slice(css.lastIndexOf('/* v4.77.0'));
    assert.match(tail, /\.saved-answers-export \{[^}]*white-space: nowrap;/);
    assert.match(tail, /@media \(max-width: 600px\) \{[\s\S]*?\.saved-answers-export \{[^}]*min-height: 44px;/);
    assert.ok(SAVED_ANSWERS_ARCHIVE_MAX === 100);
  });
})();

console.log('Saved answers archive: ' + passed + ' checks passed.');
