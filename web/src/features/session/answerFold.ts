import { outlineSnippet } from './conversationOutline';

// Bounded presentation helpers for folding one already-loaded, readable assistant answer.
// Collapse state belongs to the mounted transcript view; it is never persisted or sent to the server.
export const ANSWER_FOLD_MIN_CHARS = 600;
export const ANSWER_FOLD_PREVIEW_CHARS = 180;

/** Count Unicode code points, so an emoji or other astral character counts as one character. */
export function answerCharacterCount(value: unknown): number {
  return Array.from(typeof value === 'string' ? value : '').length;
}

/** Only long, readable answers get a folding control; short answers stay clutter-free. */
export function canFoldAnswer(value: unknown): boolean {
  return typeof value === 'string' && answerCharacterCount(value) >= ANSWER_FOLD_MIN_CHARS;
}

/** A concise plain-text preview, not the full answer. The canonical text stays unchanged and returns on expand. */
export function answerFoldPreview(value: unknown, max = ANSWER_FOLD_PREVIEW_CHARS): string {
  const raw = typeof value === 'string' ? value : '';
  const limit = Math.max(1, Math.floor(Number.isFinite(max) ? max : ANSWER_FOLD_PREVIEW_CHARS));
  const readable = outlineSnippet(raw, limit);
  if (readable) return readable;
  const fallback = Array.from(raw.replace(/\s+/g, ' ').trim());
  if (fallback.length <= limit) return fallback.join('');
  return fallback.slice(0, Math.max(1, limit - 1)).join('').replace(/\s+$/, '') + '…';
}
