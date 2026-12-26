import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Brain, Database, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { MemoryEntry, MemoryStore, PageResponse } from '../types';
import { Button, ConfirmModal, EmptyState, Field, LoadingBlock, Modal, PageHeader, Pagination, Pill, cx, useDebouncedValue, usePagedQuery } from '../components';
import { timeAgo } from '../util';
import { useUnsavedChanges } from '../unsaved';

type StoreForm = { name: string; description: string };

export default function MemoryPage() {
  const { boot, refreshBoot, toast } = useApp();
  const [selectedId, setSelectedId] = useState('');
  const [storeModal, setStoreModal] = useState(false);
  const [storeEditing, setStoreEditing] = useState<MemoryStore | null>(null);
  const [storeForm, setStoreForm] = useState<StoreForm>({ name: '', description: '' });
  const [storeBaseline, setStoreBaseline] = useState(() => JSON.stringify({ name: '', description: '' }));
  const [storeSaving, setStoreSaving] = useState(false);
  const [storeError, setStoreError] = useState('');
  const [deleteStore, setDeleteStore] = useState<MemoryStore | null>(null);
  const [deletingStore, setDeletingStore] = useState(false);
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryEditing, setEntryEditing] = useState<MemoryEntry | null>(null);
  const [entryText, setEntryText] = useState('');
  const [entryBaseline, setEntryBaseline] = useState('');
  const [entrySaving, setEntrySaving] = useState(false);
  const [entryError, setEntryError] = useState('');
  const [deleteEntry, setDeleteEntry] = useState<MemoryEntry | null>(null);
  const [deletingEntry, setDeletingEntry] = useState(false);
  const [query, setQuery] = useState('');
  const entryQuery = useDebouncedValue(query.trim(), 240);
  const storeDirty = storeModal && JSON.stringify(storeForm) !== storeBaseline;
  const entryDirty = entryOpen && entryText !== entryBaseline;
  const releaseStore = useUnsavedChanges(storeDirty, { title: '放弃未保存的记忆库修改？', description: '记忆库的名称或说明还没有保存，离开后本次修改会丢失。', confirmLabel: '放弃修改并离开' });
  const releaseEntry = useUnsavedChanges(entryDirty, { title: '放弃未保存的记忆内容？', description: '这段记忆还没有保存，离开后输入的文字会丢失。', confirmLabel: '放弃内容并离开' });

  const storesPaged = usePagedQuery<MemoryStore>((page, size, signal) => consoleApi<PageResponse<MemoryStore>>('/memory-stores?page=' + page + '&page_size=' + size, { signal }), [], 8);
  const stores = storesPaged.data;
  const store = stores.find(s => s.id === selectedId) || stores[0] || null;
  const entriesPaged = usePagedQuery<MemoryEntry>((page, size, signal) => {
    if (!store) return Promise.resolve({ data: [], pagination: { page: 1, page_size: size, total: 0, total_pages: 1, has_previous: false, has_next: false } });
    const params = new URLSearchParams({ page: String(page), page_size: String(size) });
    if (entryQuery) params.set('q', entryQuery);
    return consoleApi<PageResponse<MemoryEntry>>('/memory-stores/' + encodeURIComponent(store.id) + '/entries?' + params.toString(), { signal });
  }, [store?.id, entryQuery], 8);

  useEffect(() => {
    if (stores.length > 0 && (!selectedId || !stores.some(s => s.id === selectedId))) { setSelectedId(stores[0].id); setQuery(''); entriesPaged.setPage(1); }
  }, [stores, selectedId]);

  if (!boot) return null;

  const entries = store ? entriesPaged.data : [];
  const storeCount = storesPaged.pagination?.total ?? stores.length;
  const entriesTotal = store ? (entriesPaged.pagination?.total ?? store.entries_count) : 0;
  const storesBusy = storesPaged.loading;
  const entriesBusy = entriesPaged.loading;

  function openCreateStore() { const next: StoreForm = { name: '', description: '' }; setStoreEditing(null); setStoreForm(next); setStoreBaseline(JSON.stringify(next)); setStoreError(''); setStoreModal(true); }
  function openEditStore(s: MemoryStore) { const next: StoreForm = { name: s.name, description: s.description || '' }; setStoreEditing(s); setStoreForm(next); setStoreBaseline(JSON.stringify(next)); setStoreError(''); setStoreModal(true); }
  async function saveStore() {
    if (!storeForm.name.trim()) { setStoreError('请填写记忆库名称。'); return; }
    setStoreSaving(true); setStoreError('');
    try {
      const body = { name: storeForm.name.trim(), description: storeForm.description.trim() };
      if (storeEditing) { await consoleApi('/memory_stores/' + storeEditing.id, { method: 'POST', body }); storesPaged.reload(); }
      else { const created = await consoleApi<MemoryStore>('/memory_stores', { method: 'POST', body }); setSelectedId(created.id); setQuery(''); storesPaged.setPage(1); storesPaged.reload(); }
      await refreshBoot(); toast(storeEditing ? '记忆库已更新' : '记忆库已创建'); releaseStore(); setStoreModal(false);
    } catch (e) { setStoreError(errorMessage(e)); }
    finally { setStoreSaving(false); }
  }
  async function removeStore() {
    if (!deleteStore) return; setDeletingStore(true);
    try { await consoleApi('/memory_stores/' + deleteStore.id, { method: 'DELETE' }); toast('记忆库已删除'); setDeleteStore(null); setSelectedId(''); storesPaged.reload(); await refreshBoot(); }
    catch (e) { toast(errorMessage(e), 'error'); }
    finally { setDeletingStore(false); }
  }
  function selectStore(id: string) { if (id === store?.id) return; setSelectedId(id); setQuery(''); entriesPaged.setPage(1); }
  function openNewEntry() { setEntryEditing(null); setEntryText(''); setEntryBaseline(''); setEntryError(''); setEntryOpen(true); }
  function openEditEntry(e: MemoryEntry) { setEntryEditing(e); setEntryText(e.content); setEntryBaseline(e.content); setEntryError(''); setEntryOpen(true); }
  async function saveEntry() {
    if (!store) return;
    if (!entryText.trim()) { setEntryError('请填写要记住的内容。'); return; }
    setEntrySaving(true); setEntryError('');
    try {
      if (entryEditing) await consoleApi('/memory_stores/' + store.id + '/entries/' + entryEditing.id, { method: 'POST', body: { content: entryText.trim() } });
      else await consoleApi('/memory_stores/' + store.id + '/entries', { method: 'POST', body: { content: entryText.trim() } });
      releaseEntry(); setEntryOpen(false); entriesPaged.reload(); storesPaged.reload(); await refreshBoot(); toast(entryEditing ? '记忆已更新' : '已添加到记忆库');
    } catch (e) { setEntryError(errorMessage(e)); }
    finally { setEntrySaving(false); }
  }
  async function removeEntry() {
    if (!store || !deleteEntry) return; setDeletingEntry(true);
    try { await consoleApi('/memory_stores/' + store.id + '/entries/' + deleteEntry.id, { method: 'DELETE' }); setDeleteEntry(null); entriesPaged.reload(); storesPaged.reload(); await refreshBoot(); toast('这条记忆已删除'); }
    catch (e) { toast(errorMessage(e), 'error'); }
    finally { setDeletingEntry(false); }
  }

  return (
    <div className="page">
      <PageHeader eyebrow="LONG-TERM CONTEXT" title="记忆" description="把长期偏好、项目约定和可靠事实保存下来。会话绑定记忆库后，这些内容会被带入智能体的上下文。"
        actions={<Button variant="primary" onClick={openCreateStore}><Plus size={16} /> 新建记忆库</Button>} />
      <div className="notice notice-info"><Brain size={16} /><span>一条记忆是一段自然语言文本。会话挂载记忆库后，其中的内容会在每次组织上下文时注入。你可以在对话中要求 Agent 记住、更新或忘记某条信息；Agent 写入的条目会标出来源会话，手动编辑后归为手动维护。</span></div>
      {storesPaged.error && storesPaged.response ? <div className="notice notice-error" role="alert"><AlertCircle size={16} /><span>{storesPaged.error}</span><Button variant="ghost" size="sm" onClick={storesPaged.reload}>重试</Button></div> : null}
      {storesPaged.loading && !storesPaged.response ? <div className="card panel"><LoadingBlock label="正在读取记忆库…" /></div> : !storesPaged.response && storesPaged.error ? <div className="card panel"><EmptyState icon={<AlertCircle size={26} />} title="记忆库没有加载出来" description={storesPaged.error} action={<Button onClick={storesPaged.reload}>重试</Button>} /></div> : stores.length === 0 ? <div className="card panel"><EmptyState icon={<Brain size={28} />} title={storeCount > 0 ? '这一页没有记忆库' : '还没有记忆库'} description={storeCount > 0 ? '回到第一页继续浏览。' : '创建一个记忆库，把「沟通用简体中文」「回答前先验证」这样的偏好放进去。'} action={storeCount > 0 ? <Button onClick={() => storesPaged.setPage(1)}>回到第一页</Button> : <Button variant="primary" onClick={openCreateStore}><Plus size={16} /> 新建记忆库</Button>} /></div> : (
        <div className="memory-layout">
          <aside className="memory-side card" aria-label="记忆库列表">
            <div className="memory-side-head"><span>记忆库</span><Pill tone="slate">{storeCount}</Pill>{storesBusy && storesPaged.response ? <span className="muted-text">更新中…</span> : null}</div>
            <div className={cx('memory-store-list', storesBusy && 'is-loading')}>
              {stores.map(s => <button key={s.id} type="button" className={cx('memory-store-item', store?.id === s.id && 'active')} aria-pressed={store?.id === s.id} onClick={() => selectStore(s.id)}>
                <span className="memory-store-icon"><Database size={17} /></span>
                <span className="memory-store-copy"><b>{s.name}</b><small>{s.entries_count} 条记忆 · {timeAgo(s.updated_at)}</small></span>
                <span className="memory-store-count">{s.entries_count}</span>
              </button>)}
            </div>
            <Pagination pagination={storesPaged.pagination} onPageChange={storesPaged.setPage} onPageSizeChange={storesPaged.setPageSize} pageSizeOptions={[8, 16, 32]} label="记忆库列表分页" />
            <div className="memory-side-foot"><span>会话创建时可以选择挂载一个记忆库。</span></div>
          </aside>
          <section className="memory-detail card">
            {store ? <>
              <div className="memory-detail-head">
                <div><div className="memory-title-row"><h2>{store.name}</h2><Pill tone="green">已启用</Pill></div><p>{store.description || '没有填写说明。'}</p><div className="memory-meta"><code>{store.id}</code><span>·</span><span>最近更新 {timeAgo(store.updated_at)}</span></div></div>
                <div className="memory-head-actions"><Button variant="secondary" size="sm" onClick={() => openEditStore(store)}><Pencil size={14} /> 编辑</Button><Button variant="ghost" size="sm" onClick={() => setDeleteStore(store)}><Trash2 size={14} /> 删除</Button></div>
              </div>
              <div className="memory-entries-head"><div><h3>已保存的记忆</h3><span>{entriesTotal} 条</span></div><Button variant="primary" size="sm" onClick={openNewEntry}><Plus size={14} /> 添加记忆</Button></div>
              {store.entries_count > 4 ? <div className="search-box memory-search"><Search size={15} /><input value={query} onChange={e => { setQuery(e.target.value); entriesPaged.setPage(1); }} placeholder="搜索记忆内容…" aria-label="搜索记忆" /></div> : null}
              {entriesPaged.error ? <div className="notice notice-error" role="alert"><AlertCircle size={16} /><span>{entriesPaged.error}</span><Button variant="ghost" size="sm" onClick={entriesPaged.reload}>重试</Button></div> : null}
              {entriesBusy && !entriesPaged.response ? <LoadingBlock label="正在读取记忆…" /> : entries.length === 0 ? <EmptyState icon={<Brain size={26} />} title={store.entries_count > 0 ? '没有匹配的记忆' : '这个记忆库还是空的'} description={store.entries_count > 0 ? (query.trim() ? '换一个关键词试试。' : '当前页没有记忆，请回到第一页。') : '添加一条事实或偏好，让智能体在接下来的每次会话里都能记住它。'} action={!store.entries_count ? <Button variant="primary" size="sm" onClick={openNewEntry}><Plus size={14} /> 添加第一条记忆</Button> : (!query.trim() && entriesPaged.page > 1 ? <Button size="sm" onClick={() => entriesPaged.setPage(1)}>回到第一页</Button> : undefined)} /> : (
                <div className={cx('memory-entry-list', entriesBusy && 'is-loading')}>
                  {entries.map((e, i) => <article className="memory-entry" key={e.id}><span className="memory-entry-num">{String((entriesPaged.page - 1) * entriesPaged.pageSize + i + 1).padStart(2, '0')}</span><div className="memory-entry-copy"><p>{e.content}</p><div className="memory-entry-meta"><small>{timeAgo(e.updated_at)} 更新</small>{e.source === 'agent' ? <span className="memory-entry-source"><Pill tone="green">Agent 记录</Pill>{e.source_session_id ? <Link to={'/sessions/' + e.source_session_id}>查看来源会话</Link> : null}</span> : <span className="memory-entry-source">手动维护</span>}</div></div><div className="memory-entry-actions"><button type="button" className="icon-btn" aria-label="编辑记忆" onClick={() => openEditEntry(e)}><Pencil size={14} /></button><button type="button" className="icon-btn danger" aria-label="删除记忆" onClick={() => setDeleteEntry(e)}><Trash2 size={14} /></button></div></article>)}
                </div>
              )}
              <Pagination pagination={entriesPaged.pagination} onPageChange={entriesPaged.setPage} onPageSizeChange={entriesPaged.setPageSize} pageSizeOptions={[8, 16, 32]} label="记忆条目列表分页" />
            </> : null}
          </section>
        </div>
      )}

      <Modal open={storeModal} onClose={() => setStoreModal(false)} closeGuard={storeDirty ? { title: '放弃未保存的记忆库修改？', description: '记忆库的名称或说明还没有保存。关闭后本次修改会丢失，已有记忆不受影响。', confirmLabel: '放弃修改并关闭' } : undefined} title={storeEditing ? '编辑记忆库' : '新建记忆库'} subtitle="用一句话说明这个记忆库保存的是哪一类长期信息。" footer={requestClose => <><Button variant="ghost" onClick={requestClose}>取消</Button><Button variant="primary" loading={storeSaving} onClick={() => void saveStore()}>{storeEditing ? '保存' : '创建记忆库'}</Button></>}>
        <div className="form-grid"><Field label="名称" required><input className="input" value={storeForm.name} onChange={e => setStoreForm(f => ({ ...f, name: e.target.value }))} placeholder="例如：项目约定" maxLength={200} autoFocus /></Field><Field label="说明"><textarea className="textarea" rows={3} value={storeForm.description} onChange={e => setStoreForm(f => ({ ...f, description: e.target.value }))} placeholder="这个记忆库用于…" /></Field>{storeError ? <div className="form-error"><AlertCircle size={15} /> {storeError}</div> : null}</div>
      </Modal>

      <Modal open={entryOpen} onClose={() => setEntryOpen(false)} closeGuard={entryDirty ? { title: '放弃未保存的记忆内容？', description: '这段记忆还没有保存。关闭后输入的文字会丢失，已有记忆不受影响。', confirmLabel: '放弃内容并关闭' } : undefined} title={entryEditing ? '编辑记忆' : '添加记忆'} subtitle={'保存到「' + (store?.name || '') + '」。写成可以独立理解的完整句子。'} footer={requestClose => <><Button variant="ghost" onClick={requestClose}>取消</Button><Button variant="primary" loading={entrySaving} onClick={() => void saveEntry()}>{entryEditing ? '保存' : '添加记忆'}</Button></>}>
        <div className="form-grid"><Field label="记忆内容" required hint="例如：回答用户时优先使用简体中文；在给出结论之前先验证实际结果。"><textarea className="textarea" rows={5} value={entryText} onChange={e => setEntryText(e.target.value)} placeholder="请始终…" autoFocus /></Field>{entryError ? <div className="form-error"><AlertCircle size={15} /> {entryError}</div> : null}</div>
      </Modal>

      <ConfirmModal open={!!deleteStore} onClose={() => setDeleteStore(null)} onConfirm={() => void removeStore()} title="删除这个记忆库？" description={<span>将永久删除 <b>{deleteStore?.name}</b> 以及其中 {deleteStore?.entries_count} 条记忆。已挂载它的会话也会失去这些上下文。</span>} confirmLabel="删除记忆库" danger loading={deletingStore} />
      <ConfirmModal open={!!deleteEntry} onClose={() => setDeleteEntry(null)} onConfirm={() => void removeEntry()} title="删除这条记忆？" description="删除后，使用这个记忆库的智能体将不再看到这段内容。" confirmLabel="删除记忆" danger loading={deletingEntry} />
    </div>
  );
}
