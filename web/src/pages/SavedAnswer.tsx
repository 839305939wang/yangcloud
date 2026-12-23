import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Bookmark, CalendarClock, Clock3, ExternalLink } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import { Button, ConfirmModal, LoadingBlock, PageHeader } from '../components';
import MarkdownBody from '../features/session/MarkdownBody';
import { formatDateTime } from '../util';
import BookmarkNote from '../features/session/BookmarkNote';
import { answerJumpHref } from '../features/session/answerJump';

type BookmarkDetail = {
  id: string; session_id: string; session_title: string; session_status: string; session_archived: boolean;
  event_id: string; created_at: string; answer_created_at: string; answer_chars: number; excerpt: string; answer_text: string;
  note: string; note_updated_at: string | null;
};

export default function SavedAnswerPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<BookmarkDetail | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');
  useEffect(() => {
    const ctrl = new AbortController(); let alive = true;
    setLoading(true); setLoadError(''); setData(null); setRemoveError('');
    consoleApi<BookmarkDetail>('/answer-bookmarks/' + encodeURIComponent(id), { signal: ctrl.signal })
      .then(row => { if (alive) setData(row); })
      .catch(e => { if (alive && !ctrl.signal.aborted) setLoadError(errorMessage(e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; ctrl.abort(); };
  }, [id]);
  async function confirmRemove() {
    if (!data || removing) return;
    setRemoving(true); setRemoveError('');
    try {
      await consoleApi('/sessions/' + encodeURIComponent(data.session_id) + '/answer-bookmarks/' + encodeURIComponent(data.event_id), { method: 'DELETE' });
      setRemoveOpen(false);
      navigate('/bookmarks', { replace: true, state: { notice: '已取消收藏这条回答；原会话内容没有改变。' } });
    } catch (e) { setRemoveError('取消收藏未完成：' + errorMessage(e)); setRemoveOpen(false); }
    finally { setRemoving(false); }
  }
  return (
    <div className="page saved-answer-page">
      <Link to="/bookmarks" className="saved-answer-back"><ArrowLeft size={15} aria-hidden="true" /> 返回收藏回答</Link>
      <PageHeader eyebrow="SAVED ANSWER" title="收藏的回答" description="这里显示收藏的原回答正文，以及只属于工作区收藏的备注。备注可随时修改，不会改写回答；原会话若有删除或重命名，仍以工作区当前会话状态为准。" />
      {removeError ? <div className="notice notice-error saved-answers-error" role="alert"><AlertCircle size={16} aria-hidden="true" /><span>{removeError}</span></div> : null}
      {loading ? <div className="card saved-answer-card"><LoadingBlock label="正在打开收藏的回答…" /></div> : loadError || !data ? (
        <div className="card saved-answer-missing"><div className="notice notice-error" role="alert"><AlertCircle size={16} aria-hidden="true" /><span>{loadError || '这条收藏的回答不存在，或所属会话已删除。'}</span><Link to="/bookmarks">返回收藏回答</Link></div></div>
      ) : (
        <article className="card saved-answer-card" aria-labelledby="saved-answer-title">
          <div className="saved-answer-card-head">
            <div className="saved-answer-source">
              <span className="eyebrow">ORIGINAL ANSWER</span>
              <h2 id="saved-answer-title">{data.session_title || '未命名会话'}</h2>
            </div>
            <div className="saved-answer-facts">
              <span><Bookmark size={13} aria-hidden="true" /> 收藏于 {formatDateTime(data.created_at)}</span>
              <span><Clock3 size={13} aria-hidden="true" /> 回答于 {formatDateTime(data.answer_created_at)}</span>
              <span><CalendarClock size={13} aria-hidden="true" /> {data.answer_chars} 个字符 · {data.session_archived ? '原会话已归档' : data.session_status === 'terminated' ? '原会话已终止' : '只读原文'}</span>
            </div>
          </div>
          <BookmarkNote bookmarkId={data.id} contextLabel={(data.session_title || '未命名会话') + '，收藏于 ' + formatDateTime(data.created_at)} note={data.note ?? ''} onSaved={(note, noteUpdatedAt) => setData(prev => prev ? { ...prev, note, note_updated_at: noteUpdatedAt } : prev)} />
          <div className="saved-answer-body markdown-body"><MarkdownBody>{data.answer_text}</MarkdownBody></div>
          <div className="saved-answer-card-foot">
            <p>收藏不会改动原会话，取消收藏也不会删除其中的回答。</p>
            <div className="saved-answer-actions">
              <Link className="btn btn-primary btn-sm" to={answerJumpHref(data.session_id, data.event_id)} title="打开原会话并定位到这条收藏的回答；不会发送消息或改变会话记录。"><ExternalLink size={14} aria-hidden="true" /> 回到原回答</Link>
              <Button variant="outline" size="sm" onClick={() => setRemoveOpen(true)}>取消收藏</Button>
            </div>
          </div>
        </article>
      )}
      <ConfirmModal open={removeOpen} onClose={() => { if (!removing) setRemoveOpen(false); }} onConfirm={() => void confirmRemove()} title="取消收藏这条回答？" confirmLabel="取消收藏" loading={removing} description={<><p>这条回答会从收藏列表中移除，原会话中的提问、回答与文件都不会被修改或删除。</p><p className="saved-answer-confirm-quote">收藏只是书签；之后仍可在原会话中重新收藏。</p></>} />
    </div>
  );
}
