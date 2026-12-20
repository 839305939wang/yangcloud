import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, GitBranch } from 'lucide-react';
import { Pagination } from '../../ui';
import { CATEGORY_INFO, activeFor, formatClock, formatMs, type ArchitectureSession, type ArchitectureSnapshot } from './model';

const STATUS_LABELS: Record<string, string> = { idle: '空闲', running: '执行中', rescheduling: '重试中', terminated: '已终止' };

function TraceRow({ session, snapshot }: { session: ArchitectureSession; snapshot: ArchitectureSnapshot }) {
  const fromMs = Date.parse(snapshot.window.from); const toMs = Date.parse(snapshot.window.to); const span = Math.max(1, toMs - fromMs);
  const calls = snapshot.calls.filter(call => call.session_id === session.session_id && call.ended_at >= snapshot.window.from);
  const active = activeFor(snapshot.active, session.session_id);
  const percent = (at: string) => Math.max(0, Math.min(100, (Date.parse(at) - fromMs) / span * 100));
  const first = calls.length ? percent(calls[calls.length - 1].started_at) : 0; const last = calls.length ? percent(calls[0].ended_at) : 0;
  const categoryCounts = Object.entries(calls.reduce<Record<string, number>>((acc, call) => { acc[call.category] = (acc[call.category] || 0) + 1; return acc; }, {})).map(([category, count]) => CATEGORY_INFO[category as keyof typeof CATEGORY_INFO].label + ' ' + count).join('、');
  return (
    <li className="arch-trace-row">
      <div className="arch-trace-session">
        <Link to={'/sessions/' + session.session_id} title={'打开会话：' + session.title}>{session.title}<ArrowUpRight size={12} aria-hidden="true" /></Link>
        <span className={'arch-trace-status is-' + session.status}>{STATUS_LABELS[session.status] || session.status}</span>
      </div>
      <div className="arch-trace-rail" role="img" aria-label={`${session.title}：已完成 ${calls.length} 次调用，${session.errors} 次错误，${active.length} 个正在执行。${categoryCounts ? '类别分布：' + categoryCounts : '窗口内无完成调用'}。`}>
        {calls.length > 1 ? <span className="arch-trace-connection" style={{ left: first + '%', width: Math.max(0, last - first) + '%' }} /> : null}
        {calls.map((call, index) => {
          const start = percent(call.started_at); const width = Math.max(0.7, percent(call.ended_at) - start);
          return <span key={call.id} className="arch-trace-mark" data-category={call.category} data-outcome={call.outcome} style={{ left: start + '%', width: width + '%', top: 'calc(50% + ' + ((index % 3) - 1) * 8 + 'px)' }} title={`${formatClock(call.started_at)}–${formatClock(call.ended_at)} · ${CATEGORY_INFO[call.category].label} · ${call.operation} · ${formatMs(call.duration_ms)}`} />;
        })}
        {active.map(call => <span key={call.id} className="arch-trace-active" data-category={call.category} title={`正在执行：${call.operation}`} />)}
      </div>
      <div className="arch-trace-meta"><strong>{session.calls} 次{session.active_calls > 0 ? ' · ' + session.active_calls + ' 活跃' : ''}</strong><small title={[...session.models, ...session.tools].join('、')}>{session.models[0] || session.tools[0] || (session.calls ? '编排控制' : '尚未完成')}</small></div>
    </li>
  );
}

export function SessionTrajectories({ snapshot }: { snapshot: ArchitectureSnapshot }) {
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(5);
  useEffect(() => { setPage(1); }, [snapshot.window.seconds]);
  const total = snapshot.sessions.length; const totalPages = Math.max(1, Math.ceil(total / pageSize)); const current = Math.min(page, totalPages);
  const rows = snapshot.sessions.slice((current - 1) * pageSize, current * pageSize);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(ratio => formatClock(new Date(Date.parse(snapshot.window.from) + ratio * snapshot.window.seconds * 1000).toISOString()));
  return (
    <section className="arch-panel arch-trajectories" aria-labelledby="arch-traces-title">
      <header className="arch-panel-head">
        <div><span className="arch-eyebrow"><GitBranch size={12} aria-hidden="true" /> 会话轨迹</span><h2 id="arch-traces-title">调用落在哪一刻</h2><p>每条轨迹对应当前工作区里真实发生调用的会话。标记按类别着色，出错调用带红色外圈；执行中的调用贴近最右端。</p></div>
        <div className="arch-category-legend" role="group" aria-label="调用类别图例">
          {Object.entries(CATEGORY_INFO).map(([key, info]) => <span key={key}><i style={{ background: info.color }} aria-hidden="true" />{info.label}</span>)}
        </div>
      </header>
      {total === 0 ? <p className="arch-empty-line">窗口内没有可归因到会话的调用。工作区盘点与模型命中仍在下方可用。</p> : (
        <>
          <div className="arch-trace-axis" aria-hidden="true"><span /><div className="arch-axis-rail">{ticks.map((tick, index) => <span key={index} className="arch-axis-tick" style={{ left: index * 25 + '%' }}>{tick}</span>)}</div><span /></div>
          <ol className="arch-traces">{rows.map(session => <TraceRow key={session.session_id} session={session} snapshot={snapshot} />)}</ol>
          <Pagination pagination={{ page: current, page_size: pageSize, total, total_pages: totalPages }} onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1); }} pageSizeOptions={[5, 10, 20]} label="会话轨迹分页" />
        </>
      )}
    </section>
  );
}
