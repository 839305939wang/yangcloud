import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Bot, Cpu, MoreHorizontal, Plus, Search, Sparkles, Wrench } from 'lucide-react';
import { cloudApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { Agent } from '../types';
import { timeAgo } from '../util';
import { AgentGlyph, btnClass, Card, ConfirmModal, EmptyState, PageHeader } from '../components';

export function enabledTools(agent: Agent): string[] {
  const t = Array.isArray(agent.tools) ? agent.tools.find((x: any) => x && Array.isArray(x.enabled_tools)) : null;
  return t ? t.enabled_tools : [];
}

export default function AgentsPage() {
  const { boot, toast, refreshBoot } = useApp();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'active' | 'archived' | 'all'>('active');
  const [archiving, setArchiving] = useState<Agent | null>(null);
  const [busy, setBusy] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const menuRef = useRef<HTMLDivElement>(null);
  const firstMenuRef = useRef<HTMLAnchorElement>(null);
  const agents = boot?.agents || [];
  const activeCount = agents.filter(a => !a.archived_at).length;
  const archivedCount = agents.filter(a => a.archived_at).length;
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return agents.filter(a => tab === 'all' ? true : tab === 'archived' ? !!a.archived_at : !a.archived_at)
      .filter(a => !q || (a.name + ' ' + (a.description || '') + ' ' + (a._ui?.model_name || '')).toLowerCase().includes(q));
  }, [agents, query, tab]);

  useEffect(() => {
    if (!menuFor) return;
    firstMenuRef.current?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRefs.current[menuFor]?.contains(target) || menuRef.current?.contains(target)) return;
      setMenuFor(current => current === menuFor ? null : current);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [menuFor]);

  function closeMenu(id: string, restoreFocus: boolean): void {
    setMenuFor(null);
    if (restoreFocus) window.requestAnimationFrame(() => triggerRefs.current[id]?.focus());
  }

  function onMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>, id: string): void {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') || []);
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(id, true); return; }
    if (event.key === 'Tab') { setMenuFor(null); triggerRefs.current[id]?.focus(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || items.length === 0) return;
    event.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLElement);
    let next = 0;
    if (event.key === 'End') next = items.length - 1;
    else if (event.key === 'ArrowUp') next = at <= 0 ? items.length - 1 : at - 1;
    else if (event.key === 'ArrowDown') next = at < 0 ? 0 : (at + 1) % items.length;
    items[next].focus();
  }

  async function archive() {
    if (!archiving) return;
    setBusy(true);
    try { await cloudApi('/agents/' + archiving.id + '/archive', { method: 'POST' }); toast('已归档「' + archiving.name + '」'); setArchiving(null); await refreshBoot(); }
    catch (e) { toast(errorMessage(e), 'error'); }
    finally { setBusy(false); }
  }

  return (
    <div className="page agents-page">
      <PageHeader eyebrow="AGENT STUDIO" title="智能体" description="为不同任务配置专属的云端工程师：选择模型、编写系统提示词、决定它可以使用的工具。" actions={<Link to="/agents/new" className={btnClass('primary')}><Plus size={17} /> 新建智能体</Link>} />

      <div className="list-toolbar">
        <div className="tab-row">
          <button className={'tab-pill' + (tab === 'active' ? ' active' : '')} onClick={() => setTab('active')}>运行中 <span>{activeCount}</span></button>
          <button className={'tab-pill' + (tab === 'archived' ? ' active' : '')} onClick={() => setTab('archived')}>已归档 <span>{archivedCount}</span></button>
          <button className={'tab-pill' + (tab === 'all' ? ' active' : '')} onClick={() => setTab('all')}>全部 <span>{agents.length}</span></button>
        </div>
        <div className="search-box"><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索智能体名称、描述或模型…" aria-label="搜索智能体" /></div>
      </div>

      {list.length === 0 ? (
        <Card className="panel"><EmptyState icon={<Bot size={28} />} title={query ? '没有匹配的智能体' : tab === 'archived' ? '还没有归档的智能体' : '还没有智能体'} description={query ? '换一个关键词试试。' : '创建你的第一个智能体，把角色、模型和能力组合起来。'} action={query ? <button className={btnClass('secondary', 'sm')} onClick={() => setQuery('')}>清除搜索</button> : <Link to="/agents/new" className={btnClass('primary', 'sm')}><Plus size={15} /> 新建智能体</Link>} /></Card>
      ) : (
        <div className="agent-grid">
          {list.map(a => {
            const tools = enabledTools(a);
            const archived = !!a.archived_at;
            return (
              <article key={a.id} className={'agent-card card' + (archived ? ' is-archived' : '')}>
                <div className="agent-card-top">
                  <AgentGlyph icon={a._ui?.icon} color={a._ui?.color} size="md" name={a.name} />
                  <div className="agent-card-top-right">
                    <span className="version-tag">v{a.version}</span>
                    <div className="action-menu">
                      <button ref={el => { triggerRefs.current[a.id] = el; }} type="button" className="icon-btn" aria-label={'更多操作：' + a.name} aria-haspopup="menu" aria-expanded={menuFor === a.id} aria-controls={menuFor === a.id ? 'agent-actions-' + a.id : undefined} onClick={() => setMenuFor(current => current === a.id ? null : a.id)} onKeyDown={event => {
                        if (event.key === 'Escape' && menuFor === a.id) { event.preventDefault(); event.stopPropagation(); closeMenu(a.id, true); }
                        if (event.key === 'ArrowDown') { event.preventDefault(); if (menuFor !== a.id) setMenuFor(a.id); else firstMenuRef.current?.focus(); }
                      }}><MoreHorizontal size={18} /></button>
                      {menuFor === a.id ? <div ref={menuRef} id={'agent-actions-' + a.id} className="action-menu-pop" role="menu" aria-label={a.name + ' 的操作'} onKeyDown={event => onMenuKeyDown(event, a.id)}>
                        <Link ref={firstMenuRef} to={'/agents/' + a.id} className="menu-item" role="menuitem" onClick={() => closeMenu(a.id, true)}><Wrench size={15} /> 编辑</Link>
                        {!archived ? <button type="button" className="menu-item danger" role="menuitem" onClick={() => { closeMenu(a.id, true); setArchiving(a); }}><Archive size={15} /> 归档智能体</button> : null}
                      </div> : null}
                    </div>
                  </div>
                </div>
                <div className="agent-card-title"><h2>{a.name}</h2><p>{a.description || <span className="muted">还没有简介，带上它开始工作吧。</span>}</p></div>
                <div className="agent-card-model"><span className="model-spark"><Sparkles size={14} /></span><div><b>{a._ui?.model_name || a.model}</b><small>{a._ui?.provider_name || a.model.split(':')[0]} · {a.effort || '默认推理'}</small></div></div>
                <div className="agent-card-tags"><span className="mini-chip"><Wrench size={13} /> {tools.length || 6} 种工具</span>{(a.skills || []).length > 0 ? <span className="mini-chip">{(a.skills || []).length} 个技能</span> : null}{archived ? <span className="mini-chip chip-archived">已归档</span> : null}</div>
                <div className="agent-card-foot">
                  {archived ? <Link to={'/agents/' + a.id} className={btnClass('secondary', 'sm')}>查看配置</Link> : <Link to={'/sessions?new=1&agent=' + a.id} className={btnClass('primary', 'sm')}>开始对话</Link>}
                  <Link to={'/agents/' + a.id} className="text-link">配置 <span aria-hidden="true">→</span></Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="page-footnote"><Cpu size={14} /> 智能体每次被会话引用时都会固化版本快照；修改配置只影响之后的新会话与新 turn。</div>
      <ConfirmModal open={!!archiving} onClose={() => setArchiving(null)} onConfirm={archive} loading={busy} danger returnFocus={() => archiving ? triggerRefs.current[archiving.id] : null} title="归档这个智能体？" confirmLabel="归档智能体" description={<span>「{archiving?.name}」归档后将无法恢复，也不能再用于新建会话。已有的历史会话不受影响。</span>} />
    </div>
  );
}
