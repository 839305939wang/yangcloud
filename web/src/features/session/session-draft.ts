// Browser-local session text drafts. This module is intentionally pure and does
// not know about React, API calls, attachments, or server-side sessions.
export const SESSION_DRAFT_PREFIX = 'yangcloud.session-draft.v1';
export const MAX_SESSION_DRAFT_CHARS = 200_000;
export const MAX_SESSION_DRAFTS_PER_SCOPE = 20;

export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function scopePrefix(scope: string): string { return SESSION_DRAFT_PREFIX + ':' + scope + ':'; }
function draftKey(scope: string, sessionId: string): string { return scopePrefix(scope) + 'draft:' + encodeURIComponent(sessionId); }
function indexKey(scope: string): string { return scopePrefix(scope) + '__index__'; }

/** Scope keeps drafts separate by workspace and viewer on a shared browser profile. */
export function sessionDraftScope(workspaceId: string, viewerId: string): string {
  if (!workspaceId || !viewerId) return '';
  return encodeURIComponent(workspaceId) + ':' + encodeURIComponent(viewerId);
}

function readIndex(storage: DraftStorage, scope: string): string[] {
  try {
    const parsed = JSON.parse(storage.getItem(indexKey(scope)) || '[]');
    if (!Array.isArray(parsed)) return [];
    return Array.from(new Set(parsed.filter((x): x is string => typeof x === 'string' && x.length > 0)));
  } catch { return []; }
}

export function readSessionDraft(storage: DraftStorage | null, scope: string, sessionId: string): string {
  if (!storage || !scope || !sessionId) return '';
  try {
    const parsed = JSON.parse(storage.getItem(draftKey(scope, sessionId)) || 'null');
    if (!parsed || parsed.v !== 1 || typeof parsed.text !== 'string') return '';
    if (!parsed.text || parsed.text.length > MAX_SESSION_DRAFT_CHARS) return '';
    return parsed.text;
  } catch { return ''; }
}

export function clearSessionDraft(storage: DraftStorage | null, scope: string, sessionId: string): void {
  if (!storage || !scope || !sessionId) return;
  try { storage.removeItem(draftKey(scope, sessionId)); } catch { /* unavailable storage is not an error for clearing */ }
  try {
    const next = readIndex(storage, scope).filter(id => id !== sessionId);
    storage.setItem(indexKey(scope), JSON.stringify(next));
  } catch { /* stale index entries are ignored when reading */ }
}

/** Returns false when the text could not be persisted; stale older text must not be restored later. */
export function writeSessionDraft(storage: DraftStorage | null, scope: string, sessionId: string, text: string): boolean {
  if (!storage || !scope || !sessionId) return false;
  if (!text) { clearSessionDraft(storage, scope, sessionId); return true; }
  if (text.length > MAX_SESSION_DRAFT_CHARS) { clearSessionDraft(storage, scope, sessionId); return false; }
  try {
    storage.setItem(draftKey(scope, sessionId), JSON.stringify({ v: 1, text, updated_at: new Date().toISOString() }));
    const next = [sessionId, ...readIndex(storage, scope).filter(id => id !== sessionId)];
    for (const stale of next.splice(MAX_SESSION_DRAFTS_PER_SCOPE)) storage.removeItem(draftKey(scope, stale));
    storage.setItem(indexKey(scope), JSON.stringify(next));
    return true;
  } catch {
    try { storage.removeItem(draftKey(scope, sessionId)); } catch { /* nothing else can be cleaned */ }
    return false;
  }
}
