import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clock3, ExternalLink, ImageOff, Images, Info, Link2, LockKeyhole, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import type { PageResponse } from '../types';
import { Button, ConfirmModal, EmptyState, LoadingBlock, PageHeader, Pagination, Pill, Select, Spinner, useDebouncedValue, usePagedQuery } from '../components';
import { timeAgo, formatDateTime } from '../util';

type AttachmentReference = { session_id: string; title: string; state: 'active' | 'archived' | 'deleted' };
type AttachmentItem = {
  id: string; filename: string; mime_type: string; size_bytes: number; width: number; height: number; sha256: string; created_at: string;
  content_url: string; state: 'referenced' | 'unreferenced'; reference_count: number; references: AttachmentReference[]; references_truncated: boolean;
};
type AttachmentSummary = { total: number; referenced: number; unreferenced: number; total_bytes: number };
type AttachmentStateFilter = 'all' | 'referenced' | 'unreferenced';
type AttachmentLibraryResponse = PageResponse<AttachmentItem> & { state: AttachmentStateFilter; q: string; summary: AttachmentSummary };

const STATE_OPTIONS: Array<{ value: AttachmentStateFilter; label: string; description: string }> = [
  { value: 'all', label: '全部图片', description: '显示使用中与可清理的所有原始图片。' },
  { value: 'referenced', label: '使用中', description: '仍被会话记录引用，原始图片受保护。' },
  { value: 'unreferenced', label: '可清理', description: '当前没有会话记录引用，可以删除。' },
];

function fileSize(n: number): string {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}

function imageFormat(mime: string): string {
  if (mime === 'image/jpeg') return 'JPEG';
  if (mime === 'image/png') return 'PNG';
  if (mime === 'image/webp') return 'WebP';
  if (mime === 'image/gif') return 'GIF';
  return mime.replace(/^image\//, '').toUpperCase() || '图片';
}

function refStateLabel(state: AttachmentReference['state']): string {
  if (state === 'archived') return '已归档';
  if (state === 'deleted') return '已删除';
  return '';
}

function AttachmentThumbnail({ item }: { item: AttachmentItem }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className="attachment-thumb-fallback" role="img" aria-label="这张原图暂时无法预览"><ImageOff size={28} aria-hidden="true" /><span>原图暂时无法预览</span></div>;
  return <img src={item.content_url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

export default function AttachmentsPage() {
  const [stateFilter, setStateFilter] = useState<AttachmentStateFilter>('all');
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim(), 260);
  const paged = usePagedQuery<AttachmentItem, AttachmentLibraryResponse>((page, size, signal) => {
    const params = 'state=' + encodeURIComponent(stateFilter) + '&page=' + page + '&page_size=' + size + (debouncedQuery ? '&q=' + encodeURIComponent(debouncedQuery) : '');
    return consoleApi<AttachmentLibraryResponse>('/attachments?' + params, { signal });
  }, [stateFilter, debouncedQuery], 12);
  const [deleteTarget, setDeleteTarget] = useState<AttachmentItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteNotice, setDeleteNotice] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const noticeRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (deleteNotice) noticeRef.current?.focus(); }, [deleteNotice]);
  useEffect(() => { if (deleteError) errorRef.current?.focus(); }, [deleteError]);

  const summary = paged.response?.summary;
  const loadingInitial = paged.loading && !paged.response;
  const updating = paged.loading && !!paged.response;
  const matched = paged.pagination?.total ?? paged.data.length;
  const hasFilters = stateFilter !== 'all' || query.trim().length > 0;

  function chooseState(value: string): void {
    setStateFilter(value as AttachmentStateFilter); paged.setPage(1);
  }
  function chooseQuery(value: string): void { setQuery(value); paged.setPage(1); }
  function clearQuery(): void { setQuery(''); paged.setPage(1); }
  function clearFilters(): void { setStateFilter('all'); setQuery(''); paged.setPage(1); }
  function refreshLibrary(): void { setDeleteNotice(''); setDeleteError(''); paged.reload(); }
  function requestDelete(item: AttachmentItem): void {
    if (item.state !== 'unreferenced' || deleting) return;
    setDeleteNotice(''); setDeleteError(''); setDeleteTarget(item);
  }
  function closeDelete(): void { if (!deleting) setDeleteTarget(null); }

  async function confirmDelete(): Promise<void> {
    if (!deleteTarget || deleting) return;
    const target = deleteTarget;
    setDeleting(true); setDeleteError('');
    try {
      await consoleApi('/attachments/' + encodeURIComponent(target.id), { method: 'DELETE' });
      setDeleteTarget(null);
      setDeleteNotice('已删除「' + target.filename + '」的原始图片。会话工作区中已复制的文件不受影响。');
      paged.reload();
    } catch (e) {
      setDeleteTarget(null); setDeleteError('删除未完成：' + errorMessage(e)); paged.reload();
    } finally { setDeleting(false); }
  }

  return (
    <div className="attachments-page page">
      <PageHeader eyebrow="WORKSPACE IMAGES" title="图片附件" description="集中查看工作区上传的原始图片，了解哪些仍被会话引用，并清理当前不再使用的附件。缩略图读取原始文件，不会改动会话内容。" actions={<Button variant="outline" loading={updating} onClick={refreshLibrary}><RefreshCw size={15} aria-hidden="true" /> 刷新</Button>} />

      {deleteNotice ? <div ref={noticeRef} className="notice notice-success attachments-feedback" role="status" tabIndex={-1}><CheckCircle2 size={17} aria-hidden="true" /><span>{deleteNotice}</span></div> : null}
      {deleteError ? <div ref={errorRef} className="notice notice-error attachments-feedback" role="alert" tabIndex={-1}><AlertCircle size={17} aria-hidden="true" /><span>{deleteError} 列表已重新读取，请根据最新引用状态再决定是否重试。</span></div> : null}

      {summary ? (
        <section className="attachments-overview" aria-label="当前工作区图片附件概况">
          <div className="attachment-stat attachment-stat-total"><span className="attachment-stat-icon" aria-hidden="true"><Images size={21} /></span><div className="attachment-stat-copy"><span className="attachment-stat-label">全部原始图片</span><strong className="attachment-stat-count">{summary.total}<small> 张</small></strong></div><span className="attachment-stat-note">共 {fileSize(summary.total_bytes)}</span></div>
          <div className="attachment-stat attachment-stat-used"><span className="attachment-stat-icon" aria-hidden="true"><Link2 size={20} /></span><div className="attachment-stat-copy"><span className="attachment-stat-label">使用中</span><strong className="attachment-stat-count">{summary.referenced}<small> 张</small></strong></div><span className="attachment-stat-note">被会话引用 · 受保护</span></div>
          <div className="attachment-stat attachment-stat-clean"><span className="attachment-stat-icon" aria-hidden="true"><Trash2 size={20} /></span><div className="attachment-stat-copy"><span className="attachment-stat-label">可清理</span><strong className="attachment-stat-count">{summary.unreferenced}<small> 张</small></strong></div><span className="attachment-stat-note">没有会话引用</span></div>
        </section>
      ) : null}

      <section className="card attachments-library" aria-labelledby="attachments-library-heading">
        <div className="attachments-library-head"><div><div className="eyebrow">ORIGINAL ASSETS</div><h2 id="attachments-library-heading">原始图片库</h2></div>{paged.response ? <span className="attachments-match" role="status">{updating ? <><Spinner size={13} /><span>正在更新…</span></> : <>匹配 <strong>{matched}</strong> 张</>}</span> : null}</div>
        <div className="attachments-toolbar">
          <div className="search-box attachments-search"><Search size={16} aria-hidden="true" /><input value={query} maxLength={120} onChange={e => chooseQuery(e.target.value)} placeholder="按文件名搜索，例如：封面 或 .png" aria-label="按文件名搜索图片附件" autoComplete="off" spellCheck={false} />{query ? <button type="button" className="attachments-search-clear" onClick={clearQuery} aria-label="清空文件名搜索"><X size={14} aria-hidden="true" /></button> : null}</div>
          <div className="attachments-filter"><Select label="按使用状态筛选图片附件" value={stateFilter} onChange={chooseState} options={STATE_OPTIONS} searchable={false} menuMinWidth={270} /></div>
        </div>
        <div className="attachments-guidance"><Info size={14} aria-hidden="true" /><p>文件名按字面搜索，不区分大小写。只有「可清理」的原始图片可以删除；仍被会话记录引用的图片会保留。</p></div>
        {paged.error && paged.response ? <div className="notice notice-error attachments-inline-error" role="alert"><AlertCircle size={16} aria-hidden="true" /><span>{paged.error}</span><Button variant="ghost" size="sm" onClick={paged.reload}>重试</Button></div> : null}

        {loadingInitial ? <LoadingBlock label="正在读取图片附件…" /> : (!paged.response && paged.error) ? <EmptyState icon={<AlertCircle size={26} />} title="无法读取图片附件" description={paged.error} action={<Button onClick={paged.reload}>重试</Button>} /> : paged.data.length === 0 ? (
          hasFilters ? <EmptyState icon={<Search size={26} />} title="没有符合条件的图片" description="可以换一个文件名，或清除搜索与使用状态筛选查看工作区里的全部原始图片。" action={<Button variant="outline" onClick={clearFilters}>清除筛选条件</Button>} /> : <EmptyState icon={<Images size={28} />} title="还没有图片附件" description="在会话里上传 PNG、JPEG、WebP 或 GIF 图片后，原始文件会保留在这里，供你核对引用状态或清理未使用的附件。" action={<Link to="/sessions?new=1" className="btn btn-primary btn-sm">前往会话</Link>} />
        ) : (
          <ul className="attachment-grid" aria-label="图片附件列表" aria-busy={updating}>
            {paged.data.map(item => (
              <li key={item.id}>
                <article className="attachment-card" aria-labelledby={'attachment-name-' + item.id}>
                  <div className="attachment-thumb"><a href={item.content_url} target="_blank" rel="noreferrer" aria-label={'在新标签页查看原图：' + item.filename} title="在新标签页查看原图"><AttachmentThumbnail item={item} /></a></div>
                  <div className="attachment-card-body">
                    <div className="attachment-title-row"><h3 id={'attachment-name-' + item.id} className="attachment-name">{item.filename}</h3><Pill tone={item.state === 'referenced' ? 'green' : 'amber'}>{item.state === 'referenced' ? '使用中' : '可清理'}</Pill></div>
                    <p className="attachment-state-copy">{item.state === 'referenced' ? '被 ' + item.reference_count + ' 个会话引用，原始图片暂不能删除。' : '未被任何会话记录引用，可以清理这张原始图片。'}</p>
                    <div className="attachment-specs"><span>{imageFormat(item.mime_type)}</span><span aria-hidden="true">·</span><span>{item.width} × {item.height} px</span><span aria-hidden="true">·</span><span>{fileSize(item.size_bytes)}</span></div>
                    <div className="attachment-created"><Clock3 size={12} aria-hidden="true" /><span>上传于 <time dateTime={item.created_at} title={formatDateTime(item.created_at)}>{timeAgo(item.created_at)}</time></span></div>
                    <code className="attachment-sha" title={'完整 SHA-256：' + item.sha256}>sha256:{item.sha256.slice(0, 12)}…</code>
                    {item.reference_count > 0 ? (
                      <div className="attachment-refs"><div className="attachment-refs-label"><Link2 size={13} aria-hidden="true" /><span>引用会话</span></div><ul>{item.references.map(ref => (
                        <li key={ref.session_id} className="attachment-ref-row">{ref.state === 'deleted' ? <span>{ref.title}</span> : <Link to={'/sessions/' + encodeURIComponent(ref.session_id)}>{ref.title}</Link>}{ref.state !== 'active' ? <span className={'attachment-ref-state is-' + ref.state}>{refStateLabel(ref.state)} · 仍计为引用</span> : null}</li>
                      ))}</ul>{item.reference_count > item.references.length ? <p className="attachment-refs-more">另有 {item.reference_count - item.references.length} 个引用会话未在此处展开。</p> : null}</div>
                    ) : null}
                    <div className="attachment-card-actions"><a className="btn btn-outline btn-sm attachment-open" href={item.content_url} target="_blank" rel="noreferrer" aria-label={'在新标签页打开原图：' + item.filename}><ExternalLink size={14} aria-hidden="true" /> 打开原图</a>{item.state === 'unreferenced' ? <Button variant="ghost" size="sm" className="attachment-delete" aria-label={'删除原始图片：' + item.filename} title="永久删除附件库中的原始图片" onClick={() => requestDelete(item)}><Trash2 size={14} aria-hidden="true" /> 删除原图</Button> : <span className="attachment-protected"><LockKeyhole size={13} aria-hidden="true" /> 受会话引用保护</span>}</div>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
        {paged.response ? <Pagination pagination={paged.pagination} onPageChange={paged.setPage} onPageSizeChange={paged.setPageSize} label="图片附件列表分页" pageSizeOptions={[12, 24, 48]} /> : null}
      </section>

      <div className="attachments-footnote"><Info size={15} aria-hidden="true" /><p>这里管理的是上传时的原始图片。「使用中」按当前工作区已有会话记录计算，已归档或已删除的会话仍可能保留引用；删除原始图片不会移除已经复制到会话工作区的文件。尚未发送的图片草稿不算持久引用，删除后草稿预览可能失效。</p></div>

      <ConfirmModal open={!!deleteTarget} onClose={closeDelete} onConfirm={() => void confirmDelete()} title="永久删除这张原始图片？" description={<span>将从附件库永久删除 <b>{deleteTarget?.filename}</b>（{deleteTarget ? imageFormat(deleteTarget.mime_type) + '，' + fileSize(deleteTarget.size_bytes) : ''}）。删除后无法恢复，原图链接也将失效。会话工作区里已经复制的文件不受影响；未发送的图片草稿若引用这张附件，预览可能失效。</span>} confirmLabel="永久删除原图" danger loading={deleting} />
    </div>
  );
}
