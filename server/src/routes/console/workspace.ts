import crypto from 'node:crypto';
import type express from 'express';
import { all, get, provisionWorkspace, run, tx } from '../../db.ts';
import { now, rid, AppError } from '../../util.ts';
import { currentContext, currentWorkspaceId } from '../../tenant.ts';
import { B, consolePaging, pageInfo } from '../../http.ts';
import { hashToken, createAuthSession, sessionPayload } from '../../auth.ts';
import { INVITATION_DAYS, invitationStatus, publicInvitation, loadInvitationById, listInvitationRows, requireWorkspaceOwner } from '../../invitations.ts';
import { revokeMemberTerminals } from '../../terminal-service.ts';

function sessionActor(ownerOnly = true): { userId: string; sessionId: string; role: string } {
  const ctx = currentContext();
  if (!ctx || ctx.auth !== 'session' || !ctx.userId || !ctx.role || !ctx.sessionId) throw new AppError(403, '此操作需要登录控制台账号。', { type: 'permission_error', code: 'console_session_required' });
  if (ownerOnly) requireWorkspaceOwner(ctx.role);
  return { userId: ctx.userId, sessionId: ctx.sessionId, role: ctx.role };
}
function inviteRole(raw: any): 'member' | 'owner' { const role = String(raw ?? ''); if (role !== 'member' && role !== 'owner') throw new AppError(400, '角色只能是成员或所有者。'); return role; }
function ownerCount(workspaceId: string): number { return Number(get<any>("SELECT COUNT(*) AS n FROM workspace_members WHERE workspace_id = ? AND role = 'owner'", workspaceId)?.n || 0); }
function lastOwner(): AppError { return new AppError(409, '工作区至少需要一位所有者。请先邀请或指定另一位所有者，再进行此操作。', { type: 'conflict_error', code: 'last_owner' }); }
/** Keep the account usable after it loses its last membership: it can sign in again, accept a new invitation, or use its own private workspace. */
function ensurePersonalWorkspace(userId: string): boolean {
  if (get<any>('SELECT 1 AS x FROM workspace_members WHERE user_id = ? LIMIT 1', userId)) return false;
  const u = get<any>('SELECT username, display_name FROM users WHERE id = ?', userId);
  const ws = provisionWorkspace(String(u?.display_name || u?.username || '我') + ' 的工作区');
  run('INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?,?,?,?)', ws, userId, 'owner', now());
  return true;
}
function memberRow(workspaceId: string, userId: string): any {
  return get<any>(`SELECT m.user_id, m.role, m.created_at, u.username, u.display_name FROM workspace_members m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? AND m.user_id = ?`, workspaceId, userId);
}
function memberOut(row: any, selfUserId?: string | null): any {
  return { user_id: row.user_id, username: row.username, display_name: row.display_name, role: row.role, created_at: row.created_at, is_self: !!selfUserId && row.user_id === selfUserId };
}

export function registerWorkspaceRoutes(router: express.Router): void {
  /** Members can see who shares their workspace. Mutations below are owner-only. */
  router.get('/workspace/members', (req, res) => {
    const ws = currentWorkspaceId(); const ctx = currentContext(); const pg = consolePaging(req, 10, 30);
    const total = Number(get<any>('SELECT COUNT(*) AS n FROM workspace_members WHERE workspace_id = ?', ws)?.n || 0);
    const rows = all<any>(`SELECT m.user_id, m.role, m.created_at, u.username, u.display_name FROM workspace_members m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 ELSE 1 END, m.created_at ASC, m.user_id ASC LIMIT ? OFFSET ?`, ws, pg.limit, pg.offset);
    res.json({ data: rows.map(r => memberOut(r, ctx?.userId)), pagination: pageInfo(total, pg.page, pg.pageSize) });
  });

  router.patch('/workspace/members/:userId', (req, res) => {
    const actor = sessionActor(); const ws = currentWorkspaceId(); const targetId = String(req.params.userId); const role = inviteRole(B(req).role);
    tx(() => {
      const member = get<any>('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?', ws, targetId);
      if (!member) throw new AppError(404, '该成员已不在这个工作区。', { type: 'not_found_error', code: 'workspace_member_not_found' });
      if (member.role === role) return;
      if (member.role === 'owner' && ownerCount(ws) <= 1) throw lastOwner();
      run('UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND user_id = ?', role, ws, targetId);
    });
    const row = memberRow(ws, targetId);
    res.json({ member: memberOut(row, actor.userId) });
  });

  /** Removing a member invalidates every console session and terminates their live terminal in this workspace. */
  router.delete('/workspace/members/:userId', async (req, res) => {
    const actor = sessionActor(); const ws = currentWorkspaceId(); const targetId = String(req.params.userId);
    if (targetId === actor.userId) throw new AppError(400, '请使用「退出工作区」来离开当前工作区，避免移除你自己。', { type: 'invalid_request_error', code: 'cannot_remove_self' });
    let revokedSessions = 0; let createdWorkspace = false;
    tx(() => {
      const member = get<any>('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?', ws, targetId);
      if (!member) throw new AppError(404, '该成员已不在这个工作区。', { type: 'not_found_error', code: 'workspace_member_not_found' });
      if (member.role === 'owner' && ownerCount(ws) <= 1) throw lastOwner();
      run('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?', ws, targetId);
      revokedSessions = run('UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND workspace_id = ? AND revoked_at IS NULL', now(), targetId, ws).changes;
      // Removal revokes access, not the account itself. In particular, an account created by invitation must be able to sign in again.
      createdWorkspace = ensurePersonalWorkspace(targetId);
    });
    const closedTerminals = await revokeMemberTerminals(ws, targetId);
    res.json({ removed: true, user_id: targetId, revoked_sessions: revokedSessions, closed_terminals: closedTerminals, created_workspace: createdWorkspace });
  });

  /** Leaving revokes this workspace's session. A user with no remaining workspace gets a private fallback workspace, never a stranded account. */
  router.post('/workspace/leave', async (req, res) => {
    // Leaving is self-service: members may leave; the last-owner guard below still protects the workspace.
    const actor = sessionActor(false); const ws = currentWorkspaceId();
    let nextWorkspaceId = ''; let createdWorkspace = false;
    tx(() => {
      const member = get<any>('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?', ws, actor.userId);
      if (!member) throw new AppError(404, '你已经不是这个工作区的成员。', { type: 'not_found_error', code: 'workspace_member_not_found' });
      if (member.role === 'owner' && ownerCount(ws) <= 1) throw lastOwner();
      run('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?', ws, actor.userId);
      run('UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', now(), actor.sessionId);
      const next = get<any>('SELECT workspace_id FROM workspace_members WHERE user_id = ? ORDER BY created_at ASC LIMIT 1', actor.userId);
      if (next) nextWorkspaceId = next.workspace_id;
      else {
        createdWorkspace = ensurePersonalWorkspace(actor.userId);
        nextWorkspaceId = get<any>('SELECT workspace_id FROM workspace_members WHERE user_id = ? ORDER BY created_at ASC LIMIT 1', actor.userId).workspace_id;
      }
    });
    const closedTerminals = await revokeMemberTerminals(ws, actor.userId);
    createAuthSession(req, res, actor.userId, nextWorkspaceId);
    res.json({ left: true, created_workspace: createdWorkspace, closed_terminals: closedTerminals, ...sessionPayload(actor.userId, nextWorkspaceId) });
  });

  router.get('/workspace/invitations', (req, res) => {
    sessionActor(); const ws = currentWorkspaceId(); const pg = consolePaging(req, 10, 30);
    const total = Number(get<any>('SELECT COUNT(*) AS n FROM workspace_invitations WHERE workspace_id = ?', ws)?.n || 0);
    res.json({ data: listInvitationRows(ws, pg.limit, pg.offset).map(publicInvitation), pagination: pageInfo(total, pg.page, pg.pageSize) });
  });

  router.post('/workspace/invitations', (req, res) => {
    const actor = sessionActor(); const ws = currentWorkspaceId(); const b = B(req); const role = inviteRole(b.role ?? 'member');
    const note = String(b.note ?? '').trim().slice(0, 120);
    const token = crypto.randomBytes(24).toString('base64url'); const id = rid('winv'); const ts = now();
    const expiresAt = new Date(Date.now() + INVITATION_DAYS * 24 * 3600 * 1000).toISOString();
    run('INSERT INTO workspace_invitations (id, workspace_id, token_hash, role, note, invited_by_user_id, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?)', id, ws, hashToken(token), role, note, actor.userId, ts, expiresAt);
    const invitation = publicInvitation(loadInvitationById(id));
    res.status(201).json({ invitation, token, expires_at: expiresAt });
  });

  router.post('/workspace/invitations/:id/revoke', (req, res) => {
    sessionActor(); const ws = currentWorkspaceId(); const id = String(req.params.id);
    const row = get<any>(`SELECT i.*, w.name AS workspace_name, u.username AS inviter_username, u.display_name AS inviter_display_name FROM workspace_invitations i JOIN workspaces w ON w.id = i.workspace_id JOIN users u ON u.id = i.invited_by_user_id WHERE i.id = ? AND i.workspace_id = ?`, id, ws);
    if (!row) throw new AppError(404, '邀请不存在。', { type: 'not_found_error', code: 'invitation_not_found' });
    const status = invitationStatus(row);
    if (status === 'accepted') throw new AppError(409, '邀请已经被接受，不能撤销。你可以在成员列表中调整对方的角色或移除成员。', { type: 'conflict_error', code: 'invitation_already_accepted' });
    if (status === 'expired') throw new AppError(409, '邀请已经过期，无需撤销。', { type: 'conflict_error', code: 'invitation_already_expired' });
    if (status === 'pending') run('UPDATE workspace_invitations SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND revoked_at IS NULL AND accepted_at IS NULL', now(), id, ws);
    res.json({ invitation: publicInvitation(loadInvitationById(id)) });
  });
}
