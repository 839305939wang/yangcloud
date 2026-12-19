import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useApp } from '../store';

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

export default AccountCard;
