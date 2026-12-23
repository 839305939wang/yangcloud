/** Pure copy for the optional one-slot next-turn queue. Only plain text is accepted while a turn runs. */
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
