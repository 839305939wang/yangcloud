import { useEffect, useRef, useState } from 'react';
import { consoleApi, errorMessage } from '../../api';

export type SavedAnswerBookmark = { id: string; event_id: string; created_at: string };
export type AnswerBookmarkLoadState = 'loading' | 'ready' | 'error';
type ToggleResult = { ok: true; saved: boolean } | { ok: false; message: string };

/** Per-session saved-answer reference map. Toggling never edits messages, events or draft state. */
export function useAnswerBookmarks(sessionId: string, enabled: boolean) {
  const [status, setStatus] = useState<AnswerBookmarkLoadState>('loading');
  const [saved, setSaved] = useState<Record<string, SavedAnswerBookmark>>({});
  const [pending, setPending] = useState<Record<string, true>>({});
  const savedRef = useRef(saved); savedRef.current = saved;
  const pendingRef = useRef<Set<string>>(new Set());
  const aliveRef = useRef(true);
  useEffect(() => () => { aliveRef.current = false; }, []);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController(); let alive = true;
    setStatus('loading'); setSaved({});
    consoleApi<{ data: SavedAnswerBookmark[] }>('/sessions/' + encodeURIComponent(sessionId) + '/answer-bookmarks', { signal: ctrl.signal })
      .then(res => { if (!alive) return; const next: Record<string, SavedAnswerBookmark> = {}; for (const row of res.data || []) next[row.event_id] = row; setSaved(next); setStatus('ready'); })
      .catch(e => { if (alive && !ctrl.signal.aborted) setStatus('error'); });
    return () => { alive = false; ctrl.abort(); };
  }, [sessionId, enabled]);
  const toggle = async (eventId: string): Promise<ToggleResult> => {
    if (status !== 'ready') return { ok: false, message: '收藏状态尚未就绪，请稍后再试。' };
    if (pendingRef.current.has(eventId)) return { ok: true, saved: !!savedRef.current[eventId] };
    pendingRef.current.add(eventId); setPending(prev => ({ ...prev, [eventId]: true }));
    const base = '/sessions/' + encodeURIComponent(sessionId) + '/answer-bookmarks/' + encodeURIComponent(eventId);
    try {
      if (savedRef.current[eventId]) {
        await consoleApi(base, { method: 'DELETE' });
        if (aliveRef.current) setSaved(prev => { const next = { ...prev }; delete next[eventId]; return next; });
        return { ok: true, saved: false };
      }
      const row = await consoleApi<SavedAnswerBookmark>(base, { method: 'PUT' });
      if (aliveRef.current) setSaved(prev => ({ ...prev, [eventId]: { id: row.id, event_id: row.event_id, created_at: row.created_at } }));
      return { ok: true, saved: true };
    } catch (e) { return { ok: false, message: errorMessage(e) }; }
    finally {
      pendingRef.current.delete(eventId);
      if (aliveRef.current) setPending(prev => { const next = { ...prev }; delete next[eventId]; return next; });
    }
  };
  return { status, saved, pending, toggle };
}
