import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertCircle, Bookmark, Clock3, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import type { PageResponse } from '../types';
import { Button, ConfirmModal, EmptyState, LoadingBlock, PageHeader, Pagination, useDebouncedValue, usePagedQuery } from '../components';
import { formatDateTime } from '../util';
import BookmarkNote from '../features/session/BookmarkNote';

type BookmarkItem = {
  id: string; session_id: string; session_title: string; session_status: string; session_archived: boolean;
  event_id: string; created_at: string; answer_created_at: string; answer_chars: number; excerpt: string;
  note: string; note_updated_at: string | null;
  matched_in?: ('title' | 'note' | 'answer')[];
};
type BookmarkSearchInfo = { query: string; scanned: number; limit: number; truncated: boolean };
type BookmarkPage = PageResponse<BookmarkItem> & { search?: BookmarkSearchInfo };
const MATCH_FIELDS: Record<'title' | 'note' | 'answer', string> = { title: '会话标题', note: '收藏备注', answer: '回答原文' };

export default function AnswerBookmarksPage() {
  const location = useLocation();
  const [notice, setNotice] = useState(() => String((location.state as any)?.notice || ''));
  const [removeTarget, setRemoveTarget] = useState<BookmarkItem | null>(null);
  const [removing, setRemoving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search.trim(), 240);
  const [noteOverrides, setNoteOverrides] = useState<Record<string, { note: string; note_updated_at: string | null }>>({});
  const noticeRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const paged = usePagedQuery<BookmarkItem, BookmarkPage>((page, size, signal) => {
    const params = new URLSearchParams({ page: String(page), page_size: String(size) });
    if (query) params.set('q', query);
    return consoleApi<BookmarkPage>('/answer-bookmarks?' + params.toString(), { signal });
  }, [query], 10);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  useEffect(() => { if (actionError) errorRef.current?.focus(); }, [actionError]);
  // A freshly fetched page is authoritative. Local overrides only bridge saving until a later reload.
  useEffect(() => { setNoteOverrides({}); }, [paged.response]);
  const updating = paged.loading && !!paged.response;
  const loadingInitial = paged.loading && !paged.response;
  const matched = paged.pagination?.total ?? paged.data.length;
  const appliedSearch = paged.response?.search;
  function changeSearch(value: string) { setSearch(value); paged.setPage(1); }
  function clearSearch() { setSearch(''); paged.setPage(1); searchRef.current?.focus(); }
  function requestRemove(item: BookmarkItem) { setNotice(''); setActionError(''); setRemoveTarget(item); }
  function closeRemove() { if (!removing) setRemoveTarget(null); }
  async function confirmRemove() {
    if (!removeTarget || removing) return;
    const target = removeTarget; setRemoving(true); setActionError('');
    try {
      await consoleApi('/sessions/' + encodeURIComponent(target.session_id) + '/answer-bookmarks/' + encodeURIComponent(target.event_id), { method: 'DELETE' });
      setRemoveTarget(null);
      setNotice('已取消收藏这条回答。原会话中的回答和对话记录没有改变。');
      paged.reload();
    } catch (e) { setRemoveTarget(null); setActionError('取消收藏未完成：' + errorMessage(e)); }
    finally { setRemoving(false); }
  }
  function refresh() { setNotice(''); setActionError(''); paged.reload(); }
  return (
    <div className="page saved-answers-page">
      <PageHeader eyebrow="SAVED ANSWERS" title="收藏回答" description="集中回看会话里值得保留的回答，也可以写下工作区共享的收藏备注。收藏与备注只引用原始回答，不改写会话历史，也不会触发模型调用或费用。" actions={<Button variant="outline" loading={updating} onClick={refresh}><RefreshCw size={15} aria-hidden="true" /> 刷新</Button>} />
      {notice ? <div ref={noticeRef} tabIndex={-1} className="notice saved-answers-notice" role="status"><Bookmark size={15} aria-hidden="true" /><span>{notice}</span></div> : null}
      {actionError ? <div ref={errorRef} tabIndex={-1} className="notice notice-error saved-answers-error" role="alert"><AlertCircle size={16} aria-hidden="true" /><span>{actionError}</span><Button variant="ghost" size="sm" onClick={paged.reload}>重试</Button></div> : null}
      <section className="card saved-answers-card" aria-labelledby="saved-answers-heading">
        <div className="saved-answers-head"><div><div className="eyebrow">WORKSPACE LIBRARY</div><h2 id="saved-answers-heading">已保存的回答</h2></div>{paged.response ? <span className="saved-answers-count" role="status">{updating ? (query ? '正在检索收藏…' : appliedSearch ? '正在恢复全部收藏…' : '正在更新…') : appliedSearch ? <>找到 <strong>{matched}</strong> 条匹配{appliedSearch.truncated ? ' · 仅检索最近 ' + appliedSearch.scanned + ' 条' : ''}</> : <>共 <strong>{matched}</strong> 条收藏</>}</span> : null}</div>
        <div className="saved-answers-search">
          <label className="saved-answers-search-label" htmlFor="saved-answer-search-field">搜索收藏回答</label>
          <div className="saved-answers-search-field">
            <Search size={16} aria-hidden="true" />
            <input ref={searchRef} id="saved-answer-search-field" type="search" value={search} maxLength={120} autoComplete="off" enterKeyHint="search" placeholder="搜索会话标题、收藏备注或回答原文…" aria-describedby="saved-answer-search-hint" onChange={e => changeSearch(e.target.value)} />
            {search ? <button type="button" className="saved-answers-search-clear" onClick={clearSearch} aria-label="清空收藏搜索" title="清空搜索"><X size={16} aria-hidden="true" /></button> : null}
          </div>
          <p id="saved-answer-search-hint" className="saved-answers-search-hint">按字面文字查找，不区分大小写、全半角和连续空白。只检索当前工作区的收藏，不调用模型，也不改写备注或原回答。</p>
        </div>
        {loadingInitial ? <LoadingBlock label="正在读取收藏的回答…" /> : (!paged.response && paged.error) ? <EmptyState icon={<AlertCircle size={26} />} title="无法读取收藏回答" description={paged.error} action={<Button onClick={paged.reload}>重试</Button>} /> : paged.error ? <div className="notice notice-error saved-answers-error" role="alert"><AlertCircle size={16} aria-hidden="true" /><span>{paged.error}</span><Button variant="ghost" size="sm" onClick={paged.reload}>重试</Button></div> : paged.response && paged.data.length === 0 ? (
          appliedSearch ? <EmptyState icon={<Search size={28} />} title="没有找到匹配的收藏回答" description={'没有收藏的会话标题、收藏备注或回答原文包含“' + appliedSearch.query + '”。' + (appliedSearch.truncated ? '本次只检索了最近 ' + appliedSearch.scanned + ' 条收藏，更早的收藏未参与匹配。' : '搜索按字面文字匹配；可以换个关键词，或清空搜索查看全部收藏。')} action={<Button variant="outline" onClick={clearSearch}>清空搜索</Button>} /> : <EmptyState icon={<Bookmark size={28} />} title="还没有收藏的回答" description="在会话的可读回答旁点击书签图标即可收藏。之后可以从这里重新打开这条回答，原始会话不会因此改变；图片、工具步骤和思考过程不会被收藏。" action={<Link to="/sessions" className="btn btn-primary btn-sm">前往会话</Link>} />
        ) : (
          <>{appliedSearch?.truncated ? <p className="saved-answers-search-scope" role="note">本次只检索了最近 {appliedSearch.limit} 条收藏，更早的收藏没有参与匹配；匹配数量仅代表已检索范围。</p> : null}
          <ol className={'saved-answer-list' + (updating ? ' is-updating' : '')} aria-label="收藏的回答列表" aria-busy={updating || undefined}>
            {paged.data.map(item => (
              <li key={item.id} className="saved-answer-item">
                <div className="saved-answer-main">
                  <div className="saved-answer-tags">{item.matched_in?.map(field => <span key={field} className="saved-answer-tag is-match">匹配{MATCH_FIELDS[field]}</span>)}<span className="saved-answer-tag">已收藏的回答</span>{item.session_archived ? <span className="saved-answer-tag is-muted">已归档</span> : null}<span className="saved-answer-answer-meta">回答 {item.answer_chars} 个字符</span></div>
                  <h3>{item.session_title || '未命名会话'}</h3>
                  <p className="saved-answer-excerpt">{item.excerpt || '这条回答没有可显示的文字摘要，请打开查看原文。'}</p>
                  <p className="saved-answer-times"><Clock3 size={12} aria-hidden="true" /><span>回答于 {formatDateTime(item.answer_created_at)}</span><span aria-hidden="true">·</span><span>收藏于 {formatDateTime(item.created_at)}</span></p>
                  <BookmarkNote key={item.id} bookmarkId={item.id} contextLabel={(item.session_title || '未命名会话') + '，收藏于 ' + formatDateTime(item.created_at)} note={noteOverrides[item.id]?.note ?? item.note ?? ''} onSaved={(note, noteUpdatedAt) => setNoteOverrides(prev => ({ ...prev, [item.id]: { note, note_updated_at: noteUpdatedAt } }))} />
                </div>
                <div className="saved-answer-actions">
                  <Link className="btn btn-primary btn-sm" to={'/bookmarks/' + encodeURIComponent(item.id)}>查看回答</Link>
                  <Link className="btn btn-secondary btn-sm" to={'/sessions/' + encodeURIComponent(item.session_id)}>原会话</Link>
                  <Button variant="ghost" size="sm" onClick={() => requestRemove(item)} aria-label={'取消收藏：' + (item.session_title || '未命名会话')}><Trash2 size={14} aria-hidden="true" /> 取消收藏</Button>
                </div>
              </li>
            ))}
          </ol></>
        )}
        {paged.response ? <Pagination pagination={paged.pagination} onPageChange={paged.setPage} onPageSizeChange={paged.setPageSize} label="收藏回答列表分页" pageSizeOptions={[10, 20, 50]} /> : null}
      </section>
      <ConfirmModal open={!!removeTarget} onClose={closeRemove} onConfirm={() => void confirmRemove()} title="取消收藏这条回答？" confirmLabel="取消收藏" loading={removing} description={<><p>这条回答会从收藏列表中移除，原会话中的提问、回答与文件都不会被修改或删除。</p><p className="saved-answer-confirm-quote">“{removeTarget?.session_title || '未命名会话'}” · {removeTarget?.answer_chars || 0} 个字符的回答。之后仍可在原会话中重新收藏。</p></>} />
    </div>
  );
}
