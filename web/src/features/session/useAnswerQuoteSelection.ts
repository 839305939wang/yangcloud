import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { excerptForQuote, type AnswerQuoteExcerpt } from './answerQuote';

function elementOf(node: Node | null): Element | null {
  return node && node.nodeType === 1 ? node as Element : node?.parentElement || null;
}

/** Tracks a non-empty selection made entirely inside one loaded, readable assistant answer. */
export function useAnswerQuoteSelection(scrollRef: RefObject<HTMLDivElement | null>, eligible: boolean) {
  const [candidate, setCandidate] = useState<AnswerQuoteExcerpt | null>(null);
  const clearTimerRef = useRef(0);
  const clear = useCallback(() => {
    if (clearTimerRef.current) { window.clearTimeout(clearTimerRef.current); clearTimerRef.current = 0; }
    setCandidate(null);
  }, []);
  useEffect(() => {
    if (!eligible) { clear(); return; }
    if (typeof document === 'undefined') return;
    const cancelPendingClear = () => { if (clearTimerRef.current) { window.clearTimeout(clearTimerRef.current); clearTimerRef.current = 0; } };
    const update = () => {
      const scroll = scrollRef.current;
      const selection = document.getSelection();
      const excerpt = (() => {
        if (!scroll || !selection || selection.rangeCount !== 1 || selection.isCollapsed) return null;
        const range = selection.getRangeAt(0);
        if (!range.toString().trim()) return null;
        const node = elementOf(range.commonAncestorContainer as Node | null);
        const message = node?.closest('.chat-msg-agent[data-event-id]');
        const bubble = message?.querySelector('.agent-bubble.markdown-body');
        if (!message || !bubble || !scroll.contains(message) || message.classList.contains('chat-streaming')) return null;
        // Both ends must be inside this answer's bubble; a drag across messages is ambiguous.
        if (!bubble.contains(range.startContainer) || !bubble.contains(range.endContainer)) return null;
        return excerptForQuote(range.toString());
      })();
      if (excerpt) { cancelPendingClear(); setCandidate(previous => previous && previous.text === excerpt.text && previous.characters === excerpt.characters && previous.truncated === excerpt.truncated ? previous : excerpt); return; }
      // A pointer press on the floating action can briefly collapse the document selection.
      // Keep its captured excerpt for a short click window; a new selection cancels this clear.
      if (!clearTimerRef.current) clearTimerRef.current = window.setTimeout(() => { clearTimerRef.current = 0; setCandidate(null); }, 260);
    };
    document.addEventListener('selectionchange', update);
    update();
    return () => { document.removeEventListener('selectionchange', update); cancelPendingClear(); };
  }, [eligible, scrollRef, clear]);
  return { candidate, clear };
}