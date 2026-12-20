import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertCircle, Check, CheckCircle2, Clock3, KeyRound, Plus, RefreshCw, Send, ShieldCheck, Trash2, Webhook, XCircle } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { PageResponse, WebhookDelivery, WebhookRow } from '../types';
import { Button, CodeBlock, ConfirmModal, CopyButton, EmptyState, Field, LoadingBlock, Modal, PageHeader, Pagination, Pill, Switch, cx, usePagedQuery } from '../components';
import { formatDateTime, timeAgo } from '../util';
import { useUnsavedChanges } from '../unsaved';

type EventOption = { type: string; label: string; group: string };
const EVENT_OPTIONS: EventOption[] = [
  { group: 'Session', type: 'session.created', label: 'Session 已创建' },
  { group: 'Session', type: 'session.updated', label: 'Session 标题或 metadata 更新' },
  { group: 'Session', type: 'session.archived', label: 'Session 已归档' },
  { group: 'Session', type: 'session.deleted', label: 'Session 已永久删除' },
  { group: 'Session', type: 'session.status_run_started', label: 'Session 开始或恢复运行' },
  { group: 'Session', type: 'session.status_idled', label: 'Session 回到 idle，等待下一步' },
  { group: 'Session', type: 'session.status_rescheduled', label: '可重试错误后正在重新调度' },
  { group: 'Agent', type: 'agent.created', label: 'Agent 已创建' },
  { group: 'Agent', type: 'agent.updated', label: 'Agent 新版本已发布' },
  { group: 'Agent', type: 'agent.archived', label: 'Agent 已归档' },
  { group: 'Deployment', type: 'deployment.created', label: 'Deployment 已创建' },
  { group: 'Deployment', type: 'deployment.updated', label: 'Deployment 配置更新' },
  { group: 'Deployment', type: 'deployment.paused', label: 'Deployment 已暂停' },
  { group: 'Deployment', type: 'deployment.unpaused', label: 'Deployment 已恢复' },
  { group: 'Environment', type: 'environment.created', label: 'Execution Environment 已创建' },
  { group: 'Environment', type: 'environment.updated', label: 'Execution Environment 已更新' },
  { group: 'Environment', type: 'environment.archived', label: 'Execution Environment 已归档' },
  { group: 'Environment', type: 'environment.deleted', label: 'Execution Environment 已删除' },
  { group: 'Memory Store', type: 'memory_store.created', label: 'Memory Store 已创建' },
  { group: 'Memory Store', type: 'memory_store.deleted', label: 'Memory Store 已删除' },
];
const GROUP_LABELS: Record<string, string> = { Session: 'Session', Agent: 'Agent', Deployment: 'Deployment', Environment: 'Environment', 'Memory Store': 'Memory Store' };
const GROUP_ORDER = ['Session', 'Agent', 'Deployment', 'Environment', 'Memory Store'];
type WebhookSummary = { enabled: number; pending: number; deliveries: number };
type WebhookPage = PageResponse<WebhookRow> & { summary: WebhookSummary };
function emptyDeliveryPage(size: number): PageResponse<WebhookDelivery> {
  return { data: [], pagination: { page: 1, page_size: size, total: 0, total_pages: 1, has_previous: false, has_next: false } };
}

const VERIFY_SAMPLE = [
  "import crypto from 'node:crypto';",
  "import express from 'express';",
  '',
  'const app = express();',
  "app.post('/webhooks/yangcloud', express.raw({ type: 'application/json' }), (req, res) => {",
  "  const id = req.get('webhook-id') ?? '';",
  "  const timestamp = req.get('webhook-timestamp') ?? '';",
  "  const signature = req.get('webhook-signature') ?? '';",
  "  const raw = req.body.toString('utf8'); // 必须使用原始请求体，不要重新 JSON.stringify",
  "  const key = Buffer.from(process.env.YANGCLOUD_WEBHOOK_SECRET.replace(/^whsec_/, ''), 'base64');",
  "  const expected = 'v1,' + crypto.createHmac('sha256', key).update(id + '.' + timestamp + '.' + raw).digest('base64');",
  '  const valid = signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));',
  '  const fresh = Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300;',
  '  if (!valid || !fresh) return res.status(401).end();',
  '  res.status(200).end(); // 先确认，再按 Webhook-Id 幂等、异步处理',
  '});',
].join('\n');

function DeliveryAttempt({ delivery, detailed = false }: { delivery: WebhookDelivery; detailed?: boolean }) {
  const d = delivery;
  const status = d.status_code != null ? 'HTTP ' + d.status_code : '无 HTTP 响应';
  const duration = d.duration_ms != null ? d.duration_ms + ' ms' : '—';
  return <li className={cx('delivery-attempt', d.ok ? 'ok' : 'failed')}>
    <span className="delivery-mark" aria-hidden="true">{d.ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}</span>
    <div className="delivery-main">
      <div className="delivery-line"><code>{d.event_type}</code><span className="delivery-verdict">{d.ok ? '成功' : '失败'}</span></div>
      {detailed ? <>
        <div className="delivery-detail">第 {d.attempt} 次尝试 · {status} · 耗时 {duration} · {formatDateTime(d.created_at)}</div>
        <div className="delivery-eid">事件 ID <code>{d.event_id}</code></div>
        {d.error ? <div className="delivery-error-text">{d.error}</div> : null}
      </> : <div className="delivery-compact-meta">第 {d.attempt} 次尝试 · {timeAgo(d.created_at)}</div>}
    </div>
    {!detailed ? <div className="delivery-side"><span>{status}</span><small>{duration}</small></div> : null}
  </li>;
}

export default function WebhooksPage() {
  const { toast } = useApp();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<WebhookRow | null>(null);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [selected, setSelected] = useState<string[]>(['session.status_idled']);
  const [baseline, setBaseline] = useState('');
  const draftFingerprint = (n: string, u: string, e: boolean, ev: string[]) => JSON.stringify({ name: n, url: u, enabled: e, events: [...ev].sort() });
  const dirty = open && draftFingerprint(name, url, enabled, selected) !== baseline;
  const releaseUnsaved = useUnsavedChanges(dirty, {
    title: '放弃未保存的 Webhook 修改？',
    description: '端点名称、接收地址、启用状态或订阅事件还有尚未保存的修改。关闭后本次修改会丢失，已有端点的投递不受影响。',
    confirmLabel: '放弃修改并离开',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<WebhookRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const webhooksPaged = usePagedQuery<WebhookRow, WebhookPage>((page, size, signal) => consoleApi<WebhookPage>('/webhooks?page=' + page + '&page_size=' + size, { signal }), [], 10);
  const detailPaged = usePagedQuery<WebhookDelivery>((page, size, signal) => detailId ? consoleApi<PageResponse<WebhookDelivery>>('/webhooks/' + detailId + '/deliveries?page=' + page + '&page_size=' + size, { signal }) : Promise.resolve(emptyDeliveryPage(size)), [detailId], 10);
  const rows = webhooksPaged.data;
  const summary = webhooksPaged.response?.summary;
  const loading = webhooksPaged.loading && !webhooksPaged.response;
  const error = webhooksPaged.error;
  const pendingTotal = summary?.pending ?? rows.reduce((n, w) => n + Number(w.pending_deliveries || 0), 0);
  const hasPending = pendingTotal > 0;
  const reloadRef = useRef(webhooksPaged.reload);
  reloadRef.current = webhooksPaged.reload;
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') reloadRef.current(); }, hasPending ? 1200 : 5000);
    return () => window.clearInterval(timer);
  }, [hasPending]);

  const grouped = useMemo(() => GROUP_ORDER.map(g => ({ group: g, items: EVENT_OPTIONS.filter(o => o.group === g) })), []);
  const detailHook = detailId ? rows.find(w => w.id === detailId) || null : null;
  const enabledCount = summary?.enabled ?? rows.filter(w => Boolean(w.enabled)).length;
  const webhookTotal = webhooksPaged.pagination?.total ?? rows.length;
  const failedRecent = rows.reduce((n, w) => n + (w.deliveries || []).filter(d => !d.ok).length, 0);
  const detailDeliveries = detailId ? detailPaged.data.filter(d => d.webhook_id === detailId) : [];
  const detailTotal = detailPaged.pagination?.total ?? 0;
  function openDetail(id: string): void { setDetailId(id); detailPaged.setPage(1); }
  function closeDetail(): void { setDetailId(null); }

  function openCreate(): void { const events = ['session.status_idled']; setEditing(null); setName(''); setUrl(''); setEnabled(true); setSelected(events); setBaseline(draftFingerprint('', '', true, events)); setFormError(''); setOpen(true); }
  function openEdit(w: WebhookRow): void { const events = Array.isArray(w.events) ? w.events : []; setEditing(w); setName(w.name || ''); setUrl(w.url || ''); setEnabled(Boolean(w.enabled)); setSelected(events); setBaseline(draftFingerprint(w.name || '', w.url || '', Boolean(w.enabled), events)); setFormError(''); setOpen(true); }
  function toggleEvent(type: string): void { setSelected(s => s.includes(type) ? s.filter(x => x !== type) : [...s, type]); }
  async function save(): Promise<void> {
    if (!name.trim()) { setFormError('请填写端点名称。'); return; }
    try { const u = new URL(url); if (!['http:', 'https:'].includes(u.protocol)) throw new Error(); } catch { setFormError('请输入有效的 http(s) 接收地址。'); return; }
    if (selected.length === 0) { setFormError('至少选择一个要订阅的事件，否则端点永远不会收到通知。'); return; }
    setSaving(true); setFormError('');
    try { await consoleApi<WebhookRow>(editing ? '/webhooks/' + editing.id : '/webhooks', { method: 'POST', body: { name: name.trim(), url: url.trim(), enabled, events: selected } }); webhooksPaged.reload(); toast(editing ? 'Webhook 已更新' : 'Webhook 已创建'); releaseUnsaved(); setOpen(false); }
    catch (e) { setFormError(errorMessage(e)); } finally { setSaving(false); }
  }
  async function toggleEnabled(w: WebhookRow, value: boolean): Promise<void> { setToggling(w.id); try { await consoleApi<WebhookRow>('/webhooks/' + w.id, { method: 'POST', body: { enabled: value } }); webhooksPaged.reload(); toast(value ? '已启用 Webhook' : '已暂停 Webhook'); } catch (e) { toast(errorMessage(e), 'error'); } finally { setToggling(null); } }
  async function remove(): Promise<void> { if (!deleteTarget) return; setDeleting(true); try { await consoleApi('/webhooks/' + deleteTarget.id, { method: 'DELETE' }); setDeleteTarget(null); webhooksPaged.reload(); toast('Webhook 已删除'); } catch (e) { toast(errorMessage(e), 'error'); } finally { setDeleting(false); } }

  return (
    <div className="webhooks-page page">
      <PageHeader eyebrow="EXTENSIBILITY" title="Webhooks" description="订阅智能体与 Session 生命周期变化，异步通知你的服务。用事件驱动自动化，而不是不断轮询。" actions={<><Button variant="ghost" loading={webhooksPaged.loading} onClick={webhooksPaged.reload}><RefreshCw size={15} /> 刷新</Button><Button variant="primary" onClick={openCreate}><Plus size={16} /> 新建 Webhook</Button></>} />
      <div className="notice notice-success webhook-notice webhook-live-notice"><Activity size={17} /><span><b>出站投递已启用。</b> 事件进入持久化 outbox，每个订阅端点独立重试，最多 3 次尝试；响应、耗时与错误逐次记录。默认阻止回环与内网地址，防止 SSRF。</span></div>

      {webhooksPaged.error && webhooksPaged.response ? <div className="notice notice-error" role="alert"><AlertCircle size={16} /><span>Webhook 列表刷新失败：{webhooksPaged.error}</span><Button variant="ghost" size="sm" onClick={webhooksPaged.reload}>重试</Button></div> : null}
      {webhooksPaged.response && rows.length > 0 ? <div className="webhook-metrics" role="group" aria-label="Webhook 投递概况">
        <div className="webhook-metric"><span className="webhook-metric-icon"><Activity size={16} /></span><div><span>已启用端点</span><strong>{enabledCount}<small> / {webhookTotal}</small></strong></div></div>
        <div className="webhook-metric"><span className="webhook-metric-icon"><Clock3 size={16} /></span><div><span>待投递事件</span><strong>{pendingTotal}<small> 条</small></strong></div></div>
        <div className={cx('webhook-metric', failedRecent > 0 && 'warn')}><span className="webhook-metric-icon"><Send size={16} /></span><div><span>本页最近记录中的失败尝试</span><strong>{failedRecent}<small> 次</small></strong></div></div>
      </div> : null}

      {loading ? <div className="card"><LoadingBlock label="正在读取 Webhooks…" /></div> : error && !webhooksPaged.response ? <div className="card"><EmptyState icon={<AlertCircle size={26} />} title="Webhook 列表没有加载出来" description={error} action={<Button onClick={webhooksPaged.reload}>重试</Button>} /></div> : webhooksPaged.response && rows.length === 0 ? <div className="card"><EmptyState icon={<Webhook size={30} />} title="还没有 Webhook 端点" description="注册一个接收地址，选择你想订阅的事件。每个端点都有独立签名密钥、重试计划与逐次投递审计。后续接入 Slack、飞书或你自己的自动化服务都可以从同一个入口开始。" action={<Button variant="primary" onClick={openCreate}><Plus size={15} /> 创建第一个 Webhook</Button>} /></div> : (
        <div className={cx('webhook-list', webhooksPaged.loading && 'is-loading')} aria-busy={webhooksPaged.loading}>{rows.map(w => {
          const on = Boolean(w.enabled); const unknown = (w.events || []).filter(e => !EVENT_OPTIONS.some(o => o.type === e));
          const deliveries = w.deliveries || []; const pending = Number(w.pending_deliveries || 0); const recent = deliveries.slice(0, 3);
          return <article className={cx('webhook-card card', !on && 'disabled')} key={w.id}>
            <div className="webhook-head"><div className="webhook-title"><span className={cx('webhook-icon', on && 'on')}><Webhook size={19} /></span><div><h2>{w.name}</h2><code className="webhook-url">{w.url}</code></div></div><div className="webhook-actions"><Pill tone={w.disabled_reason ? 'red' : on ? 'green' : 'slate'}>{w.disabled_reason ? '已自动暂停' : on ? '已启用' : '已暂停'}</Pill><Switch checked={on} disabled={toggling === w.id} onChange={v => void toggleEnabled(w, v)} label={'启用 ' + w.name} /><button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(w)}>编辑</button><button type="button" className="icon-btn danger" aria-label={'删除 ' + w.name} onClick={() => setDeleteTarget(w)}><Trash2 size={15} /></button></div></div>
            {w.disabled_reason ? <div className="webhook-problem"><AlertCircle size={15} /><div><b>系统已自动暂停此端点</b><span>{w.disabled_reason} 修正接收地址后，开启旁边的开关即可重新启用。</span></div></div> : w.last_error ? <div className="webhook-problem"><AlertCircle size={15} /><div><b>最近一次尝试失败</b><span>{w.last_error}</span></div></div> : null}
            <div className="webhook-events"><span className="detail-label">订阅事件</span><div className="webhook-event-chips">{(w.events || []).length === 0 ? <span className="muted-text">尚未订阅任何事件</span> : (w.events || []).map(e => <Pill key={e} tone="slate">{e}</Pill>)}{unknown.length > 0 ? <span className="muted-text">· 另有 {unknown.length} 个未识别事件</span> : null}</div></div>
            <div className="webhook-delivery-box">
              <div className="webhook-delivery-head"><div className="webhook-delivery-title"><Send size={14} /><span>投递记录</span>{pending > 0 ? <Pill tone="amber">待投递 {pending}</Pill> : null}</div>{(w.deliveries_total ?? deliveries.length) > 0 ? <button type="button" className="webhook-link-btn" onClick={() => openDetail(w.id)}>查看全部 {w.deliveries_total ?? deliveries.length} 条 <span aria-hidden="true">→</span></button> : null}</div>
              {recent.length === 0 ? <div className="webhook-delivery-empty"><Clock3 size={14} /><span>还没有投递记录。发生已订阅事件后，这里会显示每次尝试的状态与耗时。</span></div> : <ol className="delivery-list" aria-label={w.name + ' 的最近投递'}>{recent.map(d => <DeliveryAttempt key={d.id} delivery={d} />)}</ol>}
            </div>
            <div className="webhook-foot"><div className="webhook-sign"><KeyRound size={13} /><span>签名密钥</span>{w.secret ? <><code>{w.secret.slice(0, 12)}…</code><CopyButton text={w.secret} /></> : <span className="muted-text">—</span>}</div><div className="webhook-timeline"><span>创建于 {w.created_at ? formatDateTime(w.created_at) : '—'}</span><span className="dot-sep" /><span>{w.last_delivery_at ? '最近投递 ' + timeAgo(w.last_delivery_at) + (w.last_status != null ? ' · HTTP ' + w.last_status : '') : '尚未投递'}</span></div></div>
          </article>;
        })}</div>
      )}
      {webhooksPaged.response && rows.length > 0 ? <Pagination pagination={webhooksPaged.pagination} onPageChange={webhooksPaged.setPage} onPageSizeChange={webhooksPaged.setPageSize} pageSizeOptions={[10, 20, 50]} label="Webhook 端点列表分页" /> : null}

      <section className="card webhook-guide"><div className="section-head"><div><div className="eyebrow">DELIVERY CONTRACT</div><h2>签名、重试与幂等</h2></div><Pill tone="green">出站投递运行中</Pill></div><div className="webhook-guide-grid"><div><span className="step-num">01</span><h3>事件信封</h3><p>向你的 HTTP(S) 端点 POST 一个 JSON 信封：顶层含 <code>id</code>（whe_…）、<code>created_at</code>、<code>type: "event"</code> 和 <code>data</code>（<code>id</code> 资源 ID 与 <code>type</code> 事件名）。</p></div><div><span className="step-num">02</span><h3>每次尝试重新签名</h3><p>请求带 <code>Webhook-Id</code>、<code>Webhook-Timestamp</code>、<code>Webhook-Signature</code> 与 <code>Webhook-Event-Type</code>。签名是 Standard Webhooks v1：以密钥 base64 解码后对 <code>id.timestamp.rawBody</code> 做 HMAC-SHA256；重试会刷新时间戳，请拒绝超过 5 分钟的请求。</p></div><div><span className="step-num">03</span><h3>快速确认并去重</h3><p>请用 2xx 尽快确认。失败时最多 3 次尝试：首次失败等 5–10 秒，再次失败等 10–20 秒；重试共享同一个 <code>Webhook-Id</code> 和信封 <code>id</code>，请据此幂等。3xx 不跟随重定向并自动暂停端点；2xx 不会重试。</p></div></div><details className="webhook-verify"><summary>查看 Node.js 验签示例</summary><CodeBlock code={VERIFY_SAMPLE} label="verify.example.js · Standard Webhooks v1" /></details><div className="notice"><ShieldCheck size={16} /><span>安全默认值：出站前解析目标并阻止回环、内网、链路本地等非公网地址，不跟随重定向。本地联调可在服务器环境设置 <code>YANGCLOUD_WEBHOOK_ALLOW_PRIVATE=1</code>（仅限开发）。修改地址后开启开关即可重新启用；暂停期间不会产生新投递。收到 <code>session.status_idled</code> 后用 <code>data.id</code> 回查 <code>GET /api/v1/cloud/sessions/{'{id}'}/events</code> 获取最新输出。</span></div></section>

      <Modal open={open} onClose={() => setOpen(false)} closeGuard={dirty ? { title: '放弃未保存的 Webhook 修改？', description: '端点名称、接收地址、启用状态或订阅事件还有尚未保存的修改。关闭后本次修改会丢失，已有端点的投递不受影响。', confirmLabel: '放弃修改并关闭' } : undefined} title={editing ? '编辑 Webhook' : '新建 Webhook'} subtitle="端点会收到所选事件的 JSON 通知。" size="lg" footer={requestClose => <><Button variant="ghost" onClick={requestClose}>取消</Button><Button variant="primary" loading={saving} onClick={() => void save()}>{editing ? '保存修改' : '创建 Webhook'}</Button></>}>
        <div className="form-grid"><Field label="名称" required><input className="input" value={name} autoFocus maxLength={200} onChange={e => setName(e.target.value)} placeholder="通知到我的自动化服务" /></Field><Field label="接收地址" required hint="必须是有效的 http(s) URL。生产环境请使用 HTTPS，并在接收端验证签名。"><input className="input mono-input" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/webhooks/yangcloud" /></Field><div className="switch-row"><div><b>创建后立即启用</b><span>暂停期间不会触发新投递；已排队事件仍按 outbox 重试计划投递。</span></div><Switch checked={enabled} onChange={setEnabled} label="启用 Webhook" /></div><Field label={'订阅事件'} hint={'已选择 ' + selected.length + ' 个事件'} required><div className="event-picker">{grouped.map(g => <div key={g.group} className="event-picker-group"><div className="event-picker-title">{GROUP_LABELS[g.group]}</div>{g.items.map(o => { const on = selected.includes(o.type); return <button type="button" aria-pressed={on} key={o.type} className={cx('event-choice', on && 'on')} onClick={() => toggleEvent(o.type)}><span className="event-choice-box">{on ? <Check size={12} /> : null}</span><span className="event-choice-copy"><b>{o.type}</b><small>{o.label}</small></span></button>; })}</div>)}</div></Field>{editing?.secret ? <Field label="签名密钥"><div className="secret-line"><code>{editing.secret}</code><CopyButton text={editing.secret} /></div></Field> : null}{formError ? <div className="form-error"><AlertCircle size={15} /> {formError}</div> : null}</div>
      </Modal>
      <Modal open={Boolean(detailHook)} onClose={closeDetail} title={detailHook ? '投递记录 · ' + detailHook.name : '投递记录'} subtitle="全部投递尝试按时间倒序分页。重试共享同一个事件 ID 与 Webhook-Id。" size="xl" footer={<Button variant="secondary" onClick={closeDetail}>关闭</Button>}>
        {detailHook ? <div className="delivery-modal">
          <div className="delivery-modal-meta"><div><span className="detail-label">接收地址</span><code>{detailHook.url}</code></div><div><span className="detail-label">Webhook ID</span><code>{detailHook.id}</code></div></div>
          {detailHook.disabled_reason ? <div className="webhook-problem"><AlertCircle size={15} /><div><b>系统已自动暂停此端点</b><span>{detailHook.disabled_reason}</span></div></div> : null}
          {detailPaged.loading && detailDeliveries.length === 0 ? <LoadingBlock label="正在读取投递记录…" /> : detailPaged.error ? <div className="notice notice-error" role="alert"><AlertCircle size={16} /><span>投递记录加载失败：{detailPaged.error}</span><Button variant="ghost" size="sm" onClick={detailPaged.reload}>重试</Button></div> : detailTotal === 0 ? <EmptyState icon={<Clock3 size={26} />} title="还没有投递记录" description="当已订阅的事件发生时，出站 Worker 会在这里逐次记录 HTTP 状态、耗时与错误。" /> : (<><div className={cx('delivery-list-wrap', detailPaged.loading && 'is-loading')} aria-busy={detailPaged.loading}><ol className="delivery-list delivery-list-full" aria-label={'全部投递记录'}>{detailDeliveries.map(d => <DeliveryAttempt key={d.id} delivery={d} detailed />)}</ol></div><Pagination pagination={detailPaged.pagination} onPageChange={detailPaged.setPage} onPageSizeChange={detailPaged.setPageSize} pageSizeOptions={[10, 20, 50]} label="Webhook 投递记录分页" /></>)}
          <div className="delivery-hint"><ShieldCheck size={15} /><span>每次尝试都会生成一条记录。最多 3 次尝试；重试之间会有随机退避。3xx 与非公网目标不会继续重试并会暂停端点。</span></div>
        </div> : null}
      </Modal>
      <ConfirmModal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => void remove()} title="删除这个 Webhook？" description={<span>将停止向 <b>{deleteTarget?.url}</b> 发送通知并删除签名密钥。该操作不可撤销。</span>} confirmLabel="删除 Webhook" danger loading={deleting} />
    </div>
  );
}
