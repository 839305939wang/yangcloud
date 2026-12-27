/** Pure helpers for busy-turn queued follow-ups. The server owns ordering and durability. */
import type { QueuedFollowup } from '../../types';

/** Mirrors server/src/session-followups.ts: the API rejects the next enqueue beyond this bound. */
export const FOLLOWUP_QUEUE_MAX_ITEMS = 10;

export function sessionQueuedFollowups(session: { queued_followup?: QueuedFollowup | null; queued_followups?: QueuedFollowup[] } | null | undefined): QueuedFollowup[] {
  if (!session) return [];
  if (Array.isArray(session.queued_followups)) return session.queued_followups;
  return session.queued_followup ? [session.queued_followup] : [];
}

/** Drop the first item only when a canonical user.message carries the exact text we promoted.
 * Other or replayed user messages (or messages with image blocks) leave the pending queue intact. */
export function advanceQueuedFollowups(queue: QueuedFollowup[], content: unknown): QueuedFollowup[] {
  if (!queue.length || !Array.isArray(content) || !content.length) return queue;
  if (content.some(part => !part || part.type !== 'text' || typeof part.text !== 'string')) return queue;
  if (content.map(part => part.text).join('') !== queue[0].text) return queue;
  return queue.slice(1);
}

export function queuedFollowupPreview(text: string): string {
  const compact = String(text || '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(compact);
  return chars.length > 180 ? chars.slice(0, 180).join('') + '…' : compact;
}

/** On withdrawal keep both the queued text and anything typed after queueing. The queued text
 * was written first, so it returns before a later local draft separated by a blank line. */
export function restoreCanceledFollowup(current: string, queued: string): { text: string; merged: boolean } {
  if (!current.trim()) return { text: queued, merged: false };
  if (!queued.trim()) return { text: current, merged: false };
  return { text: queued + '\n\n' + current, merged: true };
}
