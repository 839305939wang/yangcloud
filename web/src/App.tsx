import { useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowUpRight, BarChart3, Bot, Boxes, BookOpen, ChevronRight, Clock, Cloud, Cpu, FolderOpen, KeyRound, LayoutDashboard, LayoutTemplate, LogOut, Menu, MessageSquareText, Plus, RefreshCw, ScrollText, Sparkles, Webhook, X } from 'lucide-react';
import { AppProvider, useApp } from './store';
import { Button, LoadingBlock, btnClass } from './components';
import OverviewPage from './pages/Overview';
import AgentsPage from './pages/Agents';
import AgentEditorPage from './pages/AgentEditor';
import TemplatesPage from './pages/Templates';
import SessionsPage from './pages/Sessions';
import SessionDetailPage from './pages/SessionDetail';
import DeploymentsPage from './pages/Deployments';
import EnvironmentsPage from './pages/Environments';
import FilesPage from './pages/Files';
import SkillsPage from './pages/Skills';
import MemoryPage from './pages/Memory';
import ApiKeysPage from './pages/ApiKeys';
import ModelsPage from './pages/Models';
import UsagePage from './pages/Usage';
import WebhooksPage from './pages/Webhooks';
import ApiReferencePage from './pages/ApiReference';
import AuthPage from './pages/AuthPage';

type NavItem = { to: string; label: string; icon: ReactNode; end?: boolean; badge?: boolean };
type NavGroup = { label: string; items: NavItem[] };

const NAV_GROUPS: NavGroup[] = [
  { label: '开始', items: [
    { to: '/', label: '概览', icon: <LayoutDashboard size={17} />, end: true },
    { to: '/templates', label: '场景模板', icon: <LayoutTemplate size={17} /> },
  ] },
  { label: '智能体平台', items: [
    { to: '/agents', label: '智能体', icon: <Bot size={17} /> },
    { to: '/sessions', label: '会话', icon: <MessageSquareText size={17} />, badge: true },
    { to: '/deployments', label: '部署', icon: <Clock size={17} /> },
  ] },
  { label: '资源', items: [
    { to: '/environments', label: '环境', icon: <Boxes size={17} /> },
    { to: '/files', label: '文件', icon: <FolderOpen size={17} /> },
    { to: '/skills', label: '技能', icon: <Sparkles size={17} /> },
    { to: '/api-keys', label: 'API Keys', icon: <KeyRound size={17} /> },
    { to: '/memory', label: '记忆', icon: <ScrollText size={17} /> },
  ] },
  { label: '配置', items: [
    { to: '/webhooks', label: 'Webhooks', icon: <Webhook size={17} /> },
  ] },
  { label: '可观测性', items: [
    { to: '/models', label: '模型', icon: <Cpu size={17} /> },
    { to: '/usage', label: '用量与成本', icon: <BarChart3 size={17} /> },
    { to: '/api-reference', label: 'API 参考', icon: <BookOpen size={17} /> },
  ] },
];

function crumbsFor(pathname: string): string[] {
  if (pathname === '/') return ['工作区', '概览'];
  if (pathname === '/templates') return ['工作区', '场景模板'];
  if (pathname === '/agents') return ['工作区', '智能体'];
  if (pathname === '/agents/new') return ['智能体', '新建智能体'];
  if (pathname.startsWith('/agents/')) return ['智能体', '编辑智能体'];
  if (pathname === '/sessions') return ['工作区', '会话'];
  if (pathname.startsWith('/sessions/')) return ['会话', '会话详情'];
  const map: Record<string, string> = { '/environments': '环境', '/files': '文件', '/skills': '技能', '/memory': '记忆', '/api-keys': 'API Keys', '/deployments': '部署', '/webhooks': 'Webhooks', '/models': '模型', '/usage': '用量与成本', '/api-reference': 'API 参考' };
  return ['工作区', map[pathname] || '未找到页面'];
}

function BrandMark() { return <div className="brand-mark" aria-hidden="true"><Cloud size={18} strokeWidth={2.4} /><i /></div>; }

function AccountCard() {
  const { boot, logout } = useApp();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const viewer = boot?.viewer;
  if (!viewer) return null;
  const roleLabel = viewer.role === 'owner' ? '所有者' : '成员';
  async function handleLogout() {
    if (busy) return;
    setBusy(true);
    await logout();
    navigate('/', { replace: true });
  }
  return <div className="sidebar-account">
    <span className="account-avatar" aria-hidden="true">{(viewer.displayName || viewer.username).slice(0, 1).toUpperCase()}</span>
    <div className="account-info"><b title={viewer.displayName}>{viewer.displayName}</b><span>@{viewer.username} · {roleLabel}</span></div>
    <button type="button" className="account-logout" onClick={() => void handleLogout()} disabled={busy} aria-label="退出登录" title="退出登录"><LogOut size={15} /></button>
  </div>;
}

function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { boot } = useApp();
  const running = boot?.counts.running || 0;
  return <>
    {open ? <div className="sidebar-scrim" onClick={onClose} aria-hidden="true" /> : null}
    <aside id="app-sidebar" className={'sidebar' + (open ? ' open' : '')} aria-label="主导航与工作区">
      <div className="sidebar-top">
        <Link to="/" className="brand" onClick={onClose}><BrandMark /><span><b>YangCloud</b><small>Cloud Agents</small></span></Link>
        <button type="button" className="sidebar-close icon-btn" onClick={onClose} aria-label="关闭导航"><X size={18} /></button>
      </div>
      <div className="sidebar-workspace"><span className="workspace-avatar">{(boot?.workspace?.name || '工作').slice(0, 1)}</span><div><b>{boot?.workspace?.name || '个人工作区'}</b><span>{boot?.viewer?.role === 'owner' ? '所有者 · 独立工作区' : boot?.viewer ? '成员 · 独立工作区' : '独立工作区'}</span></div><ChevronRight size={15} /></div>
      <nav className="sidebar-nav" aria-label="主要导航">
        {NAV_GROUPS.map(g => <div className="nav-group" key={g.label}><div className="nav-group-label">{g.label}</div>{g.items.map(item => <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')} onClick={onClose}><span className="nav-icon">{item.icon}</span><span>{item.label}</span>{item.badge && running > 0 ? <span className="nav-count">{running}</span> : null}</NavLink>)}</div>)}
      </nav>
      <AccountCard />
      <div className="sidebar-foot"><div className="sidebar-status"><span className="status-light" /> 服务运行正常<span className="sidebar-ver">v2.1</span></div><Link to="/api-reference" className="sidebar-doc-link" onClick={onClose}>API 参考与开发者文档 <ArrowUpRight size={13} /></Link></div>
    </aside>
  </>;
}

function Topbar({ onMenu, menuOpen }: { onMenu: () => void; menuOpen: boolean }) {
  const location = useLocation();
  const { boot } = useApp();
  const crumbs = crumbsFor(location.pathname);
  const connected = (boot?.providers || []).filter(p => p.configured).length;
  return <header className="topbar">
    <div className="topbar-left"><button type="button" className="icon-btn topbar-menu" onClick={onMenu} aria-label="打开导航" aria-controls="app-sidebar" aria-expanded={menuOpen}><Menu size={19} /></button><nav className="breadcrumbs" aria-label="面包屑">{crumbs.map((c, i) => <span key={c + i} className={i === crumbs.length - 1 ? 'crumb current' : 'crumb'}>{i > 0 ? <ChevronRight size={13} /> : null}{c}</span>)}</nav></div>
    <div className="topbar-right"><span className="topbar-provider"><i className="live-dot" />{connected} 个模型服务商已连接</span><Link to="/api-reference" className="topbar-doc-link">API 文档 <BookOpen size={13} /></Link><Link to="/sessions?new=1" className={btnClass('primary', 'sm')}><Plus size={15} /> 新建会话</Link></div>
  </header>;
}

function NotFound() { return <div className="page not-found"><div className="not-found-number">404</div><h1>这页走丢了</h1><p>地址可能写错了，或这个页面尚未加入当前的本地版本。</p><Link to="/" className={btnClass('primary', 'md')}>回到概览</Link></div>; }

function Shell() {
  const { boot, bootError, loading, refreshBoot, auth, authChecking, authError, refreshAuth } = useApp();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useEffect(() => { setSidebarOpen(false); window.scrollTo(0, 0); }, [location.pathname]);
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSidebarOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebarOpen]);

  if (!auth) {
    if (!authChecking && authError) return <div className="boot-screen boot-error"><div className="boot-error-icon">!</div><h1>无法连接到 YangCloud 服务</h1><p>{authError}</p><div className="boot-error-actions"><Button variant="primary" onClick={() => void refreshAuth()}><RefreshCw size={15} /> 重新连接</Button><span>服务地址：{window.location.origin}</span></div></div>;
    return <div className="boot-screen"><BrandMark /><div><h1>YangCloud</h1><p>正在检查登录状态…</p></div><div className="boot-loader"><span /><span /><span /></div></div>;
  }
  if (!auth.authenticated) return <AuthPage />;
  if (!boot) {
    if (!loading && bootError) return <div className="boot-screen boot-error"><div className="boot-error-icon">!</div><h1>无法载入你的工作区</h1><p>{bootError}</p><div className="boot-error-actions"><Button variant="primary" onClick={() => void refreshBoot()}><RefreshCw size={15} /> 重试</Button><span>服务地址：{window.location.origin}</span></div></div>;
    return <div className="boot-screen"><BrandMark /><div><h1>YangCloud</h1><p>正在载入你的云端工作区…</p></div><div className="boot-loader"><span /><span /><span /></div></div>;
  }

  return <div className="app-shell">
    <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
    <div className="app-main">
      <Topbar onMenu={() => setSidebarOpen(true)} menuOpen={sidebarOpen} />
      <main className="content"><Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/templates" element={<TemplatesPage />} />
        <Route path="/agents" element={<AgentsPage />} />
        <Route path="/agents/new" element={<AgentEditorPage />} />
        <Route path="/agents/:id" element={<AgentEditorPage />} />
        <Route path="/sessions" element={<SessionsPage />} />
        <Route path="/sessions/:id" element={<SessionDetailPage />} />
        <Route path="/deployments" element={<DeploymentsPage />} />
        <Route path="/environments" element={<EnvironmentsPage />} />
        <Route path="/files" element={<FilesPage />} />
        <Route path="/skills" element={<SkillsPage />} />
        <Route path="/memory" element={<MemoryPage />} />
        <Route path="/api-keys" element={<ApiKeysPage />} />
        <Route path="/models" element={<ModelsPage />} />
        <Route path="/usage" element={<UsagePage />} />
        <Route path="/webhooks" element={<WebhooksPage />} />
        <Route path="/api-reference" element={<ApiReferencePage />} />
        <Route path="*" element={<NotFound />} />
      </Routes></main>
    </div>
  </div>;
}

export default function App() {
  return <BrowserRouter><AppProvider><Shell /></AppProvider></BrowserRouter>;
}
