import crypto from 'node:crypto';
import express from 'express';
import { all, get, run, tx, provisionWorkspace, DEFAULT_WORKSPACE } from './db.ts';
import { now, rid, AppError } from './util.ts';
import { runWithContext } from './tenant.ts';
import { remoteAccessPosture } from './remote-access.ts';
import { closeAuthSessionTerminals, type AuthSessionCloseReason } from './auth-session-terminals.ts';
import { consolePaging, pageInfo } from './http.ts';
import { clientRateLimitKey, loginClientLimiter } from './login-rate-limit.ts';

export const AUTH_COOKIE = 'yc_session';
const SESSION_DAYS = 30;
const MAX_FAILURES = 5;
const LOCK_MS = 5 * 60 * 1000;

export function hashToken(token: string): string { return crypto.createHash('sha256').update(token).digest('hex'); }
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return 'scrypt$' + salt + '$' + hash;
}
function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  try {
    const a = crypto.scryptSync(password, parts[1], 64);
    const b = Buffer.from(parts[2], 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch { return false; }
}
const DUMMY_HASH = hashPassword(crypto.randomBytes(18).toString('hex'));

export function authTokenFromRequest(req: { headers: { cookie?: string } }): string | null {
  const header = String(req.headers.cookie || '');
  for (const piece of header.split(';')) {
    const i = piece.indexOf('='); if (i < 0) continue;
    if (piece.slice(0, i).trim() !== AUTH_COOKIE) continue;
    try { return decodeURIComponent(piece.slice(i + 1).trim()) || null; } catch { return null; }
  }
  return null;
}

export type ConsoleSession = { auth_id: string; user_id: string; workspace_id: string; role: string; username: string; display_name: string; expires_at: string; created_at: string };
/** Cookie-only console principal. Also accepts a raw Node IncomingMessage during the WebSocket upgrade handshake. */
export function resolveSession(req: { headers: { cookie?: string } }): ConsoleSession | null {
  const token = authTokenFromRequest(req);
  if (!token || token.length > 500) return null;
  const row = get<ConsoleSession>(`SELECT a.id AS auth_id, a.user_id, a.workspace_id, m.role AS role,
    u.username, u.display_name, a.expires_at, a.created_at FROM auth_sessions a
    JOIN users u ON u.id = a.user_id LEFT JOIN workspace_members m ON m.workspace_id = a.workspace_id AND m.user_id = a.user_id
    WHERE a.token_hash = ? AND a.revoked_at IS NULL`, hashToken(token));
  if (!row) return null;
  const expiry = Date.parse(row.expires_at);
  if (!Number.isFinite(expiry) || expiry <= Date.now()) {
    run('UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', now(), row.auth_id);
    return null;
  }
  // A removed member must lose console access immediately, even if the browser still holds the old cookie.
  if (!row.role) {
    run('UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', now(), row.auth_id);
    return null;
  }
  run('UPDATE auth_sessions SET last_seen_at = ? WHERE id = ?', now(), row.auth_id);
  return row;
}

export function apiKeyNotExpired(expiresAt: string | null | undefined, at = Date.now()): boolean {
  if (expiresAt === null || expiresAt === undefined) return true;
  const expiry = Date.parse(expiresAt);
  return Number.isFinite(expiry) && expiry > at;
}

function bearer(req: express.Request): string | null {
  const h = String(req.headers.authorization || '');
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (m) return m[1].trim();
  const k = req.headers['x-api-key'];
  return typeof k === 'string' ? k : null;
}

/** Read-only principal lookup for errors raised before route authentication (e.g. malformed JSON). Never mutates login state. */
export function telemetryPrincipalForRequest(req: express.Request): { workspaceId: string; actor: 'session' | 'api_key' } | null {
  try {
    const token = bearer(req);
    if (token && token.length <= 500) {
      const key = get<any>('SELECT workspace_id, expires_at FROM api_keys WHERE token_hash = ?', hashToken(token));
      if (key && apiKeyNotExpired(key.expires_at)) return { workspaceId: key.workspace_id, actor: 'api_key' };
    }
    const cookie = authTokenFromRequest(req);
    if (!cookie || cookie.length > 500) return null;
    const row = get<any>('SELECT workspace_id FROM auth_sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?', hashToken(cookie), new Date().toISOString());
    return row ? { workspaceId: row.workspace_id, actor: 'session' } : null;
  } catch { return null; }
}

/** Unified request authentication: scoped API keys or revocable console sessions. */
export function authenticate(req: express.Request, res: express.Response, next: express.NextFunction): void {
  try {
    const token = bearer(req);
    if (token) {
      const row = get<any>('SELECT id, workspace_id, name, expires_at FROM api_keys WHERE token_hash = ?', hashToken(token));
      if (row && apiKeyNotExpired(row.expires_at)) {
        const ts = now();
        // Conditional touch closes the gap between the expiry read and key use (and drops a concurrently rotated row).
        const used = run('UPDATE api_keys SET last_used_at = ? WHERE id = ? AND (expires_at IS NULL OR expires_at > ?)', ts, row.id, ts);
        if (used.changes !== 1) throw new AppError(401, 'API Key 已过期或已轮换，请使用新的 API Key。', { type: 'authentication_error', code: 'api_key_inactive' });
        res.locals.telemetryWorkspaceId = row.workspace_id; res.locals.telemetryActor = 'api_key';
        runWithContext({ workspaceId: row.workspace_id, userId: null, role: 'api_key', auth: 'api_key', sessionId: null }, () => next());
        return;
      }
    }
    const session = resolveSession(req);
    if (session) {
      res.locals.telemetryWorkspaceId = session.workspace_id; res.locals.telemetryActor = 'session';
      runWithContext({ workspaceId: session.workspace_id, userId: session.user_id, role: session.role, auth: 'session', sessionId: session.auth_id }, () => next());
      return;
    }
    next(new AppError(401, '需要登录或提供有效的 API Key。请先登录控制台，或携带 Authorization: Bearer <API Key>。', { type: 'authentication_error' }));
  } catch (e) { next(e); }
}

export function createAuthSession(req: express.Request, res: express.Response, userId: string, workspaceId: string): void {
  const token = crypto.randomBytes(32).toString('base64url');
  const ts = now(); const expires = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000).toISOString();
  run('INSERT INTO auth_sessions (id, token_hash, user_id, workspace_id, created_at, expires_at, last_seen_at, user_agent, ip) VALUES (?,?,?,?,?,?,?,?,?)',
    rid('auths'), hashToken(token), userId, workspaceId, ts, expires, ts, String(req.headers['user-agent'] || '').slice(0, 300), String(req.ip || req.socket.remoteAddress || '').slice(0, 64));
  res.cookie(AUTH_COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: SESSION_DAYS * 24 * 3600 * 1000, secure: remoteAccessPosture().secureCookies });
  res.locals.telemetryWorkspaceId = workspaceId; res.locals.telemetryActor = 'session';
}

function userOut(u: any): any { return { id: u.id, username: u.username, displayName: u.display_name }; }
export function sessionPayload(userId: string, workspaceId: string): any {
  const u = get<any>('SELECT id, username, display_name FROM users WHERE id = ?', userId);
  const workspace = get<any>('SELECT id, name FROM workspaces WHERE id = ?', workspaceId);
  return { setupRequired: false, authenticated: true, registrationEnabled: remoteAccessPosture().registrationEnabled, user: userOut(u), workspace, workspaces: workspacesFor(userId) };
}
function workspacesFor(userId: string): any[] {
  return all<any>('SELECT w.id, w.name, wm.role FROM workspace_members wm JOIN workspaces w ON w.id = wm.workspace_id WHERE wm.user_id = ? ORDER BY w.created_at ASC', userId);
}
function statusPayload(req: express.Request): any {
  const count = Number(get<any>('SELECT COUNT(*) AS n FROM users')?.n || 0);
  const registrationEnabled = remoteAccessPosture().registrationEnabled;
  if (!count) return { setupRequired: true, authenticated: false, registrationEnabled };
  const s = resolveSession(req);
  if (!s) return { setupRequired: false, authenticated: false, registrationEnabled };
  const workspace = get<any>('SELECT id, name FROM workspaces WHERE id = ?', s.workspace_id);
  return { setupRequired: false, authenticated: true, registrationEnabled, user: { id: s.user_id, username: s.username, displayName: s.display_name }, workspace, workspaces: workspacesFor(s.user_id) };
}

export function cleanUsername(v: any): string { const s = String(v ?? '').trim(); if (!/^[A-Za-z0-9_.-]{3,32}$/.test(s)) throw new AppError(400, '用户名需为 3–32 位字母、数字、点、下划线或短横线。'); return s; }
export function cleanPassword(v: any): string { const s = String(v ?? ''); if (s.length < 8 || s.length > 200) throw new AppError(400, '密码长度需为 8–200 个字符。'); return s; }
export function cleanText(v: any, fallback: string, max: number): string { const s = String(v ?? '').trim(); return (s || fallback).slice(0, max); }

function attemptKey(username: string): string { return hashToken('login:' + username.trim().toLowerCase()); }
function assertLoginAllowed(key: string): void {
  const at = get<any>('SELECT locked_until FROM login_attempts WHERE attempt_key = ?', key);
  if (!at?.locked_until) return;
  if (Date.parse(at.locked_until) > Date.now()) throw new AppError(429, '尝试次数过多，请 5 分钟后再试。', { type: 'rate_limit_error', code: 'login_locked' });
  run('DELETE FROM login_attempts WHERE attempt_key = ?', key);
}
/** Login and password re-authentication share one per-username throttle. */
function recordAttemptFailure(key: string, error: AppError): AppError {
  const prev = get<any>('SELECT failures FROM login_attempts WHERE attempt_key = ?', key);
  const failures = Number(prev?.failures || 0) + 1;
  const lock = failures >= MAX_FAILURES ? new Date(Date.now() + LOCK_MS).toISOString() : null;
  const ts = now();
  if (prev) run('UPDATE login_attempts SET failures = ?, locked_until = ?, updated_at = ? WHERE attempt_key = ?', failures, lock, ts, key);
  else run('INSERT INTO login_attempts (attempt_key, failures, locked_until, updated_at) VALUES (?,?,?,?)', key, failures, lock, ts);
  return error;
}
function clearAttemptFailures(key: string): void { run('DELETE FROM login_attempts WHERE attempt_key = ?', key); }
function clientKey(req: express.Request): string { return clientRateLimitKey(req.ip || req.socket.remoteAddress); }
/** A network-wide failure budget complements the per-username lock against username spraying. */
function assertClientLoginAllowed(req: express.Request, res: express.Response): void {
  const limited = loginClientLimiter.check(clientKey(req));
  if (!limited) return;
  res.setHeader('Retry-After', String(limited.retryAfterSeconds));
  throw new AppError(429, '来自当前网络地址的登录失败次数过多，请在 ' + limited.retryAfterSeconds + ' 秒后再试。', { type: 'rate_limit_error', code: 'login_rate_limited' });
}
export const authRouter = express.Router();
authRouter.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

function activeOwnSessions(userId: string, exceptId = ''): Array<{ id: string }> {
  return all<{ id: string }>('SELECT id FROM auth_sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? AND id <> ? ORDER BY last_seen_at DESC, created_at DESC', userId, now(), exceptId);
}

authRouter.get('/sessions', (req, res) => {
  const session = resolveSession(req);
  if (!session) throw new AppError(401, '请先登录，再查看登录会话。', { type: 'authentication_error' });
  const { page, pageSize, limit, offset } = consolePaging(req, 10, 100);
  const ts = now();
  const total = Number(get<{ total: number }>(`SELECT COUNT(*) AS total FROM auth_sessions a
    WHERE a.user_id = ? AND a.revoked_at IS NULL AND a.expires_at > ?`, session.user_id, ts)?.total || 0);
  const rows = all<any>(`SELECT a.id, a.workspace_id, a.created_at, a.last_seen_at, a.expires_at, a.user_agent, a.ip,
    w.name AS workspace_name, m.role AS workspace_role FROM auth_sessions a JOIN workspaces w ON w.id = a.workspace_id
    LEFT JOIN workspace_members m ON m.workspace_id = a.workspace_id AND m.user_id = a.user_id
    WHERE a.user_id = ? AND a.revoked_at IS NULL AND a.expires_at > ?
    ORDER BY CASE WHEN a.id = ? THEN 0 ELSE 1 END, a.last_seen_at DESC, a.created_at DESC, a.id ASC
    LIMIT ? OFFSET ?`, session.user_id, ts, session.auth_id, limit, offset);
  res.json({ data: rows.map(row => ({ ...row, current: row.id === session.auth_id })), pagination: pageInfo(total, page, pageSize), current_session_id: session.auth_id });
});

authRouter.post('/sessions/revoke-others', async (req, res) => {
  const session = resolveSession(req);
  if (!session) throw new AppError(401, '请先登录，再管理登录会话。', { type: 'authentication_error' });
  const rows = activeOwnSessions(session.user_id, session.auth_id);
  const ts = now();
  tx(() => { for (const row of rows) run('UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL', ts, row.id, session.user_id); });
  const closed_terminals = await closeAuthSessionTerminals(rows.map(row => row.id), 'session_revoked');
  res.json({ revoked: true, revoked_sessions: rows.length, closed_terminals, current_session_id: session.auth_id });
});

authRouter.post('/sessions/:id/revoke', async (req, res) => {
  const session = resolveSession(req);
  if (!session) throw new AppError(401, '请先登录，再管理登录会话。', { type: 'authentication_error' });
  const id = String(req.params.id);
  if (id === session.auth_id) throw new AppError(400, '当前设备正在使用此会话。请使用「退出登录」结束它。', { type: 'invalid_request_error', code: 'current_session' });
  const revoked = run('UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > ?', now(), id, session.user_id, now()).changes;
  if (revoked !== 1) throw new AppError(404, '没有找到可撤销的登录会话。', { type: 'not_found_error', code: 'session_not_found' });
  const closed_terminals = await closeAuthSessionTerminals([id], 'session_revoked');
  res.json({ revoked: true, revoked_sessions: revoked, closed_terminals, session_id: id });
});

authRouter.post('/password', async (req, res) => {
  const session = resolveSession(req);
  if (!session) throw new AppError(401, '请先登录，再修改密码。', { type: 'authentication_error' });
  const b = req.body || {};
  const currentPassword = String(b.currentPassword ?? '');
  if (!currentPassword) throw new AppError(400, '请输入当前密码。', { type: 'invalid_request_error', code: 'current_password_required' });
  const newPassword = cleanPassword(b.newPassword);
  const key = attemptKey(session.username);
  assertClientLoginAllowed(req, res);
  assertLoginAllowed(key);
  const user = get<any>('SELECT password_hash FROM users WHERE id = ?', session.user_id);
  if (!user || !verifyPassword(currentPassword, user.password_hash)) {
    loginClientLimiter.recordFailure(clientKey(req));
    throw recordAttemptFailure(key, new AppError(401, '当前密码不正确。', { type: 'authentication_error', code: 'invalid_current_password' }));
  }
  if (newPassword === currentPassword) throw new AppError(400, '新密码不能与当前密码相同。', { type: 'invalid_request_error', code: 'password_unchanged' });
  let revokedIds: string[] = [];
  const ts = now(); const nextHash = hashPassword(newPassword);
  tx(() => {
    revokedIds = activeOwnSessions(session.user_id).map(row => row.id);
    run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', nextHash, ts, session.user_id);
    run('UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', ts, session.user_id);
    clearAttemptFailures(key);
  });
  loginClientLimiter.clear(clientKey(req));
  createAuthSession(req, res, session.user_id, session.workspace_id);
  const closed_terminals = await closeAuthSessionTerminals(revokedIds, 'password_changed');
  res.json({ ...sessionPayload(session.user_id, session.workspace_id), password_changed: true, rotated: true, revoked_sessions: revokedIds.length, closed_terminals });
});

authRouter.get('/status', (req, res) => { res.json(statusPayload(req)); });
authRouter.post('/setup', (req, res) => {
  if (Number(get<any>('SELECT COUNT(*) AS n FROM users')?.n || 0) > 0) throw new AppError(409, '系统已经完成初始化，请直接登录。', { type: 'conflict_error' });
  const b = req.body || {}; const username = cleanUsername(b.username); const password = cleanPassword(b.password);
  const displayName = cleanText(b.displayName, username, 60); const workspaceName = cleanText(b.workspaceName, '个人工作区', 80);
  const userId = rid('usr'); const ts = now();
  tx(() => {
    run('INSERT INTO users (id, username, display_name, password_hash, created_at, updated_at) VALUES (?,?,?,?,?,?)', userId, username, displayName, hashPassword(password), ts, ts);
    run('INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?,?,?,?)', DEFAULT_WORKSPACE, userId, 'owner', ts);
    run('UPDATE workspaces SET name = ? WHERE id = ?', workspaceName, DEFAULT_WORKSPACE);
  });
  createAuthSession(req, res, userId, DEFAULT_WORKSPACE);
  res.json(sessionPayload(userId, DEFAULT_WORKSPACE));
});
authRouter.post('/register', (req, res) => {
  if (!remoteAccessPosture().registrationEnabled) throw new AppError(403, '管理员已关闭自助注册，请使用已有账号登录。', { type: 'permission_error', code: 'registration_disabled' });
  if (Number(get<any>('SELECT COUNT(*) AS n FROM users')?.n || 0) === 0) throw new AppError(409, '请先完成系统初始化。', { type: 'conflict_error' });
  const b = req.body || {}; const username = cleanUsername(b.username); const password = cleanPassword(b.password);
  if (get<any>('SELECT 1 AS x FROM users WHERE username = ?', username)) throw new AppError(409, '该用户名已被使用。', { type: 'conflict_error', code: 'username_taken' });
  const displayName = cleanText(b.displayName, username, 60); const workspaceName = cleanText(b.workspaceName, displayName + ' 的工作区', 80);
  const userId = rid('usr'); const ts = now(); let workspaceId = '';
  tx(() => {
    run('INSERT INTO users (id, username, display_name, password_hash, created_at, updated_at) VALUES (?,?,?,?,?,?)', userId, username, displayName, hashPassword(password), ts, ts);
    workspaceId = provisionWorkspace(workspaceName);
    run('INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?,?,?,?)', workspaceId, userId, 'owner', ts);
  });
  createAuthSession(req, res, userId, workspaceId);
  res.json(sessionPayload(userId, workspaceId));
});

authRouter.post('/login', (req, res) => {
  const b = req.body || {}; const username = String(b.username ?? '').trim(); const password = String(b.password ?? '');
  if (!username || !password) throw new AppError(400, '请输入用户名和密码。');
  const key = attemptKey(username);
  assertClientLoginAllowed(req, res);
  assertLoginAllowed(key);
  const u = get<any>('SELECT * FROM users WHERE username = ?', username);
  const ok = verifyPassword(password, u?.password_hash || DUMMY_HASH) && !!u;
  if (!ok) {
    loginClientLimiter.recordFailure(clientKey(req));
    throw recordAttemptFailure(key, new AppError(401, '用户名或密码不正确。', { type: 'authentication_error', code: 'invalid_credentials' }));
  }
  clearAttemptFailures(key);
  loginClientLimiter.clear(clientKey(req));
  const membership = get<any>('SELECT workspace_id FROM workspace_members WHERE user_id = ? ORDER BY created_at ASC LIMIT 1', u.id);
  if (!membership) throw new AppError(403, '该账号尚未加入任何工作区。', { type: 'permission_error' });
  createAuthSession(req, res, u.id, membership.workspace_id);
  res.json(sessionPayload(u.id, membership.workspace_id));
});

authRouter.post('/switch-workspace', async (req, res) => {
  const session = resolveSession(req);
  if (!session) throw new AppError(401, '请先登录，再切换工作区。', { type: 'authentication_error' });
  const workspaceId = String(req.body?.workspaceId ?? '').trim();
  if (!workspaceId) throw new AppError(400, '请选择要进入的工作区。');
  const member = get<any>('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?', workspaceId, session.user_id);
  if (!member) throw new AppError(404, '工作区不存在，或你已不是该工作区成员。', { type: 'not_found_error', code: 'workspace_not_found' });
  let closed_terminals = 0;
  if (session.workspace_id !== workspaceId) {
    run('UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', now(), session.auth_id);
    closed_terminals = await closeAuthSessionTerminals([session.auth_id], 'workspace_switched');
    createAuthSession(req, res, session.user_id, workspaceId);
  }
  res.json({ ...sessionPayload(session.user_id, workspaceId), closed_terminals });
});

authRouter.post('/logout', async (req, res) => {
  const token = authTokenFromRequest(req);
  let closed_terminals = 0;
  if (token) {
    const active = get<any>('SELECT id, workspace_id FROM auth_sessions WHERE token_hash = ? AND revoked_at IS NULL', hashToken(token));
    if (active) { res.locals.telemetryWorkspaceId = active.workspace_id; res.locals.telemetryActor = 'session'; }
    run('UPDATE auth_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL', now(), hashToken(token));
    if (active) closed_terminals = await closeAuthSessionTerminals([active.id], 'logout');
  }
  res.cookie(AUTH_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0, secure: remoteAccessPosture().secureCookies });
  res.json({ ok: true, closed_terminals });
});
