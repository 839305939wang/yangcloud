import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useApp } from '../store';
import { useGuardedAction } from '../unsaved';

function AccountCard() {
  const { boot, logout } = useApp();
  const navigate = useNavigate();
  const guardAction = useGuardedAction();
  const [busy, setBusy] = useState(false);
  const viewer = boot?.viewer;
  if (!viewer) return null;
  const roleLabel = viewer.role === 'owner' ? '所有者' : '成员';
  function handleLogout() {
    if (busy) return;
    guardAction(async () => {
      setBusy(true);
      await logout();
      navigate('/', { replace: true });
    }, {
      title: '放弃未保存的修改并退出登录？',
      description: '当前表单、弹窗或文件中的修改尚未保存。退出登录会放弃这些修改，且无法恢复。会话输入框的本地草稿不含在内，仅在原账户重新登录后恢复。',
      confirmLabel: '放弃修改并退出登录',
    });
  }
  return <div className="sidebar-account">
    <span className="account-avatar" aria-hidden="true">{(viewer.displayName || viewer.username).slice(0, 1).toUpperCase()}</span>
    <Link to="/account" className="account-info account-info-link" title="打开账号与安全" aria-label="打开账号与安全"><b title={viewer.displayName}>{viewer.displayName}</b><span>@{viewer.username} · {roleLabel}</span></Link>
    <button type="button" className="account-logout" onClick={() => void handleLogout()} disabled={busy} aria-label="退出登录" title="退出登录"><LogOut size={15} /></button>
  </div>;
}

export default AccountCard;
