import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../store';
import { readSessionDraft, sessionDraftScope, writeSessionDraft, type DraftStorage } from './session-draft';

export type DraftStatus = 'empty' | 'saving' | 'saved' | 'unavailable';

function localStorageOrNull(): DraftStorage | null {
  try { return window.localStorage; } catch { return null; }
}

/** Persists only composer text, scoped to the signed-in viewer and workspace. Attachments never enter storage. */
export function useSessionDraft(sessionId: string, starterPrompt: string) {
  const { boot } = useApp();
  const scope = sessionDraftScope(boot?.workspace?.id || '', boot?.viewer?.id || '');
  const initialRef = useRef<{ text: string; restored: boolean } | null>(null);
  if (!initialRef.current) {
    const restored = scope ? readSessionDraft(localStorageOrNull(), scope, sessionId) : '';
    initialRef.current = { text: restored || starterPrompt, restored: !!restored };
  }
  const [text, setTextState] = useState(initialRef.current.text);
  const [restored, setRestored] = useState(initialRef.current.restored);
  const [status, setStatus] = useState<DraftStatus>(initialRef.current.restored ? 'saved' : initialRef.current.text ? 'saving' : 'empty');
  const latestRef = useRef(text);
  latestRef.current = text;

  useEffect(() => {
    const current = latestRef.current;
    if (!current) {
      if (scope) { const storage = localStorageOrNull(); if (storage) writeSessionDraft(storage, scope, sessionId, ''); }
      setStatus('empty');
      return;
    }
    if (!scope) { setStatus('unavailable'); return; }
    setStatus('saving');
    const timer = window.setTimeout(() => {
      const ok = writeSessionDraft(localStorageOrNull(), scope, sessionId, current);
      // A newer keystroke or another tab may have changed the composer while the timer was pending.
      if (latestRef.current === current) setStatus(ok ? 'saved' : 'unavailable');
    }, 250);
    return () => window.clearTimeout(timer);
  }, [text, scope, sessionId]);

  // Leaving or reloading before the debounce expires must not discard the newest text.
  useEffect(() => () => {
    if (!scope) return;
    writeSessionDraft(localStorageOrNull(), scope, sessionId, latestRef.current);
  }, [scope, sessionId]);

  const setText = useCallback((value: string) => { latestRef.current = value; setTextState(value); setRestored(false); }, []);
  return { text, setText, status, restored };
}
