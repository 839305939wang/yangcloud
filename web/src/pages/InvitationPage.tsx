import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Check, Cloud, Eye, EyeOff, KeyRound, Loader2, LogIn, RefreshCw, ShieldCheck, Sparkles, UserPlus, UsersRound } from 'lucide-react';
import { authApi, errorMessage } from '../api';
import { Button } from '../components';
import BrandMark from '../layout/BrandMark';
import { useApp } from '../store';
import type { InvitationAcceptResult, AuthStatus, WorkspaceInvitation } from '../types';
import { formatDateTime } from '../util';

type FormMode = 'register' | 'login';

export default function InvitationPage({ token }: { token: string }) {
  const { auth, refreshAuth, logout, toast } = useApp();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<WorkspaceInvitation | null>(null);
  const [checking, setChecking] = useState(true);
  const [previewError, setPreviewError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [mode, setMode] = useState<FormMode>('register');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [accepting, setAccepting] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);

  useEffect(() => {
    let live = true;
    setChecking(true); setPreviewError(''); setPreview(null); setError('');
    if (!token) { setChecking(false); setPreviewError('邀请链接缺少凭证。请确认你复制了完整链接，或向工作区所有者索取新的邀请。'); return () => { live = false; }; }
    authApi<{ invitation: WorkspaceInvitation }>('/invitations/preview', { method: 'POST', body: { token } })
      .then(result => { if (live) setPreview(result.invitation); })
      .catch(e => { if (live) setPreviewError(errorMessage(e)); })
      .finally(() => { if (live) setChecking(false); });
    return () => { live = false; };
  }, [token, reloadKey]);

  const signedIn = auth?.authenticated === true;
  const alreadyInWorkspace = !!preview && !!auth?.workspaces?.some(w => w.id === preview.workspace.id);
  const roleLabel = preview?.role === 'owner' ? '所有者' : '成员';
  const inviterName = preview?.invited_by.displayName || preview?.invited_by.username || '一位成员';
  const homePath = signedIn ? '/' : '/';

  function switchMode(next: FormMode): void { setMode(next); setError(''); setPassword(''); setConfirm(''); setShowPassword(false); }
  async function switchAccount(): Promise<void> {
    if (switchingAccount) return; setSwitchingAccount(true); setError(''); setMode('login');
    try { await logout(); } finally { setSwitchingAccount(false); }
  }
  async function acceptInvitation(): Promise<void> {
    if (accepting || !preview) return; setAccepting(true); setError('');
    try {
      const result = await authApi<InvitationAcceptResult>('/invitations/accept', { method: 'POST', body: { token } });
      const next = await refreshAuth();
      if (!next?.authenticated) { setError('邀请已接受，但无法确认新的工作区会话。请重新登录后再进入工作区。'); return; }
      toast(result.invitation.already_member ? '你已是此工作区成员，已为你切换过去。' : '已加入「' + preview.workspace.name + '」，角色：' + (result.invitation.role === 'owner' ? '所有者' : '成员') + '。');
      navigate('/', { replace: true });
    } catch (e) { setError(errorMessage(e)); } finally { setAccepting(false); }
  }
  async function submitForm(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitting) return;
    const cleanUsername = username.trim();
    if (mode === 'register') {
      if (!/^[A-Za-z0-9_.-]{3,32}$/.test(cleanUsername)) { setError('用户名需为 3–32 位字母、数字、点、下划线或短横线。'); return; }
      if (password.length < 8 || password.length > 200) { setError('密码长度需为 8–200 个字符。'); return; }
      if (password !== confirm) { setError('两次输入的密码不一致，请重新确认。'); return; }
    } else if (!cleanUsername || !password) { setError('请输入用户名和密码。'); return; }
    setError(''); setSubmitting(true);
    try {
      if (mode === 'register') {
        const body: Record<string, string> = { token, username: cleanUsername, password };
        if (displayName.trim()) body.displayName = displayName.trim();
        const result = await authApi<InvitationAcceptResult>('/invitations/register', { method: 'POST', body });
        const next = await refreshAuth();
        if (!next?.authenticated) { setError('账号和邀请已提交，但登录状态尚未生效。请使用刚才的账号登录后继续接受邀请。'); setMode('login'); return; }
        toast('账号已创建，已加入「' + (preview?.workspace.name || '新的工作区') + '」，角色：' + (result.invitation.role === 'owner' ? '所有者' : '成员') + '。');
        navigate('/', { replace: true });
      } else {
        await authApi<AuthStatus>('/login', { method: 'POST', body: { username: cleanUsername, password } });
        const next = await refreshAuth();
        if (!next?.authenticated) { setError('登录状态尚未生效，请确认浏览器允许 Cookie 后重试。'); return; }
        toast('已登录，请确认接受这份邀请。');
        setPassword(''); setConfirm('');
      }
    } catch (e) { setError(errorMessage(e)); } finally { setSubmitting(false); }
  }

  return <main className="invite-page">
    <div className="invite-grid-bg" aria-hidden="true" />
    <header className="invite-header"><Link to={homePath} className="invite-brand" aria-label="YangCloud 首页"><BrandMark /><span><b>YangCloud</b><small>Cloud Agents</small></span></Link><span className="invite-header-badge"><KeyRound size={13} /> 工作区邀请</span></header>
    <div className={'invite-layout' + (preview ? ' has-action' : '')}>
      <section className="invite-card" aria-labelledby="invite-title">
        {checking ? <div className="invite-state" role="status"><span className="invite-state-icon loading"><Loader2 size={24} /></span><h1 id="invite-title">正在检查邀请…</h1><p>正在确认工作区、受邀角色与有效期，不会修改任何内容。</p></div> : previewError ? <div className="invite-state" role="alert"><span className="invite-state-icon danger"><AlertCircle size={25} /></span><span className="eyebrow">INVITATION UNAVAILABLE</span><h1 id="invite-title">这份邀请暂时无法使用</h1><p>{previewError}</p><p className="invite-muted">请向工作区所有者确认邀请是否仍然有效，或请对方重新创建一份邀请。</p><div className="invite-state-actions">{token ? <Button variant="secondary" onClick={() => setReloadKey(k => k + 1)}><RefreshCw size={15} /> 重新检查</Button> : null}<Link className="invite-text-link" to={homePath}>返回 YangCloud 首页 <ArrowRight size={14} /></Link></div></div> : preview ? <>
          <div className="invite-hero">
            <div className="invite-hero-orbit" aria-hidden="true"><span /><span /><span /></div>
            <span className="invite-eyebrow"><Sparkles size={13} /> 你收到了一份团队邀请</span>
            <h1 id="invite-title">{inviterName} 邀请你加入</h1>
            <div className="invite-workspace-name"><span className="workspace-avatar">{preview.workspace.name.slice(0, 1)}</span><span>{preview.workspace.name}</span></div>
            <p className="invite-lead">{preview.role === 'owner' ? '在这个工作区，你将与团队共享智能体、会话、文件与云端算力。作为所有者，你还可以邀请新成员、调整角色和管理成员。' : '在这个工作区，你将与团队共享智能体、会话、文件与云端算力，从同一个上下文继续推进工作。'}</p>
            <div className="invite-details"><div><span><UsersRound size={15} /> 加入后的角色</span><b>{roleLabel}</b></div><div><span><ShieldCheck size={15} /> 邀请人</span><b>{inviterName} <small>@{preview.invited_by.username}</small></b></div><div><span><KeyRound size={15} /> 链接有效期至</span><b>{formatDateTime(preview.expires_at)}</b></div></div>
            {preview.note ? <blockquote className="invite-note"><span>邀请人的备注</span>“{preview.note}”</blockquote> : null}
          </div>
          <div className="invite-perks"><span><Check size={14} /> 一次接受即失效</span><span><Check size={14} /> 7 天内有效</span><span><Check size={14} /> 可随时撤销</span></div>
        </> : null}
      </section>

      {preview && !checking ? <section className="invite-action-card" aria-label={signedIn ? '接受工作区邀请' : '注册或登录后接受邀请'}>
        {signedIn ? <>
          <div className="invite-action-head"><span className="invite-action-icon"><ShieldCheck size={20} /></span><div><span className="eyebrow">ALMOST THERE</span><h2>{alreadyInWorkspace ? '切换到这份邀请的工作区' : '接受邀请，加入团队'}</h2></div></div>
          <div className="invite-identity"><span className="workspace-person-avatar">{(auth?.user?.displayName || auth?.user?.username || 'Y').slice(0, 1)}</span><div><small>你当前登录为</small><b>{auth?.user?.displayName || auth?.user?.username}</b><span>@{auth?.user?.username}</span></div><PillLocal label="已验证会话" /></div>
          {alreadyInWorkspace ? <p className="invite-action-desc">你的账号已经是这个工作区的成员。接受后会把当前控制台会话切换到那里，并沿用你现有的角色，不会重复加入。</p> : <p className="invite-action-desc">接受后，你的账号会以 <b>{roleLabel}</b> 身份加入「{preview.workspace.name}」。之后可以随时通过「工作区与成员」切换回其他工作区。</p>}
          {error ? <div className="invite-alert" role="alert"><AlertCircle size={16} /><span>{error}</span></div> : null}
          <Button variant="primary" className="invite-submit" loading={accepting} disabled={switchingAccount} onClick={() => void acceptInvitation()}>{alreadyInWorkspace ? '切换到「' + preview.workspace.name + '」' : '接受邀请并进入工作区'} <ArrowRight size={16} /></Button>
          <div className="invite-alt-actions"><button type="button" className="invite-link-button" disabled={switchingAccount} onClick={() => void switchAccount()}>{switchingAccount ? '正在退出当前账号…' : '不是 ' + (auth?.user?.displayName || auth?.user?.username) + '？使用其他账号'}</button><Link className="invite-text-link" to="/">暂不接受，返回工作台</Link></div>
        </> : <>
          <div className="invite-action-head"><span className="invite-action-icon"><UserPlus size={20} /></span><div><span className="eyebrow">JOIN THE WORKSPACE</span><h2>{mode === 'register' ? '创建账号并接受邀请' : '登录后继续接受邀请'}</h2></div></div>
          <div className="invite-mode-tabs" role="group" aria-label="选择注册或登录"><button type="button" aria-pressed={mode === 'register'} className={mode === 'register' ? 'is-active' : ''} onClick={() => switchMode('register')}><UserPlus size={15} /> 我没有账号</button><button type="button" aria-pressed={mode === 'login'} className={mode === 'login' ? 'is-active' : ''} onClick={() => switchMode('login')}><LogIn size={15} /> 我已注册</button></div>
          <p className="invite-action-desc">{mode === 'register' ? '这个邀请链接可直接用于创建账号。新账号只会加入邀请指向的工作区；创建后无需再找所有者手动添加。' : '输入已有 YangCloud 账号的用户名和密码。登录后还需要点击一次「接受邀请」，才会加入这个工作区。'}</p>
          {error ? <div className="invite-alert" role="alert"><AlertCircle size={16} /><span>{error}</span></div> : null}
          <form className="invite-form" onSubmit={e => void submitForm(e)} noValidate>
            <div className="invite-field"><label htmlFor="invite-username">用户名</label><input id="invite-username" className="input" value={username} onChange={e => setUsername(e.target.value)} autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder={mode === 'register' ? '例如 lin.xiaoyu' : '输入你的用户名'} maxLength={32} aria-describedby="invite-username-hint" /><small id="invite-username-hint">{mode === 'register' ? '3–32 位字母、数字、点、下划线或短横线；创建后不能修改。' : '使用你注册时的用户名，不是显示名称。'}</small></div>
            {mode === 'register' ? <div className="invite-field"><label htmlFor="invite-display-name">显示名称 <span>可选</span></label><input id="invite-display-name" className="input" value={displayName} onChange={e => setDisplayName(e.target.value)} autoComplete="name" placeholder="例如 林晓雨" maxLength={60} /></div> : null}
            <div className="invite-field"><label htmlFor="invite-password">密码</label><div className="invite-password"><input id="invite-password" className="input" type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} placeholder={mode === 'register' ? '至少 8 个字符' : '输入你的密码'} maxLength={200} /><button type="button" className="icon-btn" aria-label={showPassword ? '隐藏密码' : '显示密码'} aria-pressed={showPassword} onClick={() => setShowPassword(v => !v)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>{mode === 'register' ? <small>请使用 8–200 个字符，不要与其他网站共用密码。</small> : null}</div>
            {mode === 'register' ? <div className="invite-field"><label htmlFor="invite-confirm-password">确认密码</label><input id="invite-confirm-password" className="input" type={showPassword ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" placeholder="再次输入密码" maxLength={200} /></div> : null}
            <Button type="submit" variant="primary" className="invite-submit" loading={submitting}>{mode === 'register' ? '建立账号并接受邀请' : '登录并继续'} <ArrowRight size={16} /></Button>
          </form>
          <p className="invite-privacy"><ShieldCheck size={14} /><span>{mode === 'register' ? '注册成功后即加入这份邀请的工作区。邀请链接只可接受一次，关闭此页面不会丢失它。' : '用错账号了？退出登录后可用正确账号重新打开这份链接。'}</span></p>
        </>}
      </section> : null}
    </div>
    <footer className="invite-footer"><span>YangCloud · 自托管云智能体工作台</span><span className="invite-footer-sep" /><span><Cloud size={13} /> 一次只接受一份邀请，账号可以在多个工作区之间切换</span></footer>
  </main>;
}

function PillLocal({ label }: { label: string }) { return <span className="invite-verified"><Check size={12} /> {label}</span>; }
