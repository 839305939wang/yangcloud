import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertCircle, Bookmark, Clock3, RefreshCw, Trash2 } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import type { PageResponse } from '../types';
import { Button, ConfirmModal, EmptyState, LoadingBlock, PageHeader, Pagination, usePagedQuery } from '../components';
import { formatDateTime } from '../util';
import BookmarkNote from '../features/session/BookmarkNote';

type BookmarkItem = {
  id: string; session_id: string; session_title: string; session_status: string; session_archived: boolean;
  event_id: string; created_at: string; answer_created_at: string; answer_chars: number; excerpt: string;
  note: string; note_updated_at: string | null;
};

export default function AnswerBookmarksPage() {
  const location = useLocation();
  const [notice, setNotice] = useState(() => String((location.state as any)?.notice || ''));
  const [removeTarget, setRemoveTarget] = useState<BookmarkItem | null>(null);
  const [removing, setRemoving] = useState(false);
  const [actionError, setActionError] = useState('');
  const [noteOverrides, setNoteOverrides] = useState<Record<string, { note: string; note_updated_at: string | null }>>({});
  const noticeRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const paged = usePagedQuery<BookmarkItem, PageResponse<BookmarkItem>>((page, size, signal) =>
    consoleApi<PageResponse<BookmarkItem>>('/answer-bookmarks?page=' + page + '&page_size=' + size, { signal }), [], 10);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  useEffect(() => { if (actionError) errorRef.current?.focus(); }, [actionError]);
  // A freshly fetched page is authoritative. Local overrides only bridge saving until a later reload.
  useEffect(() => { setNoteOverrides({}); }, [paged.response]);
  const updating = paged.loading && !!paged.response;
  const loadingInitial = paged.loading && !paged.response;
  const matched = paged.pagination?.total ?? paged.data.length;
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
        <div className="saved-answers-head"><div><div className="eyebrow">WORKSPACE LIBRARY</div><h2 id="saved-answers-heading">已保存的回答</h2></div>{paged.response ? <span className="saved-answers-count" role="status">{updating ? '正在更新…' : <>共 <strong>{matched}</strong> 条收藏</>}</span> : null}</div>
        {loadingInitial ? <LoadingBlock label="正在读取收藏的回答…" /> : (!paged.response && paged.error) ? <EmptyState icon={<AlertCircle size={26} />} title="无法读取收藏回答" description={paged.error} action={<Button onClick={paged.reload}>重试</Button>} /> : paged.error ? <div className="notice notice-error saved-answers-error" role="alert"><AlertCircle size={16} aria-hidden="true" /><span>{paged.error}</span><Button variant="ghost" size="sm" onClick={paged.reload}>重试</Button></div> : paged.response && paged.data.length === 0 ? (
          <EmptyState icon={<Bookmark size={28} />} title="还没有收藏的回答" description="在会话的可读回答旁点击书签图标即可收藏。之后可以从这里重新打开这条回答，原始会话不会因此改变；图片、工具步骤和思考过程不会被收藏。" action={<Link to="/sessions" className="btn btn-primary btn-sm">前往会话</Link>} />
        ) : (
          <ol className="saved-answer-list" aria-label="收藏的回答列表">
            {paged.data.map(item => (
              <li key={item.id} className="saved-answer-item">
                <div className="saved-answer-main">
                  <div className="saved-answer-tags"><span className="saved-answer-tag">已收藏的回答</span>{item.session_archived ? <span className="saved-answer-tag is-muted">已归档</span> : null}<span className="saved-answer-answer-meta">回答 {item.answer_chars} 个字符</span></div>
                  <h3>{item.session_title || '未命名会话'}</h3>
                  <p className="saved-answer-excerpt">{item.excerpt || '这条回答没有可显示的文字摘要，请打开查看原文。'}</p>
                  <p className="saved-answer-times"><Clock3 size={12} aria-hidden="true" /><span>回答于 {formatDateTime(item.answer_created_at)}</span><span aria-hidden="true">·</span><span>收藏于 {formatDateTime(item.created_at)}</span></p>
                  <BookmarkNote key={item.id} bookmarkId={item.id} note={noteOverrides[item.id]?.note ?? item.note ?? ''} onSaved={(note, noteUpdatedAt) => setNoteOverrides(prev => ({ ...prev, [item.id]: { note, note_updated_at: noteUpdatedAt } }))} />
                </div>
                <div className="saved-answer-actions">
                  <Link className="btn btn-primary btn-sm" to={'/bookmarks/' + encodeURIComponent(item.id)}>查看回答</Link>
                  <Link className="btn btn-secondary btn-sm" to={'/sessions/' + encodeURIComponent(item.session_id)}>原会话</Link>
                  <Button variant="ghost" size="sm" onClick={() => requestRemove(item)} aria-label={'取消收藏：' + (item.session_title || '未命名会话')}><Trash2 size={14} aria-hidden="true" /> 取消收藏</Button>
                </div>
              </li>
            ))}
          </ol>
        )}
        {paged.response ? <Pagination pagination={paged.pagination} onPageChange={paged.setPage} onPageSizeChange={paged.setPageSize} label="收藏回答列表分页" pageSizeOptions={[10, 20, 50]} /> : null}
      </section>
      <ConfirmModal open={!!removeTarget} onClose={closeRemove} onConfirm={() => void confirmRemove()} title="取消收藏这条回答？" confirmLabel="取消收藏" loading={removing} description={<><p>这条回答会从收藏列表中移除，原会话中的提问、回答与文件都不会被修改或删除。</p><p className="saved-answer-confirm-quote">“{removeTarget?.session_title || '未命名会话'}” · {removeTarget?.answer_chars || 0} 个字符的回答。之后仍可在原会话中重新收藏。</p></>} />
    </div>
  );
}
