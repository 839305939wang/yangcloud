import { useState } from 'react';
import { Search } from 'lucide-react';
import { Button, CopyButton, EmptyState, LoadingBlock, Spinner, cx } from '../../components';
import { formatDateTime, num, shortId } from '../../util';
import { actorLabel, fullTime, msText, statusClass } from './model';
import { useRequestLogs } from './useObservability';

const METHOD_OPTIONS = [
  { value: '', label: '全部方法' }, { value: 'GET', label: 'GET' }, { value: 'POST', label: 'POST' }, { value: 'PUT', label: 'PUT' }, { value: 'PATCH', label: 'PATCH' }, { value: 'DELETE', label: 'DELETE' }, { value: 'HEAD', label: 'HEAD' }, { value: 'OPTIONS', label: 'OPTIONS' },
];
const STATUS_OPTIONS = [
  { value: '', label: '全部状态' }, { value: '2xx', label: '2xx · 成功' }, { value: '3xx', label: '3xx · 重定向' }, { value: '4xx', label: '4xx · 客户端错误' }, { value: '5xx', label: '5xx · 服务端错误' },
];

export default function RequestLogExplorer({ refreshToken, retentionDays }: { refreshToken: number; retentionDays: number }) {
  const [q, setQ] = useState('');
  const [method, setMethod] = useState('');
  const [statusClassFilter, setStatusClassFilter] = useState('');
  const [limit, setLimit] = useState(100);
  const logs = useRequestLogs({ q, method, statusClass: statusClassFilter, limit }, refreshToken);
  const page = logs.page;
  const active = Boolean(q.trim() || method || statusClassFilter);
  const busy = logs.loading || logs.refreshing;

  function resetFilters(): void {
    setQ(''); setMethod(''); setStatusClassFilter(''); setLimit(100);
  }

  return (
    <section className="card obs-panel obs-logs-card" id="obs-logs" aria-labelledby="obs-logs-title">
      <div className="obs-panel-head obs-log-head">
        <div><div className="obs-eyebrow">REQUEST LEDGER</div><h2 id="obs-logs-title">请求日志</h2><p>每条请求一个关联 ID；服务于排障、审计与调用链追踪，最新记录在前。</p></div>
        <div className="obs-log-count"><span className="live-dot" aria-hidden="true" /> 自动更新 · 仅 API 请求</div>
      </div>
      <div className="obs-log-filters" role="search" aria-label="筛选请求日志">
        <label className="obs-log-search">
          <Search size={15} aria-hidden="true" />
          <input type="search" aria-label="搜索请求 ID、路由或错误码" placeholder="搜索请求 ID、路由或错误码…" value={q} onChange={e => setQ(e.target.value)} maxLength={120} autoComplete="off" spellCheck={false} />
        </label>
        <label className="obs-log-filter"><span>方法</span><select aria-label="按 HTTP 方法筛选" value={method} onChange={e => setMethod(e.target.value)}>{METHOD_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
        <label className="obs-log-filter"><span>状态</span><select aria-label="按状态码类别筛选" value={statusClassFilter} onChange={e => setStatusClassFilter(e.target.value)}>{STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
        {active ? <button type="button" className="obs-text-btn obs-clear-btn" onClick={resetFilters}>清除筛选</button> : null}
      </div>
      {logs.error ? (
        <div className="notice notice-error obs-log-error" role="alert">
          <span>日志读取失败：{logs.error}{page ? '（下方保留上一次成功查询的结果）' : ''}</span>
          <Button variant="secondary" size="sm" onClick={logs.retry}>重试</Button>
        </div>
      ) : null}
      <div className="obs-log-summary">
        {logs.loading && !page ? <span>正在读取请求日志…</span> : page ? (
          <>
            <span>显示 <b>{num(page.data.length)}</b> 条{page.has_more ? '（还有更多）' : ''}</span>
            <span>已扫描 {num(page.scanned)} 条工作区日志</span>
            <span>采样于 {formatDateTime(page.generated_at)}</span>
          </>
        ) : null}
        {busy && page ? <span className="obs-log-syncing"><Spinner size={12} /> 更新中</span> : null}
        {page?.has_more && limit < 200 ? <button type="button" className="obs-text-btn" onClick={() => setLimit(200)}>显示更多 · 上限 200 条</button> : null}
        {active ? <span className="obs-filter-state">{active ? '筛选生效中' : ''}</span> : null}
      </div>
      <div aria-busy={busy}>
        {logs.loading && !page ? <LoadingBlock label="正在读取请求日志…" /> : null}
        {page && page.data.length === 0 ? <EmptyState icon={<Search size={24} />} title={active ? '没有匹配的请求日志' : '还没有 API 请求日志'} description={active ? '试试清除筛选条件，或放宽状态码 / 方法范围。' : '请求完成后，日志会在这里出现，并可通过请求 ID 关联回响应头。'} action={active ? <Button variant="secondary" size="sm" onClick={resetFilters}>清除筛选</Button> : undefined} /> : null}
        {page && page.data.length > 0 ? (
          <div className="table-wrap obs-table-wrap" role="region" aria-label="请求日志结果" tabIndex={0}>
            <table className="data-table obs-table obs-log-table">
              <thead><tr><th scope="col">时间</th><th scope="col">请求 ID</th><th scope="col">接口</th><th scope="col">状态</th><th scope="col" className="num-col">耗时</th><th scope="col">来源</th><th scope="col">错误</th></tr></thead>
              <tbody>{page.data.map((e, i) => <tr key={e.request_id + ':' + e.ts + ':' + i}>
                <td><time className="obs-time" dateTime={e.ts} title={e.ts}>{fullTime(e.ts)}</time></td>
                <td><span className="obs-req-id"><code title={e.request_id}>{shortId(e.request_id)}</code><CopyButton text={e.request_id} ariaLabel={'复制请求 ID ' + e.request_id} /></span></td>
                <td><div className="obs-log-route"><span className="obs-method">{e.method}</span><code title={e.route || e.path}>{e.route || e.path}</code></div></td>
                <td><span className={cx('obs-status-code', 'is-' + statusClass(e.status, e.aborted))}>{e.status}</span>{e.aborted ? <span className="obs-aborted">中止</span> : null}</td>
                <td className="num-col"><span className={cx('obs-duration', e.duration_ms >= 1000 && 'is-slow')}>{msText(e.duration_ms)}</span></td>
                <td><span className={cx('obs-actor', e.actor === 'api_key' && 'is-key')}>{actorLabel(e.actor)}</span></td>
                <td><code className={cx('obs-error-code', e.level === 'error' && 'is-error')} title={e.error_type || ''}>{e.error_code || e.error_type || '—'}</code></td>
              </tr>)}</tbody>
            </table>
          </div>
        ) : null}
      </div>
      <div className="obs-log-foot">
        <span>隐私边界：不记录请求体、查询字符串、Cookie 或 Authorization。</span>
        {page?.truncated ? <span className="obs-scan-warn">已到服务端日志扫描上限，结果可能不是全部最新请求。</span> : null}
        <span className="obs-log-foot-right">保留 {retentionDays} 天 · 将响应头 x-request-id 带到这里即可追溯</span>
      </div>
    </section>
  );
}
