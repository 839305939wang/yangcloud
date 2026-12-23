// Saved-answer Markdown export: deterministic safe naming, provenance, exact raw answer bytes, and no write path.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderSavedAnswerExport, savedAnswerExportFilename, SAVED_ANSWER_EXPORT_FORMAT, SAVED_ANSWER_FILENAME_MAX_CHARS } from '../web/src/features/session/savedAnswerExport.ts';

let passed = 0;
function check(name: string, fn: () => void): void { try { fn(); passed++; console.log('  ok ' + name); } catch (error) { console.error('  FAIL ' + name); throw error; } }
const base = { bookmarkId: 'abm_1234567890abcdef', sessionId: 'sess_contract', eventId: 'evt_answer_1', sessionTitle: '发布核对', createdAt: '2026-12-23T10:00:00.000Z', answerCreatedAt: '2026-12-23T09:58:00.000Z', note: '', answerText: '原始回答正文' };

check('filename strips path and control punctuation, bounds Unicode length, and keeps a short bookmark token', () => {
  const name = savedAnswerExportFilename(base.bookmarkId, '  ../发布/核对:*? <>|"目录\n第一章  ');
  assert.match(name, /^yangcloud-saved-answer-/); assert.ok(name.endsWith('-90abcdef.md')); assert.ok(name.includes('发布-核对-目录-第一章'));
  for (const bad of ['/', '\\', ':', '*', '?', '<', '>', '|', '"', '\n', '\r']) assert.ok(!name.includes(bad), bad);
  assert.ok(!name.includes('..'));
  const long = savedAnswerExportFilename('abm_abcdef12', '长'.repeat(100));
  const slug = long.slice('yangcloud-saved-answer-'.length, -('-abcdef12.md'.length));
  assert.equal(Array.from(slug).length, SAVED_ANSWER_FILENAME_MAX_CHARS); assert.ok(long.length < 140);
  assert.equal(savedAnswerExportFilename('', '...'), 'yangcloud-saved-answer-untitled-answer.md');
  assert.equal(savedAnswerExportFilename('abm_!@#', '未命名/会话'), 'yangcloud-saved-answer-未命名-会话-abm.md');
});

check('export includes provenance and note snapshot while preserving the canonical answer exactly at the end', () => {
  const answer = '## 原回答\r\n\r\n第一行，尾巴无换行';
  const input = { ...base, sessionTitle: '发布\t核对\n手册', note: '第一行\r\n\r\n第二行', answerText: answer };
  const output = renderSavedAnswerExport(input, '2026-12-23T12:00:00.000Z');
  assert.ok(output.startsWith('<!-- ' + SAVED_ANSWER_EXPORT_FORMAT + ' v1 -->'));
  assert.ok(output.includes('# 收藏回答'));
  assert.ok(output.includes('- 原会话：发布 核对 手册'));
  for (const expected of ['- 收藏记录：abm_1234567890abcdef', '- 原会话 ID：sess_contract', '- 原回答事件：evt_answer_1', '- 收藏时间：2026-12-23T10:00:00.000Z', '- 回答时间：2026-12-23T09:58:00.000Z', '- 导出时间：2026-12-23T12:00:00.000Z']) assert.ok(output.includes(expected), expected);
  assert.ok(output.includes('## 收藏备注\n\n> 第一行\n>\n> 第二行'));
  assert.ok(output.includes('回答原文逐字保留，未作改写'));
  assert.ok(output.endsWith('## 回答原文\n\n' + answer + '\n'));
  assert.ok(output.includes('\r\n'), 'the raw answer keeps its original line endings');
  assert.equal(output.split(answer).length - 1, 1, 'answer appears only once as an unchanged block');
  assert.ok(!output.includes('这条收藏没有备注'));
});

check('empty notes are explicit, input is not mutated, and the Blob holds the exact UTF-8 bytes', () => {
  const input = { ...base, sessionTitle: '   ', note: ' \r\n ', answerText: '仅一行' };
  const frozen = JSON.stringify(input);
  const output = renderSavedAnswerExport(input, '2026-12-23T12:00:00.000Z');
  assert.equal(JSON.stringify(input), frozen); assert.ok(output.includes('- 原会话：未命名会话')); assert.ok(output.includes('## 收藏备注\n\n（这条收藏没有备注）'));
  assert.ok(output.endsWith('## 回答原文\n\n仅一行\n'));
  const blob = new Blob([output], { type: 'text/markdown;charset=utf-8' });
  assert.equal(blob.type, 'text/markdown;charset=utf-8'); assert.equal(blob.size, Buffer.byteLength(output, 'utf8'));
});

(() => {
  const page = fs.readFileSync(new URL('../web/src/pages/SavedAnswer.tsx', import.meta.url), 'utf8');
  check('saved-answer reader wires native raw/plain copy and a browser download of the generated Markdown', () => {
    assert.ok(page.includes('import AnswerPlainCopyButton') && page.includes('import { CopyButton } from'));
    assert.ok(page.includes('<CopyButton text={data.answer_text} label="复制原文" className="saved-answer-copy"'));
    assert.ok(page.includes('<AnswerPlainCopyButton text={data.answer_text} />'));
    assert.ok(page.includes('onClick={downloadMarkdown}') && page.includes('下载 Markdown'));
    assert.ok(page.includes("new Blob([content], { type: 'text/markdown;charset=utf-8' })"));
    assert.ok(page.includes('renderSavedAnswerExport({') && page.includes("answerText: data.answer_text") && page.includes("note: data.note ?? ''"));
    assert.ok(page.includes('link.href = url; link.download = filename; link.style.display = \'none\';') && page.includes('document.body.appendChild(link)'));
    assert.ok(page.includes('try { link.click(); } finally { link.remove(); }') && page.includes('URL.revokeObjectURL(url), 1000'));
    assert.ok(page.includes("role={exportNotice.tone === 'error' ? 'alert' : 'status'}") && page.includes('下载未完成：未能生成 Markdown 文件，请重试。'));
    assert.ok(page.includes('window.clearTimeout(exportNoticeTimer.current)'));
    for (const forbidden of ['consoleApi(', 'fetch(', 'POST ', 'PATCH ']) {
      const body = page.slice(page.indexOf('function downloadMarkdown'), page.indexOf('  return (', page.indexOf('function downloadMarkdown')));
      assert.ok(!body.includes(forbidden), forbidden);
    }
  });

  check('saved-answer export controls use readable focus styles and 44px touch targets on mobile', () => {
    const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
    const tail = css.slice(css.lastIndexOf('/* v4.72.0'));
    assert.match(tail, /\.saved-answer-actions \.saved-answer-copy,[\s\S]*?\.saved-answer-actions \.chat-answer-plain \{[^}]*min-height: 32px;/);
    assert.match(tail, /\.saved-answer-actions \.saved-answer-copy:focus-visible, \.saved-answer-actions \.chat-answer-plain:focus-visible \{[^}]*outline: 2px solid #2d6c4e;/);
    assert.match(tail, /\.saved-answer-export-status\.is-error \{[^}]*background: #fff4eb; color: #6a2d14;/);
    assert.match(tail, /@media \(max-width: 600px\) \{[^}]*\.saved-answer-copy, \.saved-answer-actions \.chat-answer-plain \{[^}]*min-height: 44px;/);
  });

  check('sticky topbar uses an opaque surface so scrolled content cannot reduce provider status contrast', () => {
    const css = fs.readFileSync(new URL('../web/src/styles.css', import.meta.url), 'utf8');
    const topbar = css.match(/\.topbar \{[^}]*\}/)?.[0] || '';
    assert.match(topbar, /background: #f9f8f4;/);
    assert.ok(!topbar.includes('rgba(249,248,244,.86)') && !topbar.includes('backdrop-filter'));
    assert.match(topbar, /position: sticky; top: 0;/);
    assert.match(css, /\.topbar-provider \{[^}]*color: #6a6a6a;/);
  });
})();

console.log('Saved answer export: ' + passed + ' checks passed.');
