import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowUpRight, MessageSquareText, Plus, RefreshCw, Search } from 'lucide-react';
import { cloudApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { Session } from '../types';
import NewSessionModal from './NewSessionModal';
import { AgentGlyph, Button, EmptyState, PageHeader, StatusBadge, cx } from '../components';
import { credits, shortId, timeAgo, tokens } from '../util';

type Tab = 'all' | 'active' | 'idle' | 'archived';
const TABS: { key: Tab; label: string }[] = [
  { key: 'all', label: '全部' }, { key: 'active', label: '运行中' }, { key: 'idle', label: '空闲' }, { key: 'archived', label: '已归档' }
];

export default function SessionsPage() {
  const { toast } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const modalOpen = searchParams.get('new') === '1';
  const presetAgent = searchParams.get('agent');
  const navState = (location.state || {}) as { starterPrompt?: string; starterTitle?: string };
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');

  const showModal = () => { const next = new URLSearchParams(searchParams); next.set('new', '1'); setSearchParams(next, { replace: true }); };
  const closeModal = () => { const next = new URLSearchParams(searchParams); next.delete('new'); next.delete('agent'); setSearchParams(next, { replace: true, state: null }); };

  const load = async (soft = false) => {
    if (soft) setRefreshing(true); else setLoading(true);
    setLoadError('');
    try {
      const res = await cloudApi<{ data: Session[] }>('/sessions?limit=100&order=desc&include_archived=true');
      setSessions(res.data || []);
    } catch (e) { setLoadError(errorMessage(e)); }
    finally { setLoading(false); setRefreshing(false); }
  };

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    const onFocus = () => { if (document.visibilityState === 'visible') void load(true); };
    document.addEventListener('visibilitychange', onFocus);
    return () => document.removeEventListener('visibilitychange', onFocus);
  }, []);

  const counts = useMemo(() => ({
    all: sessions.length,
    active: sessions.filter(s => !s.archived_at && (s.status === 'running' || s.status === 'rescheduling')).length,
    idle: sessions.filter(s => !s.archived_at && s.status === 'idle').length,
    archived: sessions.filter(s => !!s.archived_at).length
  }), [sessions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter(s => {
      if (tab === 'archived' && !s.archived_at) return false;
      if (tab !== 'archived' && s.archived_at) return false;
      if (tab === 'active' && !(s.status === 'running' || s.status === 'rescheduling')) return false;
      if (tab === 'idle' && s.status !== 'idle') return false;
      if (!q) return true;
      return [s.title, s.id, s.agent?.name, s._ui?.agent_name, s._ui?.model_name].some(v => String(v || '').toLowerCase().includes(q));
    });
  }, [sessions, tab, search]);

  return (
    <div className="page sessions-page">
      <PageHeader eyebrow="CONVERSATIONS" title="会话" description="给智能体一个任务，它会读取上下文、调用工具，在独立沙箱中把事情做完。" actions={<><Button variant="ghost" size="md" onClick={() => load(true)} loading={refreshing}><RefreshCw size={15} /> 刷新</Button><Button variant="primary" onClick={showModal}><Plus size={16} /> 新建会话</Button></>} />

      <div className="list-toolbar">
        <div className="tab-row" role="tablist" aria-label="会话筛选">
          {TABS.map(t => <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={cx('tab-pill', tab === t.key && 'active')} onClick={() => setTab(t.key)}>{t.label}<span className="tab-count">{counts[t.key]}</span></button>)}
        </div>
        <div className="search-box">
          <Search size={15} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索标题、 ID、智能体或模型…" aria-label="搜索会话" />
        </div>
      </div>

      {loading ? (
        <div className="session-skeleton-list">
          {[0, 1, 2, 3].map(i => <div className="session-row-card skeleton-row" key={i}><span className="skeleton skeleton-avatar" /><div className="skeleton-copy"><span className="skeleton skeleton-line w-40" /><span className="skeleton skeleton-line w-60" /></div></div>)}
        </div>
      ) : loadError ? (
        <div className="notice notice-error"><AlertCircle size={16} /> <span>{loadError}</span><Button variant="ghost" size="sm" onClick={() => load()}>重试</Button></div>
      ) : sessions.length === 0 ? (
        <div className="card sessions-empty-wrap"><EmptyState icon={<MessageSquareText size={28} />} title="还没有会话" description="选一位智能体，给它一个任务。第一次对话会在全新的隔离沙箱里开始，你可以实时看到每一步。" action={<Button variant="primary" onClick={showModal}><Plus size={16} /> 新建第一个会话</Button>} /></div>
      ) : filtered.length === 0 ? (
        <div className="card sessions-empty-wrap"><EmptyState icon={<Search size={26} />} title="没有符合条件的会话" description="换个关键词或筛选条件试试。" action={<Button variant="outline" onClick={() => { setSearch(''); setTab('all'); }}>清除筛选</Button>} /></div>
      ) : (
        <div className="session-list">
          <div className="session-list-head">
            <span>会话</span><span className="col-status">状态</span><span>Credits</span><span>Tokens</span><span>最近更新</span><span />
          </div>
          {filtered.map(s => (
            <Link to={'/sessions/' + s.id} className={cx('session-row-card card', s.archived_at && 'is-archived')} key={s.id}>
              <div className="session-row-identity">
                <AgentGlyph icon={s._ui?.icon || s.agent?.icon} color={s._ui?.color || s.agent?.color} size="md" />
                <div className="session-row-copy">
                  <h2 title={s.title || '未命名会话'}>{s.title || '未命名会话'}</h2>
                  <div className="session-row-sub">
                    <span>{s.agent?.name || s._ui?.agent_name || '智能体'}</span>
                    <span className="sub-dot" />
                    <span>{s._ui?.model_name || s.agent?.model?.id || '—'}</span>
                    <span className="sub-dot" />
                    <code>{shortId(s.id)}</code>
                  </div>
                </div>
              </div>
              <div className="session-row-status">{s.archived_at ? <span className="pill pill-slate">已归档</span> : <StatusBadge status={s.status} />}</div>
              <div className="session-row-stat"><b>{credits(Number(s.usage?.total_credits || 0))}</b><small>credits</small></div>
              <div className="session-row-stat"><b>{tokens(Number(s.input_tokens || 0) + Number(s.output_tokens || 0))}</b><small>tokens</small></div>
              <div className="session-row-time"><span>{timeAgo(s.updated_at)}</span>{s.stop_reason?.type === 'error' ? <small className="row-error">上次执行出错</small> : null}</div>
              <span className="session-row-go"><ArrowUpRight size={17} /></span>
            </Link>
          ))}
          <div className="list-footnote">显示 {filtered.length} 个会话{sessions.length >= 100 ? ' · 仅载入最近 100 个，使用 REST API 可分页查看更多' : ''}</div>
        </div>
      )}

      <NewSessionModal open={modalOpen} onClose={closeModal} presetAgent={presetAgent} starterPrompt={modalOpen ? navState.starterPrompt : null} starterTitle={modalOpen ? navState.starterTitle : null} />
    </div>
  );
}
