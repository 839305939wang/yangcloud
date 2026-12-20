import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Select } from './Select';

/** Structural page metadata: shared UI stays independent from product networking/types. */
export type PaginationInfo = { page: number; page_size: number; total: number; total_pages: number; has_previous?: boolean; has_next?: boolean; complete?: boolean };

function pageNumbers(page: number, total: number): (number | 'gap')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const keep = new Set([1, total, page - 1, page, page + 1].filter(n => n >= 1 && n <= total));
  const sorted = [...keep].sort((a, b) => a - b); const out: (number | 'gap')[] = [];
  for (const n of sorted) { const prev = out[out.length - 1]; if (typeof prev === 'number' && n - prev > 1) out.push('gap'); out.push(n); }
  return out;
}

export function Pagination({ pagination, onPageChange, onPageSizeChange, label = '列表分页', pageSizeOptions = [10, 20, 50] }: {
  pagination: PaginationInfo | null; onPageChange: (page: number) => void; onPageSizeChange?: (size: number) => void; label?: string; pageSizeOptions?: number[];
}) {
  if (!pagination || pagination.total <= 0) return null;
  const totalPages = Math.max(1, pagination.total_pages); const current = Math.min(totalPages, Math.max(1, pagination.page));
  const sizes = Array.from(new Set([...pageSizeOptions, pagination.page_size])).sort((a, b) => a - b);
  return <nav className="shared-pagination" aria-label={label}>
    <p className="pagination-summary" aria-live="polite">第 <b>{current}</b> / {totalPages} 页 <span>·</span> 共 {pagination.total.toLocaleString('zh-CN')} 条{pagination.complete === false ? ' · 仅统计有界扫描范围内的日志' : ''}</p>
    <div className="pagination-controls">
      {onPageSizeChange ? <div className="pagination-size"><Select label="每页显示条数" value={String(pagination.page_size)} onChange={value => onPageSizeChange(Number(value))} options={sizes.map(n => ({ value: String(n), label: n + ' 条 / 页', text: n + ' 条' }))} menuMinWidth={150} /></div> : null}
      <div className="pagination-buttons">
        <button type="button" className="pagination-btn pagination-edge" disabled={current <= 1} aria-label="上一页" onClick={() => onPageChange(current - 1)}><ChevronLeft size={16} /><span>上一页</span></button>
        <span className="pagination-numbers">
          {pageNumbers(current, totalPages).map((item, index) => item === 'gap' ? <span key={'gap-' + index} className="pagination-gap" aria-hidden="true">…</span> : <button type="button" key={item} className={'pagination-btn pagination-number' + (item === current ? ' is-current' : '')} aria-label={'第 ' + item + ' 页'} aria-current={item === current ? 'page' : undefined} onClick={() => { if (item !== current) onPageChange(item); }}>{item}</button>)}
        </span>
        <button type="button" className="pagination-btn pagination-edge" disabled={current >= totalPages} aria-label="下一页" onClick={() => onPageChange(current + 1)}><span>下一页</span><ChevronRight size={16} /></button>
      </div>
    </div>
  </nav>;
}
