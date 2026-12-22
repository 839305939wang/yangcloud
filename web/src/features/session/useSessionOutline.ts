import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { ApiEvent } from '../../types';
import { conversationOutline } from './conversationOutline';

/** Owns only presentation state for the in-session outline and its focus handoff. */
export function useSessionOutline(events: ApiEvent[], scrollRef: RefObject<HTMLDivElement | null>) {
  const entries = useMemo(() => conversationOutline(events), [events]);
  const [open, setOpen] = useState(false);
  const pendingTargetRef = useRef<string | null>(null);

  // Modal restores its opener on the first frame after closing. Wait one further frame,
  // then move focus and scroll together to the chosen loaded message instead of the button.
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
        // Another dialog may have opened during the two-frame handoff; never pull focus out of it.
        if (!target.closest('[inert]')) target.focus({ preventScroll: true });
      });
    });
    return () => { window.cancelAnimationFrame(outer); window.cancelAnimationFrame(inner); };
  }, [open, scrollRef]);

  const openOutline = () => { if (entries.length) setOpen(true); };
  const closeOutline = () => { pendingTargetRef.current = null; setOpen(false); };
  const jumpToEvent = (targetId: string) => { pendingTargetRef.current = targetId; setOpen(false); };
  return { entries, open, openOutline, closeOutline, jumpToEvent };
}
