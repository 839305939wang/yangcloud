import { useEffect } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowUpRight, ChevronRight, X } from 'lucide-react';
import { useApp } from '../store';
import { NAV_GROUPS } from './navigation';
import BrandMark from './BrandMark';
import AccountCard from './AccountCard';
import { CONSOLE_VERSION } from '../version';

function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { boot } = useApp();
  const running = boot?.counts.running || 0;
  const { pathname } = useLocation();
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>('.sidebar-nav');
    const active = nav?.querySelector<HTMLElement>('.nav-item.active');
    if (!nav || !active) return;
    const nr = nav.getBoundingClientRect(); const ar = active.getBoundingClientRect();
    if (ar.top < nr.top) nav.scrollTop -= nr.top - ar.top + 8;
    else if (ar.bottom > nr.bottom) nav.scrollTop += ar.bottom - nr.bottom + 8;
  }, [pathname]);
  return <>
    {open ? <div className="sidebar-scrim" onClick={onClose} aria-hidden="true" /> : null}
    <aside id="app-sidebar" className={'sidebar' + (open ? ' open' : '')} aria-label="主导航与工作区">
      <div className="sidebar-top">
        <Link to="/" className="brand" onClick={onClose}><BrandMark /><span><b>YangCloud</b><small>Cloud Agents</small></span></Link>
        <button type="button" className="sidebar-close icon-btn" onClick={onClose} aria-label="关闭导航"><X size={18} /></button>
      </div>
      <Link to="/workspace" className="sidebar-workspace" onClick={onClose}><span className="workspace-avatar">{(boot?.workspace?.name || '工作').slice(0, 1)}</span><div><b>{boot?.workspace?.name || '个人工作区'}</b><span>{boot?.viewer?.role === 'owner' ? '所有者' : boot?.viewer ? '成员' : '自托管工作区'}</span></div><ChevronRight size={15} /></Link>
      <nav className="sidebar-nav" aria-label="主要导航">
        {NAV_GROUPS.map(g => <div className="nav-group" key={g.label}><div className="nav-group-label">{g.label}</div>{g.items.map(item => <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')} onClick={onClose}><span className="nav-icon">{item.icon}</span><span>{item.label}</span>{item.badge && running > 0 ? <span className="nav-count">{running}</span> : null}</NavLink>)}</div>)}
      </nav>
      <AccountCard />
      <div className="sidebar-foot"><div className="sidebar-status"><span className="status-light" /> 服务运行正常<span className="sidebar-ver">{CONSOLE_VERSION}</span></div><Link to="/api-reference" className="sidebar-doc-link" onClick={onClose}>API 参考与开发者文档 <ArrowUpRight size={13} /></Link></div>
    </aside>
  </>;
}

export default Sidebar;
