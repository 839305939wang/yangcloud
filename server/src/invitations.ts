import type express from 'express';
import { all, get, run, tx } from './db.ts';
import { now, rid, AppError } from './util.ts';
import { resolveSession, createAuthSession, sessionPayload, cleanUsername, cleanPassword, cleanText, hashPassword, hashToken } from './auth.ts';
import { closeAuthSessionTerminals } from './auth-session-terminals.ts';
import { B } from './http.ts';

export const INVITATION_DAYS = 7;
export const INVITATION_ROLES = ['member', 'owner'] as const;
export type InvitationStatus = 'pending' | 'revoked' | 'accepted' | 'expired';

/** Lifecycle is derived, never stored as a second source of truth. */
export function invitationStatus(row: any): InvitationStatus {
  if (row.accepted_at) return 'accepted';
  if (row.revoked_at) return 'revoked';
  if (!(Date.parse(row.expires_at) > Date.now())) return 'expired';
  return 'pending';
}

const INVITATION_SELECT = `SELECT i.*, w.name AS workspace_name, w.slug AS workspace_slug,
  u.username AS inviter_username, u.display_name AS inviter_display_name,
  a.username AS accepted_username, a.display_name AS accepted_display_name
  FROM workspace_invitations i JOIN workspaces w ON w.id = i.workspace_id
  LEFT JOIN users u ON u.id = i.invited_by_user_id LEFT JOIN users a ON a.id = i.accepted_by_user_id`;

export function loadInvitationById(id: string): any { return get<any>(INVITATION_SELECT + ' WHERE i.id = ?', id); }
export function listInvitationRows(workspaceId: string, limit: number, offset: number): any[] {
  return all<any>(INVITATION_SELECT + ' WHERE i.workspace_id = ? ORDER BY i.created_at DESC, i.id DESC LIMIT ? OFFSET ?', workspaceId, limit, offset);
}
/** Never includes token_hash. The raw token is returned only by the create response. */
export function publicInvitation(row: any): any {
  const status = invitationStatus(row);
  return {
    id: row.id, role: row.role, note: row.note || '', status, created_at: row.created_at, expires_at: row.expires_at,
    accepted_at: row.accepted_at || null, revoked_at: row.revoked_at || null,
    workspace: { id: row.workspace_id, name: row.workspace_name || '' },
    invited_by: { id: row.invited_by_user_id, username: row.inviter_username || '', displayName: row.inviter_display_name || '' },
    accepted_by: row.accepted_by_user_id ? { id: row.accepted_by_user_id, username: row.accepted_username || '', displayName: row.accepted_display_name || '' } : null,
  };
}

function invalidInvitation(): AppError {
  return new AppError(404, '邀请链接无效。请向工作区所有者索取新的邀请。', { type: 'not_found_error', code: 'invitation_invalid' });
}
/** Also used before spending work on password hashing; callers recheck inside the acceptance transaction. */
export function assertInvitationPending(row: any): void {
  const status = invitationStatus(row);
  if (status === 'accepted') throw new AppError(410, '这份邀请已被接受，不能重复使用。', { type: 'invalid_request_error', code: 'invitation_accepted' });
  if (status === 'revoked') throw new AppError(410, '这份邀请已被工作区所有者撤销。', { type: 'invalid_request_error', code: 'invitation_revoked' });
  if (status === 'expired') throw new AppError(410, '这份邀请已过期，请联系工作区所有者重新邀请。', { type: 'invalid_request_error', code: 'invitation_expired' });
}

/** Only an explicit owner console session manages memberships and invitations. */
export function requireWorkspaceOwner(role: string | null | undefined): void {
  if (role !== 'owner') throw new AppError(403, '只有工作区所有者可以管理成员和邀请。', { type: 'permission_error', code: 'workspace_owner_required' });
}

export function invitationPreview(tokenInput: any): any {
  const token = String(tokenInput ?? '').trim();
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) throw invalidInvitation();
  const row = get<any>(INVITATION_SELECT + ' WHERE i.token_hash = ?', hashToken(token));
  if (!row) throw invalidInvitation();
  assertInvitationPending(row);
  return { invitation: publicInvitation(row) };
}

/** Existing signed-in account joins the inviting workspace; an existing role in that workspace is never downgraded. */
export async function acceptInvitationAsSession(req: express.Request, res: express.Response): Promise<any> {
  const session = resolveSession(req);
  if (!session) throw new AppError(401, '请先登录或创建账号，再接受邀请。', { type: 'authentication_error', code: 'invitation_login_required' });
  const token = String(B(req).token ?? '').trim();
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) throw invalidInvitation();
  const preview = get<any>(INVITATION_SELECT + ' WHERE i.token_hash = ?', hashToken(token));
  if (!preview) throw invalidInvitation();
  assertInvitationPending(preview);
  let wasMember = false; let role = preview.role;
  tx(() => {
    const current = loadInvitationById(preview.id);
    if (!current) throw invalidInvitation();
    assertInvitationPending(current);
    const member = get<any>('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?', current.workspace_id, session.user_id);
    if (member) { wasMember = true; role = member.role; }
    else run('INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?,?,?,?)', current.workspace_id, session.user_id, current.role, now());
    const consumed = run('UPDATE workspace_invitations SET accepted_at = ?, accepted_by_user_id = ? WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL', now(), session.user_id, current.id);
    if (consumed.changes !== 1) throw new AppError(409, '邀请状态已变化，请刷新后重试。', { type: 'conflict_error', code: 'invitation_conflict' });
  });
  run('UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', now(), session.auth_id);
  const closed_terminals = await closeAuthSessionTerminals([session.auth_id], 'workspace_switched');
  createAuthSession(req, res, session.user_id, preview.workspace_id);
  return { ...sessionPayload(session.user_id, preview.workspace_id), closed_terminals, invitation: { accepted: true, already_member: wasMember, workspace_id: preview.workspace_id, role } };
}

/** A valid invitation is the only way a new account can be created while public registration is closed. */
export async function registerWithInvitation(req: express.Request, res: express.Response): Promise<any> {
  const b = B(req); const token = String(b.token ?? '').trim();
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) throw invalidInvitation();
  const preview = get<any>(INVITATION_SELECT + ' WHERE i.token_hash = ?', hashToken(token));
  if (!preview) throw invalidInvitation();
  assertInvitationPending(preview);
  const prior = resolveSession(req);
  const username = cleanUsername(b.username); const password = cleanPassword(b.password);
  if (get<any>('SELECT 1 AS x FROM users WHERE username = ?', username)) throw new AppError(409, '该用户名已被使用。', { type: 'conflict_error', code: 'username_taken' });
  const displayName = cleanText(b.displayName, username, 60);
  const passwordHash = hashPassword(password); const userId = rid('usr');
  tx(() => {
    const current = loadInvitationById(preview.id);
    if (!current) throw invalidInvitation();
    assertInvitationPending(current);
    if (get<any>('SELECT 1 AS x FROM users WHERE username = ?', username)) throw new AppError(409, '该用户名已被使用。', { type: 'conflict_error', code: 'username_taken' });
    const ts = now();
    run('INSERT INTO users (id, username, display_name, password_hash, created_at, updated_at) VALUES (?,?,?,?,?,?)', userId, username, displayName, passwordHash, ts, ts);
    run('INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?,?,?,?)', current.workspace_id, userId, current.role, ts);
    const consumed = run('UPDATE workspace_invitations SET accepted_at = ?, accepted_by_user_id = ? WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL', ts, userId, current.id);
    if (consumed.changes !== 1) throw new AppError(409, '邀请状态已变化，请刷新后重试。', { type: 'conflict_error', code: 'invitation_conflict' });
  });
  if (prior) run('UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', now(), prior.auth_id);
  const closed_terminals = prior ? await closeAuthSessionTerminals([prior.auth_id], 'workspace_switched') : 0;
  createAuthSession(req, res, userId, preview.workspace_id);
  return { ...sessionPayload(userId, preview.workspace_id), closed_terminals, invitation: { accepted: true, already_member: false, workspace_id: preview.workspace_id, role: preview.role } };
}

/** Mounted on the public /api/auth router before require-auth console routes. Token travels only in JSON or URL fragment. */
export function registerInvitationAuthRoutes(authRouter: express.Router): void {
  authRouter.post('/invitations/preview', (req, res) => { res.json(invitationPreview(B(req).token)); });
  authRouter.post('/invitations/accept', async (req, res) => { res.json(await acceptInvitationAsSession(req, res)); });
  authRouter.post('/invitations/register', async (req, res) => { res.json(await registerWithInvitation(req, res)); });
}
