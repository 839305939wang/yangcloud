// Selected readable answer text becomes an excerpt for the local draft only.
// No request, model call, image, or attachment is carried by this module.
import { MAX_SESSION_DRAFT_CHARS } from './session-draft';

export const ANSWER_QUOTE_MAX_CHARS = 2000;
export { MAX_SESSION_DRAFT_CHARS };

export type AnswerQuoteExcerpt = { text: string; characters: number; truncated: boolean };
export type AnswerQuoteTarget = { answerId: string; text: string };

/** Normalize the selected reading text without changing its wording. Counts are Unicode code points. */
export function excerptForQuote(value: string): AnswerQuoteExcerpt | null {
  if (typeof value !== 'string') return null;
  const lines = value.replace(/\r\n?/g, '\n').split('\n').map(line => line.replace(/[ \t\f\v\u00a0]+/g, ' ').trim());
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  const normalized = lines.join('\n').replace(/\n{3,}/g, '\n\n');
  if (!normalized) return null;
  const characters = Array.from(normalized);
  if (characters.length <= ANSWER_QUOTE_MAX_CHARS) return { text: normalized, characters: characters.length, truncated: false };
  const kept = characters.slice(0, ANSWER_QUOTE_MAX_CHARS - 1).join('').trimEnd();
  return { text: kept + '…', characters: characters.length, truncated: true };
}

/** Append below the existing local draft. Never replace text or attachments. */
export function appendQuoteToDraft(draft: string, quote: string): string {
  if (!quote) return draft;
  if (!draft) return quote;
  const separator = draft.endsWith('\n\n') ? '' : draft.endsWith('\n') ? '\n' : '\n\n';
  return draft + separator + quote;
}

/** A plain visible preview for assistive labels; the composer receives the full excerpt separately. */
export function quotePreview(text: string, max = 96): string {
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, Math.max(1, max - 1)).join('') + '…' : text;
}