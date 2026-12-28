import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ApiEvent } from '../../types';
import { isLeakedToolProtocol } from './finalAnswer';
import { textOf, userMessageParts } from './sessionModel';
import { ANSWER_JUMP_AUTO_PAGES, ANSWER_JUMP_HIGHLIGHT_MS, parseAnswerJump, type AnswerJumpRole, type AnswerJumpState } from './answerJump';

type JumpRun = { key: string; pages: number; loading: boolean; done: boolean };
type Options = {
  sessionId: string; sessionReady: boolean; loading: boolean; loadError: string; events: ApiEvent[]; hasMore: boolean; loadingOlder: boolean;
  loadOlderRef: MutableRefObject<(quiet?: boolean) => Promise<boolean>>;
  scrollRef: RefObject<HTMLDivElement | null>; onAwayFromLatest: () => void;
};

/** One-shot location for a canonical user or readable agent message. Loading older pages is bounded per explicit continuation. */
export function useAnswerJump(options: Options) {
  const { sessionId, sessionReady, loading, loadError, events, hasMore, loadingOlder, loadOlderRef, scrollRef, onAwayFromLatest } = options;
  const location = useLocation();
  const navigate = useNavigate();
  const query = parseAnswerJump(location.search);
  const queryKind = query.kind;
  const targetId = query.kind === 'target' ? query.eventId : '';
  const key = sessionId + '|' + queryKind + '|' + targetId;
  const runRef = useRef<JumpRun>({ key: '', pages: 0, loading: false, done: true });
  const timerRef = useRef(0);
  const optionsRef = useRef(options); optionsRef.current = options;
  const [state, setState] = useState<AnswerJumpState>({ status: 'idle' });
  const [request, setRequest] = useState(0);

  useEffect(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = 0;
    runRef.current = { key, pages: 0, loading: false, done: queryKind !== 'target' };
    if (queryKind === 'invalid') setState({ status: 'invalid' });
    else if (queryKind === 'target') setState({ status: 'locating', pages: 0 });
    else setState({ status: 'idle' });
  }, [key, queryKind]);

  useEffect(() => () => { if (timerRef.current) window.clearTimeout(timerRef.current); }, []);

  useEffect(() => {
    if (queryKind !== 'target' || loading || loadError || !sessionReady) return;
    const run = runRef.current;
    if (run.key !== key || run.done || run.loading) return;
    if (!events.length) {
      run.done = true;
      setState(hasMore ? { status: 'error' } : { status: 'missing', canContinue: false, pages: run.pages });
      return;
    }
    const targetEvent = events.find(event => event.id === targetId);
    const userParts = targetEvent?.type === 'user.message' ? userMessageParts(targetEvent.content) : null;
    const role: AnswerJumpRole | null = !targetEvent ? null
      : userParts && (userParts.text.trim() || userParts.images.length > 0) ? 'user'
      : targetEvent.type === 'agent.message' && !!textOf(targetEvent.content).trim() && !isLeakedToolProtocol(textOf(targetEvent.content)) ? 'assistant'
      : null;
    const readableMessage = !!targetEvent && !!role;
    if (targetEvent && !readableMessage) {
      run.done = true;
      setState({ status: 'unreadable' });
      return;
    }
    const scroll = scrollRef.current;
    const target = scroll && readableMessage ? Array.from(scroll.querySelectorAll<HTMLElement>('.chat-msg[data-event-id]')).find(el => el.getAttribute('data-event-id') === targetId) : undefined;
    if (scroll && target) {
      run.done = true;
      optionsRef.current.onAwayFromLatest();
      const top = scroll.scrollTop + target.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 14;
      const priorBehavior = scroll.style.scrollBehavior;
      scroll.style.scrollBehavior = 'auto';
      scroll.scrollTop = Math.max(0, Math.min(scroll.scrollHeight - scroll.clientHeight, top));
      scroll.style.scrollBehavior = priorBehavior;
      if (!target.closest('[inert]')) target.focus({ preventScroll: true });
      setState({ status: 'located', eventId: targetId, highlight: true, role: role || undefined });
      timerRef.current = window.setTimeout(() => {
        timerRef.current = 0;
        setState(prev => prev.status === 'located' && prev.eventId === targetId ? { ...prev, highlight: false } : prev);
      }, ANSWER_JUMP_HIGHLIGHT_MS);
      return;
    }
    if (targetEvent) {
      // The event exists in loaded history but its root is absent; do not pretend a location succeeded.
      run.done = true;
      setState({ status: 'unreadable' });
      return;
    }
    if (!hasMore) {
      run.done = true;
      setState({ status: 'missing', canContinue: false, pages: run.pages });
      return;
    }
    if (loadingOlder) { setState({ status: 'locating', pages: run.pages }); return; }
    if (run.pages >= ANSWER_JUMP_AUTO_PAGES) {
      run.done = true;
      setState({ status: 'missing', canContinue: true, pages: run.pages });
      return;
    }
    run.pages += 1;
    run.loading = true;
    setState({ status: 'locating', pages: run.pages });
    void optionsRef.current.loadOlderRef.current(true).then(ok => {
      run.loading = false;
      if (!ok && runRef.current === run) { run.done = true; setState({ status: 'error' }); }
    }).catch(() => { run.loading = false; if (runRef.current === run) { run.done = true; setState({ status: 'error' }); } });
  }, [key, queryKind, targetId, request, loading, loadError, sessionReady, events, hasMore, loadingOlder, scrollRef]);

  const retry = () => {
    const run = runRef.current;
    if (run.done && state.status === 'error') { run.done = false; run.loading = false; setState({ status: 'locating', pages: run.pages }); setRequest(value => value + 1); }
  };
  const continueSearch = () => {
    const run = runRef.current;
    if (run.done && state.status === 'missing' && state.canContinue) { run.pages = 0; run.done = false; run.loading = false; setState({ status: 'locating', pages: 0 }); setRequest(value => value + 1); }
  };
  const clear = () => {
    const params = new URLSearchParams(location.search);
    params.delete('event');
    const rest = params.toString();
    navigate(location.pathname + (rest ? '?' + rest : ''), { replace: true });
  };
  return { state, retry, continueSearch, clear };
}
