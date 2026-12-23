// Standalone Markdown export of a saved canonical answer plus a note snapshot. No network or mutation.
export const SAVED_ANSWER_EXPORT_FORMAT = 'yangcloud.saved-answer';
export const SAVED_ANSWER_EXPORT_VERSION = 1;
export const SAVED_ANSWER_FILENAME_MAX_CHARS = 60;

export type SavedAnswerExportInput = {
  bookmarkId: string; sessionId: string; eventId: string; sessionTitle: string;
  createdAt: string; answerCreatedAt: string; note: string; answerText: string;
};

const LF = String.fromCharCode(10);
const CR = String.fromCharCode(13);
const INVALID_FILENAME_CODES = new Set([60, 62, 58, 34, 47, 92, 124, 63, 42]);

function oneLine(value: string): string {
  let out = '';
  for (const ch of String(value || '')) out += ch === ' ' || ch.trim() === '' ? ' ' : ch;
  return out.replace(/ +/g, ' ').trim();
}

/** A readable title slug, with separators and traversal punctuation removed, then a bookmark token for uniqueness. */
export function savedAnswerExportFilename(bookmarkId: string, sessionTitle: string): string {
  let safe = '';
  for (const ch of String(sessionTitle || '').normalize('NFC')) {
    const code = ch.codePointAt(0) || 0;
    if (code < 32 || code === 127 || INVALID_FILENAME_CODES.has(code)) safe += '-';
    else safe += ch === ' ' || ch.trim() === '' ? ' ' : ch;
  }
  safe = safe.replace(/-+/g, '-').replace(/ +/g, ' ').replace(/ ?- ?/g, '-').replace(/-+/g, '-').replace(/^[ .-]+|[ .-]+$/g, '');
  safe = Array.from(safe).slice(0, SAVED_ANSWER_FILENAME_MAX_CHARS).join('').replace(/[ .-]+$/g, '') || 'untitled';
  const token = String(bookmarkId || '').replace(/[^A-Za-z0-9]/g, '').slice(-8) || 'answer';
  return 'yangcloud-saved-answer-' + safe + '-' + token + '.md';
}

function quoteNote(note: string): string[] {
  const lines = note.replaceAll(CR + LF, LF).replaceAll(CR, LF).trim().split(LF);
  return lines.map(line => line ? '> ' + line : '>');
}

/** Include provenance and the current shared-note snapshot; leave the answer substring exactly as stored. */
export function renderSavedAnswerExport(input: SavedAnswerExportInput, exportedAt = new Date().toISOString()): string {
  const title = oneLine(input.sessionTitle) || '未命名会话';
  const note = String(input.note || '').replaceAll(CR + LF, LF).replaceAll(CR, LF).trim();
  const answer = String(input.answerText ?? '');
  const parts: string[] = [
    '<!-- ' + SAVED_ANSWER_EXPORT_FORMAT + ' v' + SAVED_ANSWER_EXPORT_VERSION + ' -->',
    '# 收藏回答', '',
    '> 从 YangCloud 工作区导出。收藏备注是导出时的快照；回答原文逐字保留，未作改写。', '',
    '- 原会话：' + title,
    '- 收藏记录：' + input.bookmarkId,
    '- 原会话 ID：' + input.sessionId,
    '- 原回答事件：' + input.eventId,
    '- 收藏时间：' + input.createdAt,
    '- 回答时间：' + input.answerCreatedAt,
    '- 导出时间：' + exportedAt,
    '', '## 收藏备注', '',
  ];
  if (note) parts.push(...quoteNote(note));
  else parts.push('（这条收藏没有备注）');
  parts.push('', '---', '', '## 回答原文', '', '');
  return parts.join(LF) + answer + (answer.endsWith(LF) ? '' : LF);
}
