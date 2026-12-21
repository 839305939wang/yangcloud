import { useState } from 'react';
import { AlertCircle, ArrowRight, ArrowRightLeft, Check, Copy, KeyRound, Link2, LogOut, ShieldCheck, Trash2, UserPlus, UsersRound } from 'lucide-react';
import { authApi, consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { InvitationCreateResult, InvitationStatus, LeaveWorkspaceResult, MemberRemovalResult, PageResponse, WorkspaceInvitation, WorkspaceMember, WorkspaceRole } from '../types';
import { Button, ConfirmModal, EmptyState, Field, LoadingBlock, Modal, PageHeader, Pagination, Pill, Select, usePagedQuery } from '../components';
import { copyText, formatDateTime } from '../util';
import { useUnsavedChanges } from '../unsaved';

const OWNER = 'owner';
const ROLE_LABEL: Record<string, string> = { owner: '所有者', member: '成员' };
const ROLE_OPTIONS = [
  { value: 'member', label: '成员', description: '使用工作区内的智能体、会话、环境、文件和模型。', text: '成员 member' },
  { value: 'owner', label: '所有者', description: '拥有成员的全部能力，并可邀请成员、调整角色与管理成员。', text: '所有者 owner' },
];
const INVITE_STATUS: Record<InvitationStatus, { label: string; tone: 'green' | 'amber' | 'slate' | 'red' }> = {
  pending: { label: '等待接受', tone: 'green' }, accepted: { label: '已接受', tone: 'slate' }, revoked: { label: '已撤销', tone: 'red' }, expired: { label: '已过期', tone: 'amber' },
};

function emptyInvitations(pageSize: number): PageResponse<WorkspaceInvitation> {
  return { data: [], pagination: { page: 1, page_size: pageSize, total: 0, total_pages: 1, has_previous: false, has_next: false } };
}

export default function WorkspacePage() {
  const { boot, auth, refreshAuth, toast } = useApp();
  const workspaceId = boot?.workspace?.id || '';
  const canManage = boot?.viewer?.role === OWNER;
  const [switching, setSwitching] = useState('');
  const [roleTarget, setRoleTarget] = useState<{ member: WorkspaceMember; next: WorkspaceRole } | null>(null);
  const [roleBusy, setRoleBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<WorkspaceMember | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('member');
  const [inviteNote, setInviteNote] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [created, setCreated] = useState<InvitationCreateResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<WorkspaceInvitation | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  const members = usePagedQuery<WorkspaceMember>((page, size, signal) => consoleApi<PageResponse<WorkspaceMember>>('/workspace/members?page=' + page + '&page_size=' + size, { signal }), [workspaceId], 10);
  const invitations = usePagedQuery<WorkspaceInvitation>((page, size, signal) => canManage ? consoleApi<PageResponse<WorkspaceInvitation>>('/workspace/invitations?page=' + page + '&page_size=' + size, { signal }) : Promise.resolve(emptyInvitations(size)), [workspaceId, canManage], 8);
  useUnsavedChanges(!!created, { title: '离开并放弃尚未保存的邀请链接？', description: '邀请链接只会在创建时显示一次。离开后无法再次查看；你可以在邀请记录中撤销它并重新生成。', confirmLabel: '我未保存，仍要离开' });
  useUnsavedChanges(inviteOpen && !!inviteNote.trim(), { title: '放弃正在填写的邀请？', description: '邀请备注还没有用于生成链接，离开后不会保存。', confirmLabel: '放弃并离开' });
  const workspaces = auth?.workspaces || [];
  const role = boot?.viewer?.role;
  const inviteLink = created ? window.location.origin + '/invite#token=' + encodeURIComponent(created.token) : '';

  function openInvite(): void { setInviteRole('member'); setInviteNote(''); setInviteError(''); setInviteOpen(true); }
  async function copyLink(): Promise<void> {
    try { if (await copyText(inviteLink)) { setCopied(true); toast('已复制邀请链接'); } } catch { toast('复制失败，请手动选择链接并复制', 'error'); }
  }
  async function switchWorkspace(id: string): Promise<void> {
    if (!id || id === workspaceId || switching) return;
    setSwitching(id);
    try {
      await authApi('/switch-workspace', { method: 'POST', body: { workspaceId: id } });
      const next = await refreshAuth();
      if (next?.authenticated) toast('已切换到「' + (next.workspace?.name || '新的工作区') + '」');
      else toast('切换后未能确认登录状态，请刷新页面重试。', 'error');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setSwitching(''); }
  }
  async function createInvitation(): Promise<void> {
    if (inviteBusy) return; setInviteBusy(true); setInviteError('');
    try {
      const result = await consoleApi<InvitationCreateResult>('/workspace/invitations', { method: 'POST', body: { role: inviteRole, note: inviteNote.trim() } });
      setInviteOpen(false); setInviteNote(''); setInviteError(''); setCopied(false); setCreated(result); invitations.reload();
    } catch (e) { setInviteError(errorMessage(e)); } finally { setInviteBusy(false); }
  }
  async function changeRole(): Promise<void> {
    if (!roleTarget || roleBusy) return; const { member, next } = roleTarget; setRoleBusy(true);
    try {
      await consoleApi('/workspace/members/' + encodeURIComponent(member.user_id), { method: 'PATCH', body: { role: next } });
      setRoleTarget(null); toast(member.display_name + ' 现在是' + ROLE_LABEL[next] + '。');
      if (member.is_self) await refreshAuth(); else members.reload();
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setRoleBusy(false); }
  }
  async function removeMember(): Promise<void> {
    if (!removeTarget || removeBusy) return; const target = removeTarget; setRemoveBusy(true);
    try {
      const result = await consoleApi<MemberRemovalResult>('/workspace/members/' + encodeURIComponent(target.user_id), { method: 'DELETE' });
      setRemoveTarget(null); members.reload();
      toast(result.created_workspace ? '已将 ' + target.display_name + ' 移出本工作区，并为其保留独立个人工作区。' : '已将 ' + target.display_name + ' 移出本工作区。');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setRemoveBusy(false); }
  }
  async function leaveWorkspace(): Promise<void> {
    if (leaveBusy) return; setLeaveBusy(true);
    try {
      const result = await consoleApi<LeaveWorkspaceResult>('/workspace/leave', { method: 'POST', body: {} });
      setLeaveOpen(false); const next = await refreshAuth();
      if (next?.authenticated) toast(result.created_workspace ? '已离开工作区，并为你创建了独立个人工作区。' : '已离开工作区，现在位于「' + (next.workspace?.name || '另一个工作区') + '」。');
      else toast('已离开，但未能确认新会话，请重新登录。', 'error');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setLeaveBusy(false); }
  }
  async function revokeInvitation(): Promise<void> {
    if (!revokeTarget || revokeBusy) return; const target = revokeTarget; setRevokeBusy(true);
    try {
      await consoleApi('/workspace/invitations/' + encodeURIComponent(target.id) + '/revoke', { method: 'POST', body: {} });
      setRevokeTarget(null); invitations.reload(); toast('邀请已撤销，原链接不能再用于加入工作区。');
    } catch (e) { toast(errorMessage(e), 'error'); } finally { setRevokeBusy(false); }
  }

  return (
    <div className="workspace-page page">
      <PageHeader eyebrow="WORKSPACE" title="工作区与成员" description="与你的团队共享智能体、会话与资源。每个工作区各自保存数据、权限和用量；你的账号可以在所属工作区之间切换。" actions={<Button onClick={() => setLeaveOpen(true)}><LogOut size={15} /> 退出当前工作区</Button>} />

      <section className="workspace-shared-hero">
        <div className="card workspace-current">
          <span className="workspace-current-icon"><UsersRound size={25} /></span>
          <div className="workspace-current-copy"><span className="eyebrow">CURRENT WORKSPACE</span><h2>{boot?.workspace?.name || '工作区'}</h2><p>{boot?.viewer ? '你以' + (ROLE_LABEL[role || ''] || '成员') + '的身份使用此工作区。' : '登录控制台后可查看你的工作区与成员。'}</p></div>
          <Pill tone={canManage ? 'green' : 'slate'}>{canManage ? '所有者' : '成员'}</Pill>
        </div>
        <div className="card workspace-switch-card">
          <div className="section-head"><div><div className="eyebrow">YOUR WORKSPACES</div><h2>切换工作区</h2></div><Pill tone="slate">{workspaces.length} 个</Pill></div>
          <p className="workspace-card-hint">切换后，智能体、会话、文件与用量都只显示目标工作区的内容。</p>
          <div className="workspace-switch-list">{workspaces.map(w => { const current = w.id === workspaceId; return <button key={w.id} type="button" className={'workspace-switch-option' + (current ? ' is-current' : '')} aria-current={current ? 'true' : undefined} disabled={current || !!switching || leaveBusy} onClick={() => void switchWorkspace(w.id)}><span className="workspace-avatar">{w.name.slice(0, 1)}</span><span className="workspace-switch-name"><b>{w.name}</b><small>{ROLE_LABEL[w.role] || '成员'}</small></span>{current ? <span className="workspace-current-mark"><Check size={13} /> 当前</span> : switching === w.id ? <span className="muted-text">切换中…</span> : <ArrowRight size={15} />}</button>; })}</div>
        </div>
      </section>

      <section className="card workspace-members-card" aria-labelledby="workspace-members-title">
        <div className="section-head"><div><div className="eyebrow">PEOPLE</div><h2 id="workspace-members-title">工作区成员</h2><p className="workspace-card-hint">所有者可调整成员角色或移除成员。移除成员和退出工作区都会立即关闭该成员在本工作区的控制台会话与终端；工作区资源仍归工作区所有。</p></div><Pill tone="slate">{members.pagination?.total ?? 0} 位成员</Pill></div>
        {members.loading && !members.response ? <LoadingBlock label="正在读取工作区成员…" /> : members.error ? <EmptyState icon={<AlertCircle size={26} />} title="无法读取成员" description={members.error} action={<Button onClick={members.reload}>重试</Button>} /> : members.data.length === 0 ? <EmptyState icon={<UsersRound size={26} />} title="还没有成员" description="刷新页面或重新登录后再试。" /> : (
          <div className="table-wrap" role="region" aria-label="工作区成员列表，可横向滚动" tabIndex={0}><table className="data-table workspace-members-table"><thead><tr><th scope="col">成员</th><th scope="col">用户名</th><th scope="col">角色</th><th scope="col">加入时间</th><th scope="col" className="align-right">操作</th></tr></thead><tbody>
            {members.data.map(m => <tr key={m.user_id}><td><div className="workspace-person"><span className="workspace-person-avatar">{(m.display_name || m.username).slice(0, 1)}</span><div><b>{m.display_name}</b>{m.is_self ? <small>这是你</small> : null}</div></div></td><td><code className="workspace-username">{m.username}</code></td><td>{canManage ? <Select label={'修改 ' + m.display_name + ' 的角色'} value={m.role} onChange={value => setRoleTarget({ member: m, next: value as WorkspaceRole })} options={ROLE_OPTIONS} menuMinWidth={280} className="workspace-role-select" /> : <Pill tone={m.role === OWNER ? 'green' : 'slate'}>{ROLE_LABEL[m.role] || '成员'}</Pill>}</td><td>{formatDateTime(m.created_at)}</td><td className="align-right"><div className="workspace-row-actions">{m.is_self ? <span className="muted-text">当前账号</span> : canManage ? <button type="button" className="icon-btn danger" aria-label={'移除成员 ' + m.display_name} title="移除成员" onClick={() => setRemoveTarget(m)}><Trash2 size={15} /></button> : <span className="muted-text">—</span>}</div></td></tr>)}
          </tbody></table></div>
        )}
        <Pagination pagination={members.pagination} onPageChange={members.setPage} onPageSizeChange={members.setPageSize} label="工作区成员列表分页" />
      </section>

      {canManage ? (
        <section className="card workspace-invitations-card" aria-labelledby="workspace-invitations-title">
          <div className="section-head"><div><div className="eyebrow">INVITATIONS</div><h2 id="workspace-invitations-title">邀请成员</h2><p className="workspace-card-hint">生成仅可接受一次、7 天内有效的邀请链接。YangCloud 不发送邮件，请通过可信渠道把链接交给对方。链接只在创建时显示，请像密码一样保管。</p></div><Button variant="primary" onClick={openInvite}><UserPlus size={15} /> 新建邀请</Button></div>
          {invitations.loading && !invitations.response ? <LoadingBlock label="正在读取邀请记录…" /> : invitations.error ? <EmptyState icon={<AlertCircle size={26} />} title="无法读取邀请记录" description={invitations.error} action={<Button onClick={invitations.reload}>重试</Button>} /> : invitations.data.length === 0 ? <EmptyState icon={<Link2 size={27} />} title="还没有邀请" description="新建一条邀请链接，把团队成员带到这个共享工作区。" action={<Button variant="primary" onClick={openInvite}><UserPlus size={15} /> 新建第一条邀请</Button>} /> : (
            <div className="table-wrap" role="region" aria-label="邀请记录列表，可横向滚动" tabIndex={0}><table className="data-table workspace-invitations-table"><thead><tr><th scope="col">备注</th><th scope="col">受邀角色</th><th scope="col">状态</th><th scope="col">创建时间</th><th scope="col">到期时间</th><th scope="col" className="align-right">操作</th></tr></thead><tbody>
              {invitations.data.map(inv => { const meta = INVITE_STATUS[inv.status] || INVITE_STATUS.expired; return <tr key={inv.id}><td><div className="workspace-invite-note"><b>{inv.note || '未填写备注'}</b><small>由 {inv.invited_by.displayName || inv.invited_by.username} 创建{inv.accepted_by ? ' · ' + (inv.accepted_by.displayName || inv.accepted_by.username) + ' 已接受' : ''}</small></div></td><td>{ROLE_LABEL[inv.role] || '成员'}</td><td><Pill tone={meta.tone}>{meta.label}</Pill></td><td>{formatDateTime(inv.created_at)}</td><td>{formatDateTime(inv.expires_at)}</td><td className="align-right">{inv.status === 'pending' ? <Button size="sm" variant="ghost" onClick={() => setRevokeTarget(inv)}>撤销</Button> : <span className="muted-text">—</span>}</td></tr>; })}
            </tbody></table></div>
          )}
          <Pagination pagination={invitations.pagination} onPageChange={invitations.setPage} onPageSizeChange={invitations.setPageSize} label="邀请记录列表分页" />
        </section>
      ) : (
        <section className="card workspace-owner-note"><ShieldCheck size={20} /><div><h2>成员与邀请由所有者管理</h2><p>你可以查看工作区成员并使用共享资源。需要新成员、调整角色或撤销邀请？请联系当前工作区的所有者。</p></div></section>
      )}

      <Modal open={!!roleTarget} onClose={() => setRoleTarget(null)} title={roleTarget ? '将 ' + roleTarget.member.display_name + ' 调整为' + ROLE_LABEL[roleTarget.next] + '？' : '调整角色'} subtitle={roleTarget?.next === 'owner' ? '所有者可以管理成员和邀请。请只把此角色交给值得信任的团队成员。' : '成员可以继续使用工作区内的智能体、会话和文件，但不再能管理成员和邀请。'} footer={<><Button variant="ghost" disabled={roleBusy} onClick={() => setRoleTarget(null)}>取消</Button><Button variant="primary" loading={roleBusy} onClick={() => void changeRole()}>确认调整</Button></>}>
        {roleTarget?.member.is_self && roleTarget.next === 'member' ? <div className="notice"><AlertCircle size={16} /><span>这是你自己的账号。调整后你将立即成为普通成员，无法再打开此管理面板中的邀请和角色操作，直到另一位所有者重新授予你权限。</span></div> : null}
      </Modal>
      <ConfirmModal open={!!removeTarget} onClose={() => { if (!removeBusy) setRemoveTarget(null); }} onConfirm={() => void removeMember()} title="将这个成员移出工作区？" description={<span><b>{removeTarget?.display_name}</b>（@{removeTarget?.username}）会立即失去此工作区的访问权限，控制台会话被撤销，正在使用的终端会关闭。TA 的账号不会被删除；如果没有其他工作区，YangCloud 会为 TA 保留一个独立个人工作区。</span>} confirmLabel="移出工作区" danger loading={removeBusy} />
      <ConfirmModal open={leaveOpen} onClose={() => { if (!leaveBusy) setLeaveOpen(false); }} onConfirm={() => void leaveWorkspace()} title="退出当前工作区？" description={<span>你会立即离开「{boot?.workspace?.name}」，当前会话切换到另一个工作区；如果这是你唯一的工作区，会自动创建一个独立个人工作区。工作区里的智能体、会话和文件不会随你带走，你的终端连接会关闭。所有者离开前必须确保至少还有一位所有者。</span>} confirmLabel="退出工作区" danger loading={leaveBusy} />
      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="新建工作区邀请" subtitle="选择对方加入后的角色，并填写仅所有者可见的备注，方便你辨认邀请对象。" closeGuard={inviteNote.trim() ? { title: '放弃创建邀请？', description: '已填写的备注不会保存，也不会生成邀请链接。', confirmLabel: '放弃并关闭' } : undefined} footer={requestClose => <><Button variant="ghost" disabled={inviteBusy} onClick={() => requestClose()}>取消</Button><Button variant="primary" loading={inviteBusy} onClick={() => void createInvitation()}><Link2 size={15} /> 生成邀请链接</Button></>}>
        <Field label="受邀角色"><Select label="受邀角色" value={inviteRole} onChange={value => setInviteRole(value as WorkspaceRole)} options={ROLE_OPTIONS} menuMinWidth={320} /></Field>
        <Field label="备注" hint="可选，最多 120 个字符。例如「设计组 · 小林」。不要填写密码或其他敏感信息。"><input className="input" value={inviteNote} maxLength={120} autoFocus onChange={e => setInviteNote(e.target.value)} placeholder="方便辨认的备注" /></Field>
        {inviteError ? <div className="form-error"><AlertCircle size={15} /> {inviteError}</div> : null}
        <div className="notice"><ShieldCheck size={16} /><span>邀请链接 7 天内有效、只能接受一次，可由你随时撤销。它不会展示工作区里的任何内容；拿到链接的人可以注册或登录并以此角色加入工作区。</span></div>
      </Modal>
      <Modal open={!!created} onClose={() => { setCreated(null); setCopied(false); }} closeGuard={created ? { title: '尚未保存邀请链接', description: '关闭后无法再次查看完整链接。请先复制并保存到安全位置；也可以关闭后在邀请记录中撤销，并重新生成一条。', confirmLabel: '我未保存，仍然关闭' } : undefined} title="邀请链接已生成" subtitle="这条链接只显示一次。关闭后无法再次查看，请现在复制并通过可信渠道发送给受邀人。" footer={<><Button variant="ghost" onClick={() => { setCreated(null); setCopied(false); }}>我已保存，关闭</Button><Button variant="primary" onClick={() => void copyLink()}><Copy size={15} /> {copied ? '已复制' : '复制邀请链接'}</Button></>}>
        {created ? <div className="workspace-invite-created"><div className="notice notice-success"><KeyRound size={17} /><span>{created.invitation.role === 'owner' ? '所有者' : '成员'}邀请 · 到期时间 {formatDateTime(created.invitation.expires_at)}</span></div><div className="new-token-box"><code>{inviteLink}</code><button type="button" className="icon-btn" aria-label="复制邀请链接图标" onClick={() => void copyLink()}>{copied ? <Check size={16} /> : <Copy size={16} />}</button></div><div className="token-save-hint"><AlertCircle size={15} /><span>把链接视为加入凭证：只发给要邀请的人，避免发到公开群聊或提交到 Git。接受后链接自动失效；它不会显示对方输入的密码。</span></div></div> : null}
      </Modal>
      <ConfirmModal open={!!revokeTarget} onClose={() => { if (!revokeBusy) setRevokeTarget(null); }} onConfirm={() => void revokeInvitation()} title="撤销这条邀请？" description={<span>链接会立即失效，尚未接受邀请的人将无法再通过它加入。</span>} confirmLabel="撤销邀请" danger loading={revokeBusy} />
    </div>
  );
}
