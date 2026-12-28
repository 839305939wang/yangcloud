import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ApiError, cloudApi, consoleApi, errorMessage } from '../../api';
import { useApp } from '../../store';
import type { ApiEvent, QueuedFollowup, Session } from '../../types';
import { EVENT_TYPES, dropTransientStreams, eventsToText, mergeEvents, textOf, type EventsPage, type StreamEntry } from './sessionModel';
import { findTodoPlan } from './todoPlan';
import { recordedSessionFiles } from './turnFiles';
import { findContinuationOffer } from './continuationModel';
import { findAnswerRecovery, isLeakedToolProtocol } from './finalAnswer';
import { conversationMessageIds, isNearBottom, unseenMessageCount } from './followLatest';
import { useSessionDraft } from './useSessionDraft';
import { useSessionOutline } from './useSessionOutline';
import { useSessionFind } from './useSessionFind';
import { useAnswerBookmarks } from './useAnswerBookmarks';
import { useTranscriptView } from './useTranscriptView';
import { useReadingSize } from './useReadingSize';
import { useSessionContextCheckpoint } from './useSessionContextCheckpoint';
import { useSessionStepLimit } from './useSessionStepLimit';
import { useSessionToolBudget } from './useSessionToolBudget';
import { useSessionEffort } from './useSessionEffort';
import { useSessionInstructions } from './useSessionInstructions';
import { useSessionDisabledTools } from './useSessionDisabledTools';
import { useSessionMemoryStore } from './useSessionMemoryStore';
import { useCompletionReminder } from './useCompletionReminder';
import { questionReuseConflict, type QuestionReuseConflict } from './questionReuse';
import { newSessionReuseNavigation } from './newSessionReuse';
import { ANSWER_QUOTE_MAX_CHARS, MAX_SESSION_DRAFT_CHARS, appendQuoteToDraft, type AnswerQuoteExcerpt, type AnswerQuoteTarget } from './answerQuote';
import { useAnswerQuoteSelection } from './useAnswerQuoteSelection';
import { useAnswerJump } from './useAnswerJump';
import type { AgentResponseMode } from '../agent-editor/responseMode';
import { sessionPinCopy } from './sessionPin';
import { FOLLOWUP_QUEUE_MAX_ITEMS, advanceQueuedFollowups, queuedFollowupEditError, restoreCanceledFollowup, sessionQueuedFollowups, type QueueEdit, type QueuePending } from './queuedFollowup';
import { sessionGoneMessage } from './sessionGone';
import { sessionBrowseReturnTo } from './sessionBrowse';
import { shouldRevealStarterPrompt } from './starterReveal';

export type PendingImage = { localId: string; name: string; previewUrl: string; status: 'uploading' | 'ready' | 'error'; fileId?: string; mimeType?: string; width?: number; height?: number; sizeBytes?: number; error?: string; file?: File };

const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_IMAGE_FILE_BYTES = 7_864_320;
const MAX_IMAGES_PER_MESSAGE = 60;
const MAX_TOTAL_IMAGE_BYTES = 32 * 1024 * 1024;
let imageSequence = 0;

function releasePreview(url: string) { if (url.startsWith('blob:')) URL.revokeObjectURL(url); }

export function useSessionController(id: string, starterPrompt: string) {
  const navigate = useNavigate();
  const location = useLocation();
  // Capture once: one-shot starter state may be cleared after mount, but a filtered-list return should survive it.
  const returnTo = useRef(sessionBrowseReturnTo((location.state as any)?.fromSessions)).current;
  const { boot, refreshBoot, toast } = useApp();
  const [session, setSession] = useState<Session | null>(null);
  const [events, setEvents] = useState<ApiEvent[]>([]);
  const [streams, setStreams] = useState<Record<string, StreamEntry>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const loadingOlderRef = useRef(false);
  const loadOlderRef = useRef<(quiet?: boolean) => Promise<boolean>>(async () => false);
  const [connection, setConnection] = useState<'connecting' | 'live' | 'reconnecting' | 'closed'>('connecting');
  const draft = useSessionDraft(id, starterPrompt);
  const input = draft.text;
  // SessionDetail clears the one-shot navigation state immediately; remember whether this mount supplied a starter task.
  const starterPromptRef = useRef(starterPrompt.trim());
  const starterRevealConsumedRef = useRef(false);
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const pendingImagesRef = useRef<PendingImage[]>([]);
  pendingImagesRef.current = pendingImages;
  const removedImageIdsRef = useRef<Set<string>>(new Set());
  const sendingRef = useRef(false);
  const discardUploaded = (fileId?: string) => {
    if (!fileId) return;
    // keepalive lets an explicit removal or SPA navigation finish even while the composer unmounts.
    void fetch('/api/v1/cloud/files/' + encodeURIComponent(fileId), { method: 'DELETE', credentials: 'include', keepalive: true, headers: { Accept: 'application/json' } }).catch(() => { /* best effort; the server janitor reclaims old unreferenced uploads */ });
  };
  const abandonPendingImages = (items: PendingImage[]) => {
    for (const item of items) {
      removedImageIdsRef.current.add(item.localId);
      releasePreview(item.previewUrl);
      // Never delete an upload while a send for it may be in flight; its durable message retains it, or GC reclaims it.
      if (!sendingRef.current) discardUploaded(item.fileId);
    }
  };
  const [sending, setSending] = useState(false);
  sendingRef.current = sending;
  const [queueSubmitting, setQueueSubmitting] = useState(false);
  const [queuePending, setQueuePending] = useState<QueuePending | null>(null);
  const [queueEdit, setQueueEdit] = useState<QueueEdit | null>(null);
  const queueEditRef = useRef<QueueEdit | null>(null);
  const [queueEditError, setQueueEditError] = useState('');
  const [queueNotice, setQueueNotice] = useState('');
  const queueBusyRef = useRef(false);
  const draftTextRef = useRef(input);
  const [stopping, setStopping] = useState(false);
  const [modeSaving, setModeSaving] = useState(false);
  const [modeError, setModeError] = useState('');
  const modeSavingRef = useRef(false);
  const [webToolsSaving, setWebToolsSaving] = useState(false);
  const [webToolsError, setWebToolsError] = useState('');
  const webToolsSavingRef = useRef(false);
  const [confirmSaving, setConfirmSaving] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [confirmNotice, setConfirmNotice] = useState('');
  const confirmSavingRef = useRef(false);
  const [modelSaving, setModelSaving] = useState(false);
  const modelSavingRef = useRef(false);
  // Presentation state lives with the session's other dialog flags, keeping the page a thin composer.
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [budgetError, setBudgetError] = useState('');
  const budgetSavingRef = useRef(false);
  const [actionError, setActionError] = useState('');
  // Editing the draft acknowledges the previous inline error instead of leaving a stale warning beside a changed value.
  const setInput = (value: string) => { draftTextRef.current = value; draft.setText(value); setActionError(''); };
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [pinning, setPinning] = useState(false);
  const pinningRef = useRef(false);
  const [pinError, setPinError] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [reclaimOpen, setReclaimOpen] = useState(false);
  const [reclaiming, setReclaiming] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const anchoredClarificationRef = useRef('');
  const revealTranscriptRef = useRef(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const composerFocusFrameRef = useRef(0);
  const [reuseConflict, setReuseConflict] = useState<QuestionReuseConflict | null>(null);
  const [newSessionQuestion, setNewSessionQuestion] = useState<string | null>(null);
  // Reuse feedback stays beside the draft instead of adding transient overlays over the composer.
  const [reuseNotice, setReuseNotice] = useState('');
  const [quoteTarget, setQuoteTarget] = useState<AnswerQuoteTarget | null>(null);
  const [detached, setDetached] = useState(false);
  const detachedRef = useRef(false);
  // Set when the focused floating return button is about to unmount. React hands
  // focus back only after that commit; focusing the transcript earlier would be lost.
  const focusTranscriptRef = useRef(false);
  const seenBeforeDetachRef = useRef<Set<string>>(new Set());
  const prevIdRef = useRef(id);
  const outline = useSessionOutline(events, scrollRef);
  const find = useSessionFind(events, scrollRef);
  const answerJump = useAnswerJump({
    sessionId: id, sessionReady: !!session, loading, loadError, events, hasMore, loadingOlder, loadOlderRef, scrollRef,
    // A located message is a read position, not a request to follow the bottom when new output arrives.
    onAwayFromLatest: () => { stickRef.current = false; },
  });
  const bookmarks = useAnswerBookmarks(id, !!session);
  const transcriptView = useTranscriptView();
  const readingSize = useReadingSize();
  const quoteSelection = useAnswerQuoteSelection(scrollRef, !!session && !session.archived_at && session.status !== 'terminated');
  const cancelComposerFocus = () => {
    if (composerFocusFrameRef.current) { window.cancelAnimationFrame(composerFocusFrameRef.current); composerFocusFrameRef.current = 0; }
  };
  // Modal close restores its opener on the next frame. Waiting two frames lets an explicit
  // replacement land focus in the composer after that restoration instead of being stolen back.
  const focusComposerSoon = (caretAtEnd = false, caretAtStart = false) => {
    cancelComposerFocus();
    composerFocusFrameRef.current = window.requestAnimationFrame(() => {
      composerFocusFrameRef.current = window.requestAnimationFrame(() => {
        composerFocusFrameRef.current = 0;
        const el = composerRef.current;
        if (!el || el.disabled) return;
        el.focus({ preventScroll: true });
        if (caretAtEnd) {
          el.setSelectionRange(el.value.length, el.value.length);
          // A programmatic append can leave the caret at the end while the textarea stays scrolled to its start.
          el.scrollTop = el.scrollHeight;
        } else if (caretAtStart) {
          // A prefilled task is for review: start at the beginning instead of the appended end.
          el.setSelectionRange(0, 0);
          el.scrollTop = 0;
        }
        // Reveal the complete composer (controls and inline notice), not only the text box.
        (el.closest('.composer-area') || el).scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      });
    });
  };
  useEffect(() => () => { cancelComposerFocus(); }, [id]);

  useEffect(() => {
    let alive = true;
    setLoading(true); setLoadError(''); setSession(null); setEvents([]); setStreams({}); setActionError(''); setPinError(''); setPinning(false); setStopping(false); setWebToolsError(''); setWebToolsSaving(false); webToolsSavingRef.current = false; setConfirmError(''); setConfirmNotice(''); setConfirmSaving(false); confirmSavingRef.current = false; queueBusyRef.current = false; queueEditRef.current = null; setQueueSubmitting(false); setQueuePending(null); setQueueEdit(null); setQueueEditError(''); setQueueNotice('');
    setReuseConflict(null); setReuseNotice(''); setQuoteTarget(null); quoteSelection.clear();
    setDetached(false); detachedRef.current = false; focusTranscriptRef.current = false; seenBeforeDetachRef.current.clear(); anchoredClarificationRef.current = ''; revealTranscriptRef.current = false;
    (async () => {
      try {
        const [s, page] = await Promise.all([
          cloudApi<Session>('/sessions/' + id),
          cloudApi<EventsPage>('/sessions/' + id + '/events?limit=100&order=desc')
        ]);
        if (!alive) return;
        setSession(s);
        setEvents((page.data || []).slice().reverse());
        setHasMore(!!page.has_more);
        stickRef.current = true;
      } catch (e) { if (alive) setLoadError(sessionGoneMessage(e) ?? errorMessage(e)); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [id]);
  // In-place navigation to another session must clear the draft. A freshly mounted session may have a template starter task.
  useEffect(() => {
    if (prevIdRef.current !== id) {
      prevIdRef.current = id; setInput(''); setActionError(''); setReuseNotice(''); setQuoteTarget(null); quoteSelection.clear();
      abandonPendingImages(pendingImagesRef.current);
      setPendingImages([]);
    }
  }, [id]);

  useEffect(() => { if (!input && reuseNotice) setReuseNotice(''); }, [input, reuseNotice]);

  // A template or reused question is only a draft. Bring its text box and send button into view and focus it for review;
  // never auto-send. Loading, an unusable session, or a restored local draft must not trigger this reveal.
  useEffect(() => {
    if (starterRevealConsumedRef.current) return;
    if (!shouldRevealStarterPrompt({
      starterPrompt: starterPromptRef.current, restoredDraft: draft.restored, loading, loadError,
      sessionStatus: session?.status ?? null, archived: !!session?.archived_at,
    })) return;
    starterRevealConsumedRef.current = true;
    focusComposerSoon(false, true);
  }, [draft.restored, loading, loadError, session]);

  useEffect(() => {
    const onPageHide = (event: PageTransitionEvent) => { if (!event.persisted) abandonPendingImages(pendingImagesRef.current); };
    window.addEventListener('pagehide', onPageHide);
    return () => { window.removeEventListener('pagehide', onPageHide); abandonPendingImages(pendingImagesRef.current); };
  }, []);

  const refreshQuiet = async () => {
    try { const s = await cloudApi<Session>('/sessions/' + id); setSession(s); } catch (e) {
      const gone = sessionGoneMessage(e);
      if (gone) setLoadError(gone);
      /* other transient errors leave the stream to recover independently */
    }
  };

  useEffect(() => {
    if (loading || loadError) return;
    let alive = true;
    let gone = false;
    let es: EventSource | null = null;
    let retryTimer = 0;
    const url = '/api/v1/cloud/sessions/' + id + '/events/stream?event_deltas[]=agent.message&event_deltas[]=agent.thinking';

    const mergeRecent = async () => {
      try {
        const page = await cloudApi<EventsPage>('/sessions/' + id + '/events?limit=100&order=desc');
        if (!alive) return;
        setEvents(prev => mergeEvents(prev, (page.data || []).slice().reverse()));
      } catch (e) {
        const missing = sessionGoneMessage(e);
        if (missing) { gone = true; setLoadError(missing); }
        throw e;
      }
    };

    const handleNamed = (type: string) => (me: MessageEvent) => {
      let data: any;
      try { data = JSON.parse(me.data); } catch { return; }
      if (!data || !data.id) return;
      if (type === 'agent.message' || type === 'agent.thinking') {
        setStreams(prev => { if (!prev[data.id]) return prev; const next = { ...prev }; delete next[data.id]; return next; });
      }
      else setStreams(prev => dropTransientStreams(prev, type));
      setEvents(prev => prev.some(x => x.id === data.id) ? prev : [...prev, data as ApiEvent]);
      // A queued row is promoted atomically into the canonical user.message. Hide the waiting
      // card immediately when that real message arrives, not one polling interval later.
      if (type === 'user.message') setSession(s => {
        if (!s) return s;
        const before = sessionQueuedFollowups(s);
        const remaining = advanceQueuedFollowups(before, data.content);
        if (remaining === before) return s;
        return { ...s, queued_followup: remaining[0] || null, queued_followups: remaining };
      });
      if (type === 'session.status_running') setSession(s => s ? { ...s, status: 'running' } : s);
      if (type === 'session.status_rescheduled') setSession(s => s ? { ...s, status: 'rescheduling' } : s);
      if (type === 'session.status_terminated') setSession(s => s ? { ...s, status: 'terminated' } : s);
      if (type === 'session.status_idle') { setSession(s => s ? { ...s, status: 'idle', stop_reason: data.stop_reason || s.stop_reason } : s); setStopping(false); }
      if (type === 'session.updated') setSession(s => {
        if (!s) return s;
        const next = { ...s };
        if (typeof data.title === 'string') next.title = data.title;
        if (typeof data.pinned_at === 'string' || data.pinned_at === null) next.pinned_at = data.pinned_at;
        if (data.response_mode === 'execute' || data.response_mode === 'consult' || data.response_mode === 'direct') next.response_mode = data.response_mode;
        if (typeof data.web_tools_enabled === 'boolean') next.web_tools_enabled = data.web_tools_enabled;
        if (typeof data.confirm_tool_calls === 'boolean') next.confirm_tool_calls = data.confirm_tool_calls;
        if (typeof data.model === 'string') {
          next.model = data.model; next.model_source = data.model_source === 'session' ? 'session' : 'agent';
          next._ui = { ...next._ui, model_key: data.model, model_name: typeof data.model_name === 'string' ? data.model_name : data.model, provider_name: typeof data.provider_name === 'string' ? data.provider_name : next._ui?.provider_name };
        }
        if (typeof data.reasoning_effort === 'string' || data.reasoning_effort === null) {
          next.reasoning_effort = data.reasoning_effort;
          next.reasoning_effort_source = data.reasoning_effort_source === 'session' || data.reasoning_effort_source === 'agent' ? data.reasoning_effort_source : 'default';
        }
        if (Array.isArray(data.reasoning_efforts)) next.reasoning_efforts = data.reasoning_efforts;
        if (typeof data.memory_store_id === 'string' || data.memory_store_id === null) next.memory_store_id = data.memory_store_id;
        return next;
      });
      if (type.startsWith('session.') || type === 'agent.tool_use') void refreshQuiet();
    };

    const handleStart = (me: MessageEvent) => {
      try {
        const d = JSON.parse(me.data);
        const ev = d && d.event;
        if (ev && ev.id && (ev.type === 'agent.message' || ev.type === 'agent.thinking')) {
          setStreams(prev => prev[ev.id] ? prev : { ...prev, [ev.id]: { type: ev.type, text: '' } });
        }
      } catch { /* ignore malformed frames */ }
    };

    const handleDelta = (me: MessageEvent) => {
      try {
        const d = JSON.parse(me.data);
        const delta = d && d.delta;
        const evId = d && d.event_id;
        if (!evId || !delta) return;
        if (delta.type === 'content_retract') {
          // The Runtime rejected an uncommitted output (for example a serialized tool-call
          // protocol). Drop only this transient draft; no durable message is changed.
          setStreams(prev => { if (!prev[evId]) return prev; const next = { ...prev }; delete next[evId]; return next; });
          return;
        }
        const block = delta.content;
        let piece = '';
        if (delta.type === 'content_delta' && block && block.type === 'text' && typeof block.text === 'string') piece = block.text;
        else if (typeof delta.text === 'string') piece = delta.text;
        if (!piece) return;
        setStreams(prev => {
          const cur = prev[evId];
          if (!cur) return prev;
          return { ...prev, [evId]: { ...cur, text: cur.text + piece } };
        });
      } catch { /* ignore malformed frames */ }
    };

    const connect = () => {
      if (!alive) return;
      setConnection('connecting');
      const source = new EventSource(url);
      es = source;
      const bind = (name: string, fn: (me: MessageEvent) => void) => source.addEventListener(name, fn as EventListener);
      for (const t of EVENT_TYPES) bind(t, handleNamed(t));
      bind('event_start', handleStart); bind('event_delta', handleDelta);
      source.onopen = () => { if (source !== es || !alive) return; setConnection('live'); void mergeRecent().catch(() => {}); };
      source.onerror = () => {
        if (source !== es || !alive) return;
        source.close(); es = null; setConnection('reconnecting');
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(async () => {
          if (!alive || gone) return;
          try { await mergeRecent(); } catch { /* non-terminal failures still get another connection attempt */ }
          if (!alive || gone) return;
          connect();
        }, 1200);
      };
    };

    void mergeRecent().catch(() => {}).finally(() => { if (alive && !gone) connect(); });
    return () => { alive = false; window.clearTimeout(retryTimer); if (es) es.close(); setConnection('closed'); };
  }, [id, loading, loadError]);

  useEffect(() => {
    if (loading || loadError) return;
    let alive = true;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const [s, page] = await Promise.all([
          cloudApi<Session>('/sessions/' + id),
          cloudApi<EventsPage>('/sessions/' + id + '/events?limit=100&order=desc')
        ]);
        if (!alive) return;
        setSession(s); setEvents(prev => mergeEvents(prev, (page.data || []).slice().reverse()));
      } catch (e) {
        if (!alive) return;
        const gone = sessionGoneMessage(e);
        if (gone) setLoadError(gone);
        /* other transient network errors are ignored while the stream reconnects */
      }
    };
    const timer = window.setInterval(tick, 6000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [id, loading, loadError]);

  useEffect(() => { if (session && session.status !== 'running' && session.status !== 'rescheduling') setStopping(false); }, [session && session.status]);

  const streamLength = Object.values(streams).reduce((n, v) => n + v.text.length, 0);
  // Layout timing keeps newly appended user/assistant content from painting one
  // frame above the bottom and briefly revealing the detached return button.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !stickRef.current) return;
    // scrollIntoView can silently scroll an overflow-hidden layout ancestor, clipping the
    // transcript and its pending decision card. Do not keep that invisible scroll offset.
    const frame = el.closest<HTMLElement>('.session-main');
    if (frame && frame.scrollTop) frame.scrollTop = 0;
    const pendingCard = el.querySelector<HTMLElement>('.clarification-card[data-clarification-id], .tool-approval-card[data-approval-id]');
    const pendingId = pendingCard?.dataset.clarificationId || pendingCard?.dataset.approvalId || '';
    if (pendingCard && pendingId && anchoredClarificationRef.current !== pendingId) {
      anchoredClarificationRef.current = pendingId;
      // A structured question can be taller than the transcript viewport. On first appearance,
      // reveal its heading and first question instead of the footer below the fold.
      const priorBehavior = el.style.scrollBehavior;
      el.style.scrollBehavior = 'auto';
      el.scrollTop += pendingCard.getBoundingClientRect().top - el.getBoundingClientRect().top - 12;
      el.style.scrollBehavior = priorBehavior;
      // The page itself may have been scrolled while a long draft was edited. Bring the new
      // question below the sticky top bar too; an inner scroll alone could still leave it above the viewport.
      const barBottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
      // Reset frame scroll before measuring: after editing a long draft this transcript may
      // be below the sticky bar rather than above it. Put its top under the bar either way.
      const elTop = el.getBoundingClientRect().top;
      const targetTop = Math.max(0, barBottom) + 12;
      if (Math.abs(elTop - targetTop) > 1) window.scrollBy({ top: elTop - targetTop, left: 0, behavior: 'instant' });
      // Reading the form is the intended position. Do not float a return button over its questions.
      stickRef.current = false;
      if (!detachedRef.current) {
        seenBeforeDetachRef.current = conversationMessageIds(events);
        detachedRef.current = true;
        setDetached(true);
      }
      return;
    }
    if (!pendingCard) anchoredClarificationRef.current = '';
    if (revealTranscriptRef.current) {
      revealTranscriptRef.current = false;
      const box = el.getBoundingClientRect();
      const barBottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
      const visibleTop = Math.max(0, barBottom);
      // On a long draft the browser may have scrolled the page to the composer. After sending,
      // bring the whole transcript back beneath the sticky bar instead of leaving the new reply above the viewport.
      if (box.top < visibleTop || box.bottom > window.innerHeight) {
        window.scrollBy({ top: box.top - visibleTop - 12, left: 0, behavior: 'instant' });
      }
    }
    // The transcript uses smooth scrolling for user/anchor navigation. An attached
    // follow must land before paint instead of animating through off-bottom positions,
    // which would fire onScroll and flash the detached return button.
    const priorBehavior = el.style.scrollBehavior;
    el.style.scrollBehavior = 'auto';
    el.scrollTop = el.scrollHeight;
    el.style.scrollBehavior = priorBehavior;
  }, [events.length, streamLength]);

  // Native focus scrolling can bring the transcript back into the follow zone
  // while the return button is focused. When auto-reattach removes that button,
  // hand keyboard focus to the transcript instead of letting it fall to <body>.
  useEffect(() => {
    if (detached || !focusTranscriptRef.current) return;
    focusTranscriptRef.current = false;
    const active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement) return;
    scrollRef.current?.focus({ preventScroll: true });
  }, [detached]);

  const toolResults = useMemo(() => {
    const m: Record<string, ApiEvent> = {};
    for (const e of events) if (e.type === 'agent.tool_result' && e.tool_use_id) m[e.tool_use_id] = e;
    return m;
  }, [events]);
  const todoPlan = useMemo(() => findTodoPlan(events, toolResults), [events, toolResults]);
  const recordedFiles = useMemo(() => recordedSessionFiles(events, toolResults), [events, toolResults]);
  const answerRecovery = useMemo(() => findAnswerRecovery(events, hasMore), [events, hasMore]);
  const continuationOffer = useMemo(() => findContinuationOffer(events), [events]);
  const unseenMessages = useMemo(() => detached ? unseenMessageCount(events, seenBeforeDetachRef.current) : 0, [events, detached]);


  const busy = !!session && (session.status === 'running' || session.status === 'rescheduling');
  const cannotSend = !!session && (!!session.archived_at || session.status === 'terminated');
  const checkpoint = useSessionContextCheckpoint(id, session, setSession, busy, cannotSend, sending);
  const stepLimit = useSessionStepLimit(id, session, setSession, busy, cannotSend, sending);
  const toolBudget = useSessionToolBudget(id, session, setSession, busy, cannotSend, sending);
  const reasoningEffort = useSessionEffort(id, session, setSession, busy, cannotSend, sending);
  const instruction = useSessionInstructions(id, session, setSession, busy, cannotSend, sending);
  const toolControls = useSessionDisabledTools(id, session, setSession, busy, cannotSend, sending);
  const memoryStore = useSessionMemoryStore(id, session, setSession, busy, cannotSend, sending);
  const completionReminder = useCompletionReminder({ sessionId: id, title: session ? (session.title || '会话') : '', status: session?.status || '', busy, stopReason: session?.stop_reason });

  const loadOlder = async (quiet = false): Promise<boolean> => {
    if (!events.length || loadingOlderRef.current) return false;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const page = await cloudApi<EventsPage>('/sessions/' + id + '/events?limit=100&order=desc&before_id=' + encodeURIComponent(events[0].id));
      const older = (page.data || []).slice().reverse();
      // History fetched above the reader is not newly received conversation.
      for (const event of older) if (event.type === 'user.message' || event.type === 'agent.message') seenBeforeDetachRef.current.add(event.id);
      setEvents(prev => { const ids = new Set(prev.map(e => e.id)); return [...older.filter(e => !ids.has(e.id)), ...prev]; });
      setHasMore(!!page.has_more);
      return true;
    } catch (e) { if (!quiet) setActionError(errorMessage(e)); return false; }
    finally { loadingOlderRef.current = false; setLoadingOlder(false); }
  };
  loadOlderRef.current = loadOlder;

  const uploadImage = async (localId: string, file: File, name: string) => {
    try {
      const form = new FormData();
      form.append('file', file, name);
      const att = await cloudApi<any>('/files', { method: 'POST', form });
      if (removedImageIdsRef.current.has(localId)) { discardUploaded(att.id); return; }
      setPendingImages(prev => prev.map(p => p.localId === localId ? {
        ...p, status: 'ready', fileId: att.id, mimeType: att.mime_type, width: att.width, height: att.height, sizeBytes: att.size_bytes, file: undefined, error: undefined,
      } : p));
    } catch (e) {
      setPendingImages(prev => prev.map(p => p.localId === localId ? { ...p, status: 'error', error: errorMessage(e) } : p));
    }
  };

  const uploadImages = (files: File[]) => {
    if (!files.length) return;
    setActionError('');
    const current = pendingImagesRef.current;
    const slots = Math.max(0, MAX_IMAGES_PER_MESSAGE - current.length);
    if (files.length > slots) setActionError('每条消息最多添加 ' + MAX_IMAGES_PER_MESSAGE + ' 张图片。');
    let total = current.reduce((n, p) => n + (p.status === 'ready' ? (p.sizeBytes || 0) : (p.file?.size || 0)), 0);
    const accepted: PendingImage[] = [];
    for (const file of files.slice(0, slots)) {
      if (!IMAGE_MIME_TYPES.includes(file.type)) { setActionError('仅支持 PNG、JPEG、WebP、GIF 图片：' + file.name); continue; }
      if (file.size <= 0) { setActionError('图片文件为空：' + file.name); continue; }
      if (file.size > MAX_IMAGE_FILE_BYTES) { setActionError('图片 ' + file.name + ' 超过单张 7.5 MiB 上限。'); continue; }
      if (total + file.size > MAX_TOTAL_IMAGE_BYTES) { setActionError('图片 ' + file.name + ' 会使本消息附件超过 32 MiB 上限。'); continue; }
      total += file.size;
      accepted.push({ localId: 'pending_' + Date.now().toString(36) + '_' + (++imageSequence), name: file.name, previewUrl: URL.createObjectURL(file), status: 'uploading', sizeBytes: file.size, file });
    }
    if (!accepted.length) return;
    setPendingImages(prev => [...prev, ...accepted]);
    for (const item of accepted) void uploadImage(item.localId, item.file as File, item.name);
  };

  const removeImage = (localId: string) => {
    const found = pendingImagesRef.current.find(p => p.localId === localId);
    if (!found) return;
    removedImageIdsRef.current.add(localId);
    releasePreview(found.previewUrl);
    discardUploaded(found.fileId);
    setPendingImages(prev => prev.filter(p => p.localId !== localId));
  };

  const retryImage = (localId: string) => {
    const item = pendingImagesRef.current.find(p => p.localId === localId);
    if (!item || !item.file || item.status === 'uploading') return;
    setPendingImages(prev => prev.map(p => p.localId === localId ? { ...p, status: 'uploading', error: undefined } : p));
    void uploadImage(localId, item.file, item.name);
  };

  const uploadingImages = pendingImages.some(p => p.status === 'uploading');

  // The answer-only recovery sends its fixed request without touching the user's draft or images.
  const submit = async (override?: string, options: { answerOnly?: boolean } = {}) => {
    const text = (override ?? input).trim();
    const answerOnly = options.answerOnly === true;
    const ready = answerOnly ? [] : pendingImages.filter(p => p.status === 'ready' && p.fileId);
    if ((!text && !ready.length) || sending || uploadingImages || busy || cannotSend) return;
    const content: any[] = [];
    if (text) content.push({ type: 'text', text });
    for (const img of ready) content.push({ type: 'image', source: { type: 'file', file_id: img.fileId } });
    setSending(true); setActionError(''); stickRef.current = true;
    seenBeforeDetachRef.current.clear(); detachedRef.current = false; setDetached(false);
    try {
      const res = await cloudApi<{ data: ApiEvent[] }>('/sessions/' + id + '/events', { method: 'POST', body: answerOnly ? { events: [{ type: 'user.message', content }], answer_only: true } : { events: [{ type: 'user.message', content }] } });
      revealTranscriptRef.current = true;
      setEvents(prev => mergeEvents(prev, res.data || []));
      if (!answerOnly) {
        setReuseNotice(''); quoteSelection.clear(); setQuoteTarget(null);
        if (override === undefined) setInput('');
        const sent = new Set(ready.map(img => img.localId));
        for (const img of ready) releasePreview(img.previewUrl);
        setPendingImages(prev => prev.filter(img => !sent.has(img.localId)));
      }
      setSession(s => s ? { ...s, status: 'running' } : s);
      void refreshQuiet();
    } catch (e) { setActionError(errorMessage(e)); }
    finally { setSending(false); }
  };

  const loadReusedQuestion = (question: string, replaceExisting: boolean) => {
    if (replaceExisting) {
      // Pending images are never sent by reuse; discard their uploads and local previews explicitly.
      abandonPendingImages(pendingImagesRef.current);
      setPendingImages([]);
    }
    setInput(question); setActionError(''); focusComposerSoon();
    setReuseNotice(replaceExisting
      ? '已用这条提问替换草稿，尚未发送；不会产生费用。'
      : '已把这条提问载入输入框，尚未发送；可以继续编辑。');
  };
  const reuseQuestion = (question: string) => {
    if (!question.trim() || cannotSend || !session) return;
    const conflict = questionReuseConflict({ text: input, imageNames: pendingImagesRef.current.map(item => item.name) }, question);
    if (conflict) { setReuseNotice(''); setReuseConflict(conflict); return; }
    if (input === question) { focusComposerSoon(); setReuseNotice('这条提问已经在输入框里，尚未发送；可以继续编辑。'); return; }
    loadReusedQuestion(question, false);
  };
  const closeReuseQuestion = () => setReuseConflict(null);
  const confirmReuseQuestion = () => {
    const target = reuseConflict;
    if (!target) return;
    setReuseConflict(null);
    if (cannotSend) { toast('当前会话不能编辑新消息。', 'info'); return; }
    // Replace the latest local draft, including anything uploaded while the confirmation was open.
    loadReusedQuestion(target.question, true);
  };
  // A new-session restart is confirmed first, then uses the ordinary creation flow in a fresh page. The original session and its local draft are untouched.
  const startNewSessionQuestion = (question: string) => {
    if (!session || !question.trim()) return;
    setNewSessionQuestion(question.trim());
  };
  const closeNewSessionQuestion = () => setNewSessionQuestion(null);
  const confirmNewSessionQuestion = () => {
    const question = newSessionQuestion;
    if (!session || !question) return;
    const target = newSessionReuseNavigation(session, question);
    setNewSessionQuestion(null);
    if (!target) { toast('这条提问没有可复用的文字，未打开新建会话。', 'info'); return; }
    navigate(target.to, { state: target.state });
  };
  // Selected answer text is appended locally. Pending images and any earlier draft survive; nothing is sent.
  const applyAnswerQuote = (excerpt: AnswerQuoteExcerpt) => {
    setQuoteTarget(null);
    if (cannotSend) { setActionError('当前会话不能编辑草稿，未加入引用。'); return; }
    const next = appendQuoteToDraft(input, excerpt.text);
    if (next.length > MAX_SESSION_DRAFT_CHARS) {
      quoteSelection.clear();
      setActionError('加入这段引用会超过草稿 ' + MAX_SESSION_DRAFT_CHARS + ' 个字符上限；未添加引用。请先删减草稿或缩短选区。');
      return;
    }
    quoteSelection.clear();
    window.getSelection()?.removeAllRanges();
    setInput(next); setActionError('');
    setReuseNotice(excerpt.truncated
      ? '已把前 ' + ANSWER_QUOTE_MAX_CHARS + ' 个字符（末尾有省略号）追加到草稿，尚未发送；可在引用下方继续写追问。'
      : '已把所选的回答文字追加到草稿，尚未发送；可在引用下方继续写追问。');
    focusComposerSoon(true);
  };
  const applySelectedAnswerQuote = () => { const excerpt = quoteSelection.candidate; if (excerpt) applyAnswerQuote(excerpt); };
  // Choices become an ordinary editable draft only: preserve earlier text and images, never submit.
  const applyClarification = (text: string): boolean => {
    if (cannotSend || !session) { setActionError('当前会话为只读，未填入回答。'); return false; }
    if (!text.trim()) return false;
    const next = appendQuoteToDraft(input, text);
    if (next.length > MAX_SESSION_DRAFT_CHARS) {
      setActionError('填入这份结构化回答会超过草稿 ' + MAX_SESSION_DRAFT_CHARS + ' 个字符上限；未填入。请先删减草稿或缩短补充回答。');
      return false;
    }
    setInput(next); setActionError('');
    setReuseNotice('已把结构化回答填入草稿，尚未发送；可以继续修改后再发送。');
    focusComposerSoon(true);
    return true;
  };
  const openAnswerQuotePicker = (answerId: string, text: string) => {
    if (cannotSend || !text) return;
    quoteSelection.clear(); setQuoteTarget({ answerId, text });
  };
  const closeAnswerQuotePicker = () => setQuoteTarget(null);
  const toggleAnswerBookmark = async (eventId: string) => {
    const result = await bookmarks.toggle(eventId);
    if (!result.ok) toast(result.message, 'error');
  };
  // Explicit next-turn queue: only busy turns accept one text-only entry. The draft is
  // cleared only after the server confirms it; failures leave every character editable.
  const enqueueFollowup = async () => {
    const queued = session ? sessionQueuedFollowups(session) : [];
    if (queueBusyRef.current || queueEditRef.current || !session || !busy || cannotSend || sendingRef.current || uploadingImages || pendingImagesRef.current.length > 0 || queued.length >= FOLLOWUP_QUEUE_MAX_ITEMS) return;
    const text = draftTextRef.current.trim();
    if (!text) return;
    queueBusyRef.current = true; setQueueSubmitting(true); setActionError(''); setQueueNotice('');
    try {
      const res = await cloudApi<{ data: { queued: boolean; followup: QueuedFollowup | null; followups: QueuedFollowup[] }; session: Session }>('/sessions/' + id + '/followups', { method: 'POST', body: { text } });
      setSession(res.session);
      setInput(''); setReuseNotice(''); quoteSelection.clear(); setQuoteTarget(null);
      if (!res.data.queued) {
        // The running turn settled before this request landed, so the server delivered normally.
        setSession(s => s ? { ...s, status: 'running' } : s);
        toast('本轮刚刚结束，消息已直接发送，没有排队。');
        void refreshQuiet();
      }
    } catch (e) { setActionError(errorMessage(e)); void refreshQuiet(); }
    finally { queueBusyRef.current = false; setQueueSubmitting(false); }
  };
  const cancelQueuedFollowup = async (followupId: string) => {
    if (queueBusyRef.current || queueEditRef.current || !session) return;
    const queued = sessionQueuedFollowups(session);
    const item = queued.find(entry => entry.id === followupId);
    if (!item) return;
    queueBusyRef.current = true; setQueuePending({ id: followupId, action: 'cancel' }); setActionError(''); setQueueNotice('');
    try {
      const res = await cloudApi<{ data: { canceled: boolean; followup: QueuedFollowup | null; followups: QueuedFollowup[] }; session: Session }>('/sessions/' + id + '/followups/' + encodeURIComponent(followupId), { method: 'DELETE' });
      setSession(res.session);
      if (res.data.canceled && res.data.followup) {
        const restored = restoreCanceledFollowup(draftTextRef.current, res.data.followup.text);
        setInput(restored.text);
        setReuseNotice(restored.merged
          ? '已撤回这条排队消息，原文字放在现有草稿前方并保留两者，尚未发送。'
          : '已撤回这条排队消息，原文字已放回草稿，尚未发送。');
        focusComposerSoon(true);
      } else {
        // Delivery may have won the race; never claim withdrawal or overwrite a newer draft.
        toast('这条排队消息已开始发送，无法撤回。');
        void refreshQuiet();
      }
    } catch (e) { setActionError(errorMessage(e)); void refreshQuiet(); }
    finally { queueBusyRef.current = false; setQueuePending(null); }
  };
  // Pending edits live only in this composer until saved. If the server promotes or removes
  // the row first, any unsaved modification is returned to the draft instead of being lost.
  const recoverEditedFollowup = (edit: QueueEdit): boolean => {
    queueEditRef.current = null; setQueueEdit(null); setQueueEditError(''); setQueueNotice('');
    if (edit.text === edit.original) return false;
    const restored = restoreCanceledFollowup(draftTextRef.current, edit.text);
    setInput(restored.text);
    setReuseNotice(restored.merged
      ? '正在编辑的排队消息已离开队列；未保存的修改放在现有草稿前方并保留两者，尚未发送。'
      : '正在编辑的排队消息已离开队列；未保存的修改已放回草稿，尚未发送。');
    focusComposerSoon(true);
    return true;
  };
  const startQueueEdit = (followupId: string) => {
    if (queueBusyRef.current || queueEditRef.current || !session) return;
    const item = sessionQueuedFollowups(session).find(entry => entry.id === followupId);
    if (!item) return;
    const next: QueueEdit = { id: item.id, text: item.text, original: item.text };
    queueEditRef.current = next; setQueueEdit(next); setQueueEditError(''); setQueueNotice(''); setActionError('');
  };
  const changeQueueEditText = (text: string) => {
    const current = queueEditRef.current;
    if (!current) return;
    const next = { ...current, text };
    queueEditRef.current = next; setQueueEdit(next); setQueueEditError('');
  };
  const cancelQueueEdit = () => {
    if (queueBusyRef.current || !queueEditRef.current) return;
    queueEditRef.current = null; setQueueEdit(null); setQueueEditError(''); setQueueNotice('已取消编辑，排队消息保持原样。');
  };
  const saveQueueEdit = async () => {
    const edit = queueEditRef.current;
    if (!edit || queueBusyRef.current) return;
    const invalid = queuedFollowupEditError(edit.text);
    if (invalid) { setQueueEditError(invalid); return; }
    queueBusyRef.current = true; setQueuePending({ id: edit.id, action: 'save' }); setActionError(''); setQueueEditError(''); setQueueNotice('');
    try {
      const res = await cloudApi<{ data: { updated: boolean; followup: QueuedFollowup; followups: QueuedFollowup[] }; session: Session }>('/sessions/' + id + '/followups/' + encodeURIComponent(edit.id), { method: 'PATCH', body: { text: edit.text } });
      setSession(res.session);
      if (queueEditRef.current?.id === edit.id) { queueEditRef.current = null; setQueueEdit(null); }
      const position = res.data.followups.findIndex(entry => entry.id === edit.id) + 1;
      setQueueNotice('已保存第 ' + (position > 0 ? position : 1) + ' 条排队消息的修改，尚未发送。');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'followup_unavailable') {
        if (queueEditRef.current?.id === edit.id) {
          const recovered = recoverEditedFollowup(edit);
          if (!recovered) toast('正在编辑的排队消息已开始发送或离开队列，已退出编辑。');
        }
        void refreshQuiet();
      } else if (queueEditRef.current?.id === edit.id) {
        setQueueEditError(errorMessage(e));
      }
    } finally { queueBusyRef.current = false; setQueuePending(null); }
  };
  const moveQueuedFollowup = async (followupId: string, direction: 'up' | 'down') => {
    if (queueBusyRef.current || queueEditRef.current || !session) return;
    const item = sessionQueuedFollowups(session).find(entry => entry.id === followupId);
    if (!item) return;
    queueBusyRef.current = true; setQueuePending({ id: followupId, action: 'move', direction }); setActionError(''); setQueueNotice('');
    try {
      const res = await cloudApi<{ data: { moved: boolean; direction: 'up' | 'down'; followup: QueuedFollowup; followups: QueuedFollowup[] }; session: Session }>('/sessions/' + id + '/followups/' + encodeURIComponent(followupId) + '/move', { method: 'POST', body: { direction } });
      setSession(res.session);
      const position = res.data.followups.findIndex(entry => entry.id === followupId) + 1;
      setQueueNotice(res.data.moved
        ? '已将这条排队消息' + (direction === 'up' ? '上移' : '下移') + '到第 ' + (position > 0 ? position : 1) + ' 位，尚未发送。'
        : '这条排队消息已经在这一端，顺序未变。');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'followup_unavailable') {
        toast('这条排队消息已开始发送或离开队列，无法再调整顺序。');
        void refreshQuiet();
      } else {
        setActionError(errorMessage(e));
        void refreshQuiet();
      }
    } finally { queueBusyRef.current = false; setQueuePending(null); }
  };
  // Live SSE refreshes can promote the edited row while a request is in flight; preserve the
  // local unsaved text in the draft as soon as the pending row is no longer in the queue.
  useEffect(() => {
    const edit = queueEditRef.current;
    if (!edit || !session) return;
    if (sessionQueuedFollowups(session).some(entry => entry.id === edit.id)) return;
    if (queueEditRef.current?.id !== edit.id) return;
    const recovered = recoverEditedFollowup(edit);
    if (!recovered) toast('正在编辑的排队消息已开始发送或离开队列，已退出编辑。');
  }, [session]);
  const stopTurn = async () => {
    if (stopping) return;
    setStopping(true); setActionError('');
    try {
      const res = await cloudApi<any>('/sessions/' + id + '/cancel', { method: 'POST' });
      if (res && res.status === 'canceling') toast('已请求停止，等待当前回合收尾。');
      else { toast('当前没有运行中的回合。'); setStopping(false); }
      void refreshQuiet();
    } catch (e) { setActionError(errorMessage(e)); setStopping(false); }
  };

  const archive = async () => {
    setArchiving(true);
    try {
      await cloudApi('/sessions/' + id + '/archive', { method: 'POST' });
      toast('会话已归档'); void refreshBoot(); navigate('/sessions');
    } catch (e) { toast(errorMessage(e), 'error'); setArchiving(false); }
  };

  const togglePin = async () => {
    if (pinningRef.current || !session) return;
    // The feedback describes the action just taken FROM this state.
    // Deriving it from `updated` would announce the opposite transition's message.
    const toggleSuccess = sessionPinCopy(session.pinned_at).toggleSuccess;
    pinningRef.current = true; setPinning(true); setPinError('');
    try {
      const updated = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { pinned: !session.pinned_at } });
      setSession(updated);
      toast(toggleSuccess);
    } catch (e) { setPinError(errorMessage(e)); void refreshQuiet(); }
    finally { pinningRef.current = false; setPinning(false); }
  };

  const restoreSession = async () => {
    if (restoring) return;
    setRestoring(true);
    try {
      const s = await cloudApi<Session>('/sessions/' + id + '/unarchive', { method: 'POST' });
      setSession(s); toast('会话已恢复，可以继续发送消息。'); void refreshBoot();
    } catch (e) { toast(errorMessage(e), 'error'); void refreshQuiet(); }
    finally { setRestoring(false); }
  };

  const openRename = () => { setRenameValue(session?.title || ''); setRenameOpen(true); };
  const openExport = () => setExportOpen(true);
  const closeExport = () => setExportOpen(false);
  const reclaimSandbox = async () => {
    if (reclaiming) return;
    setReclaiming(true);
    try {
      const s = await cloudApi<Session>('/sessions/' + id + '/sandbox/reclaim', { method: 'POST' });
      setSession(s); setReclaimOpen(false); toast('空闲沙箱已回收，工作区文件已保留。'); void refreshBoot();
    } catch (e) { setReclaimOpen(false); toast(errorMessage(e), 'error'); void refreshQuiet(); }
    finally { setReclaiming(false); }
  };
  const rename = async () => {
    const t = renameValue.trim(); if (!t) return;
    setRenaming(true);
    try {
      const s = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { title: t } });
      setSession(prev => prev ? { ...prev, title: (s as any).title || t } : prev);
      setRenameOpen(false); toast('标题已更新'); void refreshBoot();
    } catch (e) { toast(errorMessage(e), 'error'); }
    finally { setRenaming(false); }
  };

  const changeResponseMode = async (mode: AgentResponseMode) => {
    if (modeSavingRef.current || !session || mode === session.response_mode) return;
    // These are the same boundaries the API enforces; the control stays disabled, this guards races.
    if (busy || cannotSend || sending) { setModeError(busy ? '本轮仍在进行，请等它结束后再切换答复方式。' : '当前会话不能切换答复方式。'); return; }
    modeSavingRef.current = true; setModeSaving(true); setModeError('');
    try {
      const updated = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { response_mode: mode } });
      setSession(updated);
      toast(mode === 'consult' ? '本会话已切换为咨询答复' : mode === 'direct' ? '本会话已切换为纯对话' : '本会话已切换为执行任务');
    } catch (e) { setModeError(errorMessage(e)); }
    finally { modeSavingRef.current = false; setModeSaving(false); }
  };

  const toggleWebTools = async () => {
    if (webToolsSavingRef.current || !session) return;
    if (busy || cannotSend || sending) { setWebToolsError(busy ? '本轮仍在进行，请等它结束后再调整联网工具。' : cannotSend ? '当前会话不能调整联网工具。' : '正在发送消息，请稍候再调整联网工具。'); return; }
    const enable = !session.web_tools_enabled;
    webToolsSavingRef.current = true; setWebToolsSaving(true); setWebToolsError('');
    try {
      const updated = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { web_tools_enabled: enable } });
      setSession(updated);
      toast(enable ? '已为本会话追加联网工具，未修改 Agent' : '已关闭本会话追加的联网工具');
    } catch (e) { setWebToolsError(errorMessage(e)); void refreshQuiet(); }
    finally { webToolsSavingRef.current = false; setWebToolsSaving(false); }
  };

  const toggleConfirmToolCalls = async () => {
    if (confirmSavingRef.current || !session) return;
    if (busy || cannotSend || sending) { setConfirmError(busy ? '本轮仍在进行，请等它结束后再调整执行前确认。' : cannotSend ? '当前会话不能调整执行前确认。' : '正在发送消息，请稍候再调整执行前确认。'); return; }
    const enable = !session.confirm_tool_calls;
    confirmSavingRef.current = true; setConfirmSaving(true); setConfirmError(''); setConfirmNotice('');
    try {
      const updated = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { confirm_tool_calls: enable } });
      setSession(updated);
      setConfirmNotice(enable ? '已开启本会话的执行前确认。之后 Bash、Write 和 Edit 会在执行前停下来等你决定。' : '已关闭本会话的执行前确认。');
    } catch (e) { setConfirmError(errorMessage(e)); void refreshQuiet(); }
    finally { confirmSavingRef.current = false; setConfirmSaving(false); }
  };

  /** Confirming is free and leaves the canonical approval lifecycle to SSE and the event log. */
  const decideToolApproval = async (approvalId: string, decision: 'approved' | 'denied'): Promise<string> => {
    try {
      // Interactive confirmation is an authenticated operator action (console scope), not a public model call.
      await consoleApi('/sessions/' + id + '/tool-approvals/' + encodeURIComponent(approvalId) + '/decision', { method: 'POST', body: { decision } });
      // After an anchored card the transcript was intentionally detached; resume following the continuation.
      stickRef.current = true;
      return '';
    } catch (e) { void refreshQuiet(); return errorMessage(e); }
  };

  const openBudget = () => { setBudgetError(''); setBudgetOpen(true); };
  /** Resolves to a user-facing error, or an empty string after the session has been refreshed. */
  const saveSessionModel = async (model: string | null): Promise<string> => {
    if (modelSavingRef.current) return '';
    if (!session || busy || cannotSend || sending) return busy ? '本轮尚未结束，请等它结束后再切换模型。' : '当前状态不能切换本会话模型。';
    modelSavingRef.current = true; setModelSaving(true);
    try {
      const updated = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { model } });
      setSession(updated);
      toast(model === null ? '已恢复 Agent 快照模型' : '本会话已切换为 ' + (updated._ui?.model_name || model));
      return '';
    } catch (e) { return errorMessage(e); }
    finally { modelSavingRef.current = false; setModelSaving(false); }
  };
  const clearBudgetError = () => setBudgetError('');
  const saveBudget = async (max: number | null): Promise<boolean> => {
    if (budgetSavingRef.current) return false;
    // The API is the final authority: a turn may have started since this dialog opened.
    if (!session || busy || cannotSend || sending) {
      setBudgetError(busy ? '本轮仍在进行，请等它结束后再调整预算。' : cannotSend ? '当前会话不能调整预算。' : '正在发送消息，请稍候再调整预算。');
      return false;
    }
    if (max !== null && (!Number.isFinite(max) || max <= 0)) { setBudgetError('请输入大于 0 的有效数字。'); return false; }
    budgetSavingRef.current = true; setBudgetSaving(true); setBudgetError('');
    try {
      const updated = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { budget: max === null ? null : { type: 'limit', max_credit_cost: max } } });
      setSession(updated);
      toast(max === null ? '已移除本会话的预算上限' : '本会话预算上限已更新');
      return true;
    } catch (e) { setBudgetError(errorMessage(e)); return false; }
    finally { budgetSavingRef.current = false; setBudgetSaving(false); }
  };

  const copyTranscript = async () => {
    // Never put a rejected raw protocol envelope on the clipboard as if it were an answer.
    const text = eventsToText(events.filter(e => e.type === 'user.message' || (e.type === 'agent.message' && !isLeakedToolProtocol(textOf(e.content)))));
    if (!text) { toast('还没有可以复制的对话。', 'info'); return; }
    try { await navigator.clipboard.writeText(text); toast('对话文本已复制'); }
    catch { toast('复制失败，请检查浏览器剪贴板权限。', 'error'); }
  };

  const streamEntries = Object.entries(streams).filter(([sid]) => !events.some(e => e.id === sid));
  const hasConversation = events.length > 0 || Object.keys(streams).length > 0;
  const typing = streamEntries.length > 0;
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = isNearBottom(el);
    stickRef.current = near;
    if (near) {
      if (detachedRef.current || seenBeforeDetachRef.current.size) {
        if (document.activeElement?.classList.contains('chat-jump-latest')) focusTranscriptRef.current = true;
        seenBeforeDetachRef.current.clear(); detachedRef.current = false; setDetached(false);
      }
      return;
    }
    if (!detachedRef.current) {
      seenBeforeDetachRef.current = conversationMessageIds(events);
      detachedRef.current = true; setDetached(true);
    }
  };

  // An explicit return lands immediately, reattaches following and moves focus to the transcript.
  const returnToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current = true;
    const priorBehavior = el.style.scrollBehavior;
    el.style.scrollBehavior = 'auto';
    el.scrollTop = el.scrollHeight;
    el.style.scrollBehavior = priorBehavior;
    focusTranscriptRef.current = true;
    seenBeforeDetachRef.current.clear(); detachedRef.current = false; setDetached(false);
  };

  // Reviewing dismisses the reminder inside the session, then hands focus to the transcript.
  const viewCompletionResult = () => {
    returnToLatest();
    completionReminder.dismissCompletionReminder();
    window.requestAnimationFrame(() => { scrollRef.current?.focus({ preventScroll: true }); });
  };

  return {
    returnTo,
    session, events, streams, streamEntries, toolResults, todoPlan, recordedFiles, answerRecovery, continuationOffer, hasConversation, typing,
    loading, loadError, hasMore, loadingOlder, connection, modeSaving, modeError, changeResponseMode,
    answerJump,
    completionReminderEnabled: completionReminder.completionReminderEnabled, completionReminderFinished: completionReminder.completionReminderFinished,
    toggleCompletionReminder: completionReminder.toggleCompletionReminder, dismissCompletionReminder: completionReminder.dismissCompletionReminder, viewCompletionResult,
    webToolsSaving, webToolsError, toggleWebTools,
    confirmSaving, confirmError, confirmNotice, toggleConfirmToolCalls, decideToolApproval,
    queueSubmitting, queuePending, queueEdit, queueEditError, queueNotice, enqueueFollowup, cancelQueuedFollowup, moveQueuedFollowup, startQueueEdit, changeQueueEditText, cancelQueueEdit, saveQueueEdit,
    budgetOpen, setBudgetOpen, budgetSaving, budgetError, clearBudgetError, openBudget, saveBudget,
    checkpoint: checkpoint.checkpointView, checkpointLoading: checkpoint.checkpointLoading, checkpointError: checkpoint.checkpointError, checkpointNotice: checkpoint.checkpointNotice, checkpointDialogOpen: checkpoint.checkpointDialogOpen, checkpointGenerating: checkpoint.checkpointGenerating, checkpointClearing: checkpoint.checkpointClearing, openCheckpointDialog: checkpoint.openCheckpointDialog, closeCheckpointDialog: checkpoint.closeCheckpointDialog, generateCheckpoint: checkpoint.generateCheckpoint, clearCheckpoint: checkpoint.clearCheckpoint, checkpointResetDialogOpen: checkpoint.checkpointResetDialogOpen, checkpointResetting: checkpoint.checkpointResetting, checkpointRestoring: checkpoint.checkpointRestoring, openCheckpointResetDialog: checkpoint.openCheckpointResetDialog, closeCheckpointResetDialog: checkpoint.closeCheckpointResetDialog, resetContextCheckpoint: checkpoint.resetContextCheckpoint, restoreContextCheckpoint: checkpoint.restoreContextCheckpoint,
    stepLimitDialogOpen: stepLimit.stepLimitDialogOpen, stepLimitSuggestedDraft: stepLimit.stepLimitSuggestedDraft, stepLimitSaving: stepLimit.stepLimitSaving, stepLimitError: stepLimit.stepLimitError, stepLimitNotice: stepLimit.stepLimitNotice, openStepLimitDialog: stepLimit.openStepLimitDialog, closeStepLimitDialog: stepLimit.closeStepLimitDialog, clearStepLimitError: stepLimit.clearStepLimitError, saveStepLimit: stepLimit.saveStepLimit,
    toolBudgetDialogOpen: toolBudget.toolBudgetDialogOpen, toolBudgetSuggestedDraft: toolBudget.toolBudgetSuggestedDraft, toolBudgetSaving: toolBudget.toolBudgetSaving, toolBudgetError: toolBudget.toolBudgetError, toolBudgetNotice: toolBudget.toolBudgetNotice, openToolBudgetDialog: toolBudget.openToolBudgetDialog, closeToolBudgetDialog: toolBudget.closeToolBudgetDialog, clearToolBudgetError: toolBudget.clearToolBudgetError, saveToolBudget: toolBudget.saveToolBudget,
    effortDialogOpen: reasoningEffort.effortDialogOpen, effortSaving: reasoningEffort.effortSaving, effortError: reasoningEffort.effortError, effortNotice: reasoningEffort.effortNotice, openEffortDialog: reasoningEffort.openEffortDialog, closeEffortDialog: reasoningEffort.closeEffortDialog, clearEffortError: reasoningEffort.clearEffortError, saveReasoningEffort: reasoningEffort.saveReasoningEffort,
    instructionDialogOpen: instruction.instructionDialogOpen, instructionSaving: instruction.instructionSaving, instructionError: instruction.instructionError, instructionNotice: instruction.instructionNotice, openInstructionDialog: instruction.openInstructionDialog, closeInstructionDialog: instruction.closeInstructionDialog, clearInstructionError: instruction.clearInstructionError, saveUserInstructions: instruction.saveUserInstructions,
    toolsDialogOpen: toolControls.toolsDialogOpen, toolsSaving: toolControls.toolsSaving, toolsError: toolControls.toolsError, toolsNotice: toolControls.toolsNotice, openToolsDialog: toolControls.openToolsDialog, closeToolsDialog: toolControls.closeToolsDialog, clearToolsError: toolControls.clearToolsError, saveDisabledTools: toolControls.saveDisabledTools,
    memoryDialogOpen: memoryStore.memoryDialogOpen, memorySaving: memoryStore.memorySaving, memoryError: memoryStore.memoryError, memoryNotice: memoryStore.memoryNotice, openMemoryDialog: memoryStore.openMemoryDialog, closeMemoryDialog: memoryStore.closeMemoryDialog, clearMemoryError: memoryStore.clearMemoryError, saveMemoryStore: memoryStore.saveMemoryStore,
    modelSaving, modelPickerOpen, setModelPickerOpen, saveSessionModel,
    input, setInput, draftStatus: draft.status, draftRestored: draft.restored, pendingImages, uploadingImages, uploadImages, removeImage, retryImage, sending, stopping, actionError,
    composerRef, reuseConflict, reuseNotice, reuseQuestion, closeReuseQuestion, confirmReuseQuestion,
    newSessionQuestion, startNewSessionQuestion, closeNewSessionQuestion, confirmNewSessionQuestion,
    quoteTarget, quoteSelection, applySelectedAnswerQuote, openAnswerQuotePicker, closeAnswerQuotePicker, applyAnswerQuote, applyClarification,
    archiveOpen, setArchiveOpen, archiving, restoring, reclaimOpen, setReclaimOpen, reclaiming, renameOpen, setRenameOpen, renameValue, setRenameValue, renaming,
    togglePin, pinning, pinError,
    exportOpen, openExport, closeExport,
    scrollRef, onScroll, loadOlder, submit, stopTurn, archive, restoreSession, reclaimSandbox, openRename, rename, copyTranscript,
    detached, unseenMessages, returnToLatest, outline, find,
    answerBookmarks: bookmarks.saved, answerBookmarkPending: bookmarks.pending, answerBookmarkStatus: bookmarks.status, toggleAnswerBookmark,
    conversationOnly: transcriptView.conversationOnly, toggleConversationOnly: transcriptView.toggleConversationOnly,
    largeReading: readingSize.largeReading, toggleLargeReading: readingSize.toggleLargeReading,
  };
}
