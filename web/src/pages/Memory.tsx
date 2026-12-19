import { useEffect, useState } from 'react';
import { AlertCircle, Brain, Database, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { cloudApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { MemoryEntry, MemoryStore } from '../types';
import { Button, ConfirmModal, EmptyState, Field, Modal, PageHeader, Pill, cx } from '../components';
import { timeAgo } from '../util';

type StoreForm = { name: string; description: string };

export default function MemoryPage() {
  const { boot, refreshBoot, toast } = useApp();
  const [selectedId, setSelectedId] = useState('');
  const [storeModal, setStoreModal] = useState(false);
  const [storeEditing, setStoreEditing] = useState<MemoryStore | null>(null);
  const [storeForm, setStoreForm] = useState<StoreForm>({ name: '', description: '' });
  const [storeSaving, setStoreSaving] = useState(false);
  const [storeError, setStoreError] = useState('');
  const [deleteStore, setDeleteStore] = useState<MemoryStore | null>(null);
  const [deletingStore, setDeletingStore] = useState(false);
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryEditing, setEntryEditing] = useState<MemoryEntry | null>(null);
  const [entryText, setEntryText] = useState('');
  const [entrySaving, setEntrySaving] = useState(false);
  const [entryError, setEntryError] = useState('');
  const [deleteEntry, setDeleteEntry] = useState<MemoryEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState(false);
  const [query, setQuery] = useState('');

  const stores = boot?.memory_stores || [];
  const store = stores.find(s => s.id === selectedId) || stores[0] || null;

  useEffect(() => {
    if (boot && (!selectedId || !boot.memory_stores.some(s => s.id === selectedId)) && boot.memory_stores.length > 0) setSelectedId(boot.memory_stores[0].id);
  }, [boot, selectedId]);

  if (!boot) return null;

  const entries = store ? store.entries || [] : [];
  const filteredEntries = query.trim() ? entries.filter(e => e.content.toLowerCase().includes(query.trim().toLowerCase())) : entries;

  function openCreateStore() { setStoreEditing(null); setStoreForm({ name: '', description: '' }); setStoreError(''); setStoreModal(true); }
  function openEditStore(s: MemoryStore) { setStoreEditing(s); setStoreForm({ name: s.name, description: s.description || '' }); setStoreError(''); setStoreModal(true); }
  async function saveStore() {
    if (!storeForm.name.trim()) { setStoreError('请填写记忆库名称。'); return; }
    setStoreSaving(true); setStoreError('');
    try {
      const body = { name: storeForm.name.trim(), description: storeForm.description.trim() };
      if (storeEditing) await cloudApi('/memory_stores/' + storeEditing.id, { method: 'POST', body });
      else { const created = await cloudApi<MemoryStore>('/memory_stores', { method: 'POST', body }); setSelectedId(created.id); }
      await refreshBoot(); toast(storeEditing ? '记忆库已更新' : '记忆库已创建'); setStoreModal(false);
    } catch (e) { setStoreError(errorMessage(e)); }
    finally { setStoreSaving(false); }
  }
  async function removeStore() {
    if (!deleteStore) return; setDeletingStore(true);
    try { await cloudApi('/memory_stores/' + deleteStore.id, { method: 'DELETE' }); await refreshBoot(); toast('记忆库已删除'); setDeleteStore(null); setSelectedId(''); }
    catch (e) { toast(errorMessage(e), 'error'); }
    finally { setDeletingStore(false); }
  }
  function openNewEntry() { setEntryEditing(null); setEntryText(''); setEntryError(''); setEntryOpen(true); }
  function openEditEntry(e: MemoryEntry) { setEntryEditing(e); setEntryText(e.content); setEntryError(''); setEntryOpen(true); }
  async function saveEntry() {
    if (!store) return;
    if (!entryText.trim()) { setEntryError('请填写要记住的内容。'); return; }
    setEntrySaving(true); setEntryError('');
    try {
      if (entryEditing) await cloudApi('/memory_stores/' + store.id + '/entries/' + entryEditing.id, { method: 'POST', body: { content: entryText.trim() } });
      else await cloudApi('/memory_stores/' + store.id + '/entries', { method: 'POST', body: { content: entryText.trim() } });
      await refreshBoot(); toast(entryEditing ? '记忆已更新' : '已添加到记忆库'); setEntryOpen(false);
    } catch (e) { setEntryError(errorMessage(e)); }
    finally { setEntrySaving(false); }
  }
  async function removeEntry() {
    if (!store || !deleteEntry) return; setDeletingEntry(true);
    try { await cloudApi('/memory_stores/' + store.id + '/entries/' + deleteEntry.id, { method: 'DELETE' }); await refreshBoot(); toast('这条记忆已删除'); setDeleteEntry(null); }
    catch (e) { toast(errorMessage(e), 'error'); }
    finally { setDeletingEntry(false); }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="LONG-TERM CONTEXT" title="记忆" description="把长期偏好、项目约定和可靠事实保存下来。会话绑定记忆库后，这些内容会被带入智能体的上下文。"
        actions={<Button variant="primary" onClick={openCreateStore}><Plus size={16} /> 新建记忆库</Button>} />
      <div className="notice notice-info"><Brain size={16} /><span>一条记忆是一段自然语言文本。会话挂载记忆库后，其中的内容会在每次组织上下文时注入，不需要重新说明。</span></div>
      {stores.length === 0 ? <div className="card panel"><EmptyState icon={<Brain size={28} />} title="还没有记忆库" description="创建一个记忆库，把「沟通用简体中文」「回答前先验证」这样的偏好放进去。" action={<Button variant="primary" onClick={openCreateStore}><Plus size={16} /> 新建记忆库</Button>} /></div> : (
        <div className="memory-layout">
          <aside className="memory-side card" aria-label="记忆库列表">
            <div className="memory-side-head"><span>记忆库</span><Pill tone="slate">{stores.length}</Pill></div>
            <div className="memory-store-list">
              {stores.map(s => <button key={s.id} type="button" className={cx('memory-store-item', store?.id === s.id && 'active')} onClick={() => { setSelectedId(s.id); setQuery(''); }}>
                <span className="memory-store-icon"><Database size={17} /></span>
                <span className="memory-store-copy"><b>{s.name}</b><small>{s.entries_count} 条记忆 · {timeAgo(s.updated_at)}</small></span>
                <span className="memory-store-count">{s.entries_count}</span>
              </button>)}
            </div>
            <div className="memory-side-foot"><span>会话创建时可以选择挂载一个记忆库。</span></div>
          </aside>
          <section className="memory-detail card">
            {store ? <>
              <div className="memory-detail-head">
                <div><div className="memory-title-row"><h2>{store.name}</h2><Pill tone="green">已启用</Pill></div><p>{store.description || '没有填写说明。'}</p><div className="memory-meta"><code>{store.id}</code><span>·</span><span>最近更新 {timeAgo(store.updated_at)}</span></div></div>
                <div className="memory-head-actions"><Button variant="secondary" size="sm" onClick={() => openEditStore(store)}><Pencil size={14} /> 编辑</Button><Button variant="ghost" size="sm" onClick={() => setDeleteStore(store)}><Trash2 size={14} /> 删除</Button></div>
              </div>
              <div className="memory-entries-head"><div><h3>已保存的记忆</h3><span>{entries.length} 条</span></div><Button variant="primary" size="sm" onClick={openNewEntry}><Plus size={14} /> 添加记忆</Button></div>
              {entries.length > 4 ? <div className="search-box memory-search"><Search size={15} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索记忆内容…" aria-label="搜索记忆" /></div> : null}
              {filteredEntries.length === 0 ? <EmptyState icon={<Brain size={26} />} title={entries.length ? '没有匹配的记忆' : '这个记忆库还是空的'} description={entries.length ? '换一个关键词试试。' : '添加一条事实或偏好，让智能体在接下来的每次会话里都能记住它。'} action={!entries.length ? <Button variant="primary" size="sm" onClick={openNewEntry}><Plus size={14} /> 添加第一条记忆</Button> : null} /> : (
                <div className="memory-entry-list">
                  {filteredEntries.map((e, i) => <article className="memory-entry" key={e.id}><span className="memory-entry-num">{String(i + 1).padStart(2, '0')}</span><div className="memory-entry-copy"><p>{e.content}</p><small>{timeAgo(e.updated_at)} 更新</small></div><div className="memory-entry-actions"><button type="button" className="icon-btn" aria-label="编辑记忆" onClick={() => openEditEntry(e)}><Pencil size={14} /></button><button type="button" className="icon-btn danger" aria-label="删除记忆" onClick={() => setDeleteEntry(e)}><Trash2 size={14} /></button></div></article>)}
                </div>
              )}
            </> : null}
          </section>
        </div>
      )}

      <Modal open={storeModal} onClose={() => setStoreModal(false)} title={storeEditing ? '编辑记忆库' : '新建记忆库'} subtitle="用一句话说明这个记忆库保存的是哪一类长期信息。" footer={<><Button variant="ghost" onClick={() => setStoreModal(false)}>取消</Button><Button variant="primary" loading={storeSaving} onClick={() => void saveStore()}>{storeEditing ? '保存' : '创建记忆库'}</Button></>}>
        <div className="form-grid"><Field label="名称" required><input className="input" value={storeForm.name} onChange={e => setStoreForm(f => ({ ...f, name: e.target.value }))} placeholder="例如：项目约定" maxLength={200} autoFocus /></Field><Field label="说明"><textarea className="textarea" rows={3} value={storeForm.description} onChange={e => setStoreForm(f => ({ ...f, description: e.target.value }))} placeholder="这个记忆库用于…" /></Field>{storeError ? <div className="form-error"><AlertCircle size={15} /> {storeError}</div> : null}</div>
      </Modal>

      <Modal open={entryOpen} onClose={() => setEntryOpen(false)} title={entryEditing ? '编辑记忆' : '添加记忆'} subtitle={'保存到「' + (store?.name || '') + '」。写成可以独立理解的完整句子。'} footer={<><Button variant="ghost" onClick={() => setEntryOpen(false)}>取消</Button><Button variant="primary" loading={entrySaving} onClick={() => void saveEntry()}>{entryEditing ? '保存' : '添加记忆'}</Button></>}>
        <div className="form-grid"><Field label="记忆内容" required hint="例如：回答用户时优先使用简体中文；在给出结论之前先验证实际结果。"><textarea className="textarea" rows={5} value={entryText} onChange={e => setEntryText(e.target.value)} placeholder="请始终…" autoFocus /></Field>{entryError ? <div className="form-error"><AlertCircle size={15} /> {entryError}</div> : null}</div>
      </Modal>

      <ConfirmModal open={!!deleteStore} onClose={() => setDeleteStore(null)} onConfirm={() => void removeStore()} title="删除这个记忆库？" description={<span>将永久删除 <b>{deleteStore?.name}</b> 以及其中 {deleteStore?.entries_count} 条记忆。已挂载它的会话也会失去这些上下文。</span>} confirmLabel="删除记忆库" danger loading={deletingStore} />
      <ConfirmModal open={!!deleteEntry} onClose={() => setDeleteEntry(null)} onConfirm={() => void removeEntry()} title="删除这条记忆？" description="删除后，使用这个记忆库的智能体将不再看到这段内容。" confirmLabel="删除记忆" danger loading={deletingEntry} />
    </div>
  );
}
