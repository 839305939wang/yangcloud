// Bounded literal search over the saved-answer library. Answers remain canonical
// events; this module only derives a temporary search view and never writes.
import { bookmarkPlainText } from './answer-bookmarks.ts';
import { normalizeSearchText } from './session-search-text.ts';

export const BOOKMARK_SEARCH_SCAN_LIMIT = 5000;
export const BOOKMARK_SEARCH_EXCERPT_CHARS = 160;
export type BookmarkMatchField = 'title' | 'note' | 'answer';
export type BookmarkSearchCandidate = { session_title?: unknown; note?: unknown; answer_text?: unknown };
export type BookmarkSearchMatch = { fields: BookmarkMatchField[]; excerpt: string | null };

/** Keep one extra row only to detect whether older bookmarks were left unscanned. */
export function boundedBookmarkScan<T>(rows: readonly T[], limit = BOOKMARK_SEARCH_SCAN_LIMIT): { scanned: T[]; truncated: boolean } {
  const max = Math.max(1, Math.floor(limit));
  return { scanned: rows.slice(0, max), truncated: rows.length > max };
}

function text(value: unknown): string { return typeof value === 'string' ? value : ''; }

/** A short plain-text window around the hit, never the full saved answer. */
export function bookmarkSearchExcerpt(answer: string, normalizedQuery: string, max = BOOKMARK_SEARCH_EXCERPT_CHARS): string | null {
  const plain = normalizeSearchText(bookmarkPlainText(answer));
  const at = plain.indexOf(normalizedQuery);
  if (at < 0) return null;
  const chars = Array.from(plain);
  const queryChars = Array.from(normalizedQuery).length;
  max = Math.max(max, queryChars + 2);
  if (chars.length <= max) return plain;
  const before = Math.max(0, Math.floor((max - queryChars) / 2));
  const atChars = Array.from(plain.slice(0, at)).length;
  // Prefer a window centered on the hit, bounded to the text, then nudge it
  // right if needed so the complete query still fits. Never pin the hit to the
  // window's right edge while trailing context is available.
  let start = Math.max(0, Math.min(atChars - before, chars.length - max));
  const minStartForFullQuery = Math.max(0, atChars + queryChars - max);
  if (start < minStartForFullQuery) start = Math.min(chars.length - max, minStartForFullQuery);
  let end = Math.min(chars.length, start + max);
  let out = chars.slice(start, end).join('').trim();
  if (start > 0) { out = '…' + out; }
  if (end < chars.length) { out = out + '…'; }
  return out;
}

/**
 * Literal Unicode NFKC/case/whitespace-folded substring lookup over title, shared
 * note and the complete raw readable answer. An empty query is not a filter.
 */
export function bookmarkSearchMatch(query: string, candidate: BookmarkSearchCandidate): BookmarkSearchMatch | null {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return null;
  const fields: BookmarkMatchField[] = [];
  if (normalizeSearchText(text(candidate.session_title)).includes(normalizedQuery)) fields.push('title');
  if (normalizeSearchText(text(candidate.note)).includes(normalizedQuery)) fields.push('note');
  const answer = text(candidate.answer_text);
  const inAnswer = normalizeSearchText(answer).includes(normalizedQuery);
  if (inAnswer) fields.push('answer');
  if (!fields.length) return null;
  return { fields, excerpt: inAnswer ? bookmarkSearchExcerpt(answer, normalizedQuery) : null };
}
