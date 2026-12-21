import { useEffect, useState } from 'react';
import { RouterProvider, createBrowserRouter, useLocation } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { AppProvider, useApp } from './store';
import { Button } from './components';
import Sidebar from './layout/Sidebar';
import Topbar from './layout/Topbar';
import BrandMark from './layout/BrandMark';
import AppRoutes from './routes';
import AuthPage from './pages/AuthPage';
import InvitationPage from './pages/InvitationPage';
import { UnsavedChangesProvider } from './unsaved';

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
  if (location.pathname === '/invite') return <InvitationPage token={new URLSearchParams(location.hash.slice(1)).get('token') || ''} />;
  if (!auth.authenticated) return <AuthPage />;
  if (!boot) {
    if (!loading && bootError) return <div className="boot-screen boot-error"><div className="boot-error-icon">!</div><h1>无法载入你的工作区</h1><p>{bootError}</p><div className="boot-error-actions"><Button variant="primary" onClick={() => void refreshBoot()}><RefreshCw size={15} /> 重试</Button><span>服务地址：{window.location.origin}</span></div></div>;
    return <div className="boot-screen"><BrandMark /><div><h1>YangCloud</h1><p>正在载入你的云端工作区…</p></div><div className="boot-loader"><span /><span /><span /></div></div>;
  }

  return <div className="app-shell">
    <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
    <div className="app-main">
      <Topbar onMenu={() => setSidebarOpen(true)} menuOpen={sidebarOpen} />
      <main className="content"><AppRoutes /></main>
    </div>
  </div>;
}

// A data router exposes in-app navigation blocking for every editor, not only tab close/reload.
const router = createBrowserRouter([{ path: '*', element: <AppProvider><UnsavedChangesProvider><Shell /></UnsavedChangesProvider></AppProvider> }]);

export default function App() {
  return <RouterProvider router={router} />;
}
