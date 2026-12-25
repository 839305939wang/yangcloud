// Bounded Markdown archive of saved answers. Pure formatting; the page fetches read-only details.
import { answerLinkUrl } from './answerJump';

export const SAVED_ANSWERS_ARCHIVE_FORMAT = 'yangcloud.saved-answers';
export const SAVED_ANSWERS_ARCHIVE_VERSION = 1;
export const SAVED_ANSWERS_ARCHIVE_MAX = 100;
export const SAVED_ANSWERS_ARCHIVE_PAGE_SIZE = 50;

export type SavedAnswersArchiveEntry = {
  bookmarkId: string; sessionId: string; eventId: string; sessionTitle: string;
  createdAt: string; answerCreatedAt: string; note: string; answerText: string;
};

export type SavedAnswersArchiveOptions = {
  exportedAt?: string; query?: string; totalMatching?: number; truncated?: boolean;
  searchScanned?: number; searchLimit?: number; origin?: string;
};

const LF = String.fromCharCode(10);
const CR = String.fromCharCode(13);

function oneLine(value: string): string {
  let out = '';
  for (const ch of String(value || '')) out += ch === ' ' || ch.trim() === '' ? ' ' : ch;
  return out.replace(/ +/g, ' ').trim();
}

function noteQuote(note: string): string[] {
  const normalized = String(note || '').replaceAll(CR + LF, LF).replaceAll(CR, LF).trim();
  if (!normalized) return ['> （这条收藏没有备注）'];
  return normalized.split(LF).map(line => line ? '> ' + line : '>');
}

/** UTC filename keeps downloads unique enough to sort without leaking a local path or title. */
export function savedAnswersArchiveFilename(exportedAt = new Date().toISOString()): string {
  const parsed = new Date(exportedAt);
  const safe = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const iso = safe.toISOString();
  return 'yangcloud-saved-answers-' + iso.slice(0, 10).replaceAll('-', '') + '-' + iso.slice(11, 19).replaceAll(':', '') + 'Z.md';
}

/** Every answer is inserted verbatim; metadata and shared-note snapshots stay outside it. */
export function renderSavedAnswersArchive(entries: SavedAnswersArchiveEntry[], options: SavedAnswersArchiveOptions = {}): string {
  const exportedAt = options.exportedAt || new Date().toISOString();
  const query = oneLine(options.query || '');
  const total = Math.max(entries.length, Math.floor(Number(options.totalMatching) || 0));
  const parts: string[] = [
    '<!-- ' + SAVED_ANSWERS_ARCHIVE_FORMAT + ' v' + SAVED_ANSWERS_ARCHIVE_VERSION + ' -->',
    '# 收藏回答归档', '',
    '> 从 YangCloud 工作区导出。每条回答原文逐字保留；会话标题与收藏备注是导出时的快照。', '',
    '- 导出时间：' + exportedAt,
    '- 本次导出：' + entries.length + ' 条' + (total > entries.length ? '（符合条件共 ' + total + ' 条）' : ''),
    '- 顺序：收藏时间从新到旧（与收藏目录一致）',
    '- 筛选范围：' + (query ? '收藏中含字面关键词“' + query + '”的匹配结果' : '当前工作区的全部收藏'),
  ];
  if (options.truncated) parts.push('- 上限说明：本次最多导出前 ' + SAVED_ANSWERS_ARCHIVE_MAX + ' 条；未包含的收藏仍保留在收藏目录中。');
  else if (total > entries.length) parts.push('- 范围提示：只导出了符合条件的其中 ' + entries.length + ' 条。');
  if (options.searchScanned) parts.push('- 检索范围：收藏搜索本次扫描最近 ' + options.searchScanned + ' 条' + (options.searchLimit ? '（上限 ' + options.searchLimit + ' 条）' : '') + '；更早的收藏可能未参与匹配。');
  if (!entries.length) { parts.push('', '（本次没有可导出的收藏回答。）'); return parts.join(LF) + LF; }
  for (const [index, entry] of entries.entries()) {
    const title = oneLine(entry.sessionTitle) || '未命名会话';
    const raw = String(entry.answerText ?? '');
    parts.push('', '---', '', '## ' + (index + 1) + '. ' + title, '');
    parts.push('- 定位链接：' + answerLinkUrl(options.origin, entry.sessionId, entry.eventId));
    parts.push('- 收藏记录：' + entry.bookmarkId);
    parts.push('- 原会话 ID：' + entry.sessionId);
    parts.push('- 原回答事件：' + entry.eventId);
    parts.push('- 收藏时间：' + entry.createdAt);
    parts.push('- 回答时间：' + entry.answerCreatedAt, '', '### 收藏备注', '', ...noteQuote(entry.note), '', '### 回答原文', '');
    parts.push(raw);
    if (!raw.endsWith(LF)) parts.push('');
  }
  return parts.join(LF) + (entries.length ? LF : '');
}
