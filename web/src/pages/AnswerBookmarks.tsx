import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Bookmark, Clock3, Download, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import type { PageResponse } from '../types';
import { Button, ConfirmModal, EmptyState, LoadingBlock, PageHeader, Pagination, useDebouncedValue, usePagedQuery } from '../components';
import { formatDateTime } from '../util';
import BookmarkNote from '../features/session/BookmarkNote';
import { renderSavedAnswersArchive, savedAnswersArchiveFilename, SAVED_ANSWERS_ARCHIVE_MAX, SAVED_ANSWERS_ARCHIVE_PAGE_SIZE } from '../features/session/savedAnswersArchive';
import { bookmarkBrowseDetailHref, BOOKMARK_BROWSE_PAGE_SIZES, bookmarkBrowseSearch, parseBookmarkBrowse } from '../features/session/bookmarkBrowse';

type BookmarkItem = {
  id: string; session_id: string; session_title: string; session_status: string; session_archived: boolean;
  event_id: string; created_at: string; answer_created_at: string; answer_chars: number; excerpt: string;
  note: string; note_updated_at: string | null;
  matched_in?: ('title' | 'note' | 'answer')[];
};
type BookmarkSearchInfo = { query: string; scanned: number; limit: number; truncated: boolean };
type BookmarkPage = PageResponse<BookmarkItem> & { search?: BookmarkSearchInfo };
type BookmarkDetail = BookmarkItem & { answer_text: string };
const MATCH_FIELDS: Record<'title' | 'note' | 'answer', string> = { title: '会话标题', note: '收藏备注', answer: '回答原文' };

export default function AnswerBookmarksPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const initialBrowse = useRef(parseBookmarkBrowse(location.search)).current;
  const [notice, setNotice] = useState(() => String((location.state as any)?.notice || ''));
  const [removeTarget, setRemoveTarget] = useState<BookmarkItem | null>(null);
  const [removing, setRemoving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const noticeFromExportRef = useRef(false);
  const [actionError, setActionError] = useState('');
  const [search, setSearch] = useState(initialBrowse.q);
  const query = useDebouncedValue(search.trim(), 240);
  const searchSettling = search.trim() !== query;
  const [noteOverrides, setNoteOverrides] = useState<Record<string, { note: string; note_updated_at: string | null }>>({});
  const noticeRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const paged = usePagedQuery<BookmarkItem, BookmarkPage>((page, size, signal) => {
    const params = new URLSearchParams({ page: String(page), page_size: String(size) });
    if (query) params.set('q', query);
    return consoleApi<BookmarkPage>('/answer-bookmarks?' + params.toString(), { signal });
  }, [query], initialBrowse.pageSize, initialBrowse.page);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  useEffect(() => { if (actionError) errorRef.current?.focus(); }, [actionError]);
  // A success message describes the scope that was just exported. Do not let it go stale after paging.
  useEffect(() => {
    if (noticeFromExportRef.current) { noticeFromExportRef.current = false; setNotice(''); }
  }, [query, paged.page, paged.pageSize]);
  // A freshly fetched page is authoritative. Local overrides only bridge saving until a later reload.
  useEffect(() => { setNoteOverrides({}); }, [paged.response]);
  // URL is also an input: in-app links or history can navigate to another view of this same page.
  const syncedSearchRef = useRef(location.search);
  useEffect(() => {
    if (location.pathname !== '/bookmarks') return;
    if (location.search !== syncedSearchRef.current) {
      // Adopt an external navigation (for example the sidebar link to /bookmarks) instead of writing our old state back.
      const incoming = parseBookmarkBrowse(location.search);
      const canonical = bookmarkBrowseSearch(incoming);
      syncedSearchRef.current = canonical;
      setSearch(incoming.q);
      if (incoming.page !== paged.page) paged.setPage(incoming.page);
      if (incoming.pageSize !== paged.pageSize) paged.setPageSize(incoming.pageSize);
      if (location.search !== canonical) navigate('/bookmarks' + canonical, { replace: true });
      return;
    }
    // Wait for the debounced query after adopting a URL, then keep UI state and URL aligned without adding history entries.
    if (searchSettling) return;
    const next = bookmarkBrowseSearch({ q: query, page: paged.page, pageSize: paged.pageSize });
    if (location.search !== next) { syncedSearchRef.current = next; navigate('/bookmarks' + next, { replace: true }); }
  }, [searchSettling, query, paged.page, paged.pageSize, location.pathname, location.search, navigate]);
  const updating = paged.loading && !!paged.response;
  const loadingInitial = paged.loading && !paged.response;
  const matched = paged.pagination?.total ?? paged.data.length;
  const appliedSearch = paged.response?.search;
  const browse = { q: query, page: paged.page, pageSize: paged.pageSize };
  function clearExportNotice() { if (noticeFromExportRef.current) { noticeFromExportRef.current = false; setNotice(''); } }
  function changeSearch(value: string) { clearExportNotice(); setSearch(value); paged.setPage(1); }
  function clearSearch() { clearExportNotice(); setSearch(''); paged.setPage(1); searchRef.current?.focus(); }
  function requestRemove(item: BookmarkItem) { noticeFromExportRef.current = false; setNotice(''); setActionError(''); setRemoveTarget(item); }
  function closeRemove() { if (!removing) setRemoveTarget(null); }
  async function confirmRemove() {
    if (!removeTarget || removing) return;
    const target = removeTarget; setRemoving(true); setActionError('');
    try {
      await consoleApi('/sessions/' + encodeURIComponent(target.session_id) + '/answer-bookmarks/' + encodeURIComponent(target.event_id), { method: 'DELETE' });
      setRemoveTarget(null);
      noticeFromExportRef.current = false; setNotice('已取消收藏这条回答。原会话中的回答和对话记录没有改变。');
      paged.reload();
    } catch (e) { setRemoveTarget(null); setActionError('取消收藏未完成：' + errorMessage(e)); }
    finally { setRemoving(false); }
  }
  function refresh() { noticeFromExportRef.current = false; setNotice(''); setActionError(''); paged.reload(); }
  async function exportCurrent() {
    if (exporting || updating || searchSettling || !paged.response || paged.data.length === 0) return;
    const activeQuery = paged.response.search?.query || '';
    const activeSearch = paged.response.search;
    setExporting(true); noticeFromExportRef.current = false; setNotice(''); setActionError('');
    try {
      const matched: BookmarkItem[] = [];
      let total = 0;
      for (let page = 1; matched.length < SAVED_ANSWERS_ARCHIVE_MAX; page++) {
        const params = new URLSearchParams({ page: String(page), page_size: String(SAVED_ANSWERS_ARCHIVE_PAGE_SIZE) });
        if (activeQuery) params.set('q', activeQuery);
        const result = await consoleApi<BookmarkPage>('/answer-bookmarks?' + params.toString());
        total = result.pagination.total;
        matched.push(...result.data);
        if (result.data.length === 0 || matched.length >= total) break;
      }
      const selected = matched.slice(0, SAVED_ANSWERS_ARCHIVE_MAX);
      const entries = [];
      for (const item of selected) {
        const detail = await consoleApi<BookmarkDetail>('/answer-bookmarks/' + encodeURIComponent(item.id));
        entries.push({ bookmarkId: detail.id, sessionId: detail.session_id, eventId: detail.event_id, sessionTitle: detail.session_title, createdAt: detail.created_at, answerCreatedAt: detail.answer_created_at, note: detail.note, answerText: detail.answer_text });
      }
      const exportedAt = new Date().toISOString();
      const filename = savedAnswersArchiveFilename(exportedAt);
      const content = renderSavedAnswersArchive(entries, { exportedAt, query: activeQuery, totalMatching: total, truncated: total > entries.length, searchScanned: activeSearch?.scanned, searchLimit: activeSearch?.limit, origin: window.location.origin });
      const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.style.display = 'none'; document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      noticeFromExportRef.current = true;
      setNotice('已生成 Markdown 收藏归档，交给浏览器保存：' + filename + '。包含 ' + entries.length + ' 条' + (total > entries.length ? '，符合条件的另外 ' + (total - entries.length) + ' 条未导出。' : '。') + '只读取了当前收藏，没有修改回答、备注或收藏。');
    } catch (e) { setActionError('导出收藏未完成：' + errorMessage(e) + ' 收藏与原回答没有改变，可以重试。'); }
    finally { setExporting(false); }
  }
  return (
    <div className="page saved-answers-page">
      <PageHeader eyebrow="SAVED ANSWERS" title="收藏回答" description="集中回看会话里值得保留的回答，也可以写下工作区共享的收藏备注。收藏与备注只引用原始回答，不改写会话历史，也不会触发模型调用或费用。" actions={<><Button className="saved-answers-export" variant="outline" onClick={() => void exportCurrent()} loading={exporting} disabled={updating || searchSettling || !paged.response || paged.data.length === 0} title={'把当前筛选下的收藏回答导出为一个 Markdown 文件（按收藏时间从新到旧，最多 ' + SAVED_ANSWERS_ARCHIVE_MAX + ' 条）；只读取，不修改任何收藏。'} aria-label={'导出当前结果为 Markdown 文件，最多前 ' + SAVED_ANSWERS_ARCHIVE_MAX + ' 条收藏'}><Download size={15} aria-hidden="true" /> {exporting ? '正在整理收藏…' : '导出当前结果'}</Button><Button variant="outline" loading={updating} onClick={refresh}><RefreshCw size={15} aria-hidden="true" /> 刷新</Button></>} />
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
          <p id="saved-answer-search-hint" className="saved-answers-search-hint">按字面文字查找，不区分大小写、全半角和连续空白。只检索当前工作区的收藏，不调用模型，也不改写备注或原回答。“导出当前结果”只读取当前筛选并生成一个 Markdown 文件，按收藏时间从新到旧，最多包含前 100 条。</p>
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
                  <Link className="btn btn-primary btn-sm" to={bookmarkBrowseDetailHref(browse, item.id)}>查看回答</Link>
                  <Link className="btn btn-secondary btn-sm" to={'/sessions/' + encodeURIComponent(item.session_id)}>原会话</Link>
                  <Button variant="ghost" size="sm" onClick={() => requestRemove(item)} aria-label={'取消收藏：' + (item.session_title || '未命名会话')}><Trash2 size={14} aria-hidden="true" /> 取消收藏</Button>
                </div>
              </li>
            ))}
          </ol></>
        )}
        {paged.response ? <Pagination pagination={paged.pagination} onPageChange={paged.setPage} onPageSizeChange={paged.setPageSize} label="收藏回答列表分页" pageSizeOptions={[...BOOKMARK_BROWSE_PAGE_SIZES]} /> : null}
      </section>
      <ConfirmModal open={!!removeTarget} onClose={closeRemove} onConfirm={() => void confirmRemove()} title="取消收藏这条回答？" confirmLabel="取消收藏" loading={removing} description={<><p>这条回答会从收藏列表中移除，原会话中的提问、回答与文件都不会被修改或删除。</p><p className="saved-answer-confirm-quote">“{removeTarget?.session_title || '未命名会话'}” · {removeTarget?.answer_chars || 0} 个字符的回答。之后仍可在原会话中重新收藏。</p></>} />
    </div>
  );
}
