import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { ApiEvent } from '../../types';
import { findableMessages, findConversation } from './conversationFind';

/** Browser-only find state and the same post-Modal focus handoff used by the outline. */
export function useSessionFind(events: ApiEvent[], scrollRef: RefObject<HTMLDivElement | null>) {
  const messages = useMemo(() => findableMessages(events), [events]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const result = useMemo(() => findConversation(events, query), [events, query]);
  const pendingTargetRef = useRef<string | null>(null);

  useEffect(() => {
    if (open || !pendingTargetRef.current) return;
    const targetId = pendingTargetRef.current;
    pendingTargetRef.current = null;
    let inner = 0;
    const outer = window.requestAnimationFrame(() => {
      inner = window.requestAnimationFrame(() => {
        const scroll = scrollRef.current;
        if (!scroll) return;
        const target = Array.from(scroll.querySelectorAll<HTMLElement>('[data-event-id]')).find(el => el.getAttribute('data-event-id') === targetId);
        if (!target) return;
        const top = scroll.scrollTop + target.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 14;
        const priorBehavior = scroll.style.scrollBehavior;
        scroll.style.scrollBehavior = 'auto';
        scroll.scrollTop = Math.max(0, Math.min(scroll.scrollHeight - scroll.clientHeight, top));
        scroll.style.scrollBehavior = priorBehavior;
        if (!target.closest('[inert]')) target.focus({ preventScroll: true });
      });
    });
    return () => { window.cancelAnimationFrame(outer); window.cancelAnimationFrame(inner); };
  }, [open, scrollRef]);

  const openFind = () => setOpen(true);
  const closeFind = () => { pendingTargetRef.current = null; setOpen(false); };
  const jumpToMessage = (targetId: string) => { pendingTargetRef.current = targetId; setOpen(false); };
  return { open, query, setQuery, result, messageCount: messages.length, openFind, closeFind, jumpToMessage };
}
