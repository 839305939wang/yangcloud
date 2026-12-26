import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, BookOpenText, Download, FileArchive, FileText, History, Pencil, Plus, Power, RotateCcw, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import { cloudApi, consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { PageResponse, Skill, SkillRestoreResult, SkillVersion } from '../types';
import { Button, ConfirmModal, EmptyState, Field, Modal, PageHeader, Pagination, Pill, Switch, cx, useDebouncedValue, usePagedQuery } from '../components';
type SkillCounts = { all: number; enabled: number; disabled: number; bound_agents: number }; type SkillListResponse = PageResponse<Skill> & { counts: SkillCounts };
import { timeAgo } from '../util';
import { useUnsavedChanges } from '../unsaved';

type SkillForm = { title: string; identifier: string; description: string; body: string };
type EntryMode = 'write' | 'upload';
const SKELETON = '## 什么时候使用\n\n描述触发这项技能的任务。\n\n## 工作流程\n\n1. 先收集必要信息。\n2. 按步骤执行并核对结果。\n\n## 输出要求\n\n说明交付物的结构与检查项。';
const EMPTY: SkillForm = { title: '', identifier: '', description: '', body: SKELETON };
const IDENTIFIER = /^[a-z0-9][a-z0-9_-]*$/;
function draftFingerprint(mode: EntryMode, form: SkillForm, files: File[]): string {
  return JSON.stringify({ mode, form, files: mode === 'upload' ? files.map(f => ({ name: f.name, size: f.size, relative: (f as any).webkitRelativePath || '' })) : [] });
}

function bodyOf(manifest: string): string {
  const m = String(manifest || '').replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/);
  return m ? m[2].trim() : String(manifest || '');
}
function buildManifest(name: string, description: string, body: string): string {
  return '---\nname: ' + JSON.stringify(name) + '\ndescription: ' + JSON.stringify(description.trim()) + '\n---\n\n' + body.trim() + '\n';
}
function shortVersion(v: string | null): string {
  if (!v) return '无版本'; return v.length > 8 ? '…' + v.slice(-6) : v;
}
function fileNameOf(f: File): string { return (f as any).webkitRelativePath || f.name; }

export default function SkillsPage() {
  const { boot, refreshBoot, toast } = useApp();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Skill | null>(null);
  const [entryMode, setEntryMode] = useState<EntryMode>('write');
  const [form, setForm] = useState<SkillForm>(EMPTY);
  const [files, setFiles] = useState<File[]>([]);
  const [baseline, setBaseline] = useState(() => draftFingerprint('write', EMPTY, []));
  const [fileInputKey, setFileInputKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Skill | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [historyFor, setHistoryFor] = useState<Skill | null>(null);
  const historyOpenerId = useRef<string | null>(null);
  const [deleteVersionTarget, setDeleteVersionTarget] = useState<SkillVersion | null>(null);
  const [deletingVersion, setDeletingVersion] = useState(false);
  const [restoreVersionTarget, setRestoreVersionTarget] = useState<SkillVersion | null>(null);
  const [restoringVersion, setRestoringVersion] = useState(false);
  const debouncedQuery = useDebouncedValue(query.trim());
  const paged = usePagedQuery<Skill, SkillListResponse>((page, size, signal) => consoleApi('/skills?page=' + page + '&page_size=' + size + '&status=' + filter + (debouncedQuery ? '&q=' + encodeURIComponent(debouncedQuery) : ''), { signal }), [filter, debouncedQuery], 9);
  const versionsPaged = usePagedQuery<SkillVersion>((page, size, signal) => historyFor ? consoleApi('/skills/' + historyFor.id + '/versions?page=' + page + '&page_size=' + size, { signal }) : Promise.resolve({ data: [], pagination: { page: 1, page_size: size, total: 0, total_pages: 0, has_previous: false, has_next: false } }), [historyFor?.id], 6);
  const dirty = formOpen && draftFingerprint(entryMode, form, files) !== baseline;
  const releaseUnsaved = useUnsavedChanges(dirty, {
    title: '放弃未保存的技能内容？',
    description: '标题、触发描述、SKILL.md 正文或待上传的技能包还没有提交。关闭后本次输入会丢失。',
    confirmLabel: '放弃内容并离开',
  });
  if (!boot) return null;
  const skills = paged.data; const filtered = skills; const counts = paged.response?.counts || { all: 0, enabled: 0, disabled: 0, bound_agents: 0 };
  const versions = versionsPaged.data; const historyLoading = versionsPaged.loading && !versionsPaged.response; const historyError = versionsPaged.error;
  const historyVersions = historyLoading ? [] : versions;

  function openCreate() { setEditing(null); setEntryMode('write'); setForm(EMPTY); setBaseline(draftFingerprint('write', EMPTY, [])); setFiles([]); setFileInputKey(k => k + 1); setFormError(''); setFormOpen(true); }
  function openEdit(s: Skill) { const next: SkillForm = { title: s.display_title, identifier: s.package_name || s.name, description: s.description || '', body: bodyOf(s.content) || SKELETON }; setEditing(s); setEntryMode('write'); setForm(next); setBaseline(draftFingerprint('write', next, [])); setFiles([]); setFileInputKey(k => k + 1); setFormError(''); setFormOpen(true); }
  function switchMode(mode: EntryMode) { setEntryMode(mode); setFiles([]); setFileInputKey(k => k + 1); setFormError(''); }

  async function save() {
    setFormError('');
    if (entryMode === 'upload') {
      if (!files.length) { setFormError(editing ? '请选择包含新版本的 .zip 或技能目录。' : '请选择 .zip 技能包或包含 SKILL.md 的技能目录。'); return; }
      if (files.some(f => f.size > 50 * 1024 * 1024)) { setFormError('单个文件不能超过 50MB。'); return; }
    } else {
      if (!editing && !form.title.trim()) { setFormError('请填写展示标题。'); return; }
      if (!editing && !IDENTIFIER.test(form.identifier)) { setFormError('模型识别名需为 1–64 位小写字母、数字、连字符或下划线，且以字母或数字开头。'); return; }
      if (!form.description.trim()) { setFormError('请填写 Skill 描述，模型会用它判断何时激活。'); return; }
      if (!form.body.trim()) { setFormError('请填写技能正文，写明触发场景、步骤与输出要求。'); return; }
    }
    setSaving(true);
    try {
      const fd = new FormData();
      let url = '/skills'; let method = 'POST';
      if (editing) { url = '/skills/' + editing.id + '/versions'; }
      if (entryMode === 'upload') {
        for (const f of files) fd.append('files', f, fileNameOf(f));
        if (!editing && form.title.trim()) fd.append('display_title', form.title.trim());
      } else {
        const name = editing ? (editing.package_name || editing.name) : form.identifier;
        const manifest = buildManifest(name, form.description, form.body);
        fd.append('files', new Blob([manifest], { type: 'text/markdown' }), name + '/SKILL.md');
        if (!editing) fd.append('display_title', form.title.trim());
      }
      await cloudApi(url, { method, form: fd });
      await refreshBoot(); paged.reload(); toast(editing ? '已创建不可变新版本' : '技能已创建'); releaseUnsaved(); setFormOpen(false);
    } catch (e) { setFormError(errorMessage(e)); }
    finally { setSaving(false); }
  }
  async function toggle(s: Skill) { try { await cloudApi('/skills/' + s.id, { method: 'POST', body: { enabled: !s.enabled } }); await refreshBoot(); paged.reload(); toast(!s.enabled ? '技能已启用' : '技能已停用'); } catch (e) { toast(errorMessage(e), 'error'); } }
  async function remove() { if (!deleteTarget) return; setDeleting(true); try { await cloudApi('/skills/' + deleteTarget.id, { method: 'DELETE' }); await refreshBoot(); paged.reload(); toast('技能及其版本已删除'); setDeleteTarget(null); if (historyFor?.id === deleteTarget.id) setHistoryFor(null); } catch (e) { toast(errorMessage(e), 'error'); } finally { setDeleting(false); } }

  function openHistory(s: Skill) { historyOpenerId.current = s.id; setHistoryFor(s); versionsPaged.setPage(1); }
  async function removeVersion() {
    if (!deleteVersionTarget || !historyFor) return; setDeletingVersion(true);
    try {
      await cloudApi('/skills/' + historyFor.id + '/versions/' + deleteVersionTarget.version, { method: 'DELETE' });
      await refreshBoot(); paged.reload(); versionsPaged.reload(); toast('版本已删除'); setDeleteVersionTarget(null);
    } catch (e) { toast(errorMessage(e), 'error'); }
    finally { setDeletingVersion(false); }
  }

  async function restoreVersion() {
    if (!restoreVersionTarget || !historyFor || restoringVersion) return;
    setRestoringVersion(true);
    try {
      const result = await cloudApi<SkillRestoreResult>('/skills/' + historyFor.id + '/versions/' + restoreVersionTarget.version + '/restore', { method: 'POST', body: { expected_latest_version: historyFor.latest_version } });
      setHistoryFor(result.data);
      await refreshBoot();
      paged.reload(); versionsPaged.reload();
      toast('已将历史版本恢复为新的最新版本，旧快照保持不变');
      setRestoreVersionTarget(null);
    } catch (e) {
      const message = errorMessage(e); toast(message, 'error');
      setRestoreVersionTarget(null);
      if (/最新版本已变化/.test(message)) {
        try { const fresh = await cloudApi<Skill>('/skills/' + historyFor.id); setHistoryFor(fresh); await refreshBoot(); } catch {}
      }
      paged.reload(); versionsPaged.reload();
    } finally { setRestoringVersion(false); }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="CAPABILITIES" title="技能" description="用 SKILL.md 固化领域方法，按版本快照管理，再由模型在任务需要时通过 Skill 工具按需激活。"
        actions={<Button variant="primary" onClick={openCreate}><Plus size={16} /> 新建技能</Button>} />
      <div className="stat-strip stat-strip-3">
        <div className="stat-tile"><span className="stat-tile-icon"><Sparkles size={18} /></span><div><small>技能总数</small><b>{counts.all}</b></div></div>
        <div className="stat-tile"><span className="stat-tile-icon green"><Power size={18} /></span><div><small>已启用</small><b>{counts.enabled}</b></div></div>
        <div className="stat-tile"><span className="stat-tile-icon slate"><BookOpenText size={18} /></span><div><small>已绑定智能体</small><b>{counts.bound_agents}</b></div></div>
      </div>
      <div className="list-toolbar">
        <div className="tab-row">{([['all', '全部'], ['enabled', '已启用'], ['disabled', '已停用']] as const).map(([k, l]) => <button key={k} type="button" className={cx('tab-pill', filter === k && 'active')} aria-pressed={filter === k} onClick={() => { setFilter(k); paged.setPage(1); }}>{l}</button>)}</div>
        <div className="search-box"><Search size={15} /><input value={query} onChange={e => { setQuery(e.target.value); paged.setPage(1); }} placeholder="搜索标题、识别名或内容…" aria-label="搜索技能" /></div>
      </div>
      {paged.error ? <div className="notice notice-error" role="alert">{paged.error}<Button variant="ghost" size="sm" onClick={paged.reload}>重试</Button></div> : null}
      {paged.loading && !paged.response ? <div className="card panel"><div className="inline-hint">正在读取技能…</div></div> : counts.all === 0 ? <div className="card panel"><EmptyState icon={<Sparkles size={28} />} title="还没有技能" description="编写或导入一份 SKILL.md，再在智能体配置中按需绑定。" action={<Button variant="primary" onClick={openCreate}><Plus size={16} /> 新建第一个技能</Button>} /></div> : filtered.length === 0 ? <div className="card panel"><EmptyState icon={<Search size={26} />} title="没有匹配的技能" description="换一个关键词或筛选条件。" /></div> : (
        <div className="skill-grid">
          {filtered.map(s => (
            <article key={s.id} className={cx('skill-card card', !s.enabled && 'is-disabled')}>
              <div className="skill-top"><span className="skill-icon"><Sparkles size={19} /></span><div className="skill-title"><h2>{s.display_title}</h2><span>{s.latest_version ? '最新版本 ' + shortVersion(s.latest_version) : '暂无版本快照'} · 更新于 {timeAgo(s.updated_at)}</span></div><Pill tone={s.enabled ? 'green' : 'slate'}>{s.enabled ? '已启用' : '已停用'}</Pill></div>
<div className="skill-id-row"><code>{s.package_name || s.name}</code><span className="mini-chip">{s.source === 'builtin' ? '内置' : '自定义'}</span>{s.metadata?.authored_by === 'agent' ? <span className="mini-chip agent-skill-chip">Agent 创建</span> : null}{s.latest_version ? <span className="mini-chip">不可变快照</span> : null}{s.metadata?.authored_by === 'agent' && typeof s.metadata?.source_session_id === 'string' && s.metadata.source_session_id ? <Link className="skill-source-link" to={'/sessions/' + s.metadata.source_session_id}>查看来源会话</Link> : null}</div>{s.metadata?.authored_by === 'agent' && !s.enabled ? <p className="skill-agent-note">Agent 草稿默认停用。请先审阅内容，再手动启用并绑定到智能体。</p> : null}
              <p className="skill-desc">{s.description || '未填写简介。'}</p>
              <pre className="skill-preview">{bodyOf(s.content).slice(0, 520) || '（暂无正文）'}</pre>
              <div className="skill-foot"><Switch checked={s.enabled} onChange={() => void toggle(s)} label={(s.enabled ? '停用 ' : '启用 ') + s.display_title} /><div className="skill-actions"><button type="button" className="text-link" data-skill-history={s.id} onClick={() => openHistory(s)}><History size={14} /> 版本</button><button type="button" className="text-link" onClick={() => openEdit(s)}><Pencil size={14} /> 新版本</button><button type="button" className="text-link danger-link" onClick={() => setDeleteTarget(s)}><Trash2 size={14} /> 删除</button></div></div>
            </article>
          ))}
        </div>
      )}
      <Pagination pagination={paged.pagination} onPageChange={paged.setPage} onPageSizeChange={paged.setPageSize} label="技能列表分页" />

      <Modal open={formOpen} onClose={() => setFormOpen(false)} closeGuard={dirty ? { title: '放弃未保存的技能内容？', description: '标题、触发描述、SKILL.md 正文或待上传的技能包还没有提交。关闭后本次输入会丢失，不会影响已有版本。', confirmLabel: '放弃内容并关闭' } : undefined} title={editing ? '为「' + editing.display_title + '」创建新版本' : '新建技能'} subtitle={editing ? '每次保存都会生成独立的不可变快照；已钉住旧版本的绑定不受影响。' : '创建第一份 SKILL.md 快照。可在线编写，也可导入 ZIP 或技能目录。'} size="xl"
        footer={requestClose => <><Button variant="ghost" onClick={requestClose}>取消</Button><Button variant="primary" loading={saving} onClick={() => void save()}>{editing ? '发布新版本' : '创建技能'}</Button></>}>
        <div className="skill-form">
          <div className="tab-row skill-mode-tabs" role="tablist" aria-label="录入方式">
            <button type="button" role="tab" aria-selected={entryMode === 'write'} className={cx('tab-pill', entryMode === 'write' && 'active')} onClick={() => switchMode('write')}>{editing ? '编写新版本' : '在线编写'}</button>
            <button type="button" role="tab" aria-selected={entryMode === 'upload'} className={cx('tab-pill', entryMode === 'upload' && 'active')} onClick={() => switchMode('upload')}>{editing ? '上传版本包' : '上传技能包'}</button>
          </div>
          {entryMode === 'write' ? (
            <div className="form-grid">
              {editing ? <div className="skill-lock"><FileText size={15} /><div><b>{editing.display_title}</b><small>模型识别名 <code>{editing.package_name || editing.name}</code> 已锁定；名称与目录跨版本不可更改。</small></div></div> : <div className="grid-2">
                <Field label="展示标题" required hint="显示在控制台；创建后不可更改。"><input className="input" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="例如：代码评审清单" maxLength={255} /></Field>
                <Field label="模型识别名" required hint="来自 SKILL.md frontmatter.name；小写字母、数字、- 或 _，创建后不可更改。"><input className="input mono-input" value={form.identifier} onChange={e => setForm(f => ({ ...f, identifier: e.target.value }))} placeholder="code-review" maxLength={64} autoCapitalize="none" spellCheck={false} /></Field>
              </div>}
              <Field label="触发描述" required hint="模型据此判断任务是否需要激活该技能；写明能力边界与典型触发场景。"><input className="input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="什么时候应该使用这项技能？" maxLength={5120} /></Field>
              <Field label="SKILL.md 正文" required hint="支持 Markdown。模型只会先看到名称与触发描述；调用 Skill 后才读取这里的完整步骤。"><textarea className="textarea skill-editor" value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))} spellCheck={false} aria-label="SKILL.md 正文" /></Field>
              {!editing ? <div className="inline-hint">控制台会生成 <code>{form.identifier || 'skill-name'}/SKILL.md</code> 并以 multipart 裸文件树提交；需要附带脚本、参考资料或模板时，请使用上传技能包。</div> : <div className="inline-hint">发布后生成新的数字版本；省略版本的绑定会在下一轮开始时解析到它，钉住旧版本的绑定保持不变。</div>}
            </div>
          ) : (
            <div className="form-grid">
              {!editing ? <Field label="展示标题（可选）" hint="留空时取 ZIP 文件名（去后缀）或 SKILL.md 的 name。"><input className="input" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="默认读取技能包" maxLength={255} /></Field> : <div className="skill-lock"><FileArchive size={15} /><div><b>{editing.display_title}</b><small>上传包含新版本内容的技能包；frontmatter.name 必须保持 <code>{editing.package_name || editing.name}</code>。</small></div></div>}
              <div className="skill-upload-box">
                <div className="skill-upload-actions">
                  <label className="btn btn-secondary skill-file-btn"><Upload size={15} /> 选择 ZIP<input key={'zip' + fileInputKey} type="file" accept=".zip,application/zip" onChange={e => setFiles(e.target.files?.[0] ? [e.target.files[0]] : [])} /></label>
                  <label className="btn btn-secondary skill-file-btn"><FileArchive size={15} /> 选择技能目录<input key={'dir' + fileInputKey} type="file" multiple {...({ webkitdirectory: '', directory: '' } as any)} onChange={e => setFiles(Array.from(e.target.files || []))} /></label>
                </div>
                {files.length ? <div className="skill-file-list"><div><b>{files.length === 1 && /\.zip$/i.test(files[0].name) ? files[0].name : files[0].name + (files.length > 1 ? ' 等 ' + files.length + ' 个文件' : '')}</b><small>{(files.reduce((n, f) => n + f.size, 0) / 1024).toFixed(1)} KB · 将作为 files 字段上传</small></div><button type="button" className="text-link danger-link" onClick={() => { setFiles([]); setFileInputKey(k => k + 1); }}>移除</button></div> : <div className="inline-hint">支持单个 ≤50MB 的 ZIP，或选择包含唯一顶级目录的技能文件夹（目录名必须等于 SKILL.md 的 name，且含该文件）。解压后总大小不超过 50MB、最多 1000 个文件。</div>}
              </div>
            </div>
          )}
          {formError ? <div className="form-error" role="alert"><AlertCircle size={15} /> {formError}</div> : null}
        </div>
      </Modal>

      <Modal open={!!historyFor} onClose={() => setHistoryFor(null)} title={historyFor ? '版本历史 · ' + historyFor.display_title : '版本历史'} returnFocus={() => { const id = historyOpenerId.current; return id ? document.querySelector<HTMLButtonElement>('button[data-skill-history="' + id + '"]') : null; }} subtitle="版本号由服务端生成；删除最新版本后，latest_version 自动回退到次新版本。" size="lg"
        footer={<Button variant="ghost" onClick={() => setHistoryFor(null)}>关闭</Button>}>
        {historyLoading ? <div className="inline-hint">正在读取版本…</div> : historyError ? <div className="form-error" role="alert"><AlertCircle size={15} /> {historyError}</div> : historyVersions.length === 0 ? <EmptyState icon={<History size={26} />} title="还没有可用版本" description="删除所有版本后保留技能壳；到「新版本」重新发布即可恢复。" /> : (<>
          <div className="skill-version-list">{historyVersions.map(v => (
            <div className="skill-version-row" key={v.id}>
              <span className="skill-version-ic"><FileArchive size={16} /></span>
              <div className="skill-version-main"><div><b>{v.version}</b>{v.version === historyFor?.latest_version ? <Pill tone="green">最新</Pill> : null}</div><p>{v.description}</p><small>{v.directory}/SKILL.md · {v.content_size.toLocaleString()} 字节 · {timeAgo(v.created_at)}</small></div>
              <div className="skill-version-actions">{v.version !== historyFor?.latest_version ? <button type="button" className="text-link skill-version-restore" aria-label={'恢复版本 ' + v.version + ' 为新版本'} onClick={() => setRestoreVersionTarget(v)}><RotateCcw size={14} aria-hidden="true" /> 恢复为新版本</button> : null}<a className="text-link" href={'/api/v1/cloud/skills/' + (historyFor?.id ?? '') + '/versions/' + v.version + '/content'} download><Download size={14} /> 下载</a><button type="button" className="text-link danger-link" onClick={() => setDeleteVersionTarget(v)}><Trash2 size={14} /> 删除</button></div>
            </div>
          ))}</div>
          <Pagination pagination={versionsPaged.pagination} onPageChange={versionsPaged.setPage} onPageSizeChange={versionsPaged.setPageSize} label="技能版本分页" pageSizeOptions={[6, 10, 20]} />
        </>)}
      </Modal>

      <ConfirmModal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => void remove()} title="删除这个技能？" description={<span>将永久删除 <b>{deleteTarget?.display_title}</b> 及其所有版本。已经绑定它的智能体将失去这项能力，这个操作不能撤销。</span>} confirmLabel="永久删除" danger loading={deleting} />
      <ConfirmModal open={!!deleteVersionTarget} onClose={() => setDeleteVersionTarget(null)} onConfirm={() => void removeVersion()} title="删除这个不可变版本？" description={<span>将永久移除 <b>{historyFor?.display_title}</b> 的版本 <code>{deleteVersionTarget?.version}</code>。钉住该版本的绑定会失效；若它是最新版本，最新指针将回退到次新版本。此操作不能撤销。</span>} confirmLabel="删除版本" danger loading={deletingVersion} />
      <ConfirmModal open={!!restoreVersionTarget} onClose={() => { if (!restoringVersion) setRestoreVersionTarget(null); }} onConfirm={() => void restoreVersion()} title="从这个历史版本恢复？" description={<span>将把 <b>{historyFor?.display_title}</b> 的版本 <code>{restoreVersionTarget?.version}</code> 复制为一个新的不可变最新版本。旧快照与已下载的包保持不变；未钉住版本的绑定会在下一轮开始使用恢复后的内容，钉住该版本的绑定不受影响。</span>} confirmLabel="恢复为新版本" loading={restoringVersion} />
    </div>
  );
}
