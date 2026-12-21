import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, Bot, Check, Cloud, Eye, EyeOff, ShieldCheck, Sparkles, SquareTerminal } from 'lucide-react';
import { Button } from '../components';
import { authApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { AuthStatus } from '../types';
import { CONSOLE_VERSION } from '../version';

type AuthMode = 'login' | 'setup' | 'register';

const COPY: Record<AuthMode, { eyebrow: string; title: string; description: string; submit: string }> = {
  setup: {
    eyebrow: '首次设置', title: '初始化你的云工作区',
    description: '创建此实例的第一个账号。随后，你的智能体、会话与用量将归属于这个独立工作区。',
    submit: '创建并进入工作区',
  },
  login: {
    eyebrow: '欢迎回来', title: '登录 YangCloud',
    description: '使用用户名和密码继续。你的会话、文件和用量会保留在所属工作区。',
    submit: '登录',
  },
  register: {
    eyebrow: '创建工作区', title: '开启一个独立工作区',
    description: '一个新账号即对应一个隔离的工作区：独立的初始智能体、环境和用量账本。',
    submit: '创建并进入工作区',
  },
};

export default function AuthPage() {
  const { auth, refreshAuth, toast } = useApp();
  const [mode, setMode] = useState<AuthMode>(auth?.setupRequired ? 'setup' : 'login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = COPY[mode];
  const creating = mode !== 'login';

  function switchMode(next: AuthMode) {
    setMode(next); setError(null); setPassword(''); setConfirm(''); setShowPassword(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (creating && password !== confirm) { setError('两次输入的密码不一致，请重新确认。'); return; }
    setError(null); setSubmitting(true);
    try {
      const body: Record<string, string> = { username: username.trim(), password };
      if (creating && displayName.trim()) body.displayName = displayName.trim();
      if (creating && workspaceName.trim()) body.workspaceName = workspaceName.trim();
      const path = mode === 'setup' ? '/setup' : mode === 'register' ? '/register' : '/login';
      await authApi<AuthStatus>(path, { method: 'POST', body });
      const status = await refreshAuth();
      if (!status) setError('登录状态确认失败，请检查网络后重试。');
      else if (!status.authenticated) setError('登录状态尚未生效，请确认浏览器允许 Cookie 后重试。');
      else toast(mode === 'login' ? '已登录，欢迎回来。' : '工作区已就绪，欢迎使用 YangCloud。');
    } catch (e) { setError(errorMessage(e)); }
    finally { setSubmitting(false); }
  }

  return (
    <main className="auth-page">
      <div className="auth-frame">
        <section className="auth-showcase" aria-label="关于 YangCloud">
          <div className="auth-showcase-glow" aria-hidden="true" />
          <div className="auth-brand">
            <span className="brand-mark" aria-hidden="true"><Cloud size={18} strokeWidth={2.4} /><i /></span>
            <span><b>YangCloud</b><small>Cloud Agents</small></span>
          </div>
          <div className="auth-showcase-copy">
            <span className="auth-kicker"><Sparkles size={13} /> 云端智能体工作台</span>
            <h1>把任务交给云端，<br />把时间留给思考。</h1>
            <p>从一句需求出发，让智能体理解目标、调用工具、在隔离沙箱里真实执行，并把每一步结果交付给你。</p>
            <ul className="auth-points">
              <li><span className="auth-point-icon"><Bot size={18} /></span><div><b>从想法到智能体</b><span>用自然语言定义角色、模型与工具，也可以从模板开始。</span></div></li>
              <li><span className="auth-point-icon"><SquareTerminal size={18} /></span><div><b>在隔离沙箱中真实执行</b><span>读写工作区文件、运行命令，结果可打开、可复用、可核验。</span></div></li>
              <li><span className="auth-point-icon"><ShieldCheck size={18} /></span><div><b>每一次运行都有迹可循</b><span>实时事件流、用量账本与工作区隔离，默认为你准备好。</span></div></li>
            </ul>
          </div>
          <div className="auth-showcase-foot"><span>自托管控制台</span><i /><span>Cloud Agents {CONSOLE_VERSION}</span><span className="auth-foot-spacer" /><span className="auth-foot-ok"><Check size={13} /> 独立工作区</span></div>
        </section>

        <section className="auth-panel" aria-labelledby="auth-title">
          <div className="auth-panel-inner">
            <span className="auth-chip">{creating ? '开始使用' : '控制台登录'}</span>
            <span className="auth-eyebrow">{copy.eyebrow}</span>
            <h2 className="auth-title" id="auth-title">{copy.title}</h2>
            <p className="auth-desc">{copy.description}</p>
            {error ? <div className="auth-alert" role="alert"><AlertCircle size={16} /><span>{error}</span></div> : null}
            <form className="auth-form" onSubmit={handleSubmit} noValidate={false}>
              <div className="field auth-field">
                <label className="auth-label" htmlFor="auth-username">用户名</label>
                <input id="auth-username" name="username" className="input" type="text" value={username} onChange={e => setUsername(e.target.value)} placeholder="例如 wangyun" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={32} aria-describedby="auth-username-hint" />
                <span className="auth-hint" id="auth-username-hint">3–32 位字母、数字、点、下划线或短横线</span>
              </div>
              {creating ? (
                <div className="auth-two-col">
                  <div className="field auth-field"><label className="auth-label" htmlFor="auth-display-name">显示名称 <em>可选</em></label><input id="auth-display-name" name="displayName" className="input" type="text" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="例如 王云" autoComplete="name" maxLength={60} /></div>
                  <div className="field auth-field"><label className="auth-label" htmlFor="auth-workspace-name">工作区名称 <em>可选</em></label><input id="auth-workspace-name" name="workspaceName" className="input" type="text" value={workspaceName} onChange={e => setWorkspaceName(e.target.value)} placeholder={mode === 'setup' ? '个人工作区' : '例如 设计团队'} autoComplete="organization" maxLength={80} /></div>
                </div>
              ) : null}
              <div className="field auth-field">
                <label className="auth-label" htmlFor="auth-password">密码</label>
                <div className="auth-password-wrap">
                  <input id="auth-password" name="password" className="input" type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder={creating ? '至少 8 个字符' : '输入你的密码'} autoComplete={creating ? 'new-password' : 'current-password'} required minLength={8} maxLength={200} />
                  <button type="button" className="auth-eye" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? '隐藏密码' : '显示密码'} title={showPassword ? '隐藏密码' : '显示密码'}><span aria-hidden="true">{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</span></button>
                </div>
              </div>
              {creating ? (
                <div className="field auth-field">
                  <label className="auth-label" htmlFor="auth-confirm">确认密码</label>
                  <div className="auth-password-wrap"><input id="auth-confirm" name="confirmPassword" className="input" type={showPassword ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="再输入一次密码" autoComplete="new-password" required minLength={8} maxLength={200} aria-invalid={confirm.length > 0 && confirm !== password} aria-describedby={confirm.length > 0 && confirm !== password ? 'auth-confirm-hint' : undefined} /></div>
                  {confirm.length > 0 && confirm !== password ? <span className="auth-hint auth-hint-error" id="auth-confirm-hint">两次输入不一致</span> : null}
                </div>
              ) : null}
              <Button type="submit" variant="primary" size="lg" className="auth-submit" loading={submitting} disabled={submitting}>{copy.submit}<ArrowRight size={16} /></Button>
            </form>
            <div className="auth-switch">
              {mode === 'login' ? (auth?.registrationEnabled === false ? <span>自助注册已由管理员关闭，请使用已有账号登录。</span> : <><span>还没有账号？</span><button type="button" className="auth-link-btn" onClick={() => switchMode('register')}>创建独立工作区</button></>) : null}
              {mode === 'register' ? <><span>已经有账号了？</span><button type="button" className="auth-link-btn" onClick={() => switchMode('login')}>返回登录</button></> : null}
              {mode === 'setup' ? <span>数据与登录会话仅保存在此实例中。</span> : null}
            </div>
            <p className="auth-footnote">使用 HttpOnly Cookie 保存登录会话，可随时从控制台退出。</p>
          </div>
        </section>
      </div>
    </main>
  );
}
