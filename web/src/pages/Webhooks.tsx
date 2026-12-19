import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Bell, Check, Copy, ExternalLink, KeyRound, Plus, RefreshCw, Send, Trash2, Webhook } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { WebhookRow } from '../types';
import { Button, ConfirmModal, CopyButton, EmptyState, Field, LoadingBlock, Modal, PageHeader, Pill, Switch, cx } from '../components';
import { formatDateTime, timeAgo } from '../util';

type EventOption = { type: string; label: string; group: string };
const EVENT_OPTIONS: EventOption[] = [
  { group: 'Session', type: 'session.created', label: 'Session 已创建' },
  { group: 'Session', type: 'session.updated', label: 'Session 标题、metadata 或配置更新' },
  { group: 'Session', type: 'session.archived', label: 'Session 已归档' },
  { group: 'Session', type: 'session.deleted', label: 'Session 已永久删除' },
  { group: 'Session', type: 'session.status_run_started', label: 'Session 开始或恢复运行' },
  { group: 'Session', type: 'session.status_idled', label: 'Session 回到 idle，等待下一步' },
  { group: 'Session', type: 'session.status_rescheduled', label: '可重试错误后正在重新调度' },
  { group: 'Session', type: 'session.status_terminated', label: 'Session 已终止' },
  { group: 'Agent', type: 'agent.created', label: 'Agent 已创建' },
  { group: 'Agent', type: 'agent.updated', label: 'Agent 新版本已发布' },
  { group: 'Agent', type: 'agent.archived', label: 'Agent 已归档' },
  { group: 'Agent', type: 'agent.deleted', label: 'Agent 已永久删除' },
];
const GROUP_ORDER = ['Session', 'Agent'];

export default function WebhooksPage() {
  const { toast } = useApp();
  const [rows, setRows] = useState<WebhookRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<WebhookRow | null>(null);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [selected, setSelected] = useState<string[]>(['session.status_idled']);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<WebhookRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  async function load(silent = false): Promise<void> { if (!silent) setLoading(true); try { const res = await consoleApi<{ data: WebhookRow[] }>('/webhooks'); setRows(res.data || []); setError(''); } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); } }
  useEffect(() => { void load(); }, []);

  const grouped = useMemo(() => GROUP_ORDER.map(g => ({ group: g, items: EVENT_OPTIONS.filter(o => o.group === g) })), []);
  function openCreate(): void { setEditing(null); setName(''); setUrl(''); setEnabled(true); setSelected(['session.status_idled']); setFormError(''); setOpen(true); }
  function openEdit(w: WebhookRow): void { setEditing(w); setName(w.name || ''); setUrl(w.url || ''); setEnabled(Boolean(w.enabled)); setSelected(Array.isArray(w.events) ? w.events : []); setFormError(''); setOpen(true); }
  function toggleEvent(type: string): void { setSelected(s => s.includes(type) ? s.filter(x => x !== type) : [...s, type]); }
  async function save(): Promise<void> {
    if (!name.trim()) { setFormError('请填写端点名称。'); return; }
    try { const u = new URL(url); if (!['http:', 'https:'].includes(u.protocol)) throw new Error(); } catch { setFormError('请输入有效的 http(s) 接收地址。'); return; }
    if (selected.length === 0) { setFormError('至少选择一个要订阅的事件，否则端点永远不会收到通知。'); return; }
    setSaving(true); setFormError('');
    try { const res = await consoleApi<WebhookRow>(editing ? '/webhooks/' + editing.id : '/webhooks', { method: 'POST', body: { name: name.trim(), url: url.trim(), enabled, events: selected } }); setRows(r => editing ? r.map(x => x.id === editing.id ? res : x) : [res, ...r]); toast(editing ? 'Webhook 已更新' : 'Webhook 已创建'); setOpen(false); }
    catch (e) { setFormError(errorMessage(e)); } finally { setSaving(false); }
  }
  async function toggleEnabled(w: WebhookRow, value: boolean): Promise<void> { setToggling(w.id); try { const res = await consoleApi<WebhookRow>('/webhooks/' + w.id, { method: 'POST', body: { enabled: value } }); setRows(r => r.map(x => x.id === w.id ? { ...x, ...res } : x)); toast(value ? '已启用 Webhook' : '已暂停 Webhook'); } catch (e) { toast(errorMessage(e), 'error'); } finally { setToggling(null); } }
  async function remove(): Promise<void> { if (!deleteTarget) return; setDeleting(true); try { await consoleApi('/webhooks/' + deleteTarget.id, { method: 'DELETE' }); setRows(r => r.filter(x => x.id !== deleteTarget.id)); setDeleteTarget(null); toast('Webhook 已删除'); } catch (e) { toast(errorMessage(e), 'error'); } finally { setDeleting(false); } }
  async function refresh(): Promise<void> { setRefreshing(true); await load(true); setRefreshing(false); }

  return (
    <div className="webhooks-page page">
      <PageHeader eyebrow="EXTENSIBILITY" title="Webhooks" description="订阅智能体与 Session 生命周期变化，异步通知你的服务。用事件驱动自动化，而不是不断轮询。" actions={<><Button variant="ghost" loading={refreshing} onClick={() => void refresh()}><RefreshCw size={15} /> 刷新</Button><Button variant="primary" onClick={openCreate}><Plus size={16} /> 新建 Webhook</Button></>} />
      <div className="notice notice-warning webhook-notice"><AlertCircle size={17} /><span><b>本地预研版提示：</b>这个页面已经支持端点、事件订阅、启停和密钥的持久化管理。<b>出站 HTTP 投递执行器还没有启用</b>，因此目前不会真的向你填写的地址发送通知。生产使用前请在「集成状态」中确认。</span></div>

      {loading ? <div className="card"><LoadingBlock label="正在读取 Webhooks…" /></div> : error ? <div className="card"><EmptyState icon={<AlertCircle size={26} />} title="Webhook 列表没有加载出来" description={error} action={<Button onClick={() => void load()}>重试</Button>} /></div> : rows.length === 0 ? <div className="card"><EmptyState icon={<Webhook size={30} />} title="还没有 Webhook 端点" description="注册一个接收地址，选择你想订阅的事件。后续接入 Slack、飞书或你自己的自动化服务都可以从同一个入口开始。" action={<Button variant="primary" onClick={openCreate}><Plus size={15} /> 创建第一个 Webhook</Button>} /></div> : (
        <div className="webhook-list">{rows.map(w => {
          const on = Boolean(w.enabled); const unknown = (w.events || []).filter(e => !EVENT_OPTIONS.some(o => o.type === e));
          return <article className={cx('webhook-card card', !on && 'disabled')} key={w.id}>
            <div className="webhook-head"><div className="webhook-title"><span className={cx('webhook-icon', on && 'on')}><Webhook size={19} /></span><div><h2>{w.name}</h2><code className="webhook-url">{w.url}</code></div></div><div className="webhook-actions"><Pill tone={on ? 'green' : 'slate'}>{on ? '已启用' : '已暂停'}</Pill><Switch checked={on} disabled={toggling === w.id} onChange={v => void toggleEnabled(w, v)} label="启用 Webhook" /><button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(w)}>编辑</button><button type="button" className="icon-btn danger" aria-label={'删除 ' + w.name} onClick={() => setDeleteTarget(w)}><Trash2 size={15} /></button></div></div>
            <div className="webhook-events"><span className="detail-label">订阅事件</span><div className="webhook-event-chips">{(w.events || []).length === 0 ? <span className="muted-text">尚未订阅任何事件</span> : (w.events || []).map(e => <Pill key={e} tone="slate">{e}</Pill>)}{unknown.length > 0 ? <span className="muted-text">· 另有 {unknown.length} 个未识别事件</span> : null}</div></div>
            <div className="webhook-foot"><div className="webhook-sign"><KeyRound size={13} /><span>签名密钥</span>{w.secret ? <><code>{w.secret.slice(0, 12)}…</code><CopyButton text={w.secret} /></> : <span className="muted-text">—</span>}</div><div className="webhook-timeline"><span>创建于 {w.created_at ? formatDateTime(w.created_at) : '—'}</span><span className="dot-sep" /><span>{w.last_delivery_at ? '最近投递 ' + timeAgo(w.last_delivery_at) + (w.last_status ? ' · HTTP ' + w.last_status : '') : '尚未投递'}</span></div></div>
          </article>;
        })}</div>
      )}

      <section className="card webhook-guide"><div className="section-head"><div><div className="eyebrow">HOW IT WORKS</div><h2>投递约定（规划契约）</h2></div><Pill tone="slate">Qoder 兼容</Pill></div><div className="webhook-guide-grid"><div><span className="step-num">01</span><h3>事件信封</h3><p>向你的 HTTPS 端点 POST 一个 JSON 信封：顶层含 <code>id</code>（whe_…）、<code>created_at</code>、<code>type: "event"</code> 和 <code>data</code>（<code>id</code> 资源 ID 与 <code>type</code> 事件名）。</p></div><div><span className="step-num">02</span><h3>用资源 ID 回查</h3><p>通知只携带发生了什么与相关资源 ID，不携带完整内容。收到 <code>session.status_idled</code> 后，用 <code>data.id</code> 调用 <code>GET /sessions/{'{id}'}/events</code> 获取最新输出。</p></div><div><span className="step-num">03</span><h3>尽快确认并去重</h3><p>请用 2xx 快速确认。通知可能重复投递；按 <code>Webhook-Id</code> 请求头（与信封 <code>id</code> 相同）做幂等处理。SSE 状态事件名与 Webhook 事件名不同，例如 <code>session.status_idle</code> ↔ <code>session.status_idled</code>。</p></div></div><div className="notice"><Send size={16} /><span>要接入真实接收端时，请先确认部署版本已启用 Webhook Worker，或查看项目 README 的「集成状态」章节。</span></div></section>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? '编辑 Webhook' : '新建 Webhook'} subtitle="端点会收到所选事件的 JSON 通知。" size="lg" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>取消</Button><Button variant="primary" loading={saving} onClick={() => void save()}>{editing ? '保存修改' : '创建 Webhook'}</Button></>}>
        <div className="form-grid"><Field label="名称" required><input className="input" value={name} autoFocus maxLength={200} onChange={e => setName(e.target.value)} placeholder="通知到我的自动化服务" /></Field><Field label="接收地址" required hint="必须是有效的 http 或 https URL。生产环境请使用 HTTPS，并在接收端验证来源。"><input className="input mono-input" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/webhooks/yangcloud" /></Field><div className="switch-row"><div><b>创建后立即启用</b><span>暂停后不会触发新的投递。</span></div><Switch checked={enabled} onChange={setEnabled} label="启用 Webhook" /></div><Field label={'订阅事件'} hint={'已选择 ' + selected.length + ' 个事件'} required><div className="event-picker">{grouped.map(g => <div key={g.group} className="event-picker-group"><div className="event-picker-title">{g.group}</div>{g.items.map(o => { const on = selected.includes(o.type); return <button type="button" key={o.type} className={cx('event-choice', on && 'on')} onClick={() => toggleEvent(o.type)}><span className="event-choice-box">{on ? <Check size={12} /> : null}</span><span className="event-choice-copy"><b>{o.type}</b><small>{o.label}</small></span></button>; })}</div>)}</div></Field>{editing?.secret ? <Field label="签名密钥"><div className="secret-line"><code>{editing.secret}</code><CopyButton text={editing.secret} /></div></Field> : null}{formError ? <div className="form-error"><AlertCircle size={15} /> {formError}</div> : null}</div>
      </Modal>
      <ConfirmModal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => void remove()} title="删除这个 Webhook？" description={<span>将停止向 <b>{deleteTarget?.url}</b> 发送通知并删除签名密钥。</span>} confirmLabel="删除 Webhook" danger loading={deleting} />
    </div>
  );
}
