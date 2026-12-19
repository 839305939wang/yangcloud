import { useEffect, useState } from 'react';
import { AlertCircle, Boxes, Check, Cpu, HardDrive, Network, Pencil, Plus, RefreshCw, Star, Timer, Archive } from 'lucide-react';
import { cloudApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { Environment } from '../types';
import { Button, ConfirmModal, EmptyState, Field, Modal, PageHeader, Pill, Switch, cx } from '../components';

type EnvForm = { name: string; description: string; image: string; cpu: string; memory_mb: string; timeout_s: string; network: string; is_default: boolean };
const EMPTY: EnvForm = { name: '', description: '', image: 'yangcloud-sandbox:latest', cpu: '1', memory_mb: '1536', timeout_s: '120', network: 'enabled', is_default: false };

export default function EnvironmentsPage() {
  const { refreshBoot, toast } = useApp();
  const [items, setItems] = useState<Environment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Environment | null>(null);
  const [form, setForm] = useState<EnvForm>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [archiveTarget, setArchiveTarget] = useState<Environment | null>(null);
  const [archiving, setArchiving] = useState(false);

  async function load() {
    setError('');
    try { const res = await cloudApi<{ data: Environment[] }>('/environments?limit=100&include_archived=true'); setItems(res.data || []); }
    catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  function openCreate() { setEditing(null); setForm(EMPTY); setFormError(''); setFormOpen(true); }
  function openEdit(e: Environment) { setEditing(e); setForm({ name: e.name, description: e.description, image: e.image, cpu: String(e.cpu), memory_mb: String(e.memory_mb), timeout_s: String(e.timeout_s), network: e.network, is_default: !!e.is_default }); setFormError(''); setFormOpen(true); }
  function set<K extends keyof EnvForm>(k: K, v: EnvForm[K]) { setForm(f => ({ ...f, [k]: v })); }

  async function save() {
    if (!form.name.trim()) { setFormError('请填写环境名称。'); return; }
    if (!form.image.trim()) { setFormError('请填写 Docker 镜像名称。'); return; }
    setSaving(true); setFormError('');
    try {
      const body = { name: form.name.trim(), description: form.description.trim(), image: form.image.trim(), cpu: Number(form.cpu), memory_mb: Number(form.memory_mb), timeout_s: Number(form.timeout_s), network: form.network, is_default: form.is_default };
      if (editing) await cloudApi('/environments/' + editing.id, { method: 'POST', body });
      else await cloudApi('/environments', { method: 'POST', body });
      toast(editing ? '环境已更新' : '环境已创建');
      setFormOpen(false); await load(); await refreshBoot();
    } catch (e) { setFormError(errorMessage(e)); }
    finally { setSaving(false); }
  }

  async function makeDefault(e: Environment) {
    try { await cloudApi('/environments/' + e.id, { method: 'POST', body: { is_default: true } }); toast('已设为默认环境'); await load(); await refreshBoot(); }
    catch (err) { toast(errorMessage(err), 'error'); }
  }
  async function archive() {
    if (!archiveTarget) return; setArchiving(true);
    try { await cloudApi('/environments/' + archiveTarget.id + '/archive', { method: 'POST' }); toast('环境已归档'); setArchiveTarget(null); await load(); await refreshBoot(); }
    catch (e) { toast(errorMessage(e), 'error'); }
    finally { setArchiving(false); }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="RUNTIME" title="环境" description="决定每次会话有多少算力、多少内存，以及在隔离沙箱里能做什么。环境是启动容器时的模板。"
        actions={<><button type="button" className="btn btn-ghost btn-md" onClick={() => { setLoading(true); void load(); }}>{loading ? <RefreshCw size={15} className="spin" /> : <RefreshCw size={15} />} 刷新</button><Button variant="primary" onClick={openCreate}><Plus size={16} /> 新建环境</Button></>} />
      <div className="notice notice-info"><Boxes size={16} /><span>环境镜像需要在本机已有 Docker 镜像。默认镜像 <code>yangcloud-sandbox:latest</code> 可使用项目根目录的 <code>pnpm run sandbox</code> 构建。</span></div>
      {error ? <div className="notice notice-error"><AlertCircle size={16} /><span>{error}</span><Button variant="ghost" size="sm" onClick={() => { setLoading(true); void load(); }}>重试</Button></div> : null}
      {loading ? <div className="card panel"><div className="loading-block"><span className="spinner" /> 正在读取环境…</div></div> : items.length === 0 ? <div className="card panel"><EmptyState icon={<Boxes size={28} />} title="还没有环境" description="创建一个环境，指定镜像与资源限额，就可以开始新的会话。" action={<Button variant="primary" onClick={openCreate}><Plus size={16} /> 新建环境</Button>} /></div> : (
        <div className="env-grid">
          {items.map(e => {
            const archived = !!e.archived_at;
            return (
              <article key={e.id} className={cx('env-card card', archived && 'is-archived', e.is_default && 'is-default')}>
                <div className="env-card-top">
                  <span className="env-icon"><Boxes size={20} /></span>
                  <div className="env-title"><h3>{e.name}</h3><div className="env-badges">{e.is_default ? <Pill tone="green"><Check size={11} /> 默认</Pill> : null}{archived ? <Pill tone="slate">已归档</Pill> : <Pill tone="blue">可用</Pill>}</div></div>
                  {!archived ? <button className="icon-btn" aria-label="编辑环境" onClick={() => openEdit(e)}><Pencil size={15} /></button> : null}
                </div>
                <p className="env-desc">{e.description || '没有填写说明。'}</p>
                <code className="env-image">{e.image}</code>
                <div className="env-specs">
                  <div><Cpu size={15} /><span>CPU</span><b>{e.cpu} 核</b></div>
                  <div><HardDrive size={15} /><span>内存</span><b>{e.memory_mb} MB</b></div>
                  <div><Timer size={15} /><span>命令超时</span><b>{e.timeout_s} 秒</b></div>
                  <div><Network size={15} /><span>出网</span><b>{e.network === 'enabled' ? '允许' : '禁用'}</b></div>
                </div>
                {!archived ? <div className="env-card-foot"><span className="env-used">{e.last_used_at ? '最近使用 ' + e.last_used_at.slice(0, 10) : '尚未使用'}</span><div className="env-actions">{!e.is_default ? <button type="button" className="text-link" onClick={() => void makeDefault(e)}><Star size={13} /> 设为默认</button> : null}<button type="button" className="text-link danger-link" onClick={() => setArchiveTarget(e)}><Archive size={13} /> 归档</button></div></div> : null}
              </article>
            );
          })}
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? '编辑环境' : '新建环境'} subtitle="这些设置会用于新建的会话；已有会话继续使用自己的环境记录。" size="lg"
        footer={<><Button variant="ghost" onClick={() => setFormOpen(false)}>取消</Button><Button variant="primary" loading={saving} onClick={() => void save()}>{editing ? '保存更改' : '创建环境'}</Button></>}>
        <div className="form-grid">
          <Field label="名称" required><input className="input" value={form.name} onChange={ev => set('name', ev.target.value)} placeholder="例如：数据分析环境" maxLength={120} /></Field>
          <Field label="Docker 镜像" required hint="必须在本机 Docker 中已经存在；可填写 tag。"><input className="input mono-input" value={form.image} onChange={ev => set('image', ev.target.value)} placeholder="yangcloud-sandbox:latest" /></Field>
          <Field label="说明"><textarea className="textarea" value={form.description} onChange={ev => set('description', ev.target.value)} placeholder="这个环境适合做什么？" rows={2} /></Field>
          <div className="form-3col">
            <Field label="CPU 核数" required><input className="input" type="number" min={0.1} max={64} step={0.1} value={form.cpu} onChange={ev => set('cpu', ev.target.value)} /></Field>
            <Field label="内存 (MB)" required><input className="input" type="number" min={128} max={262144} step={128} value={form.memory_mb} onChange={ev => set('memory_mb', ev.target.value)} /></Field>
            <Field label="命令超时 (秒)" required><input className="input" type="number" min={5} max={3600} value={form.timeout_s} onChange={ev => set('timeout_s', ev.target.value)} /></Field>
          </div>
          <Field label="沙箱出网" hint="禁用后，沙箱内无法访问互联网（模型调用在宿主侧完成，不受影响）。">
            <div className="segmented"><button type="button" className={cx('seg-item', form.network === 'enabled' && 'active')} onClick={() => set('network', 'enabled')}><b>允许出网</b><span>可安装依赖、访问网页</span></button><button type="button" className={cx('seg-item', form.network === 'disabled' && 'active')} onClick={() => set('network', 'disabled')}><b>禁用出网</b><span>只看本地文件，更隔离</span></button></div>
          </Field>
          <div className="switch-line"><Switch checked={form.is_default} onChange={v => set('is_default', v)} label="设为默认环境" /><div><b>设为默认环境</b><small>新建会话时会被预先选中。</small></div></div>
          {formError ? <div className="form-error" role="alert"><AlertCircle size={15} /> {formError}</div> : null}
        </div>
      </Modal>

      <ConfirmModal open={!!archiveTarget} onClose={() => setArchiveTarget(null)} onConfirm={() => void archive()} title="归档这个环境？" description={<span>将归档 <b>{archiveTarget?.name}</b>。归档后不能再用于新会话，也不能恢复；已有会话不受影响。</span>} confirmLabel="归档环境" danger loading={archiving} />
    </div>
  );
}
