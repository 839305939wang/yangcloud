import express from 'express';
import crypto from 'node:crypto';
import { all, get, run, tx } from '../../db.ts';
import { rid, now, AppError } from '../../util.ts';
import { hashToken } from '../../auth.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { B, strField, consolePaging, pageInfo } from '../../http.ts';

const KEY_COLUMNS = 'id, name, prefix, last4, created_at, last_used_at, expires_at';

/** Omitted create expiry is non-expiring; omitted rotate expiry preserves the old row's absolute deadline. */
function expiryFrom(body: any, fallback: string | null): string | null {
  if (!Object.prototype.hasOwnProperty.call(body, 'expires_in_days')) return fallback;
  const days = body.expires_in_days;
  if (days === null) return null;
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 365) {
    throw new AppError(400, 'expires_in_days 必须是 1–365 的整数，或 null（永不过期）。', { code: 'invalid_expires_in_days' });
  }
  return new Date(Date.now() + days * 86400000).toISOString();
}

function newToken(): string { return 'yc_live_' + crypto.randomBytes(24).toString('hex'); }

export function registerApiKeyRoutes(router: express.Router): void {
  router.get('/api-keys', (req, res) => {
    const p = consolePaging(req, 10, 100); const ws = currentWorkspaceId();
    const total = get<any>('SELECT COUNT(*) AS n FROM api_keys WHERE workspace_id = ?', ws)?.n || 0;
    const data = all<any>('SELECT ' + KEY_COLUMNS + ' FROM api_keys WHERE workspace_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?', ws, p.limit, p.offset);
    res.json({ data, pagination: pageInfo(total, p.page, p.pageSize) });
  });
  router.post('/api-keys', (req, res) => {
    const b = B(req); const name = strField(b.name ?? '未命名 API Key', 'name', 1, 100);
    const token = newToken(); const id = rid('key'); const ts = now(); const expires_at = expiryFrom(b, null);
    run('INSERT INTO api_keys (id,workspace_id,name,token_hash,prefix,last4,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?)', id, currentWorkspaceId(), name, hashToken(token), token.slice(0, 14), token.slice(-4), ts, expires_at);
    res.json({ data: { id, name, prefix: token.slice(0, 14), last4: token.slice(-4), created_at: ts, last_used_at: null, expires_at }, token });
  });
  router.post('/api-keys/:id/rotate', (req, res) => {
    const ws = currentWorkspaceId();
    const old = get<any>('SELECT id, name, expires_at FROM api_keys WHERE id = ? AND workspace_id = ?', req.params.id, ws);
    if (!old) throw new AppError(404, 'API Key 不存在。', { code: 'api_key_not_found' });
    const expires_at = expiryFrom(B(req), old.expires_at ?? null);
    const token = newToken(); const id = rid('key'); const ts = now();
    tx(() => {
      const removed = run('DELETE FROM api_keys WHERE id = ? AND workspace_id = ?', old.id, ws);
      if (removed.changes !== 1) throw new AppError(409, 'API Key 已被撤销，请刷新列表。', { code: 'api_key_gone' });
      run('INSERT INTO api_keys (id,workspace_id,name,token_hash,prefix,last4,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?)', id, ws, old.name, hashToken(token), token.slice(0, 14), token.slice(-4), ts, expires_at);
    });
    res.json({ data: { id, name: old.name, prefix: token.slice(0, 14), last4: token.slice(-4), created_at: ts, last_used_at: null, expires_at }, token, rotated_from: old.id });
  });
  router.delete('/api-keys/:id', (req, res) => { run('DELETE FROM api_keys WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()); res.json({ id: req.params.id, deleted: true }); });
}
