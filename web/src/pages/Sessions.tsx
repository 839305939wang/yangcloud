import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Archive, ArrowUpRight, MessageSquareText, Pin, Plus, RefreshCw, Search } from 'lucide-react';
import { consoleApi } from '../api';
import type { PageResponse, Session } from '../types';
import NewSessionModal from './NewSessionModal';
import { AgentGlyph, Button, EmptyState, LoadingBlock, PageHeader, Pagination, StatusBadge, cx, useDebouncedValue, usePagedQuery } from '../components';
import { credits, shortId, timeAgo, tokens } from '../util';
import SessionSearchMatches from '../features/session/SessionSearchMatches';
import { mergeSessionBrowseSearch, parseSessionBrowse, sessionBrowseHref, sessionBrowseSearch } from '../features/session/sessionBrowse';

type Tab = 'all' | 'active' | 'idle' | 'archived';
type SessionCounts = { all: number; active: number; idle: number; archived: number };
type SessionPage = PageResponse<Session> & { counts: SessionCounts };
const TABS: { key: Tab; label: string }[] = [
  { key: 'all', label: '全部' }, { key: 'active', label: '运行中' }, { key: 'idle', label: '空闲' }, { key: 'archived', label: '已归档' }
];
const EMPTY_COUNTS: SessionCounts = { all: 0, active: 0, idle: 0, archived: 0 };

export default function SessionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const initialBrowse = useRef(parseSessionBrowse(location.search)).current;
  const modalOpen = searchParams.get('new') === '1';
  const presetAgent = searchParams.get('agent');
  const presetEnvironment = searchParams.get('environment');
  const presetMemory = searchParams.get('memory');
  const navState = (location.state || {}) as { starterPrompt?: string; starterTitle?: string; starterOriginTitle?: string };
  const [tab, setTab] = useState<Tab>(initialBrowse.tab);
  const [search, setSearch] = useState(initialBrowse.q);
  const query = useDebouncedValue(search.trim(), 240);
  const searchSettling = search.trim() !== query;
  const paged = usePagedQuery<Session, SessionPage>((page, size, signal) => {
    const params = new URLSearchParams({ page: String(page), page_size: String(size), status: tab });
    if (query) params.set('q', query);
    return consoleApi<SessionPage>('/sessions?' + params.toString(), { signal });
  }, [tab, query], initialBrowse.pageSize, initialBrowse.page);
  const browse = { q: query, tab, page: paged.page, pageSize: paged.pageSize };
  // URL is also an input: in-app links, back/forward or direct edits can change this same directory view.
  const syncedBrowseRef = useRef(location.search);
  const returnContextRef = useRef(sessionBrowseHref(initialBrowse));
  returnContextRef.current = sessionBrowseHref(browse);
  useEffect(() => {
    if (location.pathname !== '/sessions') return;
    const incoming = parseSessionBrowse(location.search);
    const fromCanonical = sessionBrowseSearch(incoming);
    if (fromCanonical !== syncedBrowseRef.current) {
      // Adopt an external navigation (for example the sidebar link to /sessions) before local state writes back over it.
      syncedBrowseRef.current = fromCanonical;
      setSearch(incoming.q); setTab(incoming.tab);
      const sizeChanged = incoming.pageSize !== paged.pageSize;
      if (sizeChanged) paged.setPageSize(incoming.pageSize);
      // setPageSize resets to page 1, so apply the requested page afterwards (including unchanged non-default sizes).
      if (sizeChanged || incoming.page !== paged.page) paged.setPage(incoming.page);
      const merged = mergeSessionBrowseSearch(location.search, incoming);
      if (location.search !== merged) navigate('/sessions' + merged, { replace: true, state: location.state });
      return;
    }
    if (searchSettling) return;
    const next = sessionBrowseSearch(browse);
    if (next !== fromCanonical) {
      syncedBrowseRef.current = next;
      navigate('/sessions' + mergeSessionBrowseSearch(location.search, browse), { replace: true, state: location.state });
    }
  }, [location.pathname, location.search, searchSettling, query, tab, paged.page, paged.pageSize, navigate]);
  const reloadRef = useRef(paged.reload); reloadRef.current = paged.reload;
  useEffect(() => {
    const onFocus = () => { if (document.visibilityState === 'visible') reloadRef.current(); };
    document.addEventListener('visibilitychange', onFocus);
    return () => document.removeEventListener('visibilitychange', onFocus);
  }, []);
  const sessions = paged.data;
  const counts = paged.response?.counts || EMPTY_COUNTS;
  const loading = paged.loading && !paged.response;
  const refreshing = paged.loading && !!paged.response;
  const loadError = paged.error;
  const pagination = paged.pagination;

  const showModal = () => { const next = new URLSearchParams(searchParams); next.set('new', '1'); setSearchParams(next, { replace: true }); };
  const closeModal = () => { const next = new URLSearchParams(searchParams); next.delete('new'); next.delete('agent'); next.delete('environment'); next.delete('memory'); setSearchParams(next, { replace: true, state: null }); };
  const chooseTab = (next: Tab) => { setTab(next); paged.setPage(1); };
  const clearFilters = () => { setSearch(''); setTab('all'); paged.setPage(1); };

  return (
    <div className="page sessions-page">
      <PageHeader eyebrow="CONVERSATIONS" title="会话" description="给智能体一个任务，它会读取上下文、调用工具，在独立沙箱中把事情做完。" actions={<><Button variant="ghost" size="md" onClick={paged.reload} loading={refreshing}><RefreshCw size={15} /> 刷新</Button><Button variant="primary" onClick={showModal}><Plus size={16} /> 新建会话</Button></>} />

      <div className="list-toolbar">
        <div className="tab-row" role="group" aria-label="会话筛选">
          {TABS.map(t => <button key={t.key} type="button" aria-pressed={tab === t.key} className={cx('tab-pill', tab === t.key && 'active')} onClick={() => chooseTab(t.key)}>{t.label}<span className="tab-count">{counts[t.key]}</span></button>)}
        </div>
        <div className="search-box">
          <Search size={15} />
          <input value={search} maxLength={120} onChange={e => { setSearch(e.target.value); paged.setPage(1); }} placeholder="搜索标题、对话内容、ID 或模型…" aria-label="搜索会话" title="搜索标题、ID、智能体、模型，以及你和智能体消息中的文字（最多 120 个字符）。搜索、筛选和页码会保存在地址里。工具内部记录不在搜索范围内。" />
        </div>
      </div>

      {loading ? <LoadingBlock label="正在读取会话…" /> : !paged.response && loadError ? (
        <div className="notice notice-error"><AlertCircle size={16} /> <span>{loadError}</span><Button variant="ghost" size="sm" onClick={paged.reload}>重试</Button></div>
      ) : counts.all === 0 && counts.archived === 0 ? (
        <div className="card sessions-empty-wrap"><EmptyState icon={<MessageSquareText size={28} />} title="还没有会话" description="选一位智能体，给它一个任务。第一次对话会在全新的隔离沙箱里开始，你可以实时看到每一步。" action={<Button variant="primary" onClick={showModal}><Plus size={16} /> 新建第一个会话</Button>} /></div>
      ) : sessions.length === 0 ? (
        tab === 'all' && counts.archived > 0 && !query ? (
          <div className="card sessions-empty-wrap"><EmptyState icon={<Archive size={26} />} title="暂无活跃会话" description="其他会话已归档，可随时查看并恢复。恢复后会话历史和文件仍会保留。" action={<Button variant="outline" onClick={() => chooseTab('archived')}>查看已归档会话</Button>} /></div>
        ) : (
          <div className="card sessions-empty-wrap"><EmptyState icon={<Search size={26} />} title="没有符合条件的会话" description="可搜索标题、ID、智能体、模型，以及你和智能体的文字消息。换个关键词或筛选条件试试。" action={<Button variant="outline" onClick={clearFilters}>清除筛选</Button>} /></div>
        )
      ) : (
        <div className="session-list">
          {loadError ? <div className="notice notice-error" role="alert"><AlertCircle size={16} /> <span>{loadError}</span><Button variant="ghost" size="sm" onClick={paged.reload}>重试</Button></div> : null}
          <div className={cx('session-list-head', paged.loading && 'is-loading')}>
            <span>会话</span><span className="col-status">状态</span><span>Credits</span><span>Tokens</span><span>最近更新</span><span />
          </div>
          {sessions.map(s => (
            <article className={cx('session-row-card card', s.archived_at && 'is-archived')} key={s.id}>
              <Link className="session-row-cover" to={'/sessions/' + encodeURIComponent(s.id)} state={{ fromSessions: returnContextRef.current }} aria-label={'打开会话：' + (s.title || '未命名会话')} title="打开会话（不定位到具体消息）" />
              <div className="session-row-identity">
                <AgentGlyph icon={s._ui?.icon || s.agent?.icon} color={s._ui?.color || s.agent?.color} size="md" />
                <div className="session-row-copy">
                  <div className="session-row-heading">
                    <h2 title={s.title || '未命名会话'}>{s.title || '未命名会话'}</h2>
                    {s.pinned_at ? <span className="session-row-pin"><Pin size={11} aria-hidden="true" />置顶</span> : null}
                  </div>
                  <div className="session-row-sub">
                    <span>{s.agent?.name || s._ui?.agent_name || '智能体'}</span>
                    <span className="sub-dot" />
                    <span>{s._ui?.model_name || s.agent?.model?.id || '—'}</span>
                    <span className="sub-dot" />
                    <code>{shortId(s.id)}</code>
                  </div>
                  <SessionSearchMatches sessionId={s.id} matches={s.matches} returnTo={returnContextRef.current} />
                </div>
              </div>
              <div className="session-row-status">{s.archived_at ? <span className="pill pill-slate">已归档</span> : <StatusBadge status={s.status} />}</div>
              <div className="session-row-stat"><b>{credits(Number(s.usage?.total_credits || 0))}</b><small>credits</small></div>
              <div className="session-row-stat"><b>{tokens(Number(s.input_tokens || 0) + Number(s.output_tokens || 0))}</b><small>tokens</small></div>
              <div className="session-row-time"><span>{timeAgo(s.updated_at)}</span>{s.stop_reason?.type === 'error' ? <small className="row-error">上次执行出错</small> : null}</div>
              <span className="session-row-go" aria-hidden="true"><ArrowUpRight size={17} /></span>
            </article>
          ))}
          <Pagination pagination={pagination} onPageChange={paged.setPage} onPageSizeChange={paged.setPageSize} label="会话列表分页" />
        </div>
      )}

      <NewSessionModal open={modalOpen} onClose={closeModal} presetAgent={presetAgent} presetEnvironment={modalOpen ? presetEnvironment : null} presetMemory={modalOpen ? presetMemory : null} starterPrompt={modalOpen ? navState.starterPrompt : null} starterTitle={modalOpen ? navState.starterTitle : null} starterOriginTitle={modalOpen ? navState.starterOriginTitle : null} />
    </div>
  );
}
