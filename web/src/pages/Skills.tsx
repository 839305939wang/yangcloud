import { useMemo, useState } from 'react';
import { AlertCircle, BookOpenText, Check, Pencil, Plus, Power, Search, Sparkles, Trash2 } from 'lucide-react';
import { cloudApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { Skill } from '../types';
import { Button, ConfirmModal, EmptyState, Field, Modal, PageHeader, Pill, Switch, cx } from '../components';
import { timeAgo } from '../util';

type SkillForm = { name: string; description: string; content: string; enabled: boolean };
const EMPTY: SkillForm = { name: '', description: '', content: '', enabled: true };

export default function SkillsPage() {
  const { boot, refreshBoot, toast } = useApp();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Skill | null>(null);
  const [form, setForm] = useState<SkillForm>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Skill | null>(null);
  const [deleting, setDeleting] = useState(false);
  if (!boot) return null;
  const skills = boot.skills;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return skills.filter(s => (filter === 'all' || (filter === 'enabled' ? s.enabled : !s.enabled)) && (!q || [s.name, s.description, s.content].some(v => String(v || '').toLowerCase().includes(q))));
  }, [skills, query, filter]);

  function openCreate() { setEditing(null); setForm(EMPTY); setFormError(''); setFormOpen(true); }
  function openEdit(s: Skill) { setEditing(s); setForm({ name: s.name, description: s.description || '', content: s.content || '', enabled: s.enabled }); setFormError(''); setFormOpen(true); }

  async function save() {
    if (!form.name.trim()) { setFormError('请填写技能名称。'); return; }
    if (!form.content.trim()) { setFormError('请填写技能内容：把它写成一份可以交给其他工程师执行的清单。'); return; }
    setSaving(true); setFormError('');
    try {
      const body = { name: form.name.trim(), description: form.description.trim(), content: form.content, enabled: form.enabled };
      if (editing) await cloudApi('/skills/' + editing.id, { method: 'POST', body }); else await cloudApi('/skills', { method: 'POST', body });
      await refreshBoot(); toast(editing ? '技能已更新' : '技能已创建'); setFormOpen(false);
    } catch (e) { setFormError(errorMessage(e)); }
    finally { setSaving(false); }
  }
  async function toggle(s: Skill) { try { await cloudApi('/skills/' + s.id, { method: 'POST', body: { enabled: !s.enabled } }); await refreshBoot(); toast(!s.enabled ? '技能已启用' : '技能已停用'); } catch (e) { toast(errorMessage(e), 'error'); } }
  async function remove() { if (!deleteTarget) return; setDeleting(true); try { await cloudApi('/skills/' + deleteTarget.id, { method: 'DELETE' }); await refreshBoot(); toast('技能已删除'); setDeleteTarget(null); } catch (e) { toast(errorMessage(e), 'error'); } finally { setDeleting(false); } }

  const enabledCount = skills.filter(s => s.enabled).length;
  return (
    <div className="page">
      <PageHeader eyebrow="CAPABILITIES" title="技能" description="把可复用的工作方法写下来，再绑定给智能体。技能是上下文中的说明书，而不是可执行代码。"
        actions={<Button variant="primary" onClick={openCreate}><Plus size={16} /> 新建技能</Button>} />
      <div className="stat-strip stat-strip-3">
        <div className="stat-tile"><span className="stat-tile-icon"><Sparkles size={18} /></span><div><small>技能总数</small><b>{skills.length}</b></div></div>
        <div className="stat-tile"><span className="stat-tile-icon green"><Power size={18} /></span><div><small>已启用</small><b>{enabledCount}</b></div></div>
        <div className="stat-tile"><span className="stat-tile-icon slate"><BookOpenText size={18} /></span><div><small>已绑定智能体</small><b>{boot.agents.filter(a => (a.skills || []).length > 0).length}</b></div></div>
      </div>
      <div className="list-toolbar">
        <div className="tab-row">{([['all', '全部'], ['enabled', '已启用'], ['disabled', '已停用']] as const).map(([k, l]) => <button key={k} type="button" className={cx('tab-pill', filter === k && 'active')} onClick={() => setFilter(k)}>{l}</button>)}</div>
        <div className="search-box"><Search size={15} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索技能…" aria-label="搜索技能" /></div>
      </div>
      {skills.length === 0 ? <div className="card panel"><EmptyState icon={<Sparkles size={28} />} title="还没有技能" description="创建一份工作清单，例如「代码评审」或「结构化写作」，然后在智能体的配置中打开它。" action={<Button variant="primary" onClick={openCreate}><Plus size={16} /> 新建第一个技能</Button>} /></div> : filtered.length === 0 ? <div className="card panel"><EmptyState icon={<Search size={26} />} title="没有匹配的技能" description="换一个关键词或筛选条件。" /></div> : (
        <div className="skill-grid">
          {filtered.map(s => (
            <article key={s.id} className={cx('skill-card card', !s.enabled && 'is-disabled')}>
              <div className="skill-top"><span className="skill-icon"><Sparkles size={19} /></span><div className="skill-title"><h3>{s.name}</h3><span>v{s.version} · 更新于 {timeAgo(s.updated_at)}</span></div><Pill tone={s.enabled ? 'green' : 'slate'}>{s.enabled ? '已启用' : '已停用'}</Pill></div>
              <p className="skill-desc">{s.description || '未填写简介。'}</p>
              <pre className="skill-preview">{s.content.length > 520 ? s.content.slice(0, 520) + '…' : s.content || '（还没有内容）'}</pre>
              <div className="skill-foot"><Switch checked={s.enabled} onChange={() => void toggle(s)} label={'启用 ' + s.name} /><div className="skill-actions"><button type="button" className="text-link" onClick={() => openEdit(s)}><Pencil size={14} /> 编辑</button><button type="button" className="text-link danger-link" onClick={() => setDeleteTarget(s)}><Trash2 size={14} /> 删除</button></div></div>
            </article>
          ))}
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? '编辑技能' : '新建技能'} subtitle="技能内容会注入绑定它的智能体的系统上下文，请写成清晰、可执行的指导。" size="xl"
        footer={<><Button variant="ghost" onClick={() => setFormOpen(false)}>取消</Button><Button variant="primary" loading={saving} onClick={() => void save()}>{editing ? '保存更改' : '创建技能'}</Button></>}>
        <div className="form-grid">
          <div className="grid-2"><Field label="名称" required><input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="例如：代码评审清单" maxLength={200} /></Field><Field label="一句话简介"><input className="input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="这个技能解决什么问题？" maxLength={1000} /></Field></div>
          <Field label="技能内容" required hint="支持 Markdown。建议写明：目标、步骤、检查项与输出格式。"><textarea className="textarea skill-editor" value={form.content} onChange={e => setForm(f => ({ ...f, content: e.target.value }))} spellCheck={false} placeholder="## 什么时候使用
当用户要求评审一份代码时…" /></Field>
          <div className="switch-line"><Switch checked={form.enabled} onChange={v => setForm(f => ({ ...f, enabled: v }))} label="启用技能" /><div><b>启用技能</b><small>停用后仍保留内容与绑定关系，但不会生效。</small></div></div>
          {formError ? <div className="form-error" role="alert"><AlertCircle size={15} /> {formError}</div> : null}
        </div>
      </Modal>
      <ConfirmModal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => void remove()} title="删除这个技能？" description={<span>将永久删除 <b>{deleteTarget?.name}</b>。已经绑定它的智能体会失去这项能力，这个操作不能撤销。</span>} confirmLabel="永久删除" danger loading={deleting} />
    </div>
  );
}
