import express from 'express';
import { all, get, run } from '../../db.ts';
import { rid, now, parseJson } from '../../util.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { WEBHOOK_EVENT_TYPES, WEBHOOK_DEFAULT_EVENTS, newWebhookSecret } from '../../webhooks.ts';
import { err, B, strField, existsOr404 } from '../../http.ts';

export function registerWebhookRoutes(router: express.Router): void {
// Webhooks
function webhookEvents(input: any): string[] {
  if (input === undefined) return [...WEBHOOK_DEFAULT_EVENTS];
  if (!Array.isArray(input) || input.length === 0) throw err(400, 'events 必须是非空数组。');
  const out = [...new Set(input.map((x: any) => String(x)))];
  for (const ev of out) if (!WEBHOOK_EVENT_TYPES.includes(ev)) throw err(400, 'events 包含不支持的事件类型：' + ev);
  return out;
}
function webhookUrl(input: any): string {
  const value = strField(input, 'url', 1, 2000);
  try { const u = new URL(value); if (!['http:', 'https:'].includes(u.protocol)) throw new Error('protocol'); } catch { throw err(400, 'url 必须是有效的 http(s) URL。'); }
  return value;
}
function webhookOut(w: any) {
  const deliveries = all<any>('SELECT id, webhook_id, event_type, event_id, attempt, status_code, ok, duration_ms, error, created_at FROM webhook_deliveries WHERE webhook_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100', w.id).map(d => ({ ...d, ok: !!d.ok }));
  const pending = get<any>("SELECT COUNT(*) AS n FROM webhook_outbox WHERE webhook_id = ? AND status = 'pending'", w.id)?.n || 0;
  return { ...w, events: parseJson(w.events, []), enabled: !!w.enabled, deliveries, pending_deliveries: pending };
}
router.get('/webhooks', (_req, res) => res.json({ data: all<any>('SELECT * FROM webhooks WHERE workspace_id = ? ORDER BY created_at DESC', currentWorkspaceId()).map(webhookOut) }));
router.post('/webhooks', (req, res) => {
  const b = B(req); const name = strField(b.name, 'name', 1, 200); const url = webhookUrl(b.url);
  const events = webhookEvents(b.events); const ts = now(); const id = rid('whk');
  run('INSERT INTO webhooks (id,workspace_id,name,url,events,enabled,last_status,last_delivery_at,created_at,updated_at,secret) VALUES (?,?,?,?,?,?,?,?,?,?,?)', id, currentWorkspaceId(), name, url, JSON.stringify(events), b.enabled === false ? 0 : 1, null, null, ts, ts, newWebhookSecret());
  res.json(webhookOut(get('SELECT * FROM webhooks WHERE id = ?', id)));
});
router.post('/webhooks/:id', (req, res) => {
  const w = existsOr404(get<any>('SELECT * FROM webhooks WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()), 'Webhook'); const b = B(req);
  const name = b.name !== undefined ? strField(b.name, 'name', 1, 200) : w.name;
  const url = b.url !== undefined ? webhookUrl(b.url) : w.url;
  const events = b.events !== undefined ? JSON.stringify(webhookEvents(b.events)) : w.events;
  const enabled = b.enabled !== undefined ? (b.enabled ? 1 : 0) : w.enabled;
  const disabledReason = b.enabled === true ? null : w.disabled_reason;
  run('UPDATE webhooks SET name = ?, url = ?, events = ?, enabled = ?, disabled_reason = ?, updated_at = ? WHERE id = ?', name, url, events, enabled, disabledReason, now(), w.id);
  res.json(webhookOut(get('SELECT * FROM webhooks WHERE id = ?', w.id)));
});
router.delete('/webhooks/:id', (req, res) => { run('DELETE FROM webhooks WHERE id = ? AND workspace_id = ?', req.params.id, currentWorkspaceId()); res.json({ id: req.params.id, deleted: true }); });
}
