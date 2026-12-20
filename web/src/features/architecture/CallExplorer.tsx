import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, RotateCcw, Search, ScrollText } from 'lucide-react';
import { Pagination, Select } from '../../ui';
import { CATEGORY_INFO, CATEGORY_ORDER, OUTCOME_INFO, formatClock, formatCredits, formatMs, metaText, type ArchitectureCall, type ArchitectureCategory, type ArchitectureOutcome, type ArchitectureSnapshot } from './model';

type CategoryFilter = 'all' | ArchitectureCategory; type OutcomeFilter = 'all' | ArchitectureOutcome;

function contextChips(call: ArchitectureCall): string[] {
  const chips: string[] = [];
  const method = metaText(call, 'http_method'); const status = metaText(call, 'http_status');
  if (method) chips.push(method + (status ? ' ' + status : ''));
  for (const key of ['route', 'model', 'provider', 'tool', 'trigger']) { const value = metaText(call, key); if (value && !chips.includes(value)) chips.push(value); }
  if (typeof call.meta.credits === 'number') chips.push(formatCredits(call.meta.credits));
  return chips.slice(0, 3);
}

export function CallExplorer({ snapshot }: { snapshot: ArchitectureSnapshot }) {
  const [query, setQuery] = useState(''); const [category, setCategory] = useState<CategoryFilter>('all'); const [outcome, setOutcome] = useState<OutcomeFilter>('all');
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(8);
  useEffect(() => { setPage(1); }, [query, category, outcome, pageSize, snapshot.window.seconds]);
  const labels = useMemo(() => new Map(snapshot.nodes.map(node => [node.id, node.label])), [snapshot.nodes]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return snapshot.calls.filter(call => {
      if (category !== 'all' && call.category !== category) return false;
      if (outcome !== 'all' && call.outcome !== outcome) return false;
      if (!needle) return true;
      const haystack = [call.operation, call.source, call.target, labels.get(call.source) || '', labels.get(call.target) || '', CATEGORY_INFO[call.category].label, OUTCOME_INFO[call.outcome].label, ...contextChips(call)].join(' ').toLowerCase();
      return haystack.includes(needle);
    });
  }, [snapshot.calls, labels, query, category, outcome]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize)); const current = Math.min(page, totalPages);
  useEffect(() => { if (page > totalPages) setPage(totalPages); }, [page, totalPages]);
  const rows = filtered.slice((current - 1) * pageSize, current * pageSize);
  const filtering = query.trim() !== '' || category !== 'all' || outcome !== 'all';
  const reset = () => { setQuery(''); setCategory('all'); setOutcome('all'); setPage(1); };
  return (
    <section className="arch-panel arch-explorer" aria-labelledby="arch-calls-title">
      <header className="arch-panel-head">
        <div><span className="arch-eyebrow"><ScrollText size={12} aria-hidden="true" /> 调用流水</span><h2 id="arch-calls-title">每一次调用，只记录结构信号</h2><p>保留操作名、路径、耗时、结果与有限元数据。当前快照最多返回最近 {snapshot.limits.recent_calls} 次已完成调用，每工作区最多保留 {snapshot.limits.max_calls_per_workspace} 次。</p></div>
        <span className="arch-count-badge">{filtering ? filtered.length + ' / ' + snapshot.calls.length : snapshot.calls.length} 条</span>
      </header>
      <div className="arch-filter-bar" role="search" aria-label="筛选调用流水">
        <label className="arch-search"><Search size={14} aria-hidden="true" /><input type="search" value={query} maxLength={100} placeholder="搜索操作、节点、模型或路由…" aria-label="搜索调用流水" onChange={event => setQuery(event.target.value)} /></label>
        <div className="arch-filter-select"><Select label="按调用类别筛选" value={category} onChange={value => setCategory(value as CategoryFilter)} searchable={false} menuMinWidth={210} options={[{ value: 'all', label: '全部类别', text: '全部' }, ...CATEGORY_ORDER.map(key => ({ value: key, label: CATEGORY_INFO[key].label, text: CATEGORY_INFO[key].label }))]} /></div>
        <div className="arch-filter-select is-narrow"><Select label="按调用结果筛选" value={outcome} onChange={value => setOutcome(value as OutcomeFilter)} searchable={false} menuMinWidth={180} options={[{ value: 'all', label: '全部结果' }, ...Object.entries(OUTCOME_INFO).map(([key, info]) => ({ value: key, label: info.label }))]} /></div>
        {filtering ? <button type="button" className="arch-filter-reset" onClick={reset}><RotateCcw size={13} aria-hidden="true" />重置筛选</button> : null}
      </div>
      {snapshot.calls_truncated ? <p className="arch-calls-note">这个窗口里完成的调用超过 {snapshot.limits.recent_calls} 次，流水仅展示最新的一部分；上方统计与节律仍覆盖窗口内全部已保留调用。</p> : null}
      {rows.length === 0 ? <p className="arch-empty-line">{snapshot.calls.length === 0 ? '窗口内还没有已完成调用。正在执行的调用仍会显示在拓扑与节点透视中。' : '没有匹配当前筛选的调用。可更换关键词或重置筛选。'}</p> : (
        <div className="table-wrap arch-table-wrap" role="region" aria-label="架构调用流水表，可横向滚动" tabIndex={0}>
          <table className="arch-calls-table" aria-label="已完成调用流水">
            <thead><tr><th scope="col">完成时刻</th><th scope="col">类别</th><th scope="col">调用路径</th><th scope="col">操作</th><th scope="col">耗时</th><th scope="col">结果</th><th scope="col">上下文</th></tr></thead>
            <tbody>{rows.map(call => (
              <tr key={call.id}>
                <td className="arch-time-cell">{formatClock(call.ended_at)}</td>
                <td><span className="arch-cat-chip"><i style={{ background: CATEGORY_INFO[call.category].color }} aria-hidden="true" />{CATEGORY_INFO[call.category].short}</span></td>
                <td><span className="arch-call-path"><span>{labels.get(call.source) || call.source}</span><ArrowRight size={11} aria-hidden="true" /><span>{labels.get(call.target) || call.target}</span></span></td>
                <td><span className="arch-call-operation" title={call.operation}>{call.operation}</span></td>
                <td className="arch-duration-cell">{formatMs(call.duration_ms)}</td>
                <td><span className="arch-outcome" data-outcome={call.outcome}>{OUTCOME_INFO[call.outcome].label}</span></td>
                <td><span className="arch-context-chips">{contextChips(call).map((chip, index) => <span key={index} title={chip}>{chip}</span>)}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <Pagination pagination={{ page: current, page_size: pageSize, total: filtered.length, total_pages: totalPages }} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1); }} pageSizeOptions={[8, 16, 32]} label="调用流水分页" />
    </section>
  );
}
