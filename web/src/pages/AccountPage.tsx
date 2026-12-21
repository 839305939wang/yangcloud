import { useState, type FormEvent } from 'react';
import { AlertCircle, Check, KeyRound, Laptop, LogOut, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { ApiError, authApi, errorMessage } from '../api';
import { Button, ConfirmModal, EmptyState, Field, LoadingBlock, PageHeader, Pagination, Pill, usePagedQuery } from '../components';
import { useApp } from '../store';
import type { AuthPasswordChangeResult, AuthSessionRevokeResult, AuthSessionRow, AuthSessionsResponse } from '../types';
import { formatDateTime, timeAgo } from '../util';

const ROLE_LABEL: Record<string, string> = { owner: '所有者', member: '成员' };
type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword' | 'form';
type PasswordIssue = { field: PasswordField; message: string };
const PASSWORD_INPUT_ID: Record<Exclude<PasswordField, 'form'>, string> = {
  currentPassword: 'account-current-password', newPassword: 'account-new-password', confirmPassword: 'account-confirm-password',
};

function focusPasswordField(field: PasswordField): void {
  if (field !== 'form') document.getElementById(PASSWORD_INPUT_ID[field])?.focus();
}

function validatePasswordChange(currentPassword: string, newPassword: string, confirmPassword: string): PasswordIssue | null {
  if (!currentPassword) return { field: 'currentPassword', message: '请输入当前密码。' };
  if (newPassword.length < 8 || newPassword.length > 200) return { field: 'newPassword', message: '新密码长度需为 8–200 个字符。' };
  if (newPassword === currentPassword) return { field: 'newPassword', message: '新密码不能与当前密码相同。' };
  if (confirmPassword !== newPassword) return { field: 'confirmPassword', message: '两次输入的新密码不一致。' };
  return null;
}

function deviceDetails(userAgent: string): { name: string; detail: string } {
  const raw = String(userAgent || '').trim();
  if (!raw) return { name: '未知设备', detail: '浏览器没有提供设备标识' };
  const browser = /Edg\//.test(raw) ? 'Microsoft Edge' : /OPR\//.test(raw) ? 'Opera'
    : /(?:Chrome|CriOS)\//.test(raw) ? 'Chrome' : /Firefox\/|FxiOS\//.test(raw) ? 'Firefox' : /Safari\//.test(raw) ? 'Safari' : '';
  const system = /iPhone|iPad|iPod/.test(raw) ? 'iOS' : /Android/.test(raw) ? 'Android'
    : /Macintosh|Mac OS X/.test(raw) ? 'macOS' : /Windows/.test(raw) ? 'Windows' : /Linux/.test(raw) ? 'Linux' : '';
  if (!browser && !system) return { name: raw, detail: '' };
  return { name: [browser || '浏览器', system].filter(Boolean).join(' · '), detail: raw };
}

function DeviceIcon({ userAgent }: { userAgent: string }) {
  return /iPhone|iPad|iPod|Android|Mobile/i.test(userAgent) ? <Smartphone size={18} aria-hidden="true" /> : <Laptop size={18} aria-hidden="true" />;
}

function terminalNote(count: number): string {
  return count > 0 ? '，并关闭了 ' + count + ' 个控制台终端' : '';
}

export default function AccountPage() {
  const { boot, toast } = useApp();
  const workspaceId = boot?.workspace?.id || '';
  const viewer = boot?.viewer;
  const displayName = viewer?.displayName || viewer?.username || '你的账号';
  const username = viewer?.username || '—';
  const roleLabel = ROLE_LABEL[viewer?.role || ''] || '成员';
  const [revokeTarget, setRevokeTarget] = useState<AuthSessionRow | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeOthersOpen, setRevokeOthersOpen] = useState(false);
  const [revokeOthersBusy, setRevokeOthersBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<PasswordIssue | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const sessions = usePagedQuery<AuthSessionRow, AuthSessionsResponse>(
    (page, size, signal) => authApi<AuthSessionsResponse>('/sessions?page=' + page + '&page_size=' + size, { signal }),
    [workspaceId], 5,
  );
  const otherCount = Math.max(0, (sessions.pagination?.total ?? 1) - 1);
  const hasOtherSessions = otherCount > 0;

  function passwordInput(field: 'currentPassword' | 'newPassword' | 'confirmPassword', value: string): void {
    if (field === 'currentPassword') setCurrentPassword(value);
    else if (field === 'newPassword') setNewPassword(value);
    else setConfirmPassword(value);
    setPasswordSuccess('');
    if (passwordError?.field === field) setPasswordError(null);
  }

  async function revokeSession(): Promise<void> {
    if (!revokeTarget || revokeBusy) return;
    setRevokeBusy(true);
    try {
      const result = await authApi<AuthSessionRevokeResult>('/sessions/' + encodeURIComponent(revokeTarget.id) + '/revoke', { method: 'POST', body: {} });
      setRevokeTarget(null);
      sessions.reload();
      toast('已退出该设备的登录会话' + terminalNote(result.closed_terminals) + '。', 'success');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setRevokeBusy(false); }
  }

  async function revokeOthers(): Promise<void> {
    if (!hasOtherSessions || revokeOthersBusy) return;
    setRevokeOthersBusy(true);
    try {
      const result = await authApi<AuthSessionRevokeResult>('/sessions/revoke-others', { method: 'POST', body: {} });
      setRevokeOthersOpen(false);
      sessions.reload();
      if (result.revoked_sessions === 0) toast('没有其他需要退出的登录会话。', 'info');
      else toast('已退出其他 ' + result.revoked_sessions + ' 个登录会话' + terminalNote(result.closed_terminals) + '。', 'success');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setRevokeOthersBusy(false); }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (passwordBusy) return;
    const issue = validatePasswordChange(currentPassword, newPassword, confirmPassword);
    if (issue) { setPasswordError(issue); setPasswordSuccess(''); focusPasswordField(issue.field); return; }
    setPasswordBusy(true);
    setPasswordError(null);
    setPasswordSuccess('');
    try {
      const result = await authApi<AuthPasswordChangeResult>('/password', { method: 'POST', body: { currentPassword, newPassword } });
      const otherSessions = Math.max(0, result.revoked_sessions - 1);
      const changes: string[] = [];
      if (otherSessions > 0) changes.push('已退出其他 ' + otherSessions + ' 个登录会话');
      if (result.closed_terminals > 0) changes.push('关闭了 ' + result.closed_terminals + ' 个控制台终端');
      setPasswordSuccess('密码已更新，当前浏览器保持登录。' + (changes.length ? changes.join('，') + '。' : ''));
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      sessions.reload();
      toast('密码已更新，当前浏览器保持登录。', 'success');
    } catch (e) {
      const field: PasswordField = e instanceof ApiError && e.code === 'invalid_current_password' ? 'currentPassword'
        : e instanceof ApiError && e.code === 'password_unchanged' ? 'newPassword' : 'form';
      setPasswordError({ field, message: errorMessage(e) });
      focusPasswordField(field);
    } finally { setPasswordBusy(false); }
  }

  const initialLoading = sessions.loading && !sessions.response;

  return (
    <div className="account-page page">
      <PageHeader eyebrow="ACCOUNT SECURITY" title="账号与安全" description="管理登录设备与账号密码。发现不认识的设备时，立即退出该会话并更新密码。" />

      <section className="card account-identity" aria-label="账号摘要">
        <span className="account-identity-avatar" aria-hidden="true">{displayName.slice(0, 1).toUpperCase()}</span>
        <div className="account-identity-copy">
          <span className="eyebrow">SIGNED IN AS</span>
          <h2>{displayName}</h2>
          <p>@{username}<span aria-hidden="true"> · </span>{roleLabel}</p>
        </div>
        <div className="account-identity-workspace">
          <span>当前工作区</span>
          <b>{boot?.workspace?.name || '当前工作区'}</b>
        </div>
      </section>

      <section className="card account-sessions-card" aria-labelledby="account-sessions-title" aria-busy={sessions.loading}>
        <div className="section-head account-section-head">
          <div>
            <span className="eyebrow">ACTIVE SESSIONS</span>
            <h2 id="account-sessions-title">登录会话</h2>
            <p className="account-card-hint">这些设备目前可以使用你的账号。退出设备后，它会立即失去访问权限，其已打开的控制台终端也会关闭。</p>
          </div>
          <div className="account-card-actions">
            <Button onClick={sessions.reload} loading={sessions.loading} aria-label="刷新登录会话"><RefreshCw size={15} aria-hidden="true" />刷新</Button>
            <Button variant="outline" onClick={() => setRevokeOthersOpen(true)} disabled={sessions.loading || !hasOtherSessions || revokeOthersBusy} title={sessions.pagination && !hasOtherSessions ? '当前没有其他登录设备' : undefined}><LogOut size={15} aria-hidden="true" />退出其他所有设备</Button>
          </div>
        </div>

        {sessions.error ? <div className="notice notice-error" role="alert"><AlertCircle size={16} aria-hidden="true" /><span>无法加载登录会话：{sessions.error} 请点击「刷新」重试。</span></div> : null}
        {initialLoading ? <LoadingBlock label="正在加载登录会话…" /> : sessions.data.length === 0 ? (sessions.error ? null : <EmptyState icon={<Laptop size={26} />} title="暂无登录会话" description="登录后，当前浏览器与其他设备的有效会话会显示在这里。" />) : (
          <div className="table-wrap account-sessions-wrap" role="region" aria-label="登录会话表格，可横向滚动" tabIndex={0}>
            <table className="data-table account-sessions-table">
              <caption className="sr-only">当前账号的有效登录会话。当前会话排在最前，其他会话可以单独退出。</caption>
              <thead><tr><th scope="col">设备</th><th scope="col">IP 地址</th><th scope="col">所属工作区</th><th scope="col">最近活动</th><th scope="col">有效期至</th><th scope="col" className="align-right">操作</th></tr></thead>
              <tbody>{sessions.data.map(session => {
                const device = deviceDetails(session.user_agent);
                return <tr key={session.id} className={session.current ? 'is-current' : undefined}>
                  <td>
                    <div className="account-device">
                      <span className="account-device-icon"><DeviceIcon userAgent={session.user_agent} /></span>
                      <div className="account-device-copy">
                        <div className="account-device-title"><b>{device.name}</b>{session.current ? <Pill tone="green">当前设备</Pill> : null}</div>
                        {device.detail ? <span className="account-device-agent">{device.detail}</span> : null}
                      </div>
                    </div>
                  </td>
                  <td><span className="account-ip">{session.ip || '未记录'}</span></td>
                  <td><b className="account-workspace-name">{session.workspace_name}</b><small className="account-cell-note">{ROLE_LABEL[session.workspace_role] || session.workspace_role || '成员'}</small></td>
                  <td><time dateTime={session.last_seen_at}>{timeAgo(session.last_seen_at)}</time><small className="account-cell-note" title={'登录时间：' + formatDateTime(session.created_at)}>登录于 {formatDateTime(session.created_at)}</small></td>
                  <td><time dateTime={session.expires_at}>{formatDateTime(session.expires_at)}</time></td>
                  <td className="align-right">{session.current ? <span className="account-current-note"><Check size={14} aria-hidden="true" />当前会话</span> : <Button size="sm" variant="outline" onClick={() => setRevokeTarget(session)} disabled={revokeBusy || revokeOthersBusy} aria-label={'退出 ' + device.name + ' 的登录会话'}><LogOut size={14} aria-hidden="true" />退出此设备</Button>}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
        <Pagination pagination={sessions.pagination} onPageChange={sessions.setPage} onPageSizeChange={sessions.setPageSize} label="登录会话分页" pageSizeOptions={[5, 10, 20]} />
      </section>

      <div className="account-lower-grid">
        <section className="card account-password-card" aria-labelledby="account-password-title">
          <div className="section-head account-section-head">
            <div>
              <span className="eyebrow">PASSWORD</span>
              <h2 id="account-password-title">修改密码</h2>
              <p className="account-card-hint">验证当前密码后设置新密码。更新成功会退出其他设备的登录会话；当前浏览器保持登录。</p>
            </div>
          </div>
          <form className="account-password-form" onSubmit={changePassword} noValidate>
            <div className="account-password-fields">
              <Field label="当前密码" required hint="用于确认是你在操作。" className="account-password-current">
                <input id={PASSWORD_INPUT_ID.currentPassword} name="currentPassword" className="input" type="password" value={currentPassword} autoComplete="current-password" spellCheck={false} aria-invalid={passwordError?.field === 'currentPassword' || undefined} aria-describedby={passwordError?.field === 'currentPassword' ? 'account-password-error' : undefined} onChange={event => passwordInput('currentPassword', event.target.value)} />
              </Field>
              <Field label="新密码" required hint="8–200 个字符。建议使用与其他网站不同的密码。">
                <input id={PASSWORD_INPUT_ID.newPassword} name="newPassword" className="input" type="password" value={newPassword} autoComplete="new-password" spellCheck={false} aria-invalid={passwordError?.field === 'newPassword' || undefined} aria-describedby={passwordError?.field === 'newPassword' ? 'account-password-error' : undefined} onChange={event => passwordInput('newPassword', event.target.value)} />
              </Field>
              <Field label="确认新密码" required>
                <input id={PASSWORD_INPUT_ID.confirmPassword} name="confirmPassword" className="input" type="password" value={confirmPassword} autoComplete="new-password" spellCheck={false} aria-invalid={passwordError?.field === 'confirmPassword' || undefined} aria-describedby={passwordError?.field === 'confirmPassword' ? 'account-password-error' : undefined} onChange={event => passwordInput('confirmPassword', event.target.value)} />
              </Field>
            </div>
            {passwordError ? <div id="account-password-error" className="form-error account-password-error" role="alert"><AlertCircle size={15} aria-hidden="true" /><span>{passwordError.message}</span></div> : null}
            {passwordSuccess ? <div className="notice notice-success account-password-success" role="status"><ShieldCheck size={17} aria-hidden="true" /><span>{passwordSuccess}</span></div> : null}
            <div className="account-password-foot">
              <span className="account-password-tip"><ShieldCheck size={15} aria-hidden="true" />更新后，其他设备需要使用新密码重新登录。</span>
              <Button type="submit" variant="primary" loading={passwordBusy}><KeyRound size={15} aria-hidden="true" />更新密码</Button>
            </div>
          </form>
        </section>

        <aside className="card account-advice" aria-labelledby="account-advice-title">
          <span className="account-advice-icon" aria-hidden="true"><ShieldCheck size={23} /></span>
          <span className="eyebrow">SECURITY NOTES</span>
          <h2 id="account-advice-title">保护你的账号</h2>
          <p>登录 Cookie 由 HttpOnly 保护，页面脚本无法读取；会话列表也从不返回令牌或密码哈希。</p>
          <ul>
            <li><Check size={15} aria-hidden="true" /><span>定期查看登录设备，退出不再使用的浏览器。</span></li>
            <li><Check size={15} aria-hidden="true" /><span>修改密码会立即撤销全部旧登录会话，并为当前浏览器签发新会话。</span></li>
            <li><Check size={15} aria-hidden="true" /><span>连续多次输错密码时，登录与修改密码会暂时受限，以阻止暴力尝试。</span></li>
          </ul>
        </aside>
      </div>

      <ConfirmModal open={!!revokeTarget} onClose={() => { if (!revokeBusy) setRevokeTarget(null); }} onConfirm={() => void revokeSession()} title="退出这个设备？" description={<span>设备「{revokeTarget ? deviceDetails(revokeTarget.user_agent).name : ''}」会立即失去对此账号的访问权限，已打开的控制台终端也会关闭。该设备需要重新登录。</span>} confirmLabel="退出此设备" danger loading={revokeBusy} />
      <ConfirmModal open={revokeOthersOpen} onClose={() => { if (!revokeOthersBusy) setRevokeOthersOpen(false); }} onConfirm={() => void revokeOthers()} title="退出其他所有设备？" description={<span>将退出其余 {otherCount} 个登录会话，并关闭它们打开的控制台终端。当前浏览器保持登录，不受影响。</span>} confirmLabel="退出其他所有设备" danger loading={revokeOthersBusy} />
    </div>
  );
}
