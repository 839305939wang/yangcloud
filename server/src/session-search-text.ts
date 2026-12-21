// Pure helpers shared by session indexing, startup backfill and route-level retrieval.
// Only natural-language messages are searchable. Tool payloads, thinking, prompts,
// attachments, internal spans and environment values are deliberately never indexed.

export type SearchableMessageRole = 'user' | 'assistant';
export type SearchableMessage = { role: SearchableMessageRole; body: string };

/** Unicode-aware lowercase + width folding + whitespace folding for literal substring lookup. */
export function normalizeSearchText(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Returns only visible text from a user.message or agent.message content payload. */
export function searchableMessageText(eventType: string, payload: string | Record<string, any>): SearchableMessage | null {
  const role: SearchableMessageRole | null = eventType === 'user.message' ? 'user' : eventType === 'agent.message' ? 'assistant' : null;
  if (!role) return null;
  let fields: any = payload;
  if (typeof payload === 'string') {
    try { fields = JSON.parse(payload); } catch { return null; }
  }
  if (!fields || typeof fields !== 'object') return null;
  const content = fields.content;
  let body = '';
  if (typeof content === 'string') body = content;
  else if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const block of content) {
      if (block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') parts.push(block.text);
    }
    body = parts.join('\n');
  }
  body = body.replace(/\r\n?/g, '\n').trim();
  if (!body) return null;
  return { role, body };
}

/** Both native message events are indexed. All other event types are intentionally excluded. */
export function isSearchableMessageEvent(eventType: string): boolean {
  return eventType === 'user.message' || eventType === 'agent.message';
}
