import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cloudApi, errorMessage } from '../../api';
import { useApp } from '../../store';
import type { ApiEvent, Session } from '../../types';
import { EVENT_TYPES, eventsToText, mergeEvents, type EventsPage, type StreamEntry } from './sessionModel';

export function useSessionController(id: string, starterPrompt: string) {
  const navigate = useNavigate();
  const { boot, refreshBoot, toast } = useApp();
  const [session, setSession] = useState<Session | null>(null);
  const [events, setEvents] = useState<ApiEvent[]>([]);
  const [streams, setStreams] = useState<Record<string, StreamEntry>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [connection, setConnection] = useState<'connecting' | 'live' | 'reconnecting' | 'closed'>('connecting');
  const [input, setInput] = useState(starterPrompt);
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [actionError, setActionError] = useState('');
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const prevIdRef = useRef(id);

  useEffect(() => {
    let alive = true;
    setLoading(true); setLoadError(''); setSession(null); setEvents([]); setStreams({}); setActionError(''); setStopping(false);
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
      } catch (e) { if (alive) setLoadError(errorMessage(e)); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [id]);
  // In-place navigation to another session must clear the draft. A freshly mounted session may have a template starter task.
  useEffect(() => {
    if (prevIdRef.current !== id) { prevIdRef.current = id; setInput(''); }
  }, [id]);

  useEffect(() => {
    if (!session) return;
    document.title = (session.title || '会话') + ' · YangCloud';
    return () => { document.title = 'YangCloud · Cloud Agents'; };
  }, [session && session.title]);

  const refreshQuiet = async () => {
    try { const s = await cloudApi<Session>('/sessions/' + id); setSession(s); } catch { /* the stream keeps working independently */ }
  };

  useEffect(() => {
    if (loading || loadError) return;
    let alive = true;
    let es: EventSource | null = null;
    let retryTimer = 0;
    const url = '/api/v1/cloud/sessions/' + id + '/events/stream?event_deltas[]=agent.message&event_deltas[]=agent.thinking';

    const mergeRecent = async () => {
      const page = await cloudApi<EventsPage>('/sessions/' + id + '/events?limit=100&order=desc');
      if (!alive) return;
      setEvents(prev => mergeEvents(prev, (page.data || []).slice().reverse()));
    };

    const handleNamed = (type: string) => (me: MessageEvent) => {
      let data: any;
      try { data = JSON.parse(me.data); } catch { return; }
      if (!data || !data.id) return;
      if (type === 'agent.message' || type === 'agent.thinking') {
        setStreams(prev => { if (!prev[data.id]) return prev; const next = { ...prev }; delete next[data.id]; return next; });
      }
      setEvents(prev => prev.some(x => x.id === data.id) ? prev : [...prev, data as ApiEvent]);
      if (type === 'session.status_running') setSession(s => s ? { ...s, status: 'running' } : s);
      if (type === 'session.status_rescheduled') setSession(s => s ? { ...s, status: 'rescheduling' } : s);
      if (type === 'session.status_terminated') setSession(s => s ? { ...s, status: 'terminated' } : s);
      if (type === 'session.status_idle') { setSession(s => s ? { ...s, status: 'idle', stop_reason: data.stop_reason || s.stop_reason } : s); setStopping(false); }
      if (type === 'session.updated' && typeof data.title === 'string') setSession(s => s ? { ...s, title: data.title } : s);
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
          if (!alive) return;
          try { await mergeRecent(); } catch { /* the next connection attempt will retry again */ }
          connect();
        }, 1200);
      };
    };

    void mergeRecent().catch(() => {}).finally(() => { if (alive) connect(); });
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
      } catch { /* transient network errors are ignored while the stream reconnects */ }
    };
    const timer = window.setInterval(tick, 6000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [id, loading, loadError]);

  useEffect(() => { if (session && session.status !== 'running' && session.status !== 'rescheduling') setStopping(false); }, [session && session.status]);

  const streamLength = Object.values(streams).reduce((n, v) => n + v.text.length, 0);
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [events.length, streamLength]);

  const toolResults = useMemo(() => {
    const m: Record<string, ApiEvent> = {};
    for (const e of events) if (e.type === 'agent.tool_result' && e.tool_use_id) m[e.tool_use_id] = e;
    return m;
  }, [events]);


  const busy = !!session && (session.status === 'running' || session.status === 'rescheduling');
  const cannotSend = !!session && (!!session.archived_at || session.status === 'terminated');

  const loadOlder = async () => {
    if (!events.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await cloudApi<EventsPage>('/sessions/' + id + '/events?limit=100&order=desc&before_id=' + encodeURIComponent(events[0].id));
      const older = (page.data || []).slice().reverse();
      setEvents(prev => { const ids = new Set(prev.map(e => e.id)); return [...older.filter(e => !ids.has(e.id)), ...prev]; });
      setHasMore(!!page.has_more);
    } catch (e) { setActionError(errorMessage(e)); }
    finally { setLoadingOlder(false); }
  };

  const submit = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || sending || busy || cannotSend) return;
    setSending(true); setActionError(''); stickRef.current = true;
    try {
      const res = await cloudApi<{ data: ApiEvent[] }>('/sessions/' + id + '/events', { method: 'POST', body: { events: [{ type: 'user.message', content: [{ type: 'text', text }] }] } });
      setEvents(prev => mergeEvents(prev, res.data || []));
      if (override === undefined) setInput('');
      setSession(s => s ? { ...s, status: 'running' } : s);
      void refreshQuiet();
    } catch (e) { setActionError(errorMessage(e)); }
    finally { setSending(false); }
  };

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

  const openRename = () => { setRenameValue(session?.title || ''); setRenameOpen(true); };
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

  const copyTranscript = async () => {
    const text = eventsToText(events.filter(e => e.type === 'user.message' || e.type === 'agent.message'));
    if (!text) { toast('还没有可以复制的对话。', 'info'); return; }
    try { await navigator.clipboard.writeText(text); toast('对话文本已复制'); }
    catch { toast('复制失败，请检查浏览器剪贴板权限。', 'error'); }
  };

  const streamEntries = Object.entries(streams).filter(([sid]) => !events.some(e => e.id === sid));
  const hasConversation = events.length > 0 || Object.keys(streams).length > 0;
  const typing = streamEntries.length > 0;
  const onScroll = () => {
    const el = scrollRef.current;
    if (el) stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
  };

  return {
    session, events, streams, streamEntries, toolResults, hasConversation, typing,
    loading, loadError, hasMore, loadingOlder, connection,
    input, setInput, sending, stopping, actionError,
    archiveOpen, setArchiveOpen, archiving, renameOpen, setRenameOpen, renameValue, setRenameValue, renaming,
    scrollRef, onScroll, loadOlder, submit, stopTurn, archive, openRename, rename, copyTranscript,
  };
}