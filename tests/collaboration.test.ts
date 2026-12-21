import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
let BASE = '';
let tempRoot = '';
let dataRoot = '';
let DB_PATH = '';
let serverProc: ChildProcess | null = null;
let serverLog = '';
let ownerCookie = '';
let ownerUserId = '';
let memberCookie = '';
let memberUserId = '';
let inviteToken = '';
let inviteId = '';
let personalAId = '';

type R = { status: number; body: any; text: string; headers: Headers };
type OPTS = { method?: string; body?: any };
function expect(cond: unknown, message: string): void { if (!cond) throw new Error(message); }
function eq(actual: unknown, expected: unknown, label: string): void {
  if (actual !== expected) throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}
function expectStatus(r: R, status: number, label: string): void {
  if (r.status !== status) throw new Error(label + ': expected HTTP ' + status + ', got ' + r.status + ' — ' + r.text.slice(0, 900));
}
function expectCode(r: R, status: number, code: string, label: string): void {
  expectStatus(r, status, label); eq(r.body?.type, 'error', label + ' error envelope'); eq(r.body?.error?.code, code, label + ' error code');
  expect(typeof r.body?.error?.message === 'string' && r.body.error.message.length > 0, label + ' error message');
  expect(typeof r.body?.request_id === 'string' && r.body.request_id.length > 0, label + ' request id');
}
async function req(pathname: string, cookie?: string, opts: OPTS = {}): Promise<R> {
  const headers: Record<string, string> = {};
  if (cookie) headers.Cookie = cookie;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(BASE + pathname, { method: opts.method || 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await response.text();
  let body: any = null; try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  return { status: response.status, text, body, headers: response.headers };
}
function cookieFrom(r: R, label: string): string {
  const headers: any = r.headers;
  const values: string[] = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [String(r.headers.get('set-cookie') || '')];
  const hit = values.find((v: string) => v.startsWith('yc_session='));
  expect(!!hit, label + ': expected yc_session Set-Cookie');
  const cookie = String(hit).split(';')[0];
  expect(cookie.length > 30 && !cookie.endsWith('='), label + ': expected an opaque non-expired session cookie');
  expect(/HttpOnly/i.test(String(hit)) && /SameSite=Lax/i.test(String(hit)), label + ': cookie flags');
  return cookie;
}
function updateDb(sql: string, ...params: any[]): void {
  const db = new DatabaseSync(DB_PATH); db.exec('PRAGMA busy_timeout=5000');
  try { db.prepare(sql).run(...params); } finally { db.close(); }
}
function dbRow(sql: string, ...params: any[]): any {
  const db = new DatabaseSync(DB_PATH); db.exec('PRAGMA busy_timeout=5000');
  try { return db.prepare(sql).get(...params); } finally { db.close(); }
}
async function freePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const srv = net.createServer(); srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => { const p = (srv.address() as net.AddressInfo).port; srv.close(() => resolve(p)); });
  });
}
async function startServer(): Promise<void> {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yangcloud-collab-'));
  dataRoot = path.join(tempRoot, 'data'); DB_PATH = path.join(dataRoot, 'yangcloud.db');
  const port = await freePort(); BASE = 'http://127.0.0.1:' + port;

  const tsx = path.join(ROOT, 'node_modules', '.bin', 'tsx');
  serverProc = spawn(tsx, ['server/src/index.ts'], {
    cwd: ROOT,
    // The real remote posture, with deliberately invalid model credentials and throwaway data.
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', YANGCLOUD_DATA_DIR: dataRoot, YANGCLOUD_REGISTRATION: 'closed', OPENCODE_GO_API_KEY: 'invalid-collaboration-test-key', DEEPSEEK_API_KEY: 'invalid-collaboration-test-key' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc.stdout?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  serverProc.stderr?.on('data', (d: Buffer) => { serverLog += d.toString(); });
  for (let i = 0; i < 200; i++) {
    if (serverProc.exitCode !== null) throw new Error('server exited before ready (' + serverProc.exitCode + '): ' + serverLog.slice(-2500));
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) return; } catch {}
    await sleep(100);
  }
  throw new Error('server did not become ready on ' + BASE);
}
async function stopServer(): Promise<void> {
  const proc = serverProc; serverProc = null;
  if (proc && proc.exitCode === null) {
    await new Promise<void>(resolve => {
      let done = false;
      const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(); }, 3000);
      proc.once('exit', finish); try { proc.kill('SIGTERM'); } catch { finish(); }
    });
  }
  if (tempRoot) { try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {} tempRoot = ''; }
}

const cases: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => { cases.push([name, fn]); };

test('closed self-service registration stays closed after first-run owner setup', async () => {
  const blocked = await req('/api/auth/register', undefined, { method: 'POST', body: { username: 'selfserve_user', password: 'YangCloud-Selfserve-2026', displayName: '自助路人' } });
  expectCode(blocked, 403, 'registration_disabled', 'closed self-service registration');
  eq(blocked.body.error.type, 'permission_error', 'registration closure is a permission error');
  const setup = await req('/api/auth/setup', undefined, { method: 'POST', body: { username: 'collab_owner', password: 'YangCloud-Collab-Owner-2026', displayName: '协作所有者甲', workspaceName: '协作测试工作区' } });
  expectStatus(setup, 200, 'owner setup'); ownerCookie = cookieFrom(setup, 'owner setup'); ownerUserId = setup.body.user.id;
  eq(setup.body.workspace.id, 'ws_local', 'first owner uses the default workspace'); eq(setup.body.registrationEnabled, false, 'auth status reports closed registration');
  const status = await req('/api/auth/status', ownerCookie); expectStatus(status, 200, 'owner status'); eq(status.body.authenticated, true, 'owner session works'); eq(status.body.registrationEnabled, false, 'closed registration visible to console');
});

test('owner creates a single-use member invitation and preview stays public, metadata-only and unguessable', async () => {
  const create = await req('/api/console/workspace/invitations', ownerCookie, { method: 'POST', body: { role: 'member', note: '  欢迎加入产品小组  ' } });
  expectStatus(create, 201, 'create member invitation'); inviteToken = create.body.token; inviteId = create.body.invitation.id;
  eq(create.body.invitation.role, 'member', 'invitation role'); eq(create.body.invitation.status, 'pending', 'new invitation pending');
  eq(create.body.invitation.note, '欢迎加入产品小组', 'note is trimmed'); eq(create.body.invitation.workspace.id, 'ws_local', 'invitation workspaces'); eq(create.body.invitation.invited_by.id, ownerUserId, 'inviter identity');
  expect(/^[A-Za-z0-9_-]{32,}$/.test(inviteToken), 'invitation token is at least 192 random bits in URL-safe encoding');
  expect(Date.parse(create.body.expires_at) > Date.now() + 6 * 24 * 3600 * 1000 && Date.parse(create.body.expires_at) < Date.now() + 8 * 24 * 3600 * 1000, 'invitation expiry is about seven days away');
  expect(!('token_hash' in create.body.invitation) && !JSON.stringify(create.body.invitation).includes(inviteToken), 'metadata never includes the raw token or its digest');
  const pv = await req('/api/auth/invitations/preview', undefined, { method: 'POST', body: { token: inviteToken } });
  expectStatus(pv, 200, 'anonymous preview'); eq(pv.body.invitation.workspace.name, '协作测试工作区', 'preview names the workspace'); eq(pv.body.invitation.invited_by.id, ownerUserId, 'preview names inviter'); eq(pv.body.invitation.role, 'member', 'preview shows role'); eq(pv.body.invitation.status, 'pending', 'preview status');
  expect(!JSON.stringify(pv.body).includes('token_hash') && !JSON.stringify(pv.body).includes(inviteToken), 'preview did not echo token material'); expect((pv.headers.get('cache-control') || '').includes('no-store'), 'invitation preview must never be cached');
  expectCode(await req('/api/auth/invitations/preview', undefined, { method: 'POST', body: { token: 'short' } }), 404, 'invitation_invalid', 'malformed token preview');
  expectCode(await req('/api/auth/invitations/preview', undefined, { method: 'POST', body: { token: 'x'.repeat(32) } }), 404, 'invitation_invalid', 'unknown invitation token preview');
  let listed = await req('/api/console/workspace/invitations?page=1&page_size=10', ownerCookie); expectStatus(listed, 200, 'list invitation metadata'); eq(listed.body.data.length, 1, 'one invitation'); eq(listed.body.data[0].id, inviteId, 'listed invitation id'); eq(listed.body.pagination.total, 1, 'invitation pagination total');
  expect(!listed.text.includes(inviteToken) && !listed.text.includes('token_hash'), 'list omits raw token and token hash');
  const badRole = await req('/api/console/workspace/invitations', ownerCookie, { method: 'POST', body: { role: 'admin' } }); expectStatus(badRole, 400, 'unknown invitation role rejected'); eq(badRole.body.type, 'error', 'bad role returns the error envelope');
});

test('invitation registration bypasses only the closed gate, consumes once and stores a digest', async () => {
  const taken = await req('/api/auth/invitations/register', undefined, { method: 'POST', body: { token: inviteToken, username: 'collab_owner', password: 'YangCloud-Collab-Try-2026', displayName: '冒名' } });
  expectStatus(taken, 409, 'existing username cannot be claimed'); eq(taken.body.error.code, 'username_taken', 'username collision code');
  let pv = await req('/api/auth/invitations/preview', undefined, { method: 'POST', body: { token: inviteToken } }); expectStatus(pv, 200, 'failed username claim leaves invite pending'); eq(pv.body.invitation.status, 'pending', 'still pending');
  const reg = await req('/api/auth/invitations/register', undefined, { method: 'POST', body: { token: inviteToken, username: 'collab_member', password: 'YangCloud-Collab-Member-2026', displayName: '协作成员甲' } });
  expectStatus(reg, 200, 'register through invitation'); eq(reg.body.authenticated, true, 'invitation registration signs the member in'); eq(reg.body.registrationEnabled, false, 'closed gate remains closed'); eq(reg.body.user.username, 'collab_member', 'registered username');
  eq(reg.body.workspace.id, 'ws_local', 'joins the inviting workspace'); eq(reg.body.workspaces.length, 1, 'first membership only'); eq(reg.body.workspaces[0].role, 'member', 'invite grants member role'); eq(reg.body.invitation.accepted, true, 'accepted marker'); eq(reg.body.invitation.already_member, false, 'first join'); eq(reg.body.invitation.role, 'member', 'accepted role');
  memberCookie = cookieFrom(reg, 'invited member registration'); memberUserId = reg.body.user.id;
  pv = await req('/api/auth/invitations/preview', undefined, { method: 'POST', body: { token: inviteToken } }); expectCode(pv, 410, 'invitation_accepted', 'accepted invitation preview is gone');
  expectCode(await req('/api/auth/invitations/register', undefined, { method: 'POST', body: { token: inviteToken, username: 'collab_second', password: 'YangCloud-Collab-Second-2026', displayName: '另一人' } }), 410, 'invitation_accepted', 'accepted invite cannot create a second account');
  expectCode(await req('/api/auth/invitations/accept', ownerCookie, { method: 'POST', body: { token: inviteToken } }), 410, 'invitation_accepted', 'signed-in account cannot replay accepted invite');
  expectCode(await req('/api/console/workspace/invitations/' + inviteId + '/revoke', ownerCookie, { method: 'POST', body: {} }), 409, 'invitation_already_accepted', 'accepted invitation cannot be revoked');
  const list = await req('/api/console/workspace/invitations?page=1&page_size=10', ownerCookie); expectStatus(list, 200, 'list accepted invitation'); eq(list.body.data[0].status, 'accepted', 'list shows accepted'); eq(list.body.data[0].accepted_by.username, 'collab_member', 'accepted_by identity recorded'); expect(!!list.body.data[0].accepted_at, 'accepted timestamp recorded');
  const row = dbRow('SELECT token_hash, accepted_by_user_id, role FROM workspace_invitations WHERE id = ?', inviteId);
  eq(row.accepted_by_user_id, memberUserId, 'accepted_by persisted'); eq(row.role, 'member', 'role persisted'); expect(/^[0-9a-f]{64}$/.test(row.token_hash) && row.token_hash !== inviteToken, 'only a 256-bit digest is stored, never the raw token');
  expect(!list.text.includes(row.token_hash) && !list.text.includes(inviteToken), 'API list exposes neither digest nor token');
  const badRole = await req('/api/console/workspace/invitations', ownerCookie, { method: 'POST', body: { role: 'admin' } }); expectStatus(badRole, 400, 'invalid invitation role rejected'); eq(badRole.body.type, 'error', 'invalid role returns the error envelope');
});

test('an invited member sees the shared workspace but cannot manage members or invitations', async () => {
  const boot = await req('/api/console/bootstrap', memberCookie); expectStatus(boot, 200, 'member bootstrap'); eq(boot.body.workspace.id, 'ws_local', 'member joins shared workspace'); eq(boot.body.viewer.username, 'collab_member', 'viewer identity'); eq(boot.body.viewer.role, 'member', 'viewer role'); expect(boot.body.counts.agents >= 2, 'shared workspace seeds remain visible to member');
  const m = await req('/api/console/workspace/members?page=1&page_size=1', memberCookie); expectStatus(m, 200, 'member can see workspace membership'); eq(m.body.pagination.total, 2, 'membership total'); eq(m.body.data.length, 1, 'page size honored'); eq(m.body.pagination.page_size, 1, 'page size echoed'); eq(m.body.pagination.total_pages, 2, 'member pages'); eq(m.body.pagination.has_next, true, 'first page has next'); eq(m.body.data[0].role, 'owner', 'owners listed first'); eq(m.body.data[0].is_self, false, 'owner is not the requesting member');
  const m2 = await req('/api/console/workspace/members?page=2&page_size=1', memberCookie); expectStatus(m2, 200, 'second member page'); eq(m2.body.data[0].user_id, memberUserId, 'member is on second page'); eq(m2.body.data[0].is_self, true, 'member sees self flag'); eq(m2.body.pagination.has_previous, true, 'second page has previous'); eq(m2.body.pagination.has_next, false, 'second page is last');
  const forbidden = [
    await req('/api/console/workspace/invitations', memberCookie, { method: 'POST', body: { role: 'owner' } }),
    await req('/api/console/workspace/invitations', memberCookie),
    await req('/api/console/workspace/invitations/' + inviteId + '/revoke', memberCookie, { method: 'POST', body: {} }),
    await req('/api/console/workspace/members/' + ownerUserId, memberCookie, { method: 'PATCH', body: { role: 'member' } }),
    await req('/api/console/workspace/members/' + ownerUserId, memberCookie, { method: 'DELETE' }),
  ];
  for (const r of forbidden) { expectCode(r, 403, 'workspace_owner_required', 'member management forbidden'); eq(r.body.error.type, 'permission_error', 'owner operation is permission_error'); }
  const after = await req('/api/console/bootstrap', ownerCookie); expect(after.body.viewer.role === 'owner', 'failed member escalation left owner intact');
});

test('owner delegation enforces last-owner guards and resolves roles from current membership on every request', async () => {
  expectCode(await req('/api/console/workspace/members/' + ownerUserId, ownerCookie, { method: 'PATCH', body: { role: 'member' } }), 409, 'last_owner', 'sole owner cannot demote self');
  expectCode(await req('/api/console/workspace/leave', ownerCookie, { method: 'POST', body: {} }), 409, 'last_owner', 'sole owner cannot leave');
  expectCode(await req('/api/console/workspace/members/' + ownerUserId, ownerCookie, { method: 'DELETE' }), 400, 'cannot_remove_self', 'owner must use leave instead of self removal');
  const badRole = await req('/api/console/workspace/members/' + memberUserId, ownerCookie, { method: 'PATCH', body: { role: 'admin' } }); expectStatus(badRole, 400, 'unknown member role rejected'); eq(badRole.body.type, 'error', 'invalid member role returns the error envelope');
  expectCode(await req('/api/console/workspace/members/usr_does_not_exist', ownerCookie, { method: 'PATCH', body: { role: 'member' } }), 404, 'workspace_member_not_found', 'unknown member rejected');
  let r = await req('/api/console/workspace/members/' + memberUserId, ownerCookie, { method: 'PATCH', body: { role: 'owner' } }); expectStatus(r, 200, 'promote member'); eq(r.body.member.role, 'owner', 'member now owner'); eq(r.body.member.is_self, false, 'member is not actor');
  r = await req('/api/console/workspace/invitations?page=1&page_size=10', memberCookie); expectStatus(r, 200, 'current owner role unlocks management without re-login');
  r = await req('/api/console/workspace/members/' + ownerUserId, memberCookie, { method: 'PATCH', body: { role: 'member' } }); expectStatus(r, 200, 'new owner may demote original owner while another owner remains'); eq(r.body.member.role, 'member', 'original owner is now member');
  r = await req('/api/console/bootstrap', ownerCookie); expectStatus(r, 200, 'demoted owner session remains a member session'); eq(r.body.viewer.role, 'member', 'role resolved from live membership'); expectCode(await req('/api/console/workspace/invitations', ownerCookie), 403, 'workspace_owner_required', 'demoted owner loses management immediately');
  r = await req('/api/console/workspace/members/' + ownerUserId, memberCookie, { method: 'PATCH', body: { role: 'owner' } }); expectStatus(r, 200, 'restore original owner'); eq(r.body.member.role, 'owner', 'restored');
  r = await req('/api/console/workspace/members/' + memberUserId, ownerCookie, { method: 'PATCH', body: { role: 'member' } }); expectStatus(r, 200, 'demote back to member'); eq(r.body.member.role, 'member', 'demotion works with another owner present');
  eq((await req('/api/console/bootstrap', ownerCookie)).body.viewer.role, 'owner', 'original owner role restored'); eq((await req('/api/console/bootstrap', memberCookie)).body.viewer.role, 'member', 'member role restored');
});

test('revoked and expired invitations are terminal and owner list paginates all of them', async () => {
  let r = await req('/api/console/workspace/invitations', ownerCookie, { method: 'POST', body: { role: 'owner', note: '仅用于撤销测试' } }); expectStatus(r, 201, 'create owner invitation'); const ownerInviteId = r.body.invitation.id; const ownerInviteToken = r.body.token; eq(r.body.invitation.role, 'owner', 'owner invitation role');
  r = await req('/api/console/workspace/invitations/' + ownerInviteId + '/revoke', ownerCookie, { method: 'POST', body: {} }); expectStatus(r, 200, 'revoke pending invitation'); eq(r.body.invitation.status, 'revoked', 'status revoked'); const revokedAt = r.body.invitation.revoked_at; expect(!!revokedAt, 'revoked_at recorded');
  const again = await req('/api/console/workspace/invitations/' + ownerInviteId + '/revoke', ownerCookie, { method: 'POST', body: {} }); expectStatus(again, 200, 'revoke is idempotent'); eq(again.body.invitation.status, 'revoked', 'still revoked'); eq(again.body.invitation.revoked_at, revokedAt, 'original revoke timestamp retained');
  expectCode(await req('/api/auth/invitations/preview', undefined, { method: 'POST', body: { token: ownerInviteToken } }), 410, 'invitation_revoked', 'revoked invite cannot be previewed');
  expectCode(await req('/api/auth/invitations/accept', memberCookie, { method: 'POST', body: { token: ownerInviteToken } }), 410, 'invitation_revoked', 'signed-in member cannot accept a revoked invite'); eq((await req('/api/console/bootstrap', memberCookie)).body.viewer.role, 'member', 'failed revoked accept does not alter role');
  r = await req('/api/console/workspace/invitations', ownerCookie, { method: 'POST', body: { role: 'member', note: '到点就失效' } }); expectStatus(r, 201, 'create invitation to expire'); const expiredId = r.body.invitation.id; const expiredToken = r.body.token;
  updateDb('UPDATE workspace_invitations SET expires_at = ? WHERE id = ?', new Date(Date.now() - 60_000).toISOString(), expiredId);
  expectCode(await req('/api/auth/invitations/preview', undefined, { method: 'POST', body: { token: expiredToken } }), 410, 'invitation_expired', 'expired invite preview');
  expectCode(await req('/api/console/workspace/invitations/' + expiredId + '/revoke', ownerCookie, { method: 'POST', body: {} }), 409, 'invitation_already_expired', 'expired invite does not need revoking');
  expectCode(await req('/api/auth/invitations/accept', memberCookie, { method: 'POST', body: { token: expiredToken } }), 410, 'invitation_expired', 'expired invite cannot be accepted');
  expectCode(await req('/api/auth/invitations/register', undefined, { method: 'POST', body: { token: expiredToken, username: 'expired_bird', password: 'YangCloud-Expired-Bird-2026', displayName: '过期测试用户' } }), 410, 'invitation_expired', 'expired invite cannot create an account');
  const page1 = await req('/api/console/workspace/invitations?page=1&page_size=2', ownerCookie); expectStatus(page1, 200, 'invitations page one'); eq(page1.body.pagination.total, 3, 'three invitation records'); eq(page1.body.data.length, 2, 'first page bounded by page_size'); eq(page1.body.pagination.total_pages, 2, 'two invitation pages'); eq(page1.body.pagination.has_next, true, 'first page has next');
  const page2 = await req('/api/console/workspace/invitations?page=2&page_size=2', ownerCookie); expectStatus(page2, 200, 'invitations page two'); eq(page2.body.data.length, 1, 'second page remainder'); eq(page2.body.pagination.has_previous, true, 'second page has previous'); eq(page2.body.pagination.has_next, false, 'last page has no next');
  const statuses = [...page1.body.data, ...page2.body.data].map((x: any) => x.status).sort(); eq(JSON.stringify(statuses), JSON.stringify(['accepted', 'expired', 'revoked']), 'all lifecycle states are derived and listed');
  for (const token of [inviteToken, ownerInviteToken, expiredToken]) expect(!page1.text.includes(token) && !page2.text.includes(token), 'raw invitation tokens never appear in paged listing');
});

test('removing a member revokes sessions, provides a private fallback workspace, and a new invite can rejoin', async () => {
  let r = await req('/api/console/workspace/members/' + memberUserId, ownerCookie, { method: 'DELETE' }); expectStatus(r, 200, 'owner removes member'); eq(r.body.removed, true, 'removal ack'); eq(r.body.created_workspace, true, 'stranded member gets a private fallback workspace'); expect(r.body.revoked_sessions >= 1, 'member session revoked'); eq(r.body.closed_terminals, 0, 'no terminal was open for fixture');
  const oldCookie = memberCookie;
  r = await req('/api/auth/status', oldCookie); expectStatus(r, 200, 'revoked-session status'); eq(r.body.authenticated, false, 'removed member cannot keep using prior console session');
  r = await req('/api/console/bootstrap', oldCookie); expectStatus(r, 401, 'revoked-session bootstrap denied');
  r = await req('/api/auth/login', undefined, { method: 'POST', body: { username: 'collab_member', password: 'YangCloud-Collab-Member-2026' } }); expectStatus(r, 200, 'removed member can sign back in to fallback workspace'); expect(r.body.workspace.id !== 'ws_local', 'login does not return removed workspace'); eq(r.body.workspace.name, '协作成员甲 的工作区', 'fallback workspace named for member'); eq(r.body.workspaces.length, 1, 'only private fallback membership'); eq(r.body.workspaces[0].role, 'owner', 'fallback gives ownership'); personalAId = r.body.workspace.id; memberCookie = cookieFrom(r, 'member fallback login');
  eq((await req('/api/console/workspace/members?page=1&page_size=10', ownerCookie)).body.pagination.total, 1, 'removed member gone from original workspace'); eq((await req('/api/console/workspace/members?page=1&page_size=10', memberCookie)).body.pagination.total, 1, 'private workspace starts with only its owner');
  const inv = await req('/api/console/workspace/invitations', ownerCookie, { method: 'POST', body: { role: 'member', note: '重新加入产品小组' } }); expectStatus(inv, 201, 'fresh invite for removed account');
  const beforeAccept = memberCookie;
  r = await req('/api/auth/invitations/accept', memberCookie, { method: 'POST', body: { token: inv.body.token } }); expectStatus(r, 200, 'existing signed-in account accepts fresh invite'); eq(r.body.invitation.accepted, true, 'accept acknowledged'); eq(r.body.invitation.already_member, false, 'no longer a member before rejoin'); eq(r.body.invitation.workspace_id, 'ws_local', 'rejoins original workspace'); eq(r.body.invitation.role, 'member', 'rejoined role'); eq(r.body.workspace.id, 'ws_local', 'current workspace moved to invite'); eq(r.body.workspaces.length, 2, 'now belongs to private and shared workspaces'); eq(r.body.workspaces.find((w: any) => w.id === 'ws_local').role, 'member', 'shared membership role'); eq(r.body.workspaces.find((w: any) => w.id === personalAId).role, 'owner', 'private ownership preserved');
  memberCookie = cookieFrom(r, 'rejoin session rotation'); eq((await req('/api/auth/status', beforeAccept)).body.authenticated, false, 'accept rotates the previous personal-workspace session');
});

test('workspace switch issues a new session and keeps the same identity across owned and joined workspaces', async () => {
  let previous = memberCookie;
  let r = await req('/api/auth/switch-workspace', memberCookie, { method: 'POST', body: { workspaceId: personalAId } }); expectStatus(r, 200, 'switch to owned private workspace'); eq(r.body.workspace.id, personalAId, 'switched workspace is private'); eq(r.body.user.username, 'collab_member', 'identity preserved'); eq(r.body.workspaces.length, 2, 'both memberships returned'); eq(r.body.workspaces.find((w: any) => w.id === personalAId).role, 'owner', 'private owner view'); eq(r.body.workspaces.find((w: any) => w.id === 'ws_local').role, 'member', 'shared member view');
  memberCookie = cookieFrom(r, 'switch to personal'); eq((await req('/api/auth/status', previous)).body.authenticated, false, 'switch revokes prior workspace-scoped session');
  let boot = await req('/api/console/bootstrap', memberCookie); expectStatus(boot, 200, 'bootstrap in personal workspace'); eq(boot.body.workspace.id, personalAId, 'bootstrap follows newly-switched workspace'); eq(boot.body.viewer.role, 'owner', 'owner can manage private workspace');
  previous = memberCookie;
  r = await req('/api/auth/switch-workspace', memberCookie, { method: 'POST', body: { workspaceId: 'ws_local' } }); expectStatus(r, 200, 'switch back to joined workspace'); eq(r.body.workspace.id, 'ws_local', 'shared workspace active'); memberCookie = cookieFrom(r, 'switch back to shared'); eq((await req('/api/auth/status', previous)).body.authenticated, false, 'second switch rotates session too'); eq((await req('/api/console/bootstrap', memberCookie)).body.viewer.role, 'member', 'role follows active workspace');
  expectCode(await req('/api/auth/switch-workspace', memberCookie, { method: 'POST', body: { workspaceId: 'ws_unknown_other_tenant' } }), 404, 'workspace_not_found', 'cannot switch into foreign workspace'); eq((await req('/api/console/bootstrap', memberCookie)).body.workspace.id, 'ws_local', 'failed switch leaves current session/workspace intact');
});

test('leaving a shared workspace switches to the retained fallback; owner promotions and invitations are functional', async () => {
  const beforeLeave = memberCookie;
  const leave = await req('/api/console/workspace/leave', memberCookie, { method: 'POST', body: {} }); expectStatus(leave, 200, 'member leaves shared workspace'); eq(leave.body.left, true, 'leave acknowledged'); eq(leave.body.closed_terminals, 0, 'no terminal open'); eq(leave.body.created_workspace, false, 'existing private fallback reused'); eq(leave.body.workspace.id, personalAId, 'new session active in retained workspace'); eq(leave.body.authenticated, true, 'leave response authenticates fallback'); eq(leave.body.workspaces.length, 1, 'only private workspace remains'); eq(leave.body.workspaces[0].role, 'owner', 'private owner preserved');
  memberCookie = cookieFrom(leave, 'leave session rotation'); eq((await req('/api/auth/status', beforeLeave)).body.authenticated, false, 'leave revokes old session'); eq((await req('/api/console/bootstrap', memberCookie)).body.workspace.id, personalAId, 'bootstrap after leave is private'); eq((await req('/api/console/workspace/members?page=1&page_size=10', ownerCookie)).body.pagination.total, 1, 'owner remains alone after member leave');
  const co = await req('/api/console/workspace/invitations', ownerCookie, { method: 'POST', body: { role: 'owner', note: '共同管理产品小组' } }); expectStatus(co, 201, 'owner-role invitation'); eq(co.body.invitation.role, 'owner', 'owner role on invitation');
  const reg = await req('/api/auth/invitations/register', undefined, { method: 'POST', body: { token: co.body.token, username: 'collab_coowner', password: 'YangCloud-Collab-Coowner-2026', displayName: '协作所有者乙' } }); expectStatus(reg, 200, 'invited co-owner registration'); eq(reg.body.invitation.role, 'owner', 'registration grants invited owner role'); eq(reg.body.workspace.id, 'ws_local', 'co-owner joins shared workspace'); eq(reg.body.workspaces[0].role, 'owner', 'co-owner membership role owner');
  let coCookie = cookieFrom(reg, 'co-owner registration'); eq((await req('/api/console/bootstrap', coCookie)).body.viewer.role, 'owner', 'co-owner can manage workspace'); expectStatus(await req('/api/console/workspace/invitations?page=1&page_size=10', coCookie), 200, 'co-owner can list invites');
  const coLeave = await req('/api/console/workspace/leave', coCookie, { method: 'POST', body: {} }); expectStatus(coLeave, 200, 'co-owner may leave while another owner remains'); eq(coLeave.body.created_workspace, true, 'co-owner without other membership receives private fallback'); expect(coLeave.body.workspace.id !== 'ws_local', 'co-owner lands in private workspace'); eq(coLeave.body.workspaces[0].role, 'owner', 'fallback ownership'); const coCookie2 = cookieFrom(coLeave, 'co-owner leave fallback'); eq((await req('/api/auth/status', coCookie)).body.authenticated, false, 'co-owner prior session revoked');
  eq((await req('/api/console/bootstrap', coCookie2)).body.workspace.id, coLeave.body.workspace.id, 'co-owner fallback login session valid'); eq((await req('/api/console/bootstrap', ownerCookie)).body.viewer.role, 'owner', 'original owner sole owner again');
  const selfInvite = await req('/api/console/workspace/invitations', ownerCookie, { method: 'POST', body: { role: 'member', note: '已有成员打开邀请链接时不降级' } }); expectStatus(selfInvite, 201, 'create invitation for existing member');
  const beforeSelfAccept = ownerCookie;
  const accepted = await req('/api/auth/invitations/accept', ownerCookie, { method: 'POST', body: { token: selfInvite.body.token } }); expectStatus(accepted, 200, 'existing owner accepts invitation to own workspace'); eq(accepted.body.invitation.accepted, true, 'accepted'); eq(accepted.body.invitation.already_member, true, 'already_member reported'); eq(accepted.body.invitation.role, 'owner', 'existing higher role preserved'); eq(accepted.body.workspace.id, 'ws_local', 'stays in workspace');
  ownerCookie = cookieFrom(accepted, 'existing-member accept session rotation'); eq((await req('/api/auth/status', beforeSelfAccept)).body.authenticated, false, 'acceptance rotates prior session even for existing member'); eq((await req('/api/console/bootstrap', ownerCookie)).body.viewer.role, 'owner', 'owner not downgraded by member invitation'); eq((await req('/api/console/workspace/members?page=1&page_size=10', ownerCookie)).body.pagination.total, 1, 'existing membership not duplicated or left behind');
});

async function main(): Promise<void> {
  console.log('YangCloud collaboration tests — closed registration, invitations, membership, workspace switching');
  await startServer(); let passed = 0; let failed = 0;
  try {
    for (const [name, fn] of cases) {
      try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name); console.error(e); }
    }
  } finally { await stopServer(); }
  console.log('Collaboration tests: ' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) { console.error('Server log tail: ' + serverLog.slice(-2500)); process.exitCode = 1; }
}
await main();
