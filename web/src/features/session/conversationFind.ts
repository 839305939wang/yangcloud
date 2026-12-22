import type { ApiEvent } from '../../types';
import { isLeakedToolProtocol } from './finalAnswer';
import { textOf, userMessageParts } from './sessionModel';

// Browser-only lookup over the canonical messages already loaded in this session.
export type FindableMessage = { id: string; role: 'user' | 'assistant'; roleLabel: string; position: number; text: string };
export type FindExcerpt = { beforeEllipsis: boolean; afterEllipsis: boolean; segments: { text: string; hit: boolean }[] };
export type ConversationFindMatch = { messageId: string; role: 'user' | 'assistant'; label: string; excerpts: FindExcerpt[] };
export type ConversationFindResult = { query: string; messageCount: number; totalMatches: number; matches: ConversationFindMatch[]; limited: boolean };

export const FIND_QUERY_MAX = 80;
export const FIND_RESULTS_MAX = 40;
export const FIND_EXCERPTS_MAX = 3;
const CONTEXT_CHARS = 42;

/** Canonical visible conversation text only; tool activity, reasoning and failed drafts stay out. */
export function findableMessages(events: ApiEvent[]): FindableMessage[] {
  const result: FindableMessage[] = [];
  const seen = new Set<string>();
  let questions = 0;
  let answers = 0;
  for (const event of events) {
    if (!event || typeof event.id !== 'string' || !event.id || seen.has(event.id)) continue;
    seen.add(event.id);
    if (event.type === 'user.message') {
      const text = userMessageParts(event.content).text;
      if (!text.trim()) continue;
      questions += 1;
      result.push({ id: event.id, role: 'user', roleLabel: '提问 ' + questions, position: questions, text });
      continue;
    }
    if (event.type !== 'agent.message') continue;
    const text = textOf(event.content);
    if (!text.trim() || isLeakedToolProtocol(text)) continue;
    answers += 1;
    result.push({ id: event.id, role: 'assistant', roleLabel: '回答 ' + answers, position: answers, text });
  }
  return result;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function snippetStart(text: string, index: number): number {
  const start = Math.max(0, index - CONTEXT_CHARS);
  if (start > 0 && start < text.length) {
    const code = text.charCodeAt(start);
    if (code >= 0xdc00 && code <= 0xdfff) return start - 1;
  }
  return start;
}
function snippetEnd(text: string, index: number): number {
  const end = Math.min(text.length, index + CONTEXT_CHARS);
  if (end > 0 && end < text.length) {
    const code = text.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) return end - 1;
  }
  return end;
}
function tidyContext(value: string, side: 'before' | 'after'): string {
  const folded = value.replace(/\s+/g, ' ');
  return side === 'before' ? folded.replace(/^ /, '') : folded.replace(/ $/, '');
}
function excerptsFor(text: string, pattern: RegExp, max: number): { excerpts: FindExcerpt[]; count: number } {
  const excerpts: FindExcerpt[] = [];
  let count = 0;
  const regex = new RegExp(pattern.source, pattern.flags);
  let found: RegExpExecArray | null;
  while ((found = regex.exec(text)) !== null) {
    count += 1;
    if (excerpts.length < max) {
      const start = snippetStart(text, found.index);
      const end = snippetEnd(text, found.index + found[0].length);
      const prefix = tidyContext(text.slice(start, found.index), 'before');
      const suffix = tidyContext(text.slice(found.index + found[0].length, end), 'after');
      const segments: { text: string; hit: boolean }[] = [];
      if (prefix) segments.push({ text: prefix, hit: false });
      segments.push({ text: found[0], hit: true });
      if (suffix) segments.push({ text: suffix, hit: false });
      excerpts.push({ beforeEllipsis: start > 0, afterEllipsis: end < text.length, segments });
    }
    if (found[0].length === 0) regex.lastIndex += 1;
  }
  return { excerpts, count };
}

/** Literal case-insensitive lookup in loaded canonical prompt/answer text. */
export function findConversation(events: ApiEvent[], rawQuery: string): ConversationFindResult {
  const query = String(rawQuery ?? '').slice(0, FIND_QUERY_MAX).trim();
  if (!query) return { query, messageCount: 0, totalMatches: 0, matches: [], limited: false };
  const pattern = new RegExp(escapeRegExp(query), 'gi');
  let totalMatches = 0;
  let messageCount = 0;
  const matches: ConversationFindMatch[] = [];
  for (const message of findableMessages(events)) {
    const found = excerptsFor(message.text, pattern, FIND_EXCERPTS_MAX);
    if (!found.count) continue;
    messageCount += 1;
    totalMatches += found.count;
    if (matches.length >= FIND_RESULTS_MAX) continue;
    matches.push({
      messageId: message.id, role: message.role,
      label: message.roleLabel + ' 条',
      excerpts: found.excerpts,
    });
  }
  return { query, messageCount, totalMatches, matches, limited: messageCount > matches.length };
}
