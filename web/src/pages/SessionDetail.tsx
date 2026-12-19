import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertCircle, Archive, ArrowLeft, ArrowUpRight, ChevronDown, Clock, Coins, Cpu, ExternalLink, Folder, Pencil, RotateCcw, Send, Square, Terminal, Wrench } from 'lucide-react';
import { cloudApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { ApiEvent, Session } from '../types';
import { AgentGlyph, Button, ConfirmModal, CopyButton, Field, LoadingBlock, Modal, StatusBadge, cx } from '../components';
import { credits, duration, extractText, formatDateTime, shortId, timeAgo, tokens } from '../util';

const EVENT_TYPES = [
  'user.message', 'user.interrupt', 'user.tool_confirmation', 'user.tool_result', 'user.custom_tool_result', 'user.define_outcome', 'system.message',
  'agent.message', 'agent.thinking', 'agent.tool_use', 'agent.tool_result', 'agent.mcp_tool_use', 'agent.mcp_tool_result', 'agent.custom_tool_use', 'agent.thread_context_compacted', 'agent.thread_message_sent', 'agent.thread_message_received', 'agent.artifact_delivered',
  'session.status_running', 'session.status_idle', 'session.status_rescheduled', 'session.status_terminated', 'session.error', 'session.usage', 'session.updated', 'session.deleted',
  'session.thread_created', 'session.thread_status_running', 'session.thread_status_rescheduled', 'session.thread_status_idle', 'session.thread_status_terminated', 'session.thread_status_idle',
  'span.model_request_start', 'span.model_request_end', 'span.outcome_evaluation_start', 'span.outcome_evaluation_ongoing', 'span.outcome_evaluation_end'
];

const STOP_LABELS: Record<string, string> = { end_turn: '任务完成', max_tokens: '达到输出上限', max_turns: '达到最大轮数', cancelled: '已停止', error: '执行出错', retries_exhausted: '重试次数用尽', budget_reached: '达到预算上限', requires_action: '需要你的操作' };
const SUGGESTIONS = [
  '浏览当前工作区，帮我总结这个项目的情况，并给出三条改进建议。',
  '写一个 Python 脚本生成过去 12 个月的模拟销售数据，做趋势分析，把结果保存成 Markdown 报告。',
  '创建一个简洁的个人介绍页面，包含响应式样式，并写一段简短的使用说明。'
];

type StreamEntry = { type: string; text: string };
type EventsPage = { data: ApiEvent[]; has_more?: boolean };

function mergeEvents(prev: ApiEvent[], incoming: ApiEvent[]): ApiEvent[] {
  const seen = new Set(prev.map(e => e.id));
  const add = incoming.filter(e => e && e.id && !seen.has(e.id));
  return add.length ? [...prev, ...add] : prev;
}

function stopLabel(reason: any): string {
  const t = typeof reason === 'string' ? reason : reason && reason.type;
  return t ? (STOP_LABELS[t] || String(t)) : '';
}

function textOf(value: any): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return extractText(value);
  return value == null ? '' : String(value);
}

function toolSummary(name: string, input: any): string {
  if (!input || typeof input !== 'object') return String(input ?? '');
  let s = '';
  if (name === 'Bash' && input.command) s = String(input.command).split(String.fromCharCode(10))[0];
  else if (input.file_path) s = String(input.file_path);
  else if (input.pattern) s = String(input.pattern) + (input.path ? ' · ' + input.path : '');
  else if (input.command) s = String(input.command);
  else s = JSON.stringify(input);
  return s.length > 150 ? s.slice(0, 150) + '…' : s;
}

function eventsToText(events: ApiEvent[]): string {
  return events.map(e => (e.type === 'user.message' ? '用户：' : '智能体：') + textOf(e.content)).join(String.fromCharCode(10));
}

export default function SessionDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const starterPrompt = typeof (location.state as any)?.starterPrompt === 'string' ? (location.state as any).starterPrompt as string : '';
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
    if (!starterPrompt) return;
    navigate(location.pathname, { replace: true, state: null });
    // One-shot navigation state is consumed after seeding the composer; it is never auto-sent.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

  if (loading) return <div className="page"><LoadingBlock label="正在加载会话…" /></div>;
  if (loadError || !session) return <div className="page"><div className="notice notice-error"><AlertCircle size={16} /> {loadError || '找不到这个会话。'} <Link to="/sessions">返回会话列表</Link></div></div>;

  const status = session.status;
  const busy = status === 'running' || status === 'rescheduling';
  const archived = !!session.archived_at;
  const terminated = status === 'terminated';
  const cannotSend = archived || terminated;
  const env = boot ? boot.environments.find(e => e.id === session.environment_id) : null;
  const usage = session.usage || { model_credits: 0, sandbox_runtime_credits: 0, tool_credits: {}, total_credits: 0 };
  const budgetMax = session.budget && session.budget.max_credit_cost != null ? Number(session.budget.max_credit_cost) : null;
  const usedPct = budgetMax && budgetMax > 0 ? Math.min(100, (Number(usage.total_credits || 0) / budgetMax) * 100) : 0;
  const liveLabel = connection === 'live' ? '实时连接' : connection === 'reconnecting' ? '正在重连…' : connection === 'connecting' ? '正在连接…' : '未连接';
  const modelName = session._ui?.model_name || session.agent?.model?.id || '';
  const stop = stopLabel(session.stop_reason);
  const hasConversation = events.length > 0 || Object.keys(streams).length > 0;
  const streamEntries = Object.entries(streams).filter(([sid]) => !events.some(e => e.id === sid));

  const onScroll = () => {
    const el = scrollRef.current;
    if (el) stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
  };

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

  const openRename = () => { setRenameValue(session.title || ''); setRenameOpen(true); };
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

  const typing = streamEntries.length > 0;

  return (
    <div className="page session-page">
      <div className="session-topline">
        <Link className="back-link" to="/sessions"><ArrowLeft size={15} /> 全部会话</Link>
        <div className="session-actions">
          <Button variant="ghost" size="sm" onClick={copyTranscript}>复制对话</Button>
          <Button variant="outline" size="sm" onClick={openRename} disabled={archived}><Pencil size={14} /> 重命名</Button>
          <Button variant="outline" size="sm" onClick={() => setArchiveOpen(true)} disabled={archived || status !== 'idle'}><Archive size={14} /> 归档</Button>
        </div>
      </div>

      <header className="session-head card">
        <AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="md" />
        <div className="session-head-copy">
          <div className="session-title-row">
            <h1>{session.title || '未命名会话'}</h1>
            {archived ? <span className="pill pill-slate">已归档</span> : <StatusBadge status={status} />}
          </div>
          <div className="session-meta">
            <Link to={'/agents/' + (session.agent?.id || '')} className="text-link">{session.agent?.name || session._ui?.agent_name || '智能体'}</Link>
            <span className="meta-sep">/</span>
            <span className="model-text">{modelName}</span>
            <span className="meta-sep">/</span>
            <span>{shortId(session.id)}</span>
            <CopyButton text={session.id} ariaLabel="复制会话 ID" />
          </div>
        </div>
        <div className="session-head-side">
          <div className={'live-state live-' + connection}><span className="live-dot" />{liveLabel}</div>
          <div className="session-updated">{session.updated_at ? timeAgo(session.updated_at) + '更新' : ''}</div>
        </div>
      </header>

      <div className="session-layout">
        <section className="session-main card">
          <div className="stream-toolbar">
            <div className="stream-toolbar-left">
              {busy ? <span className="stream-busy"><RotateCcw size={13} className="spin" /> {status === 'rescheduling' ? '遇到临时错误，正在重试…' : '智能体正在工作，请稍候…'}</span> : <span className="stream-idle">本轮已结束，输入消息开始下一轮</span>}
            </div>
            <span className="stream-count">{events.length} 条事件 · 仅显示最近历史{hasMore ? '（可加载更早）' : ''}</span>
          </div>

          <div className="chat-scroll" ref={scrollRef} onScroll={onScroll}>
            {hasMore ? <div className="load-older"><Button variant="ghost" size="sm" loading={loadingOlder} onClick={loadOlder}>加载更早历史</Button></div> : null}
            {!hasConversation ? (
              <div className="chat-welcome">
                <div className="chat-welcome-orb"><AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="lg" /></div>
                <h2>今天想让 {session.agent?.name || '智能体'} 做什么？</h2>
                <p>它会在隔离的 Docker 沙箱里实际读写文件、运行命令，并且把每一步告诉你。</p>
                <div className="suggestion-list">
                  {SUGGESTIONS.map(s => <button key={s} type="button" className="suggestion" disabled={cannotSend || sending} onClick={() => submit(s)}>{s}<ArrowUpRight size={15} /></button>)}
                </div>
              </div>
            ) : (
              <div className="chat-timeline">
                {events.map(ev => {
                  if (ev.type === 'user.message') {
                    const text = textOf(ev.content);
                    if (!text) return null;
                    return (
                      <div className="chat-msg chat-msg-user" key={ev.id}>
                        <div className="chat-msg-main">
                          <div className="chat-meta"><span>{ev.processed_at ? formatDateTime(ev.processed_at) : ''}</span><span>你</span></div>
                          <div className="chat-bubble user-bubble">{text.split(String.fromCharCode(10)).map((line, i) => <span key={i}>{line}<br /></span>)}</div>
                        </div>
                        <div className="chat-avatar user-avatar">你</div>
                      </div>
                    );
                  }
                  if (ev.type === 'agent.message') {
                    const text = textOf(ev.content);
                    if (!text) return null;
                    return (
                      <div className="chat-msg chat-msg-agent" key={ev.id}>
                        <div className="chat-avatar assistant-avatar"><AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="sm" /></div>
                        <div className="chat-msg-main">
                          <div className="chat-meta"><span>{session.agent?.name || '智能体'}</span></div>
                          <div className="chat-bubble agent-bubble markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown></div>
                        </div>
                      </div>
                    );
                  }
                  if (ev.type === 'agent.tool_use') {
                    const res = toolResults[ev.id];
                    const resultText = res ? textOf(res.content) : '';
                    const isError = !!(res && res.is_error);
                    const arg = ev.input && typeof ev.input === 'object' ? ev.input : {};
                    const argKeys = Object.keys(arg);
                    return (
                      <details className={cx('tool-card', isError && 'tool-error')} key={ev.id} open={isError || undefined}>
                        <summary className="tool-summary">
                          <span className="tool-ic"><Terminal size={15} /></span>
                          <span className="tool-name">{ev.name}</span>
                          <code className="tool-cmd">{toolSummary(ev.name, ev.input)}</code>
                          <span className={cx('tool-state', !res ? 'running' : isError ? 'err' : 'ok')}>{!res ? '运行中…' : isError ? '执行出错' : '已完成'}</span>
                          <ChevronDown size={15} className="tool-chevron" />
                        </summary>
                        <div className="tool-body">
                          <div className="tool-block-label">调用参数</div>
                          {argKeys.length === 0 ? <pre className="tool-pre">（无参数）</pre> : (
                            <dl className="tool-args">
                              {argKeys.map(k => <div key={k}><dt>{k}</dt><dd><pre className="tool-pre">{typeof arg[k] === 'string' ? arg[k] : JSON.stringify(arg[k], null, 2)}</pre></dd></div>)}
                            </dl>
                          )}
                          <div className="tool-block-label">执行结果{res ? (isError ? ' · 错误' : '') : ' · 等待中'}</div>
                          <pre className={cx('tool-pre', 'tool-result', isError && 'is-error')}>{res ? resultText || '（没有输出）' : '工具正在沙箱中执行…'}</pre>
                        </div>
                      </details>
                    );
                  }
                  if (ev.type === 'session.error') {
                    const message = ev.error && ev.error.message ? String(ev.error.message) : '模型调用或执行过程中发生未知错误。';
                    const kind = ev.error && ev.error.type ? String(ev.error.type) : 'unknown_error';
                    return <div className="chat-error-card" key={ev.id}><div className="chat-error-title"><AlertCircle size={16} /> 运行出错 · {kind}</div><div className="chat-error-msg">{message}</div></div>;
                  }
                  if (ev.type === 'session.status_idle') {
                    const label = stopLabel(ev.stop_reason) || '本轮结束';
                    const stoppedByCancel = !!ev.stop_reason && ev.stop_reason.type === 'cancelled';
                    return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">{stoppedByCancel ? '已停止本轮' : '本轮结束 · ' + label}{ev.stop_reason && ev.stop_reason.type === 'budget_reached' ? ' · 可在右侧查看预算' : ''}</span><span className="chat-divider-line" /></div>;
                  }
                  if (ev.type === 'session.status_rescheduled') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">临时错误，正在重新调度…</span><span className="chat-divider-line" /></div>;
                  if (ev.type === 'session.status_terminated') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">会话已终止</span><span className="chat-divider-line" /></div>;
                  if (ev.type === 'user.interrupt') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">你请求停止本轮</span><span className="chat-divider-line" /></div>;
                  return null;
                })}

                {streamEntries.map(([sid, st]) => st.type === 'agent.thinking' ? (
                  <div className="chat-thinking" key={'thinking-' + sid}><span className="thinking-dots"><i /><i /><i /></span> 正在思考…</div>
                ) : (
                  <div className="chat-msg chat-msg-agent chat-streaming" key={'stream-' + sid}>
                    <div className="chat-avatar assistant-avatar"><AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="sm" /></div>
                    <div className="chat-msg-main">
                      <div className="chat-meta"><span>{session.agent?.name || '智能体'}</span><span>正在输出</span></div>
                      <div className="chat-bubble agent-bubble markdown-body">
                        {st.text ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{st.text}</ReactMarkdown> : <span className="thinking-dots"><i /><i /><i /></span>}
                        <span className="stream-caret" />
                      </div>
                    </div>
                  </div>
                ))}
                {!typing && busy ? <div className="chat-pending"><span className="thinking-dots"><i /><i /><i /></span> 等待智能体继续…</div> : null}
              </div>
            )}
          </div>

          <div className="composer-area">
            {actionError ? <div className="composer-error"><AlertCircle size={14} /> {actionError}</div> : null}
            {archived ? <div className="composer-locked"><Archive size={15} /> 这个会话已归档，历史记录仍然可以查看，但不能再发送消息。</div> : null}
            {terminated ? <div className="composer-locked"><AlertCircle size={15} /> 这个会话已经终止，请创建一个新会话来继续。</div> : null}
            <div className={cx('composer-box', busy && 'is-busy')}>
              <textarea className="composer-input" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy) void submit(); } }} rows={2} disabled={cannotSend} placeholder={cannotSend ? '这个会话不能继续发送消息。' : busy ? '智能体正在工作… 你可以先把下一条消息写在这里' : '告诉智能体要做什么，Enter 发送，Shift + Enter 换行…'} />
              <div className="composer-foot">
                <div className="composer-hints"><span><span className="kbd-mini">Enter</span> 发送</span><span><span className="kbd-mini">Shift</span> + <span className="kbd-mini">Enter</span> 换行</span><span className="composer-model">{modelName}</span></div>
                <div className="composer-actions">
                  {busy ? <Button variant="outline" size="sm" onClick={stopTurn} loading={stopping} disabled={stopping}><Square size={12} /> 停止本轮</Button> : <Button variant="primary" size="sm" onClick={() => submit()} loading={sending} disabled={cannotSend || !input.trim()}><Send size={14} /> 发送</Button>}
                </div>
              </div>
            </div>
          </div>
        </section>

        <aside className="session-aside" aria-label="会话用量与信息">
          <section className="aside-card">
            <div className="aside-card-title"><Coins size={15} /> 用量</div>
            <div className="credit-hero"><span>累计 Credits</span><b>{credits(Number(usage.total_credits || 0))}</b></div>
            {budgetMax != null ? <div className="budget-user"><div className="budget-user-row"><span>预算上限</span><b>{credits(budgetMax)} credits</b></div><div className="budget-track"><span style={{ width: usedPct + '%' }} /></div><small>已使用 {usedPct.toFixed(1)}%</small></div> : <div className="budget-none">未设置预算上限</div>}
            <div className="kv-list">
              <div><span>模型 Credits</span><b>{credits(Number(usage.model_credits || 0))}</b></div>
              <div><span>沙箱 Credits</span><b>{credits(Number(usage.sandbox_runtime_credits || 0))}</b></div>
              <div><span>输入 tokens</span><b>{tokens(Number(session.input_tokens || 0))}</b></div>
              <div><span>输出 tokens</span><b>{tokens(Number(session.output_tokens || 0))}</b></div>
            </div>
            <Link to="/usage" className="aside-link">查看用量明细 <ArrowUpRight size={13} /></Link>
          </section>

          <section className="aside-card">
            <div className="aside-card-title"><Clock size={15} /> 运行</div>
            <div className="kv-list">
              <div><span>状态</span><b>{archived ? '已归档' : status === 'idle' ? '空闲' : status === 'running' ? '运行中' : status === 'rescheduling' ? '重新调度' : status === 'terminated' ? '已终止' : status}</b></div>
              <div><span>活跃时长</span><b>{duration(Number(session.stats && session.stats.active_seconds || 0))}</b></div>
              <div><span>生命周期</span><b>{duration(Number(session.stats && session.stats.duration_seconds || 0))}</b></div>
              {stop ? <div><span>结束原因</span><b>{stop}</b></div> : null}
            </div>
            <div className="aside-note">模型按实际 token 目录成本结算，沙箱空闲时不计费。</div>
          </section>

          <section className="aside-card">
            <div className="aside-card-title"><Cpu size={15} /> 执行环境</div>
            {env ? <><div className="env-title">{env.name}</div><div className="env-chips"><span>{env.cpu} CPU</span><span>{env.memory_mb} MB</span><span>{env.timeout_s}s</span><span>{env.network === 'disabled' ? '离线' : '联网'}</span></div><code className="env-image">{env.image}</code></> : <div className="aside-note">环境 ID：{session.environment_id || '—'}</div>}
            <Link to="/environments" className="aside-link">管理环境 <ArrowUpRight size={13} /></Link>
          </section>

          <section className="aside-card">
            <div className="aside-card-title"><Folder size={15} /> 工作区文件</div>
            <p className="aside-note">智能体在隔离沙箱的 /workspace 中创建和修改的文件会持久保存在这里，会话结束后仍然可以查看。</p>
            <Link to={'/files?session=' + session.id} className="btn btn-outline btn-sm aside-file-link"><Folder size={14} /> 打开文件工作区</Link>
          </section>
        </aside>
      </div>

      <ConfirmModal open={archiveOpen} onClose={() => setArchiveOpen(false)} onConfirm={archive} title="归档这个会话？" description="归档后将不再接受新消息，默认会话列表也不再显示它。历史事件与工作区文件会保留。" confirmLabel="确认归档" danger loading={archiving} />
      <Modal open={renameOpen} onClose={() => setRenameOpen(false)} title="重命名会话" size="sm" footer={<><Button onClick={() => setRenameOpen(false)}>取消</Button><Button variant="primary" onClick={rename} loading={renaming} disabled={!renameValue.trim()}>保存</Button></>}>
        <Field label="会话标题" required><input className="input" autoFocus value={renameValue} onChange={e => setRenameValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void rename(); }} maxLength={200} placeholder="例如：搭建一个个人博客" /></Field>
      </Modal>
    </div>
  );
}
