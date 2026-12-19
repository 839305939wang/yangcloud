import express from 'express';
import crypto from 'node:crypto';
import { all, get, run } from '../../db.ts';
import { rid, now } from '../../util.ts';
import { hashToken } from '../../auth.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { B, strField } from '../../http.ts';

export function registerApiKeyRoutes(router: express.Router): void {
router.get('/api-keys', (_req, res) => res.json({ data: all<any>('SELECT id, name, prefix, last4, created_at, last_used_at FROM api_keys WHERE workspace_id = ? ORDER BY created_at DESC', currentWorkspaceId()) }));
router.post('/api-keys', (req, res) => {
  const name = strField(B(req).name ?? '未命名 API Key', 'name', 1, 100); const token = 'yc_live_' + crypto.randomBytes(24).toString('hex'); const id = rid('key'); const ts = now();
  run('INSERT INTO api_keys (id,workspace_id,name,token_hash,prefix,last4,created_at) VALUES (?,?,?,?,?,?,?)', id, currentWorkspaceId(), name, hashToken(token), token.slice(0, 14), token.slice(-4), ts);
  res.json({ data: { id, name, prefix: token.slice(0, 14), last4: token.slice(-4), created_at: ts, last_used_at: null }, token });
});
router.delete('/api-keys/:id', (req, res) => { run('DELETE FROM api_keys WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()); res.json({ id: req.params.id, deleted: true }); });
}
