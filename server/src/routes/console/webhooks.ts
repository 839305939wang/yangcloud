import express from 'express';
import { all, get, run } from '../../db.ts';
import { rid, now, parseJson } from '../../util.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { WEBHOOK_EVENT_TYPES, WEBHOOK_DEFAULT_EVENTS, newWebhookSecret, replayFailedWebhookEvent, webhookOutboxPublic } from '../../webhooks.ts';
import { err, B, strField, qs, existsOr404, consolePaging, pageInfo } from '../../http.ts';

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
function webhookOut(w: any, deliveryLimit = 3) {
  const deliveries = all<any>('SELECT id, webhook_id, event_type, event_id, attempt, status_code, ok, duration_ms, error, created_at FROM webhook_deliveries WHERE webhook_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?', w.id, deliveryLimit).map(d => ({ ...d, ok: !!d.ok }));
  const deliveriesTotal = get<any>('SELECT COUNT(*) AS n FROM webhook_deliveries WHERE webhook_id = ?', w.id)?.n || 0;
  const pending = get<any>("SELECT COUNT(*) AS n FROM webhook_outbox WHERE webhook_id = ? AND status = 'pending'", w.id)?.n || 0;
  const failedOutbox = get<any>("SELECT COUNT(*) AS n FROM webhook_outbox WHERE webhook_id = ? AND status = 'failed'", w.id)?.n || 0;
  return { ...w, events: parseJson(w.events, []), enabled: !!w.enabled, deliveries, deliveries_total: deliveriesTotal, pending_deliveries: pending, failed_outbox: failedOutbox };
}
router.get('/webhooks', (req, res) => {
  const p = consolePaging(req, 10, 100); const ws = currentWorkspaceId();
  const total = get<any>('SELECT COUNT(*) AS n FROM webhooks WHERE workspace_id = ?', ws)?.n || 0;
  const rows = all<any>('SELECT * FROM webhooks WHERE workspace_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?', ws, p.limit, p.offset);
  const deliveriesTotal = get<any>('SELECT COUNT(*) AS n FROM webhook_deliveries dd JOIN webhooks w ON w.id = dd.webhook_id WHERE w.workspace_id = ?', ws)?.n || 0;
  const summary = { enabled: get<any>('SELECT COUNT(*) AS n FROM webhooks WHERE workspace_id = ? AND enabled = 1', ws)?.n || 0, pending: get<any>("SELECT COUNT(*) AS n FROM webhook_outbox WHERE workspace_id = ? AND status = 'pending'", ws)?.n || 0, deliveries: deliveriesTotal, failed: get<any>("SELECT COUNT(*) AS n FROM webhook_outbox WHERE workspace_id = ? AND status = 'failed'", ws)?.n || 0 };
  res.json({ data: rows.map((w: any) => webhookOut(w, 3)), pagination: pageInfo(total, p.page, p.pageSize), summary });
});
router.get('/webhooks/:id/deliveries', (req, res) => {
  const p = consolePaging(req, 10, 100); const ws = currentWorkspaceId();
  existsOr404(get<any>('SELECT id FROM webhooks WHERE id = ? AND workspace_id = ?', req.params.id, ws), 'Webhook');
  const total = get<any>('SELECT COUNT(*) AS n FROM webhook_deliveries WHERE webhook_id = ?', req.params.id)?.n || 0;
  const data = all<any>('SELECT id, webhook_id, event_type, event_id, attempt, status_code, ok, duration_ms, error, created_at FROM webhook_deliveries WHERE webhook_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?', req.params.id, p.limit, p.offset).map(d => ({ ...d, ok: !!d.ok }));
  res.json({ data, pagination: pageInfo(total, p.page, p.pageSize) });
});
router.get('/webhooks/:id/outbox', (req, res) => {
  const p = consolePaging(req, 10, 100); const ws = currentWorkspaceId();
  existsOr404(get<any>('SELECT id FROM webhooks WHERE id = ? AND workspace_id = ?', req.params.id, ws), 'Webhook');
  const status = qs(req, 'status') || 'failed';
  if (!['failed', 'pending', 'delivered', 'all'].includes(status)) throw err(400, 'status 必须是 failed、pending、delivered 或 all。', 'invalid_request_error', 'invalid_outbox_status');
  const where = status === 'all' ? 'webhook_id = ? AND workspace_id = ?' : 'webhook_id = ? AND workspace_id = ? AND status = ?';
  const args = status === 'all' ? [req.params.id, ws] : [req.params.id, ws, status];
  const total = get<any>('SELECT COUNT(*) AS n FROM webhook_outbox WHERE ' + where, ...args)?.n || 0;
  const data = all<any>('SELECT * FROM webhook_outbox WHERE ' + where + ' ORDER BY updated_at DESC, rowid DESC LIMIT ? OFFSET ?', ...args, p.limit, p.offset).map(webhookOutboxPublic);
  res.json({ data, pagination: pageInfo(total, p.page, p.pageSize) });
});
router.post('/webhooks/:id/outbox/:eventId/replay', (req, res) => {
  const result = replayFailedWebhookEvent(currentWorkspaceId(), req.params.id, req.params.eventId);
  if (!result.replayed) {
    if (result.reason === 'webhook_not_found') throw err(404, 'Webhook 不存在。', 'not_found_error', 'webhook_not_found');
    if (result.reason === 'event_not_found') throw err(404, '没有找到这个待投递事件。', 'not_found_error', 'outbox_event_not_found');
    if (result.reason === 'webhook_disabled') throw err(409, '请先重新启用这个 Webhook，再重新投递失败事件。', 'conflict_error', 'webhook_disabled');
    if (result.reason === 'not_failed') throw err(409, '只有最终失败的事件可以重新投递；已成功或正在排队的事件不会重复发送。', 'conflict_error', 'outbox_event_not_failed');
    throw err(409, '事件状态已变化，请刷新后重试。', 'conflict_error', 'outbox_state_changed');
  }
  res.json({ replayed: true, outbox: webhookOutboxPublic(result.row) });
});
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
