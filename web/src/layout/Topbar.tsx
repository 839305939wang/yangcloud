import { Link, useLocation } from 'react-router-dom';
import { BookOpen, ChevronRight, Menu, Plus } from 'lucide-react';
import { useApp } from '../store';
import { btnClass } from '../components';
import { crumbsFor } from './navigation';
import { sessionBrowseNewHref } from '../features/session/sessionBrowse';

function Topbar({ onMenu, menuOpen }: { onMenu: () => void; menuOpen: boolean }) {
  const location = useLocation();
  const { boot } = useApp();
  const crumbs = crumbsFor(location.pathname);
  const connected = (boot?.providers || []).filter(p => p.configured).length;
  return <header className="topbar">
    <div className="topbar-left"><button type="button" className="icon-btn topbar-menu" onClick={onMenu} aria-label="打开导航" aria-controls="app-sidebar" aria-expanded={menuOpen}><Menu size={19} /></button><nav className="breadcrumbs" aria-label="面包屑">{crumbs.map((c, i) => <span key={c + i} className={i === crumbs.length - 1 ? 'crumb current' : 'crumb'}>{i > 0 ? <ChevronRight size={13} /> : null}{c}</span>)}</nav></div>
    <div className="topbar-right"><span className="topbar-provider"><i className="live-dot" />{connected} 个模型服务商已连接</span><Link to="/api-reference" className="topbar-doc-link">API 文档 <BookOpen size={13} /></Link><Link to={sessionBrowseNewHref(location.pathname, location.search)} className={btnClass('primary', 'sm')}><Plus size={15} /> 新建会话</Link></div>
  </header>;
}

export default Topbar;
