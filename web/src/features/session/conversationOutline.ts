import type { ApiEvent } from '../../types';
import { isLeakedToolProtocol } from './finalAnswer';
import { textOf, userMessageParts } from './sessionModel';

// Presentation-only index over the loaded canonical transcript. Nothing here is persisted or sent.
export type OutlineEntry = {
  key: string;
  position: number;
  questionId: string | null;
  question: string;
  answerId: string | null;
  answer: string;
};

const MAX_PREVIEW = 168;
const FENCE_LINE = /^\s*(```|~~~)/;
const IMAGE_MARKUP = /!\[([^\]]*)\]\([^)]*\)/g;
const LINK_MARKUP = /\[([^\]]+)\]\([^)]*\)/g;
const MARKUP_SYMBOLS = /[*_`~]+/g;

/** Plain, bounded one-line preview. The full canonical answer remains in the transcript. */
export function outlineSnippet(value: unknown, max = MAX_PREVIEW): string {
  const limit = Math.max(1, Math.floor(Number.isFinite(max) ? max : MAX_PREVIEW));
  const lines = String(value ?? '').replace(/\r\n?/g, '\n').split('\n')
    .map(line => line.trim())
    .filter(line => line && !FENCE_LINE.test(line))
    .map(line => line.replace(/^#{1,6}\s+/, '').replace(/^>\s?/, '').replace(/^[-+]\s+/, ''));
  const text = lines.join(' ').replace(IMAGE_MARKUP, '$1').replace(LINK_MARKUP, '$1').replace(MARKUP_SYMBOLS, '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(text);
  if (chars.length <= limit) return text;
  return chars.slice(0, limit - 1).join('').replace(/\s+$/, '') + '…';
}

function visibleTextPreview(value: unknown): string {
  const readable = outlineSnippet(value);
  if (readable) return readable;
  const raw = String(value ?? '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(raw);
  return chars.slice(0, MAX_PREVIEW - 1).join('') + (chars.length > MAX_PREVIEW - 1 ? '…' : '');
}

function questionPreview(event: ApiEvent): string | null {
  const parts = userMessageParts(event.content);
  const text = visibleTextPreview(parts.text);
  if (!text && !parts.images.length) return null;
  if (!text) return '[' + parts.images.length + ' 张图片]';
  return text + (parts.images.length ? ' · 另含 ' + parts.images.length + ' 张图片' : '');
}

function answerPreview(event: ApiEvent): string | null {
  const raw = textOf(event.content);
  if (!raw.trim() || isLeakedToolProtocol(raw)) return null;
  return visibleTextPreview(raw) || null;
}

/**
 * Pair each visible user message with the next readable canonical answer before another user
 * message. Tool activity, retries, errors, hidden malformed drafts and transient words are not
 * outline entries. If history starts inside a turn, a leading readable answer stays navigable.
 */
export function conversationOutline(events: ApiEvent[]): OutlineEntry[] {
  type MutableEntry = { questionId: string | null; question: string; answerId: string | null; answer: string };
  const entries: MutableEntry[] = [];
  const seen = new Set<string>();
  for (const event of events) {
    if (!event || typeof event.id !== 'string' || !event.id || seen.has(event.id)) continue;
    seen.add(event.id);
    if (event.type === 'user.message') {
      const question = questionPreview(event);
      if (question === null) continue;
      entries.push({ questionId: event.id, question, answerId: null, answer: '' });
      continue;
    }
    if (event.type !== 'agent.message') continue;
    const answer = answerPreview(event);
    if (answer === null) continue;
    const last = entries[entries.length - 1];
    if (last && last.questionId && !last.answerId) {
      last.answerId = event.id; last.answer = answer;
    } else {
      entries.push({ questionId: null, question: '', answerId: event.id, answer });
    }
  }
  return entries.map((entry, index) => ({
    ...entry, key: (entry.questionId || entry.answerId) as string, position: index + 1,
  }));
}

/** Readable answers are the primary destination; unanswered questions land on the prompt itself. */
export function outlineTargetId(entry: Pick<OutlineEntry, 'questionId' | 'answerId' | 'key'>): string {
  return entry.answerId || entry.questionId || entry.key;
}

/** A concise accessible name for the navigation button, based on the same visible previews. */
export function outlineEntryLabel(entry: Pick<OutlineEntry, 'position' | 'questionId' | 'question' | 'answerId' | 'answer'>): string {
  if (!entry.questionId) return '定位第 ' + entry.position + ' 项回答：' + entry.answer;
  const destination = entry.answerId ? '轮回答' : '轮提问';
  return '定位第 ' + entry.position + ' ' + destination + '：' + entry.question + (entry.answerId ? '' : '（暂无文字回答）');
}
