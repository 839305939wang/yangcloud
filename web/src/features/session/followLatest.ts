// Pure follow-latest decisions for the session transcript. No DOM writes or transport here.
export const FOLLOW_BOTTOM_THRESHOLD_PX = 90;

type ScrollMetrics = { scrollHeight: number; scrollTop: number; clientHeight: number };
type MessageIdentity = { id: string; type: string };

/** Mirrors the distance at which the existing transcript resumes following live output. */
export function isNearBottom(metrics: ScrollMetrics): boolean {
  return metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight < FOLLOW_BOTTOM_THRESHOLD_PX;
}

export function isConversationMessage(event: Pick<MessageIdentity, "type">): boolean {
  return event.type === "user.message" || event.type === "agent.message";
}

/** Canonical message ids only; tool, thinking and status events are not counted as messages. */
export function conversationMessageIds(events: ReadonlyArray<MessageIdentity>): Set<string> {
  const ids = new Set<string>();
  for (const event of events) if (isConversationMessage(event)) ids.add(event.id);
  return ids;
}

/** Counts distinct newly visible canonical messages absent from the detachment baseline. */
export function unseenMessageCount(events: ReadonlyArray<MessageIdentity>, seenIds: ReadonlySet<string>): number {
  const unseen = new Set<string>();
  for (const event of events) if (isConversationMessage(event) && !seenIds.has(event.id)) unseen.add(event.id);
  return unseen.size;
}
