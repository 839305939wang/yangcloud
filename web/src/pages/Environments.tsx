import { useState } from 'react';
import { AlertCircle, Boxes, Check, Cpu, HardDrive, Network, Pencil, Plus, RefreshCw, RotateCcw, Star, Timer, Archive } from 'lucide-react';
import { cloudApi, consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { Environment, PageResponse } from '../types';
import { Button, ConfirmModal, EmptyState, Field, Modal, PageHeader, Pagination, Pill, Switch, cx, usePagedQuery } from '../components';
import { useUnsavedChanges } from '../unsaved';

type EnvForm = { name: string; description: string; image: string; cpu: string; memory_mb: string; timeout_s: string; network: string; is_default: boolean; apt: string; npm: string; pip: string; setup_script: string; startup_script: string };
const EMPTY: EnvForm = { name: '', description: '', image: 'yangcloud-sandbox:latest', cpu: '1', memory_mb: '1536', timeout_s: '120', network: 'enabled', is_default: false, apt: '', npm: '', pip: '', setup_script: '', startup_script: '' };
function packageLines(values: string[] | undefined): string { return (values || []).join('\n'); }
function parsePackageLines(value: string): string[] { return value.split(/[\n,]+/).map(v => v.trim()).filter(Boolean); }
const fingerprint = (f: EnvForm) => JSON.stringify(f);

export default function EnvironmentsPage() {
  const { refreshBoot, toast } = useApp();
  const paged = usePagedQuery<Environment>((page, size, signal) => consoleApi<PageResponse<Environment>>('/environments?include_archived=true&page=' + page + '&page_size=' + size, { signal }), [], 12);
  const items = paged.data; const loading = paged.loading && !paged.response; const error = paged.error;
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Environment | null>(null);
  const [form, setForm] = useState<EnvForm>(EMPTY);
  const [baseline, setBaseline] = useState(() => fingerprint(EMPTY));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [archiveTarget, setArchiveTarget] = useState<Environment | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);

  function load(): void { paged.reload(); }

  const dirty = formOpen && fingerprint(form) !== baseline;
  const releaseUnsaved = useUnsavedChanges(dirty, {
    title: '放弃未保存的环境修改？',
    description: '镜像、资源配置、依赖包或初始化脚本还有尚未保存的修改。已有会话不受影响，但本次修改会丢失。',
    confirmLabel: '放弃修改并离开',
  });
  function openCreate() { setEditing(null); setForm(EMPTY); setBaseline(fingerprint(EMPTY)); setFormError(''); setFormOpen(true); }
  function openEdit(e: Environment) { const next: EnvForm = { name: e.name, description: e.description, image: e.image, cpu: String(e.cpu), memory_mb: String(e.memory_mb), timeout_s: String(e.timeout_s), network: e.network, is_default: !!e.is_default, apt: packageLines(e.config?.packages?.apt), npm: packageLines(e.config?.packages?.npm), pip: packageLines(e.config?.packages?.pip), setup_script: e.config?.setup_script || '', startup_script: e.config?.startup_script || '' }; setEditing(e); setForm(next); setBaseline(fingerprint(next)); setFormError(''); setFormOpen(true); }
  function set<K extends keyof EnvForm>(k: K, v: EnvForm[K]) { setForm(f => ({ ...f, [k]: v })); }

  async function save() {
    if (!form.name.trim()) { setFormError('请填写环境名称。'); return; }
    if (!form.image.trim()) { setFormError('请填写 Docker 镜像名称。'); return; }
    setSaving(true); setFormError('');
    try {
      const body = { name: form.name.trim(), description: form.description.trim(), image: form.image.trim(), cpu: Number(form.cpu), memory_mb: Number(form.memory_mb), timeout_s: Number(form.timeout_s), network: form.network, is_default: form.is_default, config: { type: 'cloud', packages: { type: 'packages', apt: parsePackageLines(form.apt), npm: parsePackageLines(form.npm), pip: parsePackageLines(form.pip), cargo: [], gem: [], go: [] }, setup_script: form.setup_script, startup_script: form.startup_script } };
      if (editing) await cloudApi('/environments/' + editing.id, { method: 'POST', body });
      else await cloudApi('/environments', { method: 'POST', body });
      toast(editing ? '环境已更新' : '环境已创建');
      releaseUnsaved(); setFormOpen(false); load(); await refreshBoot();
    } catch (e) { setFormError(errorMessage(e)); }
    finally { setSaving(false); }
  }

  async function makeDefault(e: Environment) {
    try { await cloudApi('/environments/' + e.id, { method: 'POST', body: { is_default: true } }); toast('已设为默认环境'); load(); await refreshBoot(); }
    catch (err) { toast(errorMessage(err), 'error'); }
  }
  async function archive() {
    if (!archiveTarget) return; setArchiving(true);
    try { await cloudApi('/environments/' + archiveTarget.id + '/archive', { method: 'POST' }); toast('环境已归档'); setArchiveTarget(null); load(); await refreshBoot(); }
    catch (e) { toast(errorMessage(e), 'error'); }
    finally { setArchiving(false); }
  }

  async function restoreEnvironment(e: Environment) {
    if (restoring) return;
    setRestoring(e.id);
    try {
      await cloudApi('/environments/' + e.id + '/unarchive', { method: 'POST' });
      toast('环境「' + e.name + '」已恢复可用');
      load(); await refreshBoot();
    } catch (err) { toast(errorMessage(err), 'error'); }
    finally { setRestoring(null); }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="RUNTIME" title="环境" description="定义每个会话的沙箱资源、系统与语言依赖，以及初始化/启动脚本。工作目录为 /data，环境在容器首次创建或重建时自动准备。"
        actions={<><button type="button" className="btn btn-ghost btn-md" onClick={() => load()}>{paged.loading ? <RefreshCw size={15} className="spin" /> : <RefreshCw size={15} />} 刷新</button><Button variant="primary" onClick={openCreate}><Plus size={16} /> 新建环境</Button></>} />
      <div className="notice notice-info"><Boxes size={16} /><span>环境镜像需要在本机已有 Docker 镜像。默认镜像 <code>yangcloud-sandbox:latest</code> 可使用项目根目录的 <code>pnpm run sandbox</code> 构建。</span></div>
      {error ? <div className="notice notice-error"><AlertCircle size={16} /><span>{error}</span><Button variant="ghost" size="sm" onClick={() => load()}>重试</Button></div> : null}
      {loading ? <div className="card panel"><div className="loading-block"><span className="spinner" /> 正在读取环境…</div></div> : items.length === 0 ? <div className="card panel"><EmptyState icon={<Boxes size={28} />} title="还没有环境" description="创建一个环境，指定镜像与资源限额，就可以开始新的会话。" action={<Button variant="primary" onClick={openCreate}><Plus size={16} /> 新建环境</Button>} /></div> : (
        <div className="env-grid">
          {items.map(e => {
            const archived = !!e.archived_at;
            return (
              <article key={e.id} className={cx('env-card card', archived && 'is-archived', e.is_default && 'is-default')}>
                <div className="env-card-top">
                  <span className="env-icon"><Boxes size={20} /></span>
                  <div className="env-title"><h2>{e.name}</h2><div className="env-badges">{e.is_default ? <Pill tone="green"><Check size={11} /> 默认</Pill> : null}{archived ? <Pill tone="slate">已归档</Pill> : <Pill tone="blue">可用</Pill>}</div></div>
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
                <div className="env-config-summary">
                  <span>安装 {e.config ? e.config.packages.apt.length + e.config.packages.npm.length + e.config.packages.pip.length : 0} 个包</span>
                  <span>Setup {e.config?.setup_script ? '已配置' : '未配置'}</span>
                  <span>Startup {e.config?.startup_script ? '已配置' : '未配置'}</span>
                </div>
                {!archived ? <div className="env-card-foot"><span className="env-used">{e.last_used_at ? '最近使用 ' + e.last_used_at.slice(0, 10) : '尚未使用'}</span><div className="env-actions">{!e.is_default ? <button type="button" className="text-link" onClick={() => void makeDefault(e)}><Star size={13} /> 设为默认</button> : null}<button type="button" className="text-link danger-link" onClick={() => setArchiveTarget(e)}><Archive size={13} /> 归档</button></div></div> : <div className="env-card-foot"><span className="env-used">已归档，可随时恢复</span><div className="env-actions"><Button variant="outline" size="sm" loading={restoring === e.id} onClick={() => void restoreEnvironment(e)}><RotateCcw size={14} /> 恢复使用</Button></div></div>}
              </article>
            );
          })}
        </div>
      )}
      <Pagination pagination={paged.pagination} onPageChange={paged.setPage} onPageSizeChange={paged.setPageSize} label="环境列表分页" />

      <Modal open={formOpen} onClose={() => setFormOpen(false)} closeGuard={dirty ? { title: '放弃未保存的环境修改？', description: '镜像、资源配置、依赖包或初始化脚本还有尚未保存的修改。本次修改会丢失，但不会影响已有会话。', confirmLabel: '放弃修改并关闭' } : undefined} title={editing ? '编辑环境' : '新建环境'} subtitle="这些设置会用于新建的会话；已有会话继续使用自己的环境记录。" size="lg"
        footer={requestClose => <><Button variant="ghost" onClick={requestClose}>取消</Button><Button variant="primary" loading={saving} onClick={() => void save()}>{editing ? '保存更改' : '创建环境'}</Button></>}>
        <div className="form-grid">
          <Field label="名称" required><input className="input" value={form.name} onChange={ev => set('name', ev.target.value)} placeholder="例如：数据分析环境" maxLength={120} /></Field>
          <Field label="Docker 镜像" required hint="必须在本机 Docker 中已经存在；可填写 tag。"><input className="input mono-input" value={form.image} onChange={ev => set('image', ev.target.value)} placeholder="yangcloud-sandbox:latest" /></Field>
          <Field label="说明"><textarea className="textarea" value={form.description} onChange={ev => set('description', ev.target.value)} placeholder="这个环境适合做什么？" rows={2} /></Field>
          <div className="form-3col">
            <Field label="CPU 核数" required><input className="input" type="number" min={0.1} max={64} step={0.1} value={form.cpu} onChange={ev => set('cpu', ev.target.value)} /></Field>
            <Field label="内存 (MB)" required><input className="input" type="number" min={128} max={262144} step={128} value={form.memory_mb} onChange={ev => set('memory_mb', ev.target.value)} /></Field>
            <Field label="命令超时 (秒)" required><input className="input" type="number" min={5} max={3600} value={form.timeout_s} onChange={ev => set('timeout_s', ev.target.value)} /></Field>
          </div>
          <Field label="沙箱出网" hint="禁用后，沙箱内既不能联网，也不能连接宿主机 Model Gateway，因此无法开始需要模型调用的新轮次；已有文件保留。">
            <div className="segmented"><button type="button" className={cx('seg-item', form.network === 'enabled' && 'active')} onClick={() => set('network', 'enabled')}><b>允许出网</b><span>可安装依赖、访问网页</span></button><button type="button" className={cx('seg-item', form.network === 'disabled' && 'active')} onClick={() => set('network', 'disabled')}><b>禁用出网</b><span>只看本地文件，更隔离</span></button></div>
          </Field>
          <section className="env-config-form" aria-label="Environment 配置">
<div className="env-config-heading"><b>Environment 配置</b><small>声明包清单与生命周期脚本；所有命令都在会话沙箱里执行，不在宿主运行。</small></div>
            <div className="form-3col">
              <Field label="APT 包" hint="每行或逗号分隔一个包名，如 jq"><textarea className="textarea mono-input" rows={2} value={form.apt} onChange={ev => set('apt', ev.target.value)} placeholder="jq&#10;build-essential" /></Field>
              <Field label="Pip 包" hint="Python 包规格，如 requests==2.32.3"><textarea className="textarea mono-input" rows={2} value={form.pip} onChange={ev => set('pip', ev.target.value)} placeholder="requests&#10;pandas" /></Field>
              <Field label="NPM 全局包" hint="全局安装的 npm 包，如 typescript@5.7.2"><textarea className="textarea mono-input" rows={2} value={form.npm} onChange={ev => set('npm', ev.target.value)} placeholder="typescript" /></Field>
            </div>
            <Field label="Setup script" hint="首次创建沙箱时安装包后执行一次，10 分钟超时；失败会阻止 Session 启动。"><textarea className="textarea mono-input" rows={4} value={form.setup_script} onChange={ev => set('setup_script', ev.target.value)} placeholder="# 例如：git clone …（工作目录 /data）" spellCheck={false} /></Field>
            <Field label="Startup script" hint="每次沙箱启动（含暂停恢复）时执行，5 分钟超时；失败只记录提示，不阻断任务且本次不重试。"><textarea className="textarea mono-input" rows={3} value={form.startup_script} onChange={ev => set('startup_script', ev.target.value)} placeholder="# 例如：启动开发服务（后台进程用 nohup）" spellCheck={false} /></Field>
          </section>
          <div className="switch-line"><Switch checked={form.is_default} onChange={v => set('is_default', v)} label="设为默认环境" /><div><b>设为默认环境</b><small>新建会话时会被预先选中。</small></div></div>
          {formError ? <div className="form-error" role="alert"><AlertCircle size={15} /> {formError}</div> : null}
        </div>
      </Modal>

      <ConfirmModal open={!!archiveTarget} onClose={() => setArchiveTarget(null)} onConfirm={() => void archive()} title="归档这个环境？" description={<span>将归档 <b>{archiveTarget?.name}</b>。归档后不能再用于新会话，已有会话与环境配置不受影响；之后可随时恢复，恢复后不会自动设为默认。</span>} confirmLabel="归档环境" danger loading={archiving} />
    </div>
  );
}
